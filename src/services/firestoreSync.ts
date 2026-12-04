import { 
  doc, 
  getDoc, 
  setDoc, 
  deleteDoc, 
  collection, 
  getDocs, 
  onSnapshot, 
  query, 
  limit 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AppAdminSettings, PlayerRegistration, LeaderboardEntry, StaffUser } from '../types/game';
import { DEFAULT_ADMIN_SETTINGS, saveAdminSettings } from '../utils/adminStorage';

const SETTINGS_COLLECTION = 'settings';
const SETTINGS_DOC_ID = 'global_config';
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

function sanitizeRegistrationForFirestore(reg: PlayerRegistration): PlayerRegistration {
  const safeName = (reg.playerName || '').trim().slice(0, 80) || 'Participante';
  const cleanCustomFields: Record<string, string | number | boolean> = {};
  if (reg.customFields) {
    for (const [k, v] of Object.entries(reg.customFields)) {
      if (v !== undefined && v !== null) {
        if (typeof v === 'string') {
          cleanCustomFields[k.slice(0, 64)] = v.slice(0, 300);
        } else if (typeof v === 'number' || typeof v === 'boolean') {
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
    id: reg.id.slice(0, 64),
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

  return sanitized;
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
          const merged: AppAdminSettings = {
            ...DEFAULT_ADMIN_SETTINGS,
            ...cloudData,
            endGameImage: {
              ...DEFAULT_ADMIN_SETTINGS.endGameImage,
              ...(cloudData.endGameImage || {}),
              ctaText:
                !cloudData.endGameImage?.ctaText ||
                cloudData.endGameImage.ctaText === 'Começar Novamente' ||
                cloudData.endGameImage.ctaText === 'Jogar Novamente'
                  ? 'Voltar à Tela Inicial'
                  : cloudData.endGameImage.ctaText,
            },
            sceneConfig: {
              ...DEFAULT_ADMIN_SETTINGS.sceneConfig,
              ...(cloudData.sceneConfig || {}),
              enabledPests: {
                ...DEFAULT_ADMIN_SETTINGS.sceneConfig.enabledPests,
                ...(cloudData.sceneConfig?.enabledPests || {}),
              },
            },
            uiCustomization: {
              ...DEFAULT_ADMIN_SETTINGS.uiCustomization,
              ...(cloudData.uiCustomization || {}),
            },
            mobileConfig: {
              ...DEFAULT_ADMIN_SETTINGS.mobileConfig,
              ...(cloudData.mobileConfig || {}),
            },
            branding: {
              ...DEFAULT_ADMIN_SETTINGS.branding,
              ...(cloudData.branding || {}),
            },
            logo: {
              ...DEFAULT_ADMIN_SETTINGS.logo,
              ...(cloudData.logo || {}),
            },
            registration: {
              ...DEFAULT_ADMIN_SETTINGS.registration,
              ...(cloudData.registration || {}),
              customFields: Array.isArray(cloudData.registration?.customFields)
                ? cloudData.registration.customFields
                : DEFAULT_ADMIN_SETTINGS.registration.customFields,
            },
            pdfReportConfig: {
              ...DEFAULT_ADMIN_SETTINGS.pdfReportConfig!,
              ...(cloudData.pdfReportConfig || {}),
            },
            idleSlideshow: {
              ...DEFAULT_ADMIN_SETTINGS.idleSlideshow!,
              ...(cloudData.idleSlideshow || {}),
              slides: Array.isArray(cloudData.idleSlideshow?.slides)
                ? cloudData.idleSlideshow.slides
                : DEFAULT_ADMIN_SETTINGS.idleSlideshow!.slides,
            },
          };
          saveAdminSettings(merged);
          onUpdate(merged);
        } else {
          // Initialize cloud config with defaults
          saveAdminSettingsToCloud(DEFAULT_ADMIN_SETTINGS).catch(() => {});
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

export async function saveAdminSettingsToCloud(settings: AppAdminSettings): Promise<{ synced: boolean; error?: string }> {
  saveAdminSettings(settings);
  try {
    const docRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
    await setDoc(docRef, {
      ...settings,
      updatedAt: new Date().toISOString(),
    });
    return { synced: true };
  } catch (err) {
    const msg = logFirestoreError(err, OperationType.WRITE, `${SETTINGS_COLLECTION}/${SETTINGS_DOC_ID}`);
    return { synced: false, error: msg };
  }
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

export function subscribeToCloudLeaderboard(
  onUpdate: (entries: LeaderboardEntry[]) => void
): () => void {
  try {
    const collRef = collection(db, LEADERBOARD_COLLECTION);
    const q = query(collRef, limit(100));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!snapshot.empty) {
          const cloudEntries: LeaderboardEntry[] = [];
          snapshot.forEach((d) => {
            cloudEntries.push({ ...d.data(), id: d.id } as LeaderboardEntry);
          });
          cloudEntries.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return a.averageReactionMs - b.averageReactionMs;
          });
          onUpdate(cloudEntries);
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

export async function submitLeaderboardCloud(entry: LeaderboardEntry): Promise<void> {
  try {
    const docRef = doc(db, LEADERBOARD_COLLECTION, entry.id);
    await setDoc(docRef, entry);
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, `${LEADERBOARD_COLLECTION}/${entry.id}`);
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
    id: (user.id || `staff-${Date.now()}`).slice(0, 64),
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

  return sanitized;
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

