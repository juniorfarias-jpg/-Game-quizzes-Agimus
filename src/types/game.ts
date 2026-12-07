export type DifficultyTier = 'S+' | 'S' | 'A' | 'B' | 'C' | 'F';

export type FigureShapeType = 
  | 'circle' 
  | 'star' 
  | 'diamond' 
  | 'hexagon' 
  | 'triangle' 
  | 'crystal' 
  | 'alien' 
  | 'trap' 
  | 'golden';

export type FigureTheme = 'neon' | 'crystals' | 'arcade' | 'plasma' | 'custom_image';

export type PestKind = 'flea' | 'tick' | 'flea_egg' | 'flea_larva';

export type ArenaSceneMode = 'living_room_pests' | 'classic';

export type RoomThemeId = 'living_room_classic' | 'cozy_bedroom' | 'sunlit_lounge';

export interface ArenaSceneConfig {
  mode: ArenaSceneMode;
  roomTheme?: RoomThemeId;
  customBackgroundUrl?: string;
  enabledPests: {
    flea: boolean;
    tick: boolean;
    flea_egg: boolean;
    flea_larva: boolean;
  };
  showPestLabels: boolean;
}

export type CrosshairType = 'reticle' | 'cyan_ring' | 'ninja_shuriken' | 'quantum_vortex' | 'golden_cross' | 'cyber_eye';

export interface CustomTargetImageConfig {
  enabled: boolean;
  imageUrl: string;
  imageName?: string;
  shapeFit: 'cover' | 'contain';
  customBorderColor: string;
}

export interface DevControlOverrides {
  customImage: CustomTargetImageConfig;
  targetDurationOverrideMs: number | null; // null = use level default
  targetSizeOverridePx: number | null; // null = use level default
  trapChanceOverride: number | null; // null = use level default
  movingTargetsOverride: boolean | null; // null = use level default
  slowMotionFactor: number; // 1 = normal, 2 = 2x slower
  showHitboxes: boolean;
  unlimitedTime: boolean;
}

export type HeaderVisualStyle = 'glass' | 'solid' | 'neon_gradient';
export type AppBackgroundPattern = 'grid' | 'dots' | 'aurora' | 'solid' | 'image';

export interface BrandingColorsConfig {
  primaryColor: string; // e.g. '#00d2ff' or '#0284c7'
  secondaryColor: string; // e.g. '#6366f1'
  backgroundColor: string; // e.g. '#090d16'
  headerBgColor?: string; // e.g. '#060a14'
  headerStyle?: HeaderVisualStyle;
  backgroundPattern?: AppBackgroundPattern;
  backgroundImageUrl?: string;
  themePreset: 'agimus_blue' | 'cyberpunk' | 'emerald_tech' | 'sunset' | 'crimson' | 'custom';
}

export interface CompanyLogoConfig {
  enabled: boolean;
  logoUrl: string;
  companyName: string;
  subTitle?: string;
  logoSizePx?: number;
}

export type CustomFieldType = 'text' | 'number' | 'email' | 'tel' | 'select' | 'checkbox' | 'date';

export interface CustomRegistrationField {
  id: string;
  label: string;
  type: CustomFieldType;
  placeholder?: string;
  options?: string[]; // options for 'select' type
  enabled: boolean;
  required: boolean;
}

export interface RegistrationFormConfig {
  enabled: boolean; // require registration before playing
  captureFrequency?: 'once_per_session' | 'every_game';
  showModalHeader?: boolean;
  showHeaderLogo?: boolean;
  showHeaderCompanyText?: boolean;
  headerTitle?: string;
  headerBadgeText?: string;
  headerSubtitle?: string;
  showTitleAndDescription?: boolean;
  showName?: boolean;
  requireName: boolean;
  nameLabel?: string;
  showEmail: boolean;
  requireEmail: boolean;
  showPhone: boolean;
  requirePhone: boolean;
  showCompany: boolean;
  requireCompany: boolean;
  showCargo: boolean;
  requireCargo: boolean;
  showConsent: boolean;
  defaultConsentChecked?: boolean;
  title: string;
  description: string;
  consentText: string;
  submitButtonText?: string;
  submitButtonColor?: string;
  submitButtonTextColor?: string;
  customFields?: CustomRegistrationField[];
}

export interface PlayerRegistration {
  id: string;
  playerName: string;
  email: string;
  phone: string;
  company: string;
  cargo: string;
  consentGiven: boolean;
  createdAt: string;
  gamesPlayed: number;
  bestScore: number;
  bestReactionMs: number;
  lastPlayedAt?: string;
  lastStageId?: number;
  lastScore?: number;
  lastAccuracy?: number;
  customFields?: Record<string, string | number | boolean>;
  customFieldLabels?: Record<string, string>;
}

export interface EndGameImageConfig {
  enabled: boolean;
  imageUrl: string;
  imageName?: string;
  headline?: string; // e.g. 'Parabéns pelo Desafio!'
  subheadline?: string; // e.g. 'Obrigado por participar! Veja a sua pontuação e tempo de reação.'
  ctaText?: string; // e.g. 'Voltar à Tela Inicial'
  // Orange section: Stage Header, Stars, Classification & Performance Message
  showPerformanceHeader?: boolean;
  showStageTitle?: boolean;
  customStageTitle?: string;
  showStars?: boolean;
  showClassification?: boolean;
  performanceLabel?: string;
  classificationPrefix?: string;
  showPerformanceMessage?: boolean;
  customPerformanceMessage?: string;
  // Blue section: Unlocked Prizes Box
  showPrizesSection?: boolean;
  prizesSectionTitle?: string;
  customPrizeIcon?: string;
  customPrizeTitle?: string;
  customPrizeDescription?: string;
  alwaysShowCustomPrize?: boolean;
  showEquipRewardButton?: boolean;
  // Green section: Performance Metrics Grid, Pest Breakdown & Footer Ranking Button
  showMetricsGrid?: boolean;
  showAverageTimeCard?: boolean;
  averageTimeLabel?: string;
  showBestHitCard?: boolean;
  bestHitLabel?: string;
  showBombsHitCard?: boolean;
  bombsHitLabel?: string;
  showScoreCard?: boolean;
  scoreLabel?: string;
  showPestBreakdown?: boolean;
  pestBreakdownTitle?: string;
  showRankingButton?: boolean;
  rankingButtonText?: string;
}

export type AppScreenOrientationMode = 'vertical' | 'horizontal';

export interface AppCustomizationConfig {
  appTitle: string;
  screenOrientation?: AppScreenOrientationMode;
  watermarkEnabled: boolean;
  watermarkUseCompanyLogo: boolean;
  watermarkUrl?: string;
  watermarkOpacity: number; // 0.02 to 0.35
  showNavbar: boolean;
  minimalNavbar: boolean;
  showNavbarTabs?: boolean;
  showNavbarRegistrationButton?: boolean;
  showNavbarStars?: boolean;
  showNavbarSoundButton?: boolean;
  showFramelessButton: boolean;
  showNavbarAdminBadge?: boolean;
  showNavbarPlayerBadge?: boolean;
  startHeadline: string;
  startSubtitle: string;
  startButtonText: string;
  startHelperText: string;
  playButtonColor?: string;
  playButtonTextColor?: string;
  showStartStageMetadata: boolean;
  showStartPestLegend: boolean;
  showInstallFramelessInStart: boolean;
  showHudStageInfo: boolean;
  showHudMetrics: boolean;
  showHudSoundButton: boolean;
  showHudAdminControls?: boolean;
  showBottomAdminBar?: boolean;
}

export interface MobileOptimizationConfig {
  enabled: boolean;
  targetSizeMultiplier: number; // 1.0 to 1.6
  extraReactionTimeMs: number; // 0 to 500
  arenaHeightMode: 'auto' | 'compact' | 'tall';
  compactHudOnMobile: boolean;
  hideCrosshairOnTouch: boolean;
  hapticFeedback: boolean;
  mobileTouchGestureAdmin: boolean;
  recommendedOrientation: 'any' | 'portrait' | 'landscape';
}

export type StaffRole = 'admin' | 'collaborator';

export interface StaffUser {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  passwordHash: string;
  active: boolean;
  createdAt: string;
  createdBy?: string;
  lastLoginAt?: string;
}

export interface AuthenticatedStaffSession {
  userId: string;
  name: string;
  username: string;
  role: StaffRole;
  isMaster?: boolean;
}

export interface PdfReportConfig {
  showLogo: boolean;
  customTitle: string;
  customSubtitle: string;
  showGeneratedDate: boolean;
  customFooterText: string;
}

export type IdleSlideMediaType = 'image' | 'video';

export type IdleSlideTransitionType =
  | 'fade'
  | 'slide_left'
  | 'slide_up'
  | 'zoom_in'
  | 'zoom_out'
  | 'blur_dissolve'
  | 'flip_3d'
  | 'random'
  | 'none';

export interface IdleSlideItem {
  id: string;
  type: IdleSlideMediaType;
  url: string;
  localMediaId?: string;
  title?: string;
  subtitle?: string;
  durationSec?: number;
  active: boolean;
}

export interface IdleSlideshowConfig {
  enabled: boolean;
  idleTimeoutSec: number;
  defaultSlideDurationSec: number;
  muteVideo: boolean;
  showTouchPrompt: boolean;
  touchPromptText: string;
  fitMode: 'cover' | 'contain';
  showLogo?: boolean;
  mobileFitContain?: boolean;
  transitionEffect?: IdleSlideTransitionType;
  transitionDurationMs?: number;
  slides: IdleSlideItem[];
}

export interface AppAdminSettings {
  passwordHash: string; // Master administrator password
  lockEntireAppWithPassword: boolean; // Require password to access and play the game
  customImageMandatory: boolean; // Enforce custom image for all users
  customTargetImage: CustomTargetImageConfig;
  endGameImage: EndGameImageConfig;
  sceneConfig: ArenaSceneConfig;
  uiCustomization: AppCustomizationConfig;
  mobileConfig: MobileOptimizationConfig;
  customLevelConfigs: Record<number, Partial<LevelConfig>>;
  singleStageOnly?: boolean; // When true, game uses only a single configured stage
  singleStageId?: number; // Which stage template (1..6) is used in single-stage mode
  tournamentMode: boolean; // Strict tournament mode: disables dev cheats
  adminUsername?: string; // Master administrator required login name/username
  adminDisplayName: string;
  branding: BrandingColorsConfig;
  logo: CompanyLogoConfig;
  registration: RegistrationFormConfig;
  pdfReportConfig?: PdfReportConfig;
  idleSlideshow?: IdleSlideshowConfig;
  mediaRevisions?: Record<string, string>;
}

export interface TargetFigureData {
  id: string;
  x: number; // percentage 5% to 90%
  y: number; // percentage 10% to 85%
  size: number; // in pixels (e.g., 50px to 95px)
  shape: FigureShapeType;
  pestKind?: PestKind;
  color: string;
  spawnTime: number; // performance.now()
  durationMs: number; // time before it vanishes
  isTrap: boolean;
  isGolden: boolean;
  points: number;
  vx?: number; // drift speed x
  vy?: number; // drift speed y
  flicker?: boolean;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  description: string;
  targetCount: number;
  stageDurationSec?: number; // 0 or undefined = target-count mode; > 0 = timed stage duration in seconds
  baseDurationMs: number; // how long each figure stays
  spawnDelayMinMs: number;
  spawnDelayMaxMs: number;
  targetSize: number; // base diameter
  movingTargets: boolean;
  trapChance: number; // 0 to 0.35
  goldenChance: number; // 0 to 0.15
  multiTargetMax: number; // 1 to 2
  unlockRequirements?: {
    prevLevelId: number;
    minStars: number;
  };
  prizes: {
    sPlus: PrizeReward;
    gold: PrizeReward;
    bronze: PrizeReward;
  };
}

export interface PrizeReward {
  id: string;
  title: string;
  type: 'trophy' | 'crosshair' | 'theme' | 'badge';
  icon: string;
  description: string;
  value?: string;
}

export interface LevelProgress {
  levelId: number;
  completed: boolean;
  stars: number; // 0-3
  bestReactionMs: number;
  averageReactionMs: number;
  bestScore: number;
  accuracy: number;
  tier: DifficultyTier;
  completedAt?: string;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  country: string; // ISO 2 letters or flag
  avatar: string;
  score: number;
  averageReactionMs: number;
  bestReactionMs: number;
  accuracy: number;
  levelId: number | 'all';
  tier: DifficultyTier;
  date: string;
  isUser?: boolean;
}

export interface PlayerStats {
  playerName: string;
  country: string;
  avatar: string;
  equippedCrosshair: CrosshairType;
  equippedTheme: FigureTheme;
  unlockedCrosshairs: CrosshairType[];
  unlockedThemes: FigureTheme[];
  unlockedTrophies: string[];
  totalGamesPlayed: number;
  totalHits: number;
  totalMisses: number;
  bestReactionEverMs: number;
  levelProgress: Record<number, LevelProgress>;
}

export interface HitRecord {
  reactionTimeMs: number;
  points: number;
  combo: number;
  isGolden: boolean;
  isTrap: boolean;
  pestKind?: PestKind;
  ratingText: string;
  x: number;
  y: number;
}
