import { AppAdminSettings } from '../types/game';
import { getLocalMediaBlob, saveLocalMediaBlob } from './localMediaStorage';

export const ADMIN_STORAGE_KEY = 'neuroreflex_admin_settings_v1';
const ADMIN_BROADCAST_CHANNEL = 'agimus_admin_settings_sync_v1';
const LS_IDB_PREFIX = 'ls_idb://';
const DEFAULT_PASSWORD = 'admin123';

const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const DEFAULT_ADMIN_SETTINGS: AppAdminSettings = {
  passwordHash: DEFAULT_PASSWORD,
  lockEntireAppWithPassword: false,
  customImageMandatory: false,
  customTargetImage: {
    enabled: false,
    imageUrl: '',
    shapeFit: 'cover',
    customBorderColor: '#00d2ff',
  },
  endGameImage: {
    enabled: true,
    imageUrl: '',
    imageName: '',
    headline: 'Parabéns pelo Desafio!',
    subheadline: 'Obrigado por participar! Consulte a sua pontuação e tempo de reação abaixo.',
    ctaText: 'Voltar à Tela Inicial',
    showPerformanceHeader: true,
    showStageTitle: true,
    customStageTitle: '',
    showStars: true,
    showClassification: true,
    performanceLabel: 'DESEMPENHO:',
    classificationPrefix: 'Classificação',
    showPerformanceMessage: true,
    customPerformanceMessage: '',
    showPrizesSection: true,
    prizesSectionTitle: 'PRÊMIOS DESBLOQUEADOS POR DESEMPENHO!',
    customPrizeIcon: '',
    customPrizeTitle: '',
    customPrizeDescription: '',
    alwaysShowCustomPrize: false,
    showEquipRewardButton: true,
    showMetricsGrid: true,
    showAverageTimeCard: true,
    averageTimeLabel: 'Tempo Médio',
    showBestHitCard: true,
    bestHitLabel: 'Melhor Acerto',
    showBombsHitCard: true,
    bombsHitLabel: 'Bombas Acertadas',
    showScoreCard: true,
    scoreLabel: 'Pontuação',
    showPestBreakdown: true,
    pestBreakdownTitle: 'Pragas Eliminadas na Sala',
    showRankingButton: true,
    rankingButtonText: 'Ranking',
  },
  sceneConfig: {
    mode: 'living_room_pests',
    roomTheme: 'living_room_classic',
    customBackgroundUrl: '',
    enabledPests: {
      flea: true,
      tick: true,
      flea_egg: true,
      flea_larva: true,
    },
    showPestLabels: true,
  },
  uiCustomization: {
    appTitle: 'Kiosk Game Agimus - Arena de Reação Rápida',
    screenOrientation: 'vertical',
    watermarkEnabled: false,
    watermarkUseCompanyLogo: false,
    watermarkUrl: '',
    watermarkOpacity: 0.08,
    showNavbar: true,
    minimalNavbar: true,
    showNavbarTabs: false,
    showNavbarRegistrationButton: false,
    showNavbarStars: false,
    showNavbarSoundButton: false,
    showFramelessButton: false,
    showNavbarAdminBadge: false,
    showNavbarPlayerBadge: false,
    startHeadline: '',
    startSubtitle: '',
    startButtonText: 'Começar Jogo',
    startHelperText: 'Toque no botão para iniciar',
    playButtonColor: '',
    playButtonTextColor: '#020617',
    showStartStageMetadata: true,
    showStartPestLegend: true,
    showInstallFramelessInStart: false,
    showHudStageInfo: true,
    showHudMetrics: true,
    showHudSoundButton: false,
    showHudAdminControls: false,
    showBottomAdminBar: false,
  },
  mobileConfig: {
    enabled: true,
    targetSizeMultiplier: 1.25,
    extraReactionTimeMs: 150,
    arenaHeightMode: 'auto',
    compactHudOnMobile: true,
    hideCrosshairOnTouch: true,
    hapticFeedback: true,
    mobileTouchGestureAdmin: true,
    recommendedOrientation: 'any',
  },
  customLevelConfigs: {},
  singleStageOnly: false,
  singleStageId: 1,
  tournamentMode: false,
  adminUsername: 'admin',
  adminDisplayName: 'Administrador Agimus',
  branding: {
    primaryColor: '#00d2ff',
    secondaryColor: '#0284c7',
    backgroundColor: '#070c18',
    headerBgColor: '#060a14',
    headerStyle: 'glass',
    backgroundPattern: 'solid',
    backgroundImageUrl: '',
    themePreset: 'agimus_blue',
  },
  logo: {
    enabled: true,
    logoUrl: '',
    companyName: 'AGIMUS',
    subTitle: 'KIOSK GAME ARENA',
    logoSizePx: 64,
  },
  registration: {
    enabled: true,
    captureFrequency: 'every_game',
    showModalHeader: true,
    showHeaderLogo: true,
    showHeaderCompanyText: true,
    headerTitle: '',
    headerBadgeText: 'QUIOSQUE OFICIAL',
    headerSubtitle: 'Ficha de Inscrição do Participante',
    showTitleAndDescription: true,
    showName: true,
    requireName: true,
    nameLabel: 'Nome Completo / Apelido no Jogo',
    showEmail: true,
    requireEmail: true,
    showPhone: true,
    requirePhone: false,
    showCompany: true,
    requireCompany: false,
    showCargo: true,
    requireCargo: false,
    showConsent: true,
    defaultConsentChecked: true,
    title: 'Inscrição no Quiosque Agimus',
    description: 'Preencha seus dados para entrar no placar oficial do evento e disputar prêmios.',
    consentText: 'Autorizo o contato da Agimus para envio de resultados e novidades do evento.',
    submitButtonText: 'Iniciar Partida & Desafiar Reflexos!',
    submitButtonColor: '',
    submitButtonTextColor: '#020617',
    customFields: [],
  },
  pdfReportConfig: {
    showLogo: true,
    customTitle: '',
    customSubtitle: '',
    showGeneratedDate: true,
    customFooterText: '',
  },
  idleSlideshow: {
    enabled: true,
    idleTimeoutSec: 20,
    defaultSlideDurationSec: 6,
    muteVideo: true,
    showTouchPrompt: false,
    touchPromptText: '',
    fitMode: 'cover',
    showLogo: true,
    mobileFitContain: true,
    transitionEffect: 'fade',
    transitionDurationMs: 700,
    slides: [],
  },
};

export function mergeAdminSettingsWithDefaults(
  parsed: Partial<AppAdminSettings> | null | undefined
): AppAdminSettings {
  if (!parsed || typeof parsed !== 'object') {
    return DEFAULT_ADMIN_SETTINGS;
  }

  return {
    ...DEFAULT_ADMIN_SETTINGS,
    ...parsed,
    adminUsername:
      (parsed.adminUsername || DEFAULT_ADMIN_SETTINGS.adminUsername || 'admin').trim() || 'admin',
    passwordHash: parsed.passwordHash || DEFAULT_ADMIN_SETTINGS.passwordHash,
    endGameImage: {
      ...DEFAULT_ADMIN_SETTINGS.endGameImage,
      ...(parsed.endGameImage || {}),
      ctaText:
        !parsed.endGameImage?.ctaText ||
        parsed.endGameImage.ctaText === 'Começar Novamente' ||
        parsed.endGameImage.ctaText === 'Jogar Novamente'
          ? 'Voltar à Tela Inicial'
          : parsed.endGameImage.ctaText,
    },
    sceneConfig: {
      ...DEFAULT_ADMIN_SETTINGS.sceneConfig,
      ...(parsed.sceneConfig || {}),
      enabledPests: {
        ...DEFAULT_ADMIN_SETTINGS.sceneConfig.enabledPests,
        ...(parsed.sceneConfig?.enabledPests || {}),
      },
    },
    uiCustomization: {
      ...DEFAULT_ADMIN_SETTINGS.uiCustomization,
      ...(parsed.uiCustomization || {}),
    },
    mobileConfig: {
      ...DEFAULT_ADMIN_SETTINGS.mobileConfig,
      ...(parsed.mobileConfig || {}),
    },
    branding: {
      ...DEFAULT_ADMIN_SETTINGS.branding,
      ...(parsed.branding || {}),
    },
    logo: {
      ...DEFAULT_ADMIN_SETTINGS.logo,
      ...(parsed.logo || {}),
    },
    registration: {
      ...DEFAULT_ADMIN_SETTINGS.registration,
      ...(parsed.registration || {}),
      customFields: Array.isArray(parsed.registration?.customFields)
        ? parsed.registration.customFields
        : DEFAULT_ADMIN_SETTINGS.registration.customFields,
    },
    pdfReportConfig: {
      ...DEFAULT_ADMIN_SETTINGS.pdfReportConfig!,
      ...(parsed.pdfReportConfig || {}),
    },
    idleSlideshow: {
      ...DEFAULT_ADMIN_SETTINGS.idleSlideshow!,
      ...(parsed.idleSlideshow || {}),
      slides: Array.isArray(parsed.idleSlideshow?.slides)
        ? parsed.idleSlideshow.slides
        : DEFAULT_ADMIN_SETTINGS.idleSlideshow!.slides,
    },
  };
}

export function loadAdminSettings(): AppAdminSettings {
  try {
    const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return DEFAULT_ADMIN_SETTINGS;
    return mergeAdminSettingsWithDefaults(JSON.parse(raw));
  } catch {
    return DEFAULT_ADMIN_SETTINGS;
  }
}

function broadcastSettingsUpdate(settings: AppAdminSettings): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(ADMIN_BROADCAST_CHANNEL);
    ch.postMessage({ senderTabId: TAB_ID, settings });
    ch.close();
  } catch {}
}

async function persistOverflowSafeToLocalStorage(settings: AppAdminSettings): Promise<void> {
  try {
    const clone: AppAdminSettings = JSON.parse(JSON.stringify(settings));
    const offload = async (key: string, value: string | undefined): Promise<string | undefined> => {
      if (!value || !value.startsWith('data:') || value.length < 16_000) return value;
      const cacheKey = `ls_cache_${key}`;
      await saveLocalMediaBlob(cacheKey, new Blob([value], { type: 'text/plain' }));
      return `${LS_IDB_PREFIX}${cacheKey}`;
    };

    clone.logo.logoUrl = (await offload('logo', clone.logo.logoUrl)) || '';
    clone.customTargetImage.imageUrl =
      (await offload('target', clone.customTargetImage.imageUrl)) || '';
    clone.endGameImage.imageUrl =
      (await offload('endgame', clone.endGameImage.imageUrl)) || '';
    clone.branding.backgroundImageUrl =
      await offload('branding_bg', clone.branding.backgroundImageUrl);
    clone.sceneConfig.customBackgroundUrl =
      await offload('scene_bg', clone.sceneConfig.customBackgroundUrl);
    clone.uiCustomization.watermarkUrl =
      await offload('watermark', clone.uiCustomization.watermarkUrl);

    if (clone.idleSlideshow?.slides) {
      for (const slide of clone.idleSlideshow.slides) {
        if (slide.url && slide.url.startsWith('data:') && slide.url.length >= 16_000) {
          slide.url = (await offload(`slide_${slide.id}`, slide.url)) || slide.url;
        }
      }
    }

    localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(clone));
  } catch {}
}

export async function hydrateOverflowCachedMedia(
  settings: AppAdminSettings
): Promise<AppAdminSettings> {
  const json = JSON.stringify(settings);
  if (!json.includes(LS_IDB_PREFIX)) return settings;

  const clone: AppAdminSettings = JSON.parse(json);
  const restore = async (val: string | undefined): Promise<string | undefined> => {
    if (!val || !val.startsWith(LS_IDB_PREFIX)) return val;
    const cacheKey = val.slice(LS_IDB_PREFIX.length);
    const blob = await getLocalMediaBlob(cacheKey);
    if (!blob) return '';
    return await blob.text();
  };

  clone.logo.logoUrl = (await restore(clone.logo.logoUrl)) || '';
  clone.customTargetImage.imageUrl = (await restore(clone.customTargetImage.imageUrl)) || '';
  clone.endGameImage.imageUrl = (await restore(clone.endGameImage.imageUrl)) || '';
  clone.branding.backgroundImageUrl = await restore(clone.branding.backgroundImageUrl);
  clone.sceneConfig.customBackgroundUrl = await restore(clone.sceneConfig.customBackgroundUrl);
  clone.uiCustomization.watermarkUrl = await restore(clone.uiCustomization.watermarkUrl);

  if (clone.idleSlideshow?.slides) {
    for (const slide of clone.idleSlideshow.slides) {
      if (slide.url?.startsWith(LS_IDB_PREFIX)) {
        slide.url = (await restore(slide.url)) || '';
      }
    }
  }

  return clone;
}

export function saveAdminSettings(
  settings: AppAdminSettings,
  options?: { broadcast?: boolean }
): void {
  try {
    localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Fallback to IndexedDB-offloaded lightweight storage so passwords/texts/settings NEVER drop on QuotaExceededError
    persistOverflowSafeToLocalStorage(settings).catch(() => {});
  }
  if (options?.broadcast !== false) {
    broadcastSettingsUpdate(settings);
  }
}

export function subscribeToLocalAdminSettingsUpdates(
  onUpdate: (settings: AppAdminSettings) => void
): () => void {
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(ADMIN_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as { senderTabId?: string; settings?: AppAdminSettings } | undefined;
        if (!data || data.senderTabId === TAB_ID || !data.settings) return;
        const normalized = mergeAdminSettingsWithDefaults(data.settings);
        onUpdate(normalized);
      };
    } catch {
      channel = null;
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== ADMIN_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = mergeAdminSettingsWithDefaults(JSON.parse(e.newValue));
      hydrateOverflowCachedMedia(parsed)
        .then((hydrated) => onUpdate(hydrated))
        .catch(() => onUpdate(parsed));
    } catch {}
  };

  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {}
    }
  };
}

export function verifyAdminPassword(password: string): boolean {
  const current = loadAdminSettings();
  const target = current.passwordHash || DEFAULT_PASSWORD;
  return password === target;
}

export function updateAdminPassword(newPassword: string): void {
  const current = loadAdminSettings();
  current.passwordHash = newPassword;
  saveAdminSettings(current);
}

export function resetAdminToDefaults(): AppAdminSettings {
  saveAdminSettings(DEFAULT_ADMIN_SETTINGS);
  return DEFAULT_ADMIN_SETTINGS;
}
