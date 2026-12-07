import { 
  doc, 
  getDoc, 
  getDocFromServer,
  setDoc, 
  deleteDoc, 
  collection, 
  getDocs, 
  onSnapshot, 
  query, 
  limit 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AppAdminSettings, IdleSlideItem, PlayerRegistration, LeaderboardEntry, StaffUser } from '../types/game';
import {
  DEFAULT_ADMIN_SETTINGS,
  loadAdminSettings,
  mergeAdminSettingsWithDefaults,
  saveAdminSettings,
} from '../utils/adminStorage';
import {
  compressDataUrlToTarget,
  getLocalMediaBlob,
  saveLocalMediaBlob,
} from '../utils/localMediaStorage';
import {
  SettingsPatch,
  applyAdminSettingsPatch,
  computeAdminSettingsPatch,
  hasPatchChanges,
} from '../utils/settingsMerge';

const SETTINGS_COLLECTION = 'settings';
const SETTINGS_DOC_ID = 'global_config';
const CLOUD_MEDIA_PREFIX = 'cloud://settings/';
const REGISTRATIONS_COLLECTION = 'registrations';
const LEADERBOARD_COLLECTION = 'leaderboard';
const STAFF_USERS_COLLECTION = 'staff_users';

const LOCAL_REGISTRATIONS_KEY = 'neuroreflex_local_registrations_v1';
const LOCAL_STAFF_USERS_KEY = 'neuroreflex_local_staff_users_v1';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

function logFirestoreError(error: unknown, operationType: OperationType, path: string | null): string {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: null,
      email: null,
    },
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  return errInfo.error;
}

// Startup Firestore connectivity validation
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'system', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore offline check: Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  testConnection().catch(() => {});
}

function sanitizeDocId(rawId: string | undefined, prefix: string): string {
  const cleaned = (rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (cleaned.length > 0) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 64);
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) {
        out[k] = 0;
        continue;
      }
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
}

function getUtf8ByteSize(data: unknown): number {
  const json = JSON.stringify(data);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length * 2;
}

function sanitizeRegistrationForFirestore(reg: PlayerRegistration): PlayerRegistration {
  const safeName = (reg.playerName || '').trim().slice(0, 80) || 'Participante';
  const cleanCustomFields: Record<string, string | number | boolean> = {};
  if (reg.customFields) {
    for (const [k, v] of Object.entries(reg.customFields)) {
      if (v !== undefined && v !== null) {
        if (typeof v === 'string') {
          cleanCustomFields[k.slice(0, 64)] = v.slice(0, 300);
        } else if (typeof v === 'number' && Number.isFinite(v)) {
          cleanCustomFields[k.slice(0, 64)] = v;
        } else if (typeof v === 'boolean') {
          cleanCustomFields[k.slice(0, 64)] = v;
        }
      }
    }
  }

  const cleanCustomLabels: Record<string, string> = {};
  if (reg.customFieldLabels) {
    for (const [k, v] of Object.entries(reg.customFieldLabels)) {
      if (typeof v === 'string' && v.trim()) {
        cleanCustomLabels[k.slice(0, 64)] = v.trim().slice(0, 80);
      }
    }
  }

  const sanitized: PlayerRegistration = {
    id: sanitizeDocId(reg.id, 'reg'),
    playerName: safeName,
    email: (reg.email || '').trim().slice(0, 160),
    phone: (reg.phone || '').trim().slice(0, 40),
    company: (reg.company || '').trim().slice(0, 120),
    cargo: (reg.cargo || '').trim().slice(0, 120),
    consentGiven: Boolean(reg.consentGiven),
    createdAt: (reg.createdAt || new Date().toISOString()).slice(0, 64),
    gamesPlayed: Number.isFinite(reg.gamesPlayed) ? reg.gamesPlayed : 0,
    bestScore: Number.isFinite(reg.bestScore) ? reg.bestScore : 0,
    bestReactionMs: Number.isFinite(reg.bestReactionMs) ? reg.bestReactionMs : 0,
    customFields: cleanCustomFields,
    customFieldLabels: cleanCustomLabels,
  };

  if (reg.lastPlayedAt) sanitized.lastPlayedAt = reg.lastPlayedAt.slice(0, 64);
  if (typeof reg.lastStageId === 'number' && Number.isFinite(reg.lastStageId)) sanitized.lastStageId = reg.lastStageId;
  if (typeof reg.lastScore === 'number' && Number.isFinite(reg.lastScore)) sanitized.lastScore = reg.lastScore;
  if (typeof reg.lastAccuracy === 'number' && Number.isFinite(reg.lastAccuracy)) sanitized.lastAccuracy = reg.lastAccuracy;

  return stripUndefinedDeep(sanitized);
}

// -------------------------------------------------------------
// SHARDED CLOUD MEDIA CACHE & EXTERNALIZATION (/settings/media_*)
// Eliminates Firestore's 1 MB single-document cap for inserted images
// -------------------------------------------------------------

interface CachedCloudMedia {
  dataUrl: string;
  revision: string;
}

const cloudMediaCache = new Map<string, CachedCloudMedia>();
let latestHydratedCloudSettings: AppAdminSettings | null = null;
let settingsWriteChain: Promise<unknown> = Promise.resolve();
let didAttemptInitialSeed = false;

function makeMediaFingerprint(dataUrl: string): string {
  const len = dataUrl.length;
  const head = dataUrl.slice(0, 24);
  const tail = dataUrl.slice(-24);
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(len / 64));
  for (let i = 0; i < len; i += step) {
    hash ^= dataUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${len}_${(hash >>> 0).toString(36)}_${head.length}${tail.slice(-6)}`;
}

async function fetchMediaDocDataUrl(
  docId: string,
  expectedRevision?: string
): Promise<string> {
  const safeId = sanitizeDocId(docId, 'media');
  const cached = cloudMediaCache.get(safeId);
  if (cached && (!expectedRevision || cached.revision === expectedRevision)) {
    return cached.dataUrl;
  }

  // Try IndexedDB offline cache when revision matches
  const idbKey = `cloud_media_${safeId}`;
  if (expectedRevision) {
    try {
      const blob = await getLocalMediaBlob(`${idbKey}_${expectedRevision}`);
      if (blob) {
        const text = await blob.text();
        if (text) {
          cloudMediaCache.set(safeId, { dataUrl: text, revision: expectedRevision });
          return text;
        }
      }
    } catch {}
  }

  try {
    let snap;
    try {
      snap = await getDocFromServer(doc(db, SETTINGS_COLLECTION, safeId));
    } catch {
      snap = await getDoc(doc(db, SETTINGS_COLLECTION, safeId));
    }
    if (snap.exists()) {
      const data = snap.data() as { dataUrl?: string; revision?: string };
      if (typeof data?.dataUrl === 'string' && data.dataUrl.length > 0) {
        const rev = data.revision || expectedRevision || makeMediaFingerprint(data.dataUrl);
        cloudMediaCache.set(safeId, { dataUrl: data.dataUrl, revision: rev });
        saveLocalMediaBlob(`${idbKey}_${rev}`, new Blob([data.dataUrl], { type: 'text/plain' })).catch(
          () => {}
        );
        return data.dataUrl;
      }
    }
  } catch (err) {
    logFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${safeId}`);
  }

  return cached?.dataUrl || '';
}

export const MAX_CLOUD_VIDEO_BYTES = 20 * 1024 * 1024;
const VIDEO_CHUNK_BYTES = 450_000;
const cloudVideoBlobCache = new Map<string, { blob: Blob; revision: string }>();

export function normalizeVideoMimeType(rawType?: string, hint?: string): string {
  if (rawType && rawType.startsWith('video/')) {
    return rawType;
  }
  const lower = (hint || '').toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.ogv') || lower.endsWith('.ogg')) return 'video/ogg';
  return 'video/mp4';
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, Array.from(slice)));
  }
  return btoa(parts.join(''));
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function makeBlobFingerprint(blob: Blob, keyHint: string): Promise<string> {
  const sampleLen = Math.min(2048, blob.size);
  let hash = 2166136261 ^ blob.size;
  try {
    const headBuf = new Uint8Array(await blob.slice(0, sampleLen).arrayBuffer());
    const tailStart = Math.max(0, blob.size - sampleLen);
    const tailBuf = new Uint8Array(await blob.slice(tailStart, blob.size).arrayBuffer());
    for (let i = 0; i < headBuf.length; i += 8) {
      hash ^= headBuf[i];
      hash = Math.imul(hash, 16777619);
    }
    for (let i = 0; i < tailBuf.length; i += 8) {
      hash ^= tailBuf[i];
      hash = Math.imul(hash, 16777619);
    }
  } catch {}
  return `v_${blob.size}_${(hash >>> 0).toString(36)}_${keyHint.slice(-6)}`;
}

async function fetchCloudVideoBlob(
  docId: string,
  expectedRevision?: string
): Promise<Blob | null> {
  const safeId = sanitizeDocId(docId, 'media_vid');
  const cached = cloudVideoBlobCache.get(safeId);
  if (cached && (!expectedRevision || cached.revision === expectedRevision)) {
    return cached.blob;
  }

  const idbPrefix = `cloud_vid_${safeId}`;
  if (expectedRevision) {
    try {
      const localBlob = await getLocalMediaBlob(`${idbPrefix}_${expectedRevision}`);
      if (localBlob && localBlob.size > 0) {
        const typedBlob = localBlob.type?.startsWith('video/')
          ? localBlob
          : new Blob([localBlob], { type: 'video/mp4' });
        cloudVideoBlobCache.set(safeId, { blob: typedBlob, revision: expectedRevision });
        return typedBlob;
      }
    } catch {}
  }

  try {
    let manifestSnap;
    try {
      manifestSnap = await getDocFromServer(doc(db, SETTINGS_COLLECTION, safeId));
    } catch {
      manifestSnap = await getDoc(doc(db, SETTINGS_COLLECTION, safeId));
    }
    if (!manifestSnap.exists()) return null;

    const manifest = manifestSnap.data() as {
      kind?: string;
      mimeType?: string;
      chunkCount?: number;
      chunkPrefix?: string;
      revision?: string;
      dataUrl?: string;
    };

    const resolvedMime = normalizeVideoMimeType(manifest.mimeType);

    if (manifest.kind === 'chunked_video' && manifest.chunkCount && manifest.chunkPrefix) {
      const chunkCount = manifest.chunkCount;
      const FETCH_BATCH_SIZE = 8;
      const parts: ArrayBuffer[] = [];

      for (let start = 0; start < chunkCount; start += FETCH_BATCH_SIZE) {
        const end = Math.min(chunkCount, start + FETCH_BATCH_SIZE);
        const batchIndices = Array.from({ length: end - start }, (_, k) => start + k);
        const batchSnaps = await Promise.all(
          batchIndices.map(async (idx) => {
            const chunkDocId = sanitizeDocId(`${manifest.chunkPrefix}_${idx}`, 'mv');
            try {
              return await getDocFromServer(doc(db, SETTINGS_COLLECTION, chunkDocId));
            } catch {
              return await getDoc(doc(db, SETTINGS_COLLECTION, chunkDocId));
            }
          })
        );
        for (const snap of batchSnaps) {
          if (!snap.exists()) return null;
          const chunkData = snap.data() as { data?: string };
          if (!chunkData?.data) return null;
          const decoded = base64ToUint8(chunkData.data);
          parts.push(decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer);
        }
      }

      const assembled = new Blob(parts, { type: resolvedMime });
      const rev = manifest.revision || expectedRevision || `${assembled.size}`;
      cloudVideoBlobCache.set(safeId, { blob: assembled, revision: rev });
      saveLocalMediaBlob(`${idbPrefix}_${rev}`, assembled).catch(() => {});
      return assembled;
    }

    if (typeof manifest.dataUrl === 'string' && manifest.dataUrl.startsWith('data:')) {
      const res = await fetch(manifest.dataUrl);
      const rawBlob = await res.blob();
      const blob = rawBlob.type?.startsWith('video/')
        ? rawBlob
        : new Blob([rawBlob], { type: resolvedMime });
      const rev = manifest.revision || expectedRevision || `${blob.size}`;
      cloudVideoBlobCache.set(safeId, { blob, revision: rev });
      return blob;
    }
  } catch (err) {
    logFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${safeId}`);
  }

  return cached?.blob || null;
}

export async function resolveCloudSlideMediaUrl(
  slide: { type?: string; url?: string; localMediaId?: string },
  expectedRevision?: string
): Promise<{ url: string; revoke?: () => void }> {
  const isVideoSlide = slide.type === 'video';

  if (slide.localMediaId) {
    try {
      const localBlob = await getLocalMediaBlob(slide.localMediaId);
      if (localBlob && localBlob.size > 0) {
        const usableBlob =
          isVideoSlide && !localBlob.type?.startsWith('video/')
            ? new Blob([localBlob], { type: 'video/mp4' })
            : localBlob;
        const objUrl = URL.createObjectURL(usableBlob);
        return { url: objUrl, revoke: () => URL.revokeObjectURL(objUrl) };
      }
    } catch {}
  }

  const rawUrl = slide.url || '';
  if (rawUrl.startsWith(CLOUD_MEDIA_PREFIX)) {
    const docId = rawUrl.slice(CLOUD_MEDIA_PREFIX.length);
    if (isVideoSlide || docId.startsWith('media_vid_')) {
      const blob = await fetchCloudVideoBlob(docId, expectedRevision);
      if (blob && blob.size > 0) {
        const objUrl = URL.createObjectURL(blob);
        return { url: objUrl, revoke: () => URL.revokeObjectURL(objUrl) };
      }
      return { url: '' };
    }
    const dataUrl = await fetchMediaDocDataUrl(docId, expectedRevision);
    return { url: dataUrl };
  }

  if (rawUrl.startsWith('idb://')) {
    const idbId = rawUrl.slice('idb://'.length);
    try {
      const localBlob = await getLocalMediaBlob(idbId);
      if (localBlob && localBlob.size > 0) {
        const usableBlob =
          (isVideoSlide || idbId.startsWith('vid_')) && !localBlob.type?.startsWith('video/')
            ? new Blob([localBlob], { type: 'video/mp4' })
            : localBlob;
        const objUrl = URL.createObjectURL(usableBlob);
        return { url: objUrl, revoke: () => URL.revokeObjectURL(objUrl) };
      }
    } catch {}
    return { url: '' };
  }

  return { url: rawUrl };
}

export async function prefetchCloudVideoSlides(settings: AppAdminSettings): Promise<void> {
  const slides = settings.idleSlideshow?.slides || [];
  const revisions = settings.mediaRevisions;
  for (const s of slides) {
    if (s.active && s.type === 'video' && s.url?.startsWith(CLOUD_MEDIA_PREFIX)) {
      const docId = s.url.slice(CLOUD_MEDIA_PREFIX.length);
      await fetchCloudVideoBlob(docId, revisions?.[docId]).catch(() => null);
    }
  }
}

async function resolveCloudMediaRef(
  value: string | undefined,
  revisions?: Record<string, string>
): Promise<string | undefined> {
  if (!value || !value.startsWith(CLOUD_MEDIA_PREFIX)) return value;
  const docId = value.slice(CLOUD_MEDIA_PREFIX.length);
  const rev = revisions?.[docId];
  return await fetchMediaDocDataUrl(docId, rev);
}

async function hydrateCloudSettingsMedia(raw: AppAdminSettings): Promise<AppAdminSettings> {
  const json = JSON.stringify(raw);
  if (!json.includes(CLOUD_MEDIA_PREFIX)) {
    return raw;
  }

  const clone: AppAdminSettings = JSON.parse(json);
  const revisions = clone.mediaRevisions;

  const [
    logoUrl,
    targetUrl,
    endGameUrl,
    brandingBgUrl,
    sceneBgUrl,
    watermarkUrl,
    slideUrls,
  ] = await Promise.all([
    resolveCloudMediaRef(clone.logo?.logoUrl, revisions),
    resolveCloudMediaRef(clone.customTargetImage?.imageUrl, revisions),
    resolveCloudMediaRef(clone.endGameImage?.imageUrl, revisions),
    resolveCloudMediaRef(clone.branding?.backgroundImageUrl, revisions),
    resolveCloudMediaRef(clone.sceneConfig?.customBackgroundUrl, revisions),
    resolveCloudMediaRef(clone.uiCustomization?.watermarkUrl, revisions),
    Promise.all(
      (clone.idleSlideshow?.slides || []).map((s) =>
        s.type !== 'video' && s.url?.startsWith(CLOUD_MEDIA_PREFIX)
          ? resolveCloudMediaRef(s.url, revisions)
          : Promise.resolve(s.url)
      )
    ),
  ]);

  if (logoUrl !== undefined) clone.logo.logoUrl = logoUrl;
  if (targetUrl !== undefined) clone.customTargetImage.imageUrl = targetUrl;
  if (endGameUrl !== undefined) clone.endGameImage.imageUrl = endGameUrl;
  if (brandingBgUrl !== undefined) clone.branding.backgroundImageUrl = brandingBgUrl;
  if (sceneBgUrl !== undefined) clone.sceneConfig.customBackgroundUrl = sceneBgUrl;
  if (watermarkUrl !== undefined) clone.uiCustomization.watermarkUrl = watermarkUrl;

  if (clone.idleSlideshow?.slides) {
    clone.idleSlideshow.slides = clone.idleSlideshow.slides.map((s, idx) => ({
      ...s,
      url: slideUrls[idx] ?? s.url,
    }));
  }

  return clone;
}

async function persistSingleMediaSlot(
  docId: string,
  rawValue: string | undefined,
  maxDim: number,
  revisionsOut: Record<string, string>
): Promise<string | undefined> {
  if (!rawValue) return rawValue;
  if (rawValue.startsWith(CLOUD_MEDIA_PREFIX)) {
    const existingId = rawValue.slice(CLOUD_MEDIA_PREFIX.length);
    const cached = cloudMediaCache.get(existingId);
    if (cached?.revision) {
      revisionsOut[existingId] = cached.revision;
    }
    return rawValue;
  }
  if (!rawValue.startsWith('data:image/') || rawValue.length < 2048) {
    return rawValue;
  }

  const safeId = sanitizeDocId(docId, 'media');
  let finalDataUrl = rawValue;

  // Compress ONLY if a single image exceeds Firestore's 1 MB per-doc threshold
  if (typeof document !== 'undefined' && getUtf8ByteSize(finalDataUrl) > 760_000) {
    try {
      finalDataUrl = await compressDataUrlToTarget(finalDataUrl, {
        maxDimension: maxDim,
        minDimension: Math.min(maxDim, 960),
        quality: 0.85,
        targetBytes: 740_000,
      });
    } catch {}
  }

  if (getUtf8ByteSize(finalDataUrl) > 940_000) {
    throw new Error(`Imagem "${safeId}" excede o limite de 1 MB mesmo após compressão.`);
  }

  const fingerprint = makeMediaFingerprint(finalDataUrl);
  const cached = cloudMediaCache.get(safeId);

  if (cached && cached.dataUrl === finalDataUrl && cached.revision === fingerprint) {
    revisionsOut[safeId] = cached.revision;
    return `${CLOUD_MEDIA_PREFIX}${safeId}`;
  }

  const path = `${SETTINGS_COLLECTION}/${safeId}`;
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, safeId), {
      dataUrl: finalDataUrl,
      revision: fingerprint,
      updatedAt: new Date().toISOString(),
    });
    cloudMediaCache.set(safeId, { dataUrl: finalDataUrl, revision: fingerprint });
    saveLocalMediaBlob(`cloud_media_${safeId}_${fingerprint}`, new Blob([finalDataUrl], { type: 'text/plain' })).catch(
      () => {}
    );
    revisionsOut[safeId] = fingerprint;
    return `${CLOUD_MEDIA_PREFIX}${safeId}`;
  } catch (err) {
    const msg = logFirestoreError(err, OperationType.WRITE, path);
    throw new Error(msg);
  }
}

async function normalizeSingleImageForCloud(
  docId: string,
  rawValue: string | undefined,
  maxDim: number,
  revisions?: Record<string, string>
): Promise<string | undefined> {
  if (!rawValue) return rawValue;
  if (rawValue.startsWith(CLOUD_MEDIA_PREFIX)) {
    const existingId = rawValue.slice(CLOUD_MEDIA_PREFIX.length);
    return await fetchMediaDocDataUrl(existingId, revisions?.[existingId]);
  }
  if (!rawValue.startsWith('data:image/') || rawValue.length < 2048) {
    return rawValue;
  }

  const safeId = sanitizeDocId(docId, 'media');
  let finalDataUrl = rawValue;

  if (typeof document !== 'undefined' && getUtf8ByteSize(finalDataUrl) > 760_000) {
    try {
      finalDataUrl = await compressDataUrlToTarget(finalDataUrl, {
        maxDimension: maxDim,
        minDimension: Math.min(maxDim, 960),
        quality: 0.85,
        targetBytes: 740_000,
      });
    } catch {}
  }

  if (getUtf8ByteSize(finalDataUrl) > 940_000) {
    throw new Error(`Imagem "${safeId}" excede o limite de 1 MB mesmo após compressão.`);
  }

  return finalDataUrl;
}

async function externalizeMediaForCloud(
  hydrated: AppAdminSettings
): Promise<{ dehydrated: AppAdminSettings; hydratedNormalized: AppAdminSettings }> {
  const hydratedNormalized: AppAdminSettings = JSON.parse(JSON.stringify(hydrated));
  const revs = hydrated.mediaRevisions;

  // Ensure every image slot is hydrated & individually under Firestore's 1 MB single-doc limit
  hydratedNormalized.logo.logoUrl =
    (await normalizeSingleImageForCloud('media_logo', hydrated.logo?.logoUrl, 1280, revs)) || '';
  hydratedNormalized.customTargetImage.imageUrl =
    (await normalizeSingleImageForCloud('media_target', hydrated.customTargetImage?.imageUrl, 720, revs)) || '';
  hydratedNormalized.endGameImage.imageUrl =
    (await normalizeSingleImageForCloud('media_endgame', hydrated.endGameImage?.imageUrl, 1440, revs)) || '';
  hydratedNormalized.branding.backgroundImageUrl = await normalizeSingleImageForCloud(
    'media_branding_bg',
    hydrated.branding?.backgroundImageUrl,
    1920,
    revs
  );
  hydratedNormalized.sceneConfig.customBackgroundUrl = await normalizeSingleImageForCloud(
    'media_scene_bg',
    hydrated.sceneConfig?.customBackgroundUrl,
    1920,
    revs
  );
  hydratedNormalized.uiCustomization.watermarkUrl = await normalizeSingleImageForCloud(
    'media_watermark',
    hydrated.uiCustomization?.watermarkUrl,
    1280,
    revs
  );

  const videoRevisions: Record<string, string> = {};

  const slides = hydratedNormalized.idleSlideshow?.slides;
  if (slides) {
    for (let i = 0; i < slides.length; i++) {
      const slide: IdleSlideItem = slides[i];
      if (slide.type === 'image' && slide.url) {
        const docId = `media_slide_${sanitizeDocId(slide.id, `s${i}`).slice(0, 50)}`;
        const normalized = await normalizeSingleImageForCloud(docId, slide.url, 1920, revs);
        if (normalized) {
          slide.url = normalized;
        }
      } else if (slide.type === 'video') {
        const shortKey = sanitizeDocId(slide.id, `v${i}`).slice(-24);
        const manifestId = sanitizeDocId(`media_vid_${shortKey}`, 'media_vid');
        if (slide.url?.startsWith(CLOUD_MEDIA_PREFIX)) {
          const existingDocId = slide.url.slice(CLOUD_MEDIA_PREFIX.length);
          const existingRev =
            revs?.[existingDocId] || cloudVideoBlobCache.get(existingDocId)?.revision;
          if (existingRev) {
            videoRevisions[existingDocId] = existingRev;
          }
        } else if (slide.localMediaId) {
          try {
            const blob = await getLocalMediaBlob(slide.localMediaId);
            if (blob && blob.size > 0 && blob.size <= MAX_CLOUD_VIDEO_BYTES) {
              const fingerprint = await makeBlobFingerprint(blob, shortKey);
              const cached = cloudVideoBlobCache.get(manifestId);
              if (cached && cached.revision === fingerprint) {
                slide.url = `${CLOUD_MEDIA_PREFIX}${manifestId}`;
                videoRevisions[manifestId] = fingerprint;
              } else {
                const bytes = new Uint8Array(await blob.arrayBuffer());
                const chunkPrefix = sanitizeDocId(`mv_${shortKey}`, 'mv').slice(0, 36);
                const chunkCount = Math.ceil(bytes.length / VIDEO_CHUNK_BYTES);
                const UPLOAD_BATCH_SIZE = 6;
                for (let start = 0; start < chunkCount; start += UPLOAD_BATCH_SIZE) {
                  const end = Math.min(chunkCount, start + UPLOAD_BATCH_SIZE);
                  const batch = Array.from({ length: end - start }, (_, k) => start + k);
                  await Promise.all(
                    batch.map((c) => {
                      const slice = bytes.subarray(c * VIDEO_CHUNK_BYTES, (c + 1) * VIDEO_CHUNK_BYTES);
                      const chunkDocId = sanitizeDocId(`${chunkPrefix}_${c}`, 'mv');
                      return setDoc(doc(db, SETTINGS_COLLECTION, chunkDocId), {
                        data: uint8ToBase64(slice),
                        idx: c,
                        revision: fingerprint,
                      });
                    })
                  );
                }
                const normalizedMime = normalizeVideoMimeType(blob.type);
                await setDoc(doc(db, SETTINGS_COLLECTION, manifestId), {
                  kind: 'chunked_video',
                  mimeType: normalizedMime,
                  size: blob.size,
                  chunkCount,
                  chunkPrefix,
                  revision: fingerprint,
                  updatedAt: new Date().toISOString(),
                });
                const typedBlob = blob.type?.startsWith('video/')
                  ? blob
                  : new Blob([blob], { type: normalizedMime });
                cloudVideoBlobCache.set(manifestId, { blob: typedBlob, revision: fingerprint });
                saveLocalMediaBlob(`cloud_vid_${manifestId}_${fingerprint}`, typedBlob).catch(() => {});
                slide.url = `${CLOUD_MEDIA_PREFIX}${manifestId}`;
                videoRevisions[manifestId] = fingerprint;
              }
            }
          } catch (err) {
            logFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${manifestId}`);
          }
        }
      }
    }
  }

  const dehydrated: AppAdminSettings = JSON.parse(JSON.stringify(hydratedNormalized));
  const nextRevisions: Record<string, string> = { ...videoRevisions };

  // Keep payloads <= 700 KB fully inline in global_config for single-read speed & full client compatibility
  if (getUtf8ByteSize(dehydrated) <= 700_000) {
    dehydrated.mediaRevisions = nextRevisions;
    hydratedNormalized.mediaRevisions = nextRevisions;
    return { dehydrated, hydratedNormalized };
  }

  // Otherwise shard largest image slots into /settings/media_* until global_config <= 700 KB
  interface ShardCandidate {
    docId: string;
    maxDim: number;
    get: () => string | undefined;
    set: (val: string) => void;
    size: number;
  }

  const candidates: ShardCandidate[] = [];
  const pushCandidate = (
    docId: string,
    maxDim: number,
    get: () => string | undefined,
    set: (val: string) => void
  ) => {
    const val = get();
    if (val && val.startsWith('data:image/') && val.length >= 2048) {
      candidates.push({ docId, maxDim, get, set, size: val.length });
    }
  };

  (dehydrated.idleSlideshow?.slides || []).forEach((slide, i) => {
    if (slide.type === 'image') {
      const docId = `media_slide_${sanitizeDocId(slide.id, `s${i}`).slice(0, 50)}`;
      pushCandidate(
        docId,
        1920,
        () => slide.url,
        (v) => {
          slide.url = v;
        }
      );
    }
  });
  pushCandidate(
    'media_branding_bg',
    1920,
    () => dehydrated.branding?.backgroundImageUrl,
    (v) => {
      dehydrated.branding.backgroundImageUrl = v;
    }
  );
  pushCandidate(
    'media_scene_bg',
    1920,
    () => dehydrated.sceneConfig?.customBackgroundUrl,
    (v) => {
      dehydrated.sceneConfig.customBackgroundUrl = v;
    }
  );
  pushCandidate(
    'media_endgame',
    1440,
    () => dehydrated.endGameImage?.imageUrl,
    (v) => {
      dehydrated.endGameImage.imageUrl = v;
    }
  );
  pushCandidate(
    'media_watermark',
    1280,
    () => dehydrated.uiCustomization?.watermarkUrl,
    (v) => {
      dehydrated.uiCustomization.watermarkUrl = v;
    }
  );
  pushCandidate(
    'media_logo',
    1280,
    () => dehydrated.logo?.logoUrl,
    (v) => {
      dehydrated.logo.logoUrl = v;
    }
  );
  pushCandidate(
    'media_target',
    720,
    () => dehydrated.customTargetImage?.imageUrl,
    (v) => {
      dehydrated.customTargetImage.imageUrl = v;
    }
  );

  candidates.sort((a, b) => b.size - a.size);

  for (const slot of candidates) {
    if (getUtf8ByteSize(dehydrated) <= 700_000) break;
    const ptr = await persistSingleMediaSlot(slot.docId, slot.get(), slot.maxDim, nextRevisions);
    if (ptr) {
      slot.set(ptr);
    }
  }

  dehydrated.mediaRevisions = nextRevisions;
  hydratedNormalized.mediaRevisions = nextRevisions;

  return { dehydrated, hydratedNormalized };
}

async function fetchLatestCloudSettings(): Promise<AppAdminSettings | null> {
  const docRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
  try {
    const snap = await getDocFromServer(docRef);
    if (!snap.exists()) return null;
    const mergedRaw = mergeAdminSettingsWithDefaults(snap.data() as Partial<AppAdminSettings>);
    return await hydrateCloudSettingsMedia(mergedRaw);
  } catch {
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) return null;
      const mergedRaw = mergeAdminSettingsWithDefaults(snap.data() as Partial<AppAdminSettings>);
      return await hydrateCloudSettingsMedia(mergedRaw);
    } catch {
      return null;
    }
  }
}

// -------------------------------------------------------------
// SETTINGS SYNC (Real-time multi-device cloud synchronization)
// -------------------------------------------------------------

export function subscribeToCloudSettings(
  onUpdate: (settings: AppAdminSettings) => void
): () => void {
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
    const unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const cloudData = snapshot.data() as Partial<AppAdminSettings>;
          const normalizedRaw = mergeAdminSettingsWithDefaults(cloudData);
          hydrateCloudSettingsMedia(normalizedRaw)
            .then((hydrated) => {
              latestHydratedCloudSettings = hydrated;
              saveAdminSettings(hydrated, { broadcast: false });
              onUpdate(hydrated);
              prefetchCloudVideoSlides(hydrated).catch(() => {});
            })
            .catch(() => {
              latestHydratedCloudSettings = normalizedRaw;
              saveAdminSettings(normalizedRaw, { broadcast: false });
              onUpdate(normalizedRaw);
            });
        } else if (!didAttemptInitialSeed) {
          didAttemptInitialSeed = true;
          getDocFromServer(docRef)
            .then((serverSnap) => {
              if (!serverSnap.exists()) {
                const seedSource = mergeAdminSettingsWithDefaults(loadAdminSettings());
                saveAdminSettingsToCloud(seedSource).catch(() => {});
              }
            })
            .catch(() => {});
        }
      },
      (error) => {
        logFirestoreError(error, OperationType.GET, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
      }
    );
    return unsubscribe;
  } catch (err) {
    logFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
    return () => {};
  }
}

function enqueueSettingsWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = settingsWriteChain.then(task, task);
  settingsWriteChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export async function saveAdminSettingsToCloud(
  settings: AppAdminSettings,
  baseSettings?: AppAdminSettings,
  options?: { force?: boolean }
): Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }> {
  const cleanedNext = mergeAdminSettingsWithDefaults(stripUndefinedDeep(settings));
  saveAdminSettings(cleanedNext);

  return enqueueSettingsWrite(async () => {
    const effectiveBase = baseSettings || latestHydratedCloudSettings;
    const localPatch = effectiveBase
      ? computeAdminSettingsPatch(effectiveBase, cleanedNext)
      : null;

    if (!options?.force && localPatch && !hasPatchChanges(localPatch) && latestHydratedCloudSettings) {
      return { synced: true, settings: latestHydratedCloudSettings };
    }

    const latestCloud = await fetchLatestCloudSettings();

    let mergedTarget: AppAdminSettings;
    if (latestCloud && localPatch && hasPatchChanges(localPatch)) {
      // 3-way merge: apply ONLY fields modified in this tab onto the latest cloud state
      mergedTarget = applyAdminSettingsPatch(latestCloud, localPatch);
    } else if (latestCloud && !effectiveBase) {
      // Protective merge when no baseline exists: never reset an existing custom cloud password
      mergedTarget = {
        ...cleanedNext,
        passwordHash:
          latestCloud.passwordHash &&
          latestCloud.passwordHash !== 'admin123' &&
          cleanedNext.passwordHash === 'admin123'
            ? latestCloud.passwordHash
            : cleanedNext.passwordHash,
      };
    } else if (latestCloud && options?.force) {
      mergedTarget = applyAdminSettingsPatch(latestCloud, localPatch || {});
    } else {
      mergedTarget = cleanedNext;
    }

    mergedTarget = mergeAdminSettingsWithDefaults(stripUndefinedDeep(mergedTarget));

    try {
      const { dehydrated, hydratedNormalized } = await externalizeMediaForCloud(mergedTarget);
      saveAdminSettings(hydratedNormalized);

      const payload = stripUndefinedDeep({
        ...dehydrated,
        updatedAt: new Date().toISOString(),
      });

      const payloadBytes = getUtf8ByteSize(payload);
      if (payloadBytes > 980_000) {
        const sizeKb = Math.round(payloadBytes / 1024);
        const errMsg = `Tamanho das configurações (${sizeKb} KB) excede o limite de 1 MB da nuvem.`;
        console.warn(errMsg);
        return { synced: false, error: errMsg, settings: hydratedNormalized };
      }

      const docRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
      await setDoc(docRef, payload);
      latestHydratedCloudSettings = hydratedNormalized;
      return { synced: true, settings: hydratedNormalized };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : logFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
      return { synced: false, error: msg, settings: mergedTarget };
    }
  });
}

export async function saveAdminSettingsPatchToCloud(
  patch: SettingsPatch
): Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }> {
  return enqueueSettingsWrite(async () => {
    const latestCloud =
      (await fetchLatestCloudSettings()) ||
      latestHydratedCloudSettings ||
      mergeAdminSettingsWithDefaults(loadAdminSettings());

    const mergedTarget = mergeAdminSettingsWithDefaults(
      stripUndefinedDeep(applyAdminSettingsPatch(latestCloud, patch))
    );

    try {
      const { dehydrated, hydratedNormalized } = await externalizeMediaForCloud(mergedTarget);
      saveAdminSettings(hydratedNormalized);

      const payload = stripUndefinedDeep({
        ...dehydrated,
        updatedAt: new Date().toISOString(),
      });

      const payloadBytes = getUtf8ByteSize(payload);
      if (payloadBytes > 980_000) {
        const sizeKb = Math.round(payloadBytes / 1024);
        const errMsg = `Tamanho das configurações (${sizeKb} KB) excede o limite de 1 MB da nuvem.`;
        return { synced: false, error: errMsg, settings: hydratedNormalized };
      }

      const docRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
      await setDoc(docRef, payload);
      latestHydratedCloudSettings = hydratedNormalized;
      return { synced: true, settings: hydratedNormalized };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : logFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
      saveAdminSettings(mergedTarget);
      return { synced: false, error: msg, settings: mergedTarget };
    }
  });
}

// -------------------------------------------------------------
// PLAYER REGISTRATIONS (Leads collection before starting game)
// -------------------------------------------------------------

export function getLocalRegistrations(): PlayerRegistration[] {
  try {
    const raw = localStorage.getItem(LOCAL_REGISTRATIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalRegistrations(regs: PlayerRegistration[]): void {
  try {
    localStorage.setItem(LOCAL_REGISTRATIONS_KEY, JSON.stringify(regs));
  } catch {}
}

export async function saveRegistration(reg: PlayerRegistration): Promise<{ synced: boolean; error?: string }> {
  const sanitized = sanitizeRegistrationForFirestore(reg);

  // Always update local cache immediately
  const localList = getLocalRegistrations();
  const existingIdx = localList.findIndex((r) => r.id === sanitized.id);
  const updatedLocal = existingIdx >= 0 
    ? localList.map((r, i) => (i === existingIdx ? sanitized : r)) 
    : [sanitized, ...localList];
  saveLocalRegistrations(updatedLocal);

  // Sync to Firestore cloud
  const path = `${REGISTRATIONS_COLLECTION}/${sanitized.id}`;
  try {
    const docRef = doc(db, REGISTRATIONS_COLLECTION, sanitized.id);
    await setDoc(docRef, sanitized);
    return { synced: true };
  } catch (err) {
    const msg = logFirestoreError(err, OperationType.WRITE, path);
    return { synced: false, error: msg };
  }
}

export async function updateRegistrationGameResult(
  registrationId: string,
  stats: {
    score: number;
    bestMs: number;
    accuracy: number;
    levelId: number;
  }
): Promise<PlayerRegistration | null> {
  if (!registrationId) return null;
  const nowIso = new Date().toISOString();

  // Check local cache first
  const localList = getLocalRegistrations();
  let target = localList.find((r) => r.id === registrationId) || null;

  // Fallback to Firestore getDoc if not in local cache
  if (!target) {
    try {
      const snap = await getDoc(doc(db, REGISTRATIONS_COLLECTION, registrationId));
      if (snap.exists()) {
        target = snap.data() as PlayerRegistration;
      }
    } catch (err) {
      logFirestoreError(err, OperationType.GET, `${REGISTRATIONS_COLLECTION}/${registrationId}`);
    }
  }

  if (!target) return null;

  const updated: PlayerRegistration = {
    ...target,
    gamesPlayed: (target.gamesPlayed || 0) + 1,
    bestScore: Math.max(target.bestScore || 0, stats.score),
    bestReactionMs:
      target.bestReactionMs && target.bestReactionMs > 0 && stats.bestMs > 0
        ? Math.min(target.bestReactionMs, stats.bestMs)
        : stats.bestMs > 0
        ? stats.bestMs
        : target.bestReactionMs || 0,
    lastPlayedAt: nowIso,
    lastStageId: stats.levelId,
    lastScore: stats.score,
    lastAccuracy: stats.accuracy,
  };

  await saveRegistration(updated);
  return updated;
}

export function subscribeToCloudRegistrations(
  onUpdate: (registrations: PlayerRegistration[]) => void
): () => void {
  try {
    const collRef = collection(db, REGISTRATIONS_COLLECTION);
    const q = query(collRef, limit(500));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: PlayerRegistration[] = [];
        snapshot.forEach((d) => items.push({ ...(d.data() as PlayerRegistration), id: d.id }));
        items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        saveLocalRegistrations(items);
        onUpdate(items);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, REGISTRATIONS_COLLECTION);
      }
    );
    return unsubscribe;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, REGISTRATIONS_COLLECTION);
    return () => {};
  }
}

export async function loadAllRegistrations(): Promise<PlayerRegistration[]> {
  try {
    const collRef = collection(db, REGISTRATIONS_COLLECTION);
    const snap = await getDocs(collRef);
    const items: PlayerRegistration[] = [];
    snap.forEach((d) => items.push({ ...(d.data() as PlayerRegistration), id: d.id }));
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    saveLocalRegistrations(items);
    return items;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, REGISTRATIONS_COLLECTION);
  }
  return getLocalRegistrations();
}

export async function deleteRegistration(id: string): Promise<void> {
  const localList = getLocalRegistrations().filter((r) => r.id !== id);
  saveLocalRegistrations(localList);
  try {
    await deleteDoc(doc(db, REGISTRATIONS_COLLECTION, id));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `${REGISTRATIONS_COLLECTION}/${id}`);
  }
}

export async function clearAllRegistrations(): Promise<void> {
  saveLocalRegistrations([]);
  try {
    const collRef = collection(db, REGISTRATIONS_COLLECTION);
    const snap = await getDocs(collRef);
    const promises = snap.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(promises);
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, REGISTRATIONS_COLLECTION);
  }
}

// -------------------------------------------------------------
// LEADERBOARD CLOUD SYNC
// -------------------------------------------------------------

function sanitizeLeaderboardForFirestore(entry: LeaderboardEntry): LeaderboardEntry {
  const safeId = sanitizeDocId(entry.id, 'lead');
  const safeName = (entry.playerName || '').trim().slice(0, 80) || 'Participante';
  const safeScore = Number.isFinite(entry.score) ? entry.score : 0;
  const safeAvg = Number.isFinite(entry.averageReactionMs) ? entry.averageReactionMs : 0;
  const safeBest = Number.isFinite(entry.bestReactionMs) ? entry.bestReactionMs : 0;
  const safeAcc = Number.isFinite(entry.accuracy) ? entry.accuracy : 0;

  return stripUndefinedDeep({
    id: safeId,
    playerName: safeName,
    country: (entry.country || '🇵🇹').slice(0, 16),
    avatar: (entry.avatar || '⚡').slice(0, 16),
    score: safeScore,
    averageReactionMs: safeAvg,
    bestReactionMs: safeBest,
    accuracy: safeAcc,
    levelId: entry.levelId ?? 'all',
    tier: entry.tier || 'C',
    date: (entry.date || new Date().toISOString().split('T')[0]).slice(0, 32),
    ...(typeof entry.isUser === 'boolean' ? { isUser: entry.isUser } : {}),
  });
}

export function subscribeToCloudLeaderboard(
  onUpdate: (entries: LeaderboardEntry[]) => void
): () => void {
  try {
    const collRef = collection(db, LEADERBOARD_COLLECTION);
    const q = query(collRef, limit(100));
    let hadCloudEntries = false;

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) {
          hadCloudEntries = true;
          const cloudEntries: LeaderboardEntry[] = [];
          snapshot.forEach((d) => {
            cloudEntries.push({ ...d.data(), id: d.id } as LeaderboardEntry);
          });
          cloudEntries.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return a.averageReactionMs - b.averageReactionMs;
          });
          onUpdate(cloudEntries);
        } else if (hadCloudEntries) {
          onUpdate([]);
        }
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, LEADERBOARD_COLLECTION);
      }
    );
    return unsubscribe;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, LEADERBOARD_COLLECTION);
    return () => {};
  }
}

export async function submitLeaderboardCloud(
  entry: LeaderboardEntry
): Promise<{ synced: boolean; error?: string }> {
  const sanitized = sanitizeLeaderboardForFirestore(entry);
  try {
    const docRef = doc(db, LEADERBOARD_COLLECTION, sanitized.id);
    await setDoc(docRef, sanitized);
    return { synced: true };
  } catch (err) {
    const msg = logFirestoreError(err, OperationType.WRITE, `${LEADERBOARD_COLLECTION}/${sanitized.id}`);
    return { synced: false, error: msg };
  }
}

export async function deleteLeaderboardEntryCloud(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, LEADERBOARD_COLLECTION, id));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `${LEADERBOARD_COLLECTION}/${id}`);
  }
}

export async function clearAllLeaderboardCloud(): Promise<void> {
  try {
    const collRef = collection(db, LEADERBOARD_COLLECTION);
    const snap = await getDocs(collRef);
    const promises = snap.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(promises);
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, LEADERBOARD_COLLECTION);
  }
}

// -------------------------------------------------------------
// STAFF USERS & ROLES SYNC (Administrators & Standard Collaborators)
// -------------------------------------------------------------

function sanitizeStaffUserForFirestore(user: StaffUser): StaffUser {
  const sanitized: StaffUser = {
    id: sanitizeDocId(user.id, 'staff'),
    name: (user.name || '').trim().slice(0, 80) || 'Colaborador',
    username: (user.username || '').trim().toLowerCase().slice(0, 120),
    role: user.role === 'admin' ? 'admin' : 'collaborator',
    passwordHash: (user.passwordHash || '').slice(0, 200),
    active: user.active !== false,
    createdAt: (user.createdAt || new Date().toISOString()).slice(0, 64),
  };

  if (user.createdBy && user.createdBy.trim()) {
    sanitized.createdBy = user.createdBy.trim().slice(0, 80);
  }
  if (user.lastLoginAt && user.lastLoginAt.trim()) {
    sanitized.lastLoginAt = user.lastLoginAt.trim().slice(0, 64);
  }

  return stripUndefinedDeep(sanitized);
}

export function getLocalStaffUsers(): StaffUser[] {
  try {
    const raw = localStorage.getItem(LOCAL_STAFF_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalStaffUsers(users: StaffUser[]): void {
  try {
    localStorage.setItem(LOCAL_STAFF_USERS_KEY, JSON.stringify(users));
  } catch {}
}

export function subscribeToCloudStaffUsers(
  onUpdate: (users: StaffUser[]) => void
): () => void {
  try {
    const collRef = collection(db, STAFF_USERS_COLLECTION);
    const q = query(collRef, limit(200));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: StaffUser[] = [];
        snapshot.forEach((d) => items.push({ ...(d.data() as StaffUser), id: d.id }));
        items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        saveLocalStaffUsers(items);
        onUpdate(items);
      },
      (error) => {
        logFirestoreError(error, OperationType.LIST, STAFF_USERS_COLLECTION);
      }
    );
    return unsubscribe;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, STAFF_USERS_COLLECTION);
    return () => {};
  }
}

export async function saveStaffUser(user: StaffUser): Promise<{ synced: boolean; error?: string }> {
  const sanitized = sanitizeStaffUserForFirestore(user);

  const localList = getLocalStaffUsers();
  const existingIdx = localList.findIndex((u) => u.id === sanitized.id);
  const updatedLocal = existingIdx >= 0
    ? localList.map((u, i) => (i === existingIdx ? sanitized : u))
    : [sanitized, ...localList];
  saveLocalStaffUsers(updatedLocal);

  const path = `${STAFF_USERS_COLLECTION}/${sanitized.id}`;
  try {
    const docRef = doc(db, STAFF_USERS_COLLECTION, sanitized.id);
    await setDoc(docRef, sanitized);
    return { synced: true };
  } catch (err) {
    const msg = logFirestoreError(err, OperationType.WRITE, path);
    return { synced: false, error: msg };
  }
}

export async function deleteStaffUserCloud(id: string): Promise<void> {
  const localList = getLocalStaffUsers().filter((u) => u.id !== id);
  saveLocalStaffUsers(localList);
  try {
    await deleteDoc(doc(db, STAFF_USERS_COLLECTION, id));
  } catch (err) {
    logFirestoreError(err, OperationType.DELETE, `${STAFF_USERS_COLLECTION}/${id}`);
  }
}

export async function updateStaffUserLastLogin(user: StaffUser): Promise<void> {
  const updated: StaffUser = {
    ...user,
    lastLoginAt: new Date().toISOString(),
  };
  await saveStaffUser(updated);
}

