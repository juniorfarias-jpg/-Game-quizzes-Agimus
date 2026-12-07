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
  minDimension?: number;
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

  const maxDimension = options.maxDimension ?? 1280;
  const minDimension = options.minDimension ?? 480;
  const initialQuality = options.quality ?? 0.84;
  const targetBytes = options.targetBytes ?? 140_000;
  const preserveAlpha =
    options.preserveAlpha ??
    (rawDataUrl.startsWith('data:image/png') || rawDataUrl.startsWith('data:image/webp'));

  // SVG vector graphics stay crisp and small as-is unless huge
  if (rawDataUrl.startsWith('data:image/svg+xml')) {
    return rawDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const naturalW = img.naturalWidth || maxDimension;
      const naturalH = img.naturalHeight || maxDimension;
      const longestSide = Math.max(naturalW, naturalH);

      // Keep crisp original intact if it already fits within target size and max dimension
      if (longestSide <= maxDimension && rawDataUrl.length <= targetBytes) {
        resolve(rawDataUrl);
        return;
      }

      let bestResult = rawDataUrl;
      const dimensionSteps = [1, 0.85, 0.72, 0.58, 0.45];
      const qualitySteps = Array.from(
        new Set([initialQuality, 0.82, 0.74, 0.65, 0.55].map((q) => Math.min(initialQuality, q)))
      ).sort((a, b) => b - a);

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }

      for (const dimFactor of dimensionSteps) {
        const rawCap = Math.round(maxDimension * dimFactor);
        const capDim = Math.max(Math.min(minDimension, maxDimension), rawCap);
        const scale = Math.min(1, capDim / longestSide);
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));

        canvas.width = targetW;
        canvas.height = targetH;
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        for (const q of qualitySteps) {
          // Prefer WebP (supports full RGBA alpha transparency + superior crispness/size ratio)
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
  maxDimension = 1280,
  quality = 0.84,
  targetBytes = 140_000
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
    reader.readAsDataURL(file);
  });

  if (
    file.type === 'image/svg+xml' ||
    (file.type === 'image/gif' && rawDataUrl.length < 180_000)
  ) {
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
>(settings: T, maxTotalBytes = 940_000): Promise<T> {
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
    minDim: number;
    budget: number;
  };

  const slots: ImageSlot[] = [];

  if (clone.logo?.logoUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.logo?.logoUrl,
      set: (v) => {
        if (clone.logo) clone.logo.logoUrl = v;
      },
      maxDim: 960,
      minDim: 480,
      budget: 120_000,
    });
  }
  if (clone.customTargetImage?.imageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.customTargetImage?.imageUrl,
      set: (v) => {
        if (clone.customTargetImage) clone.customTargetImage.imageUrl = v;
      },
      maxDim: 480,
      minDim: 240,
      budget: 60_000,
    });
  }
  if (clone.endGameImage?.imageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.endGameImage?.imageUrl,
      set: (v) => {
        if (clone.endGameImage) clone.endGameImage.imageUrl = v;
      },
      maxDim: 1280,
      minDim: 640,
      budget: 120_000,
    });
  }
  if (clone.branding?.backgroundImageUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.branding?.backgroundImageUrl,
      set: (v) => {
        if (clone.branding) clone.branding.backgroundImageUrl = v;
      },
      maxDim: 1600,
      minDim: 960,
      budget: 180_000,
    });
  }
  if (clone.sceneConfig?.customBackgroundUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.sceneConfig?.customBackgroundUrl,
      set: (v) => {
        if (clone.sceneConfig) clone.sceneConfig.customBackgroundUrl = v;
      },
      maxDim: 1600,
      minDim: 960,
      budget: 180_000,
    });
  }
  if (clone.uiCustomization?.watermarkUrl?.startsWith('data:image/')) {
    slots.push({
      get: () => clone.uiCustomization?.watermarkUrl,
      set: (v) => {
        if (clone.uiCustomization) clone.uiCustomization.watermarkUrl = v;
      },
      maxDim: 960,
      minDim: 480,
      budget: 80_000,
    });
  }

  const imageSlides = (clone.idleSlideshow?.slides || []).filter(
    (s) => s.type === 'image' && s.url?.startsWith('data:image/')
  );
  const perSlideBudget =
    imageSlides.length <= 1
      ? 360_000
      : imageSlides.length === 2
      ? 280_000
      : Math.max(120_000, Math.floor(620_000 / imageSlides.length));

  (clone.idleSlideshow?.slides || []).forEach((slide) => {
    if (slide.type === 'image' && slide.url?.startsWith('data:image/')) {
      slots.push({
        get: () => slide.url,
        set: (v) => {
          slide.url = v;
        },
        maxDim: 1920,
        minDim: 1280,
        budget: perSlideBudget,
      });
    }
  });

  if (slots.length === 0) return clone;

  // Pass 1: Ensure every embedded DataURL image respects its individual high-res budget
  for (const slot of slots) {
    const current = slot.get();
    if (current && current.length > slot.budget) {
      const compressed = await compressDataUrlToTarget(current, {
        maxDimension: slot.maxDim,
        minDimension: slot.minDim,
        quality: 0.88,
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
    const availableForImages = Math.max(160_000, maxTotalBytes - nonImageBytes - 30_000);
    const perSlotBudget = Math.max(30_000, Math.floor(availableForImages / slots.length));

    for (const slot of slots) {
      const current = slot.get();
      if (current && current.length > perSlotBudget) {
        const tightened = await compressDataUrlToTarget(current, {
          maxDimension: Math.min(slot.maxDim, 1440),
          minDimension: Math.min(slot.minDim, 1080),
          quality: 0.72,
          targetBytes: perSlotBudget,
        });
        slot.set(tightened);
      }
    }
  }

  return clone;
}
