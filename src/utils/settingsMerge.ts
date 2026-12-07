import { AppAdminSettings, LevelConfig } from '../types/game';

export type SettingsPatch = {
  [key: string]: unknown;
};

const NESTED_FLAT_OBJECT_KEYS = new Set([
  'customTargetImage',
  'endGameImage',
  'uiCustomization',
  'mobileConfig',
  'branding',
  'logo',
  'pdfReportConfig',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function stableDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!stableDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!stableDeepEqual(a[k], b[k])) return false;
    }
    return true;
  }

  return false;
}

function diffFlatObject(
  baseObj: Record<string, unknown> | undefined,
  nextObj: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const b = baseObj || {};
  const n = nextObj || {};
  const patch: Record<string, unknown> = {};
  let hasDiff = false;

  const allKeys = new Set([...Object.keys(b), ...Object.keys(n)]);
  for (const key of allKeys) {
    const bv = b[key];
    const nv = n[key];
    if (nv === undefined && bv === undefined) continue;
    if (!stableDeepEqual(bv, nv)) {
      patch[key] = nv === undefined ? null : nv;
      hasDiff = true;
    }
  }

  return hasDiff ? patch : undefined;
}

/**
 * Computes a granular 3-way patch containing ONLY the fields/sections
 * that changed between `base` and `next`. Unchanged images, passwords,
 * and text configurations are intentionally omitted so concurrent tabs
 * cannot overwrite each other.
 */
export function computeAdminSettingsPatch(
  base: AppAdminSettings,
  next: AppAdminSettings
): SettingsPatch {
  const patch: SettingsPatch = {};

  const scalarKeys: (keyof AppAdminSettings)[] = [
    'passwordHash',
    'lockEntireAppWithPassword',
    'customImageMandatory',
    'singleStageOnly',
    'singleStageId',
    'tournamentMode',
    'adminUsername',
    'adminDisplayName',
  ];

  for (const key of scalarKeys) {
    if (!stableDeepEqual(base[key], next[key]) && next[key] !== undefined) {
      patch[key] = next[key];
    }
  }

  for (const key of NESTED_FLAT_OBJECT_KEYS) {
    const subPatch = diffFlatObject(
      base[key as keyof AppAdminSettings] as unknown as Record<string, unknown> | undefined,
      next[key as keyof AppAdminSettings] as unknown as Record<string, unknown> | undefined
    );
    if (subPatch) {
      patch[key] = subPatch;
    }
  }

  // sceneConfig (diff enabledPests cleanly too)
  {
    const bScene = (base.sceneConfig || {}) as unknown as Record<string, unknown>;
    const nScene = (next.sceneConfig || {}) as unknown as Record<string, unknown>;
    const scenePatch: Record<string, unknown> = {};
    let hasSceneDiff = false;

    for (const k of ['mode', 'roomTheme', 'customBackgroundUrl', 'showPestLabels']) {
      if (!stableDeepEqual(bScene[k], nScene[k]) && nScene[k] !== undefined) {
        scenePatch[k] = nScene[k];
        hasSceneDiff = true;
      }
    }

    const pestsPatch = diffFlatObject(
      bScene.enabledPests as Record<string, unknown> | undefined,
      nScene.enabledPests as Record<string, unknown> | undefined
    );
    if (pestsPatch) {
      scenePatch.enabledPests = pestsPatch;
      hasSceneDiff = true;
    }

    if (hasSceneDiff) {
      patch.sceneConfig = scenePatch;
    }
  }

  // registration (diff scalars + customFields array)
  {
    const regPatch = diffFlatObject(
      base.registration as unknown as Record<string, unknown>,
      next.registration as unknown as Record<string, unknown>
    );
    if (regPatch) {
      patch.registration = regPatch;
    }
  }

  // idleSlideshow (diff scalars + slides array)
  {
    const idlePatch = diffFlatObject(
      base.idleSlideshow as unknown as Record<string, unknown> | undefined,
      next.idleSlideshow as unknown as Record<string, unknown> | undefined
    );
    if (idlePatch) {
      patch.idleSlideshow = idlePatch;
    }
  }

  // customLevelConfigs (diff per levelId, using null sentinel when a level override is removed)
  {
    const bLevels = base.customLevelConfigs || {};
    const nLevels = next.customLevelConfigs || {};
    const allLevelIds = new Set([...Object.keys(bLevels), ...Object.keys(nLevels)]);
    const levelsPatch: Record<string, unknown> = {};
    let hasLevelsDiff = false;

    for (const lvlId of allLevelIds) {
      const bVal = (bLevels as Record<string, Partial<LevelConfig> | undefined>)[lvlId];
      const nVal = (nLevels as Record<string, Partial<LevelConfig> | undefined>)[lvlId];
      if (!stableDeepEqual(bVal, nVal)) {
        levelsPatch[lvlId] = nVal === undefined ? null : nVal;
        hasLevelsDiff = true;
      }
    }

    if (hasLevelsDiff) {
      patch.customLevelConfigs = levelsPatch;
    }
  }

  // mediaRevisions
  if (base.mediaRevisions || next.mediaRevisions) {
    const revPatch = diffFlatObject(base.mediaRevisions, next.mediaRevisions);
    if (revPatch) {
      patch.mediaRevisions = revPatch;
    }
  }

  return patch;
}

export function hasPatchChanges(patch: SettingsPatch): boolean {
  return Object.keys(patch).length > 0;
}

/**
 * Applies a granular `patch` onto a `target` AppAdminSettings object
 * without clobbering untouched fields on `target`.
 */
export function applyAdminSettingsPatch(
  target: AppAdminSettings,
  patch: SettingsPatch
): AppAdminSettings {
  if (!patch || Object.keys(patch).length === 0) return target;

  const out: Record<string, unknown> = { ...target };

  for (const [key, patchVal] of Object.entries(patch)) {
    if (patchVal === undefined) continue;

    if (key === 'sceneConfig' && isPlainObject(patchVal)) {
      const existingScene = (out.sceneConfig || {}) as Record<string, unknown>;
      const mergedScene: Record<string, unknown> = { ...existingScene, ...patchVal };
      if (isPlainObject(patchVal.enabledPests)) {
        mergedScene.enabledPests = {
          ...(isPlainObject(existingScene.enabledPests) ? existingScene.enabledPests : {}),
          ...patchVal.enabledPests,
        };
      }
      out.sceneConfig = mergedScene;
      continue;
    }

    if (key === 'customLevelConfigs' && isPlainObject(patchVal)) {
      const existingLevels = {
        ...((out.customLevelConfigs as Record<string, unknown>) || {}),
      };
      for (const [lvlId, lvlVal] of Object.entries(patchVal)) {
        if (lvlVal === null) {
          delete existingLevels[lvlId];
        } else if (isPlainObject(lvlVal)) {
          existingLevels[lvlId] = lvlVal;
        }
      }
      out.customLevelConfigs = existingLevels;
      continue;
    }

    if (
      (NESTED_FLAT_OBJECT_KEYS.has(key) ||
        key === 'registration' ||
        key === 'idleSlideshow' ||
        key === 'mediaRevisions') &&
      isPlainObject(patchVal)
    ) {
      const existingObj = isPlainObject(out[key]) ? (out[key] as Record<string, unknown>) : {};
      const mergedObj: Record<string, unknown> = { ...existingObj };
      for (const [subK, subV] of Object.entries(patchVal)) {
        if (subV === null && key === 'mediaRevisions') {
          delete mergedObj[subK];
        } else if (subV !== undefined) {
          mergedObj[subK] = subV;
        }
      }
      out[key] = mergedObj;
      continue;
    }

    if (patchVal !== null) {
      out[key] = patchVal;
    }
  }

  return out as unknown as AppAdminSettings;
}
