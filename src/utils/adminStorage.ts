import { AppAdminSettings, CustomTargetImageConfig } from '../types/game';

const ADMIN_STORAGE_KEY = 'neuroreflex_admin_settings_v1';
const DEFAULT_PASSWORD = 'admin123';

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
    slides: [],
  },
};

export function loadAdminSettings(): AppAdminSettings {
  try {
    const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return DEFAULT_ADMIN_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_ADMIN_SETTINGS,
      ...parsed,
      adminUsername: (parsed.adminUsername || DEFAULT_ADMIN_SETTINGS.adminUsername || 'admin').trim() || 'admin',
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
  } catch {
    return DEFAULT_ADMIN_SETTINGS;
  }
}

export function saveAdminSettings(settings: AppAdminSettings): void {
  try {
    localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(settings));
  } catch {}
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
