// Local IndexedDB storage for large media files (e.g. uploaded kiosk slideshow videos)
// plus image compression so image data URLs remain lightweight for Firestore sync.

const DB_NAME = 'agimus_kiosk_media_v1';
const STORE_NAME = 'media_blobs';
const DB_VERSION = 1;

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB não suportado neste navegador.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Erro ao abrir banco de mídia local.'));
  });
}

export async function saveLocalMediaBlob(id: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(blob, id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Erro ao salvar mídia local.'));
    };
  });
}

export async function getLocalMediaBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Blob) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function deleteLocalMediaBlob(id: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {}
}

export interface CompressImageOptions {
  maxDimension?: number;
  quality?: number;
  targetBytes?: number;
  preserveAlpha?: boolean;
}

export async function compressDataUrlToTarget(
  rawDataUrl: string,
  options: CompressImageOptions = {}
): Promise<string> {
  if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) {
    return rawDataUrl;
  }

  const maxDimension = options.maxDimension ?? 960;
  const initialQuality = options.quality ?? 0.76;
  const targetBytes = options.targetBytes ?? 65_000;
  const preserveAlpha =
    options.preserveAlpha ??
    (rawDataUrl.startsWith('data:image/png') || rawDataUrl.startsWith('data:image/webp'));

  // SVG vector graphics stay crisp and small as-is unless huge
  if (rawDataUrl.startsWith('data:image/svg+xml')) {
    return rawDataUrl;
  }

  // Already compact enough
  if (rawDataUrl.length <= Math.min(20_000, targetBytes)) {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const naturalW = img.naturalWidth || 960;
      const naturalH = img.naturalHeight || 540;
      const longestSide = Math.max(naturalW, naturalH);

      let bestResult = rawDataUrl;
      const dimensionSteps = [1, 0.78, 0.6, 0.45, 0.32];
      const qualitySteps = [initialQuality, 0.64, 0.52, 0.4, 0.3];

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }

      for (const dimFactor of dimensionSteps) {
        const capDim = Math.max(240, Math.round(maxDimension * dimFactor));
        const scale = Math.min(1, capDim / longestSide);
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));

        canvas.width = targetW;
        canvas.height = targetH;
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        for (const q of qualitySteps) {
          // Prefer WebP (supports transparency + superior compression)
          let candidate = canvas.toDataURL('image/webp', q);
          // Fallback if browser ignores WebP and outputs bulky uncompressed PNG
          if (!candidate.startsWith('data:image/webp')) {
            candidate = preserveAlpha
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', q);
          }

          if (candidate.length < bestResult.length) {
            bestResult = candidate;
          }

          if (bestResult.length <= targetBytes) {
            resolve(bestResult);
            return;
          }
        }
      }

      resolve(bestResult);
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.76,
  targetBytes = 65_000
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/svg+xml' || (file.type === 'image/gif' && rawDataUrl.length < 90_000)) {
    return rawDataUrl;
  }

  const preserveAlpha =
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === 'image/gif';

  return compressDataUrlToTarget(rawDataUrl, {
    maxDimension,
    quality,
    targetBytes,
    preserveAlpha,
  });
}

export function estimateDataUrlKb(dataUrl: string): number {
  if (!dataUrl) return 0;
  return Math.max(1, Math.round(dataUrl.length / 1024));
}

export async function optimizeAdminSettingsForCloud<
  T extends {
    logo?: { logoUrl?: string };
    customTargetImage?: { imageUrl?: string };
    endGameImage?: { imageUrl?: string };
    branding?: { backgroundImageUrl?: string };
    sceneConfig?: { customBackgroundUrl?: string };
    uiCustomization?: { watermarkUrl?: string };
    idleSlideshow?: { slides?: Array<{ url: string; type: string }> };
  }
>(settings: T, maxTotalBytes = 880_000): Promise<T> {
  const clone: T = JSON.parse(JSON.stringify(settings));

  const getSize = (obj: unknown) => {
    const json = JSON.stringify(obj);
    return typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(json).length
      : json.length * 2;
  };

  type ImageSlot = {
    get: () => string | undefined;
    set: (val: string) => void;
    maxDim: number;
    budget: number;
  };

  const slots: ImageSlot[] = [];

  if (clone.logo?.logoUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.logo?.logoUrl,
      set: (v) => {
        if (clone.logo) clone.logo.logoUrl = v;
      },
      maxDim: 520,
      budget: 55_000,
    });
  }
  if (clone.customTargetImage?.imageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.customTargetImage?.imageUrl,
      set: (v) => {
        if (clone.customTargetImage) clone.customTargetImage.imageUrl = v;
      },
      maxDim: 360,
      budget: 40_000,
    });
  }
  if (clone.endGameImage?.imageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.endGameImage?.imageUrl,
      set: (v) => {
        if (clone.endGameImage) clone.endGameImage.imageUrl = v;
      },
      maxDim: 840,
      budget: 75_000,
    });
  }
  if (clone.branding?.backgroundImageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.branding?.backgroundImageUrl,
      set: (v) => {
        if (clone.branding) clone.branding.backgroundImageUrl = v;
      },
      maxDim: 1080,
      budget: 85_000,
    });
  }
  if (clone.sceneConfig?.customBackgroundUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.sceneConfig?.customBackgroundUrl,
      set: (v) => {
        if (clone.sceneConfig) clone.sceneConfig.customBackgroundUrl = v;
      },
      maxDim: 1080,
      budget: 85_000,
    });
  }
  if (clone.uiCustomization?.watermarkUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.uiCustomization?.watermarkUrl,
      set: (v) => {
        if (clone.uiCustomization) clone.uiCustomization.watermarkUrl = v;
      },
      maxDim: 720,
      budget: 60_000,
    });
  }
  (clone.idleSlideshow?.slides || []).forEach((slide) => {
    if (slide.type === 'image' && slide.url?.startsWith('data:image/')) {
      slots.push({
        get: () => slide.url,
        set: (v) => {
          slide.url = v;
        },
        maxDim: 920,
        budget: 65_000,
      });
    }
  });

  if (slots.length === 0) return clone;

  // Pass 1: Ensure every embedded DataURL image respects its individual soft budget
  for (const slot of slots) {
    const current = slot.get();
    if (current && current.length > slot.budget) {
      const compressed = await compressDataUrlToTarget(current, {
        maxDimension: slot.maxDim,
        targetBytes: slot.budget,
      });
      slot.set(compressed);
    }
  }

  // Pass 2: If total settings payload still exceeds Firestore safety threshold, proportionally tighten budgets
  let currentBytes = getSize(clone);
  if (currentBytes > maxTotalBytes) {
    const totalImageBytes = slots.reduce((sum, s) => sum + (s.get()?.length || 0), 0);
    const nonImageBytes = Math.max(0, currentBytes - totalImageBytes);
    const availableForImages = Math.max(120_000, maxTotalBytes - nonImageBytes - 30_000);
    const perSlotBudget = Math.max(18_000, Math.floor(availableForImages / slots.length));

    for (const slot of slots) {
      const current = slot.get();
      if (current && current.length > perSlotBudget) {
        const tightened = await compressDataUrlToTarget(current, {
          maxDimension: Math.min(slot.maxDim, 680),
          quality: 0.65,
          targetBytes: perSlotBudget,
        });
        slot.set(tightened);
      }
    }
  }

  return clone;
}
