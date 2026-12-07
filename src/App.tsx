import React, { useState, useEffect, useCallback } from 'react';
import { 
  LevelConfig, 
  PlayerStats, 
  HitRecord, 
  LeaderboardEntry, 
  CrosshairType, 
  FigureTheme, 
  PrizeReward,
  CustomTargetImageConfig,
  DevControlOverrides,
  AppAdminSettings,
  PlayerRegistration,
  RegistrationFormConfig,
  PestKind,
  StaffUser,
  AuthenticatedStaffSession
} from './types/game';
import { LEVELS, calculateTier, calculateStars, getMergedLevels } from './utils/levels';
import { sound } from './utils/sound';
import { 
  loadPlayerStats, 
  savePlayerStats, 
  updateEquippedCrosshair, 
  updateEquippedTheme,
  DEFAULT_PLAYER_STATS
} from './utils/playerStorage';
import { 
  getStoredLeaderboard, 
  saveLeaderboardEntry, 
  deleteLeaderboardEntry, 
  clearAllLeaderboard, 
  restoreDefaultLeaderboard 
} from './utils/leaderboard';
import { 
  loadAdminSettings, 
  saveAdminSettings,
  hydrateOverflowCachedMedia,
  subscribeToLocalAdminSettingsUpdates
} from './utils/adminStorage';
import { 
  subscribeToCloudSettings, 
  saveAdminSettingsToCloud,
  saveAdminSettingsPatchToCloud,
  subscribeToCloudLeaderboard, 
  submitLeaderboardCloud, 
  deleteLeaderboardEntryCloud, 
  clearAllLeaderboardCloud, 
  subscribeToCloudRegistrations,
  saveRegistration, 
  updateRegistrationGameResult,
  deleteRegistration, 
  clearAllRegistrations,
  getLocalStaffUsers,
  subscribeToCloudStaffUsers,
  saveStaffUser,
  deleteStaffUserCloud,
  updateStaffUserLastLogin
} from './services/firestoreSync';
import { SettingsPatch } from './utils/settingsMerge';
import { Navbar } from './components/Navbar';
import { Arena } from './components/Arena';
import { LevelSelect } from './components/LevelSelect';
import { LeaderboardView } from './components/LeaderboardView';
import { PrizeGallery } from './components/PrizeGallery';
import { StageResultModal } from './components/StageResultModal';
import { ReflexCertificateModal } from './components/ReflexCertificateModal';
import { HiddenControlPanel } from './components/HiddenControlPanel';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { RegistrationModal } from './components/RegistrationModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { IdleSlideshowOverlay } from './components/IdleSlideshowOverlay';
import { Sliders, ShieldCheck, UserPlus, Monitor, Smartphone } from 'lucide-react';

const CUSTOM_IMAGE_STORAGE_KEY = 'neuroreflex_custom_image_v1';

const DEFAULT_CUSTOM_IMAGE: CustomTargetImageConfig = {
  enabled: false,
  imageUrl: '',
  shapeFit: 'cover',
  customBorderColor: '#00d2ff',
};

const DEFAULT_DEV_OVERRIDES: DevControlOverrides = {
  customImage: DEFAULT_CUSTOM_IMAGE,
  targetDurationOverrideMs: null,
  targetSizeOverridePx: null,
  trapChanceOverride: null,
  movingTargetsOverride: null,
  slowMotionFactor: 1,
  showHitboxes: false,
  unlimitedTime: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'arena' | 'levels' | 'leaderboard' | 'gallery'>('arena');
  const [currentLevelId, setCurrentLevelId] = useState<number>(1);
  const [playerStats, setPlayerStats] = useState<PlayerStats>(loadPlayerStats);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(getStoredLeaderboard);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [arenaKey, setArenaKey] = useState<number>(1);

  // Admin & Collaborator Role Sessions (syncs with Firestore Cloud)
  const [adminSettings, setAdminSettings] = useState<AppAdminSettings>(loadAdminSettings);
  const [confirmedCloudSettings, setConfirmedCloudSettings] = useState<AppAdminSettings>(loadAdminSettings);
  const [staffSession, setStaffSession] = useState<AuthenticatedStaffSession | null>(null);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>(getLocalStaffUsers);
  const isStaffLoggedIn = Boolean(staffSession);
  const isFullAdmin = staffSession?.role === 'admin';
  const [isKioskUnlocked, setIsKioskUnlocked] = useState<boolean>(false);
  const [showAdminLoginModal, setShowAdminLoginModal] = useState<boolean>(false);
  const [showAdminDashboardModal, setShowAdminDashboardModal] = useState<boolean>(false);

  // Registrations (Leads for Kiosk Mode)
  const [registrations, setRegistrations] = useState<PlayerRegistration[]>([]);
  const [activeRegistrationId, setActiveRegistrationId] = useState<string | null>(null);
  const [showRegistrationModal, setShowRegistrationModal] = useState<boolean>(false);
  const [hasRegisteredThisSession, setHasRegisteredThisSession] = useState<boolean>(false);
  const [pendingPlayAfterRegistration, setPendingPlayAfterRegistration] = useState<boolean>(false);
  const [autoStartSignal, setAutoStartSignal] = useState<number>(0);

  // Hidden Control Panel & Custom Image states
  const [isControlPanelOpen, setIsControlPanelOpen] = useState<boolean>(false);
  const [customImage, setCustomImage] = useState<CustomTargetImageConfig>(() => {
    try {
      const stored = localStorage.getItem(CUSTOM_IMAGE_STORAGE_KEY);
      return stored ? JSON.parse(stored) : DEFAULT_CUSTOM_IMAGE;
    } catch {
      return DEFAULT_CUSTOM_IMAGE;
    }
  });
  const [devOverrides, setDevOverrides] = useState<DevControlOverrides>(DEFAULT_DEV_OVERRIDES);

  // Idle Slideshow (Attract Mode when nobody is playing)
  const [isArenaBusy, setIsArenaBusy] = useState<boolean>(false);
  const [isSlideshowOpen, setIsSlideshowOpen] = useState<boolean>(false);

  // Modals
  const [showResultModal, setShowResultModal] = useState<boolean>(false);
  const [showCertificateModal, setShowCertificateModal] = useState<boolean>(false);
  const [lastStageStats, setLastStageStats] = useState<{
    levelId: number;
    score: number;
    averageMs: number;
    bestMs: number;
    accuracy: number;
    hits: number;
    misses: number;
    trapsHit: number;
    records: HitRecord[];
    pestBreakdown?: Record<PestKind, number>;
  } | null>(null);

  // 1. Subscribe to Cloud Settings + Cross-Tab Local Updates for Real-Time Sync
  useEffect(() => {
    let isMounted = true;
    let cloudSnapshotReceived = false;

    hydrateOverflowCachedMedia(loadAdminSettings())
      .then((hydrated) => {
        if (!isMounted || cloudSnapshotReceived) return;
        setAdminSettings(hydrated);
        setConfirmedCloudSettings(hydrated);
      })
      .catch(() => {});

    const unsubscribeCloud = subscribeToCloudSettings((cloudSettings) => {
      if (!isMounted) return;
      cloudSnapshotReceived = true;
      setAdminSettings(cloudSettings);
      setConfirmedCloudSettings(cloudSettings);
    });
    const unsubscribeLocal = subscribeToLocalAdminSettingsUpdates((localSettings) => {
      if (!isMounted) return;
      setAdminSettings(localSettings);
    });

    return () => {
      isMounted = false;
      unsubscribeCloud();
      unsubscribeLocal();
    };
  }, []);

  // 2. Subscribe to Cloud Leaderboard for Real-Time Multi-Device Ranking
  useEffect(() => {
    const unsubscribe = subscribeToCloudLeaderboard((cloudEntries) => {
      if (cloudEntries && cloudEntries.length > 0) {
        setLeaderboard(cloudEntries);
      }
    });
    return () => unsubscribe();
  }, []);

  // 3. Subscribe to Registrations from Firestore in Real-Time
  useEffect(() => {
    const unsubscribe = subscribeToCloudRegistrations((list) => {
      setRegistrations(list);
    });
    return () => unsubscribe();
  }, []);

  // 3b. Subscribe to Staff Users (Administrators & Standard Collaborators)
  useEffect(() => {
    const unsubscribe = subscribeToCloudStaffUsers((users) => {
      setStaffUsers(users);
    });
    return () => unsubscribe();
  }, []);

  // 4. Global Keyboard Listener for ALT + C Shortcut (always prompts Name + Password to enter)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'c' || e.key === 'C' || e.code === 'KeyC')) {
        e.preventDefault();
        if (showAdminDashboardModal) {
          setShowAdminDashboardModal(false);
          setStaffSession(null);
        } else {
          setStaffSession(null);
          setShowAdminLoginModal(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAdminDashboardModal]);

  // 4b. Kiosk Touch Safeguard: block native context menu on long-press / right-click, image dragging & text selection
  useEffect(() => {
    const blockContextMenu = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    };

    const blockDragStart = (e: Event) => {
      e.preventDefault();
    };

    const blockSelectStart = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };

    window.addEventListener('contextmenu', blockContextMenu, { capture: true });
    document.addEventListener('contextmenu', blockContextMenu, { capture: true });
    window.addEventListener('dragstart', blockDragStart, { capture: true });
    document.addEventListener('selectstart', blockSelectStart, { capture: true });
    window.addEventListener('gesturestart', blockDragStart, { capture: true });

    return () => {
      window.removeEventListener('contextmenu', blockContextMenu, { capture: true });
      document.removeEventListener('contextmenu', blockContextMenu, { capture: true });
      window.removeEventListener('dragstart', blockDragStart, { capture: true });
      document.removeEventListener('selectstart', blockSelectStart, { capture: true });
      window.removeEventListener('gesturestart', blockDragStart, { capture: true });
    };
  }, []);

  // 5. Sync document title with Admin Customization
  useEffect(() => {
    const title = adminSettings.uiCustomization?.appTitle?.trim();
    if (title) {
      document.title = title;
    }
  }, [adminSettings.uiCustomization?.appTitle]);

  // Sync document title with Admin Customization (line above kept clean)

  // Handle Admin / Collaborator Panel Open (always requires fresh Name + Password)
  const handleOpenAdmin = () => {
    if (showAdminDashboardModal && isStaffLoggedIn) {
      return;
    }
    setStaffSession(null);
    setShowAdminLoginModal(true);
  };

  const handleAdminLoginSuccess = (session: AuthenticatedStaffSession, matchedUser?: StaffUser) => {
    setStaffSession(session);
    setIsKioskUnlocked(true);
    setShowAdminLoginModal(false);
    setShowAdminDashboardModal(true);
    if (matchedUser) {
      updateStaffUserLastLogin(matchedUser).catch(() => {});
    }
  };

  const handleCloseAdminDashboard = () => {
    setShowAdminDashboardModal(false);
    setStaffSession(null);
  };

  const handleAdminLogout = () => {
    setStaffSession(null);
    setIsKioskUnlocked(false);
    setShowAdminDashboardModal(false);
    setActiveTab('arena');
  };

  const handleSaveStaffUser = async (user: StaffUser) => {
    setStaffUsers((prev) => {
      const idx = prev.findIndex((u) => u.id === user.id);
      return idx >= 0 ? prev.map((u, i) => (i === idx ? user : u)) : [user, ...prev];
    });
    return await saveStaffUser(user);
  };

  const handleDeleteStaffUser = async (id: string) => {
    setStaffUsers((prev) => prev.filter((u) => u.id !== id));
    await deleteStaffUserCloud(id);
  };

  const handleSaveAdminSettings = async (
    newSettings: AppAdminSettings,
    baseSettings?: AppAdminSettings,
    options?: { resetArena?: boolean; force?: boolean }
  ): Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }> => {
    const res = await saveAdminSettingsToCloud(newSettings, baseSettings, {
      force: options?.force,
    });
    if (res.synced && res.settings) {
      setAdminSettings(res.settings);
      setConfirmedCloudSettings(res.settings);
    } else if (res.settings) {
      setAdminSettings(res.settings);
    }
    if (options?.resetArena) {
      setArenaKey((k) => k + 1);
    }
    return res;
  };

  const handleSaveAdminPatch = async (
    patch: SettingsPatch
  ): Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }> => {
    const res = await saveAdminSettingsPatchToCloud(patch);
    if (res.synced && res.settings) {
      setAdminSettings(res.settings);
      setConfirmedCloudSettings(res.settings);
    } else if (res.settings) {
      setAdminSettings(res.settings);
    }
    return res;
  };

  // Intercept Arena "Começar Jogo" click if registration is enabled & not yet completed
  const handleBeforeArenaStart = useCallback(() => {
    if (adminSettings.registration.enabled && !hasRegisteredThisSession) {
      setPendingPlayAfterRegistration(true);
      setShowRegistrationModal(true);
      return false;
    }
    return true;
  }, [adminSettings.registration.enabled, hasRegisteredThisSession]);

  // Registration Handlers
  const handleCompleteRegistration = async (newReg: PlayerRegistration) => {
    setActiveRegistrationId(newReg.id);
    setHasRegisteredThisSession(true);
    setShowRegistrationModal(false);
    setPlayerStats((prev) => {
      const updated = { ...prev, playerName: newReg.playerName };
      savePlayerStats(updated);
      return updated;
    });

    if (pendingPlayAfterRegistration) {
      setPendingPlayAfterRegistration(false);
      setAutoStartSignal((s) => s + 1);
    }

    setRegistrations((prev) => [newReg, ...prev.filter((r) => r.id !== newReg.id)]);
    await saveRegistration(newReg);
  };

  const handleSaveRegistrationConfig = async (
    newConfig: RegistrationFormConfig
  ): Promise<{ synced: boolean; error?: string }> => {
    const res = await saveAdminSettingsPatchToCloud({ registration: newConfig });
    if (res.synced && res.settings) {
      setAdminSettings(res.settings);
      setConfirmedCloudSettings(res.settings);
    } else {
      setAdminSettings((prev) => ({
        ...prev,
        registration: newConfig,
      }));
    }
    return res;
  };

  const handleDeleteRegistration = async (id: string) => {
    setRegistrations((prev) => prev.filter((r) => r.id !== id));
    await deleteRegistration(id);
  };

  const handleClearRegistrations = async () => {
    setRegistrations([]);
    await clearAllRegistrations();
  };

  // Leaderboard Admin Operations
  const handleDeleteLeaderboardEntry = async (id: string) => {
    const updated = deleteLeaderboardEntry(id);
    setLeaderboard(updated);
    await deleteLeaderboardEntryCloud(id);
  };

  const handleClearLeaderboard = async () => {
    const updated = clearAllLeaderboard();
    setLeaderboard(updated);
    await clearAllLeaderboardCloud();
  };

  const handleRestoreLeaderboard = () => {
    const updated = restoreDefaultLeaderboard();
    setLeaderboard(updated);
  };

  // Persist custom image updates
  const handleUpdateCustomImage = (newConfig: CustomTargetImageConfig) => {
    setCustomImage(newConfig);
    try {
      localStorage.setItem(CUSTOM_IMAGE_STORAGE_KEY, JSON.stringify(newConfig));
    } catch {}
  };

  const handleUpdateDevOverrides = (overrides: Partial<DevControlOverrides>) => {
    setDevOverrides((prev) => ({ ...prev, ...overrides }));
  };

  // Sync sound setting
  const handleToggleSound = () => {
    sound.enabled = !soundEnabled;
    setSoundEnabled(!soundEnabled);
  };

  const isEveryGameCapture =
    (adminSettings.registration.captureFrequency ?? 'every_game') === 'every_game';

  // Restart current stage (used by Admin HUD quick restart)
  const handleRestartArena = () => {
    setShowResultModal(false);
    if (adminSettings.registration.enabled && (isEveryGameCapture || !hasRegisteredThisSession)) {
      if (isEveryGameCapture) {
        setHasRegisteredThisSession(false);
        setActiveRegistrationId(null);
      }
      setPendingPlayAfterRegistration(true);
      setShowRegistrationModal(true);
      return;
    }
    setArenaKey((k) => k + 1);
  };

  // Return cleanly to the initial home screen from End Game results
  const handleReturnToHome = useCallback(() => {
    setShowResultModal(false);
    setShowRegistrationModal(false);
    setPendingPlayAfterRegistration(false);
    if (adminSettings.registration.enabled && isEveryGameCapture) {
      setHasRegisteredThisSession(false);
      setActiveRegistrationId(null);
    }
    setActiveTab('arena');
    setArenaKey((k) => k + 1);
  }, [adminSettings.registration.enabled, isEveryGameCapture]);

  // Select level from Levels tab
  const handleSelectLevel = (levelId: number) => {
    if (adminSettings.registration.enabled && (isEveryGameCapture || !hasRegisteredThisSession)) {
      if (isEveryGameCapture) {
        setHasRegisteredThisSession(false);
        setActiveRegistrationId(null);
      }
      setCurrentLevelId(levelId);
      setPendingPlayAfterRegistration(true);
      setShowRegistrationModal(true);
      return;
    }
    setCurrentLevelId(levelId);
    setActiveTab('arena');
    setShowResultModal(false);
    setArenaKey((k) => k + 1);
  };

  // Merge configured levels with base levels (supports Single-Stage Mode)
  const effectiveLevels = getMergedLevels(
    adminSettings.customLevelConfigs,
    Boolean(adminSettings.singleStageOnly),
    adminSettings.singleStageId ?? 1
  );
  const currentLevel = effectiveLevels.find((l) => l.id === currentLevelId) || effectiveLevels[0];

  useEffect(() => {
    if (effectiveLevels.length > 0 && !effectiveLevels.some((l) => l.id === currentLevelId)) {
      setCurrentLevelId(effectiveLevels[0].id);
    }
  }, [effectiveLevels, currentLevelId]);

  // Determine effective target image (Admin mandatory image takes precedence if enabled)
  const effectiveCustomImage: CustomTargetImageConfig = 
    adminSettings.customImageMandatory && adminSettings.customTargetImage.enabled && adminSettings.customTargetImage.imageUrl
      ? adminSettings.customTargetImage
      : customImage;

  // Handle stage completion
  const handleStageComplete = useCallback((stats: {
    levelId: number;
    score: number;
    averageMs: number;
    bestMs: number;
    accuracy: number;
    hits: number;
    misses: number;
    trapsHit: number;
    records: HitRecord[];
    pestBreakdown?: Record<PestKind, number>;
  }) => {
    setLastStageStats(stats);
    setShowResultModal(true);

    const level = LEVELS.find((l) => l.id === stats.levelId) || LEVELS[0];
    const tier = calculateTier(stats.averageMs, stats.accuracy);
    const stars = calculateStars(tier);

    // Update persistent player progress
    setPlayerStats((prev) => {
      const prevProg = prev.levelProgress[stats.levelId];
      const newStars = Math.max(prevProg?.stars || 0, stars);
      const newBestReaction = prevProg?.bestReactionMs
        ? Math.min(prevProg.bestReactionMs, stats.bestMs)
        : stats.bestMs;
      const newBestScore = Math.max(prevProg?.bestScore || 0, stats.score);

      const updatedProgress = {
        ...prev.levelProgress,
        [stats.levelId]: {
          levelId: stats.levelId,
          completed: true,
          stars: newStars,
          bestReactionMs: newBestReaction,
          averageReactionMs: stats.averageMs,
          bestScore: newBestScore,
          accuracy: stats.accuracy,
          tier,
          completedAt: new Date().toISOString().split('T')[0],
        },
      };

      // Check unlocks for prizes
      const unlockedCrosshairs = [...prev.unlockedCrosshairs];
      const unlockedThemes = [...prev.unlockedThemes];
      const unlockedTrophies = [...prev.unlockedTrophies];

      // S+ prize
      if (tier === 'S+' && level.prizes.sPlus) {
        if (level.prizes.sPlus.type === 'crosshair' && level.prizes.sPlus.value) {
          const val = level.prizes.sPlus.value as CrosshairType;
          if (!unlockedCrosshairs.includes(val)) unlockedCrosshairs.push(val);
        }
        if (level.prizes.sPlus.type === 'trophy' && !unlockedTrophies.includes(level.prizes.sPlus.id)) {
          unlockedTrophies.push(level.prizes.sPlus.id);
        }
      }

      // Gold prize (S or A)
      if ((tier === 'S+' || tier === 'S' || tier === 'A') && level.prizes.gold) {
        if (level.prizes.gold.type === 'theme' && level.prizes.gold.value) {
          const val = level.prizes.gold.value as FigureTheme;
          if (!unlockedThemes.includes(val)) unlockedThemes.push(val);
        }
        if (level.prizes.gold.type === 'trophy' && !unlockedTrophies.includes(level.prizes.gold.id)) {
          unlockedTrophies.push(level.prizes.gold.id);
        }
      }

      const updatedStats: PlayerStats = {
        ...prev,
        totalGamesPlayed: prev.totalGamesPlayed + 1,
        totalHits: prev.totalHits + stats.hits,
        totalMisses: prev.totalMisses + stats.misses,
        bestReactionEverMs: prev.bestReactionEverMs
          ? Math.min(prev.bestReactionEverMs, stats.bestMs)
          : stats.bestMs,
        levelProgress: updatedProgress,
        unlockedCrosshairs,
        unlockedThemes,
        unlockedTrophies,
      };

      savePlayerStats(updatedStats);
      return updatedStats;
    });

    // Update captured player registration record in Firestore database with match results
    if (activeRegistrationId) {
      updateRegistrationGameResult(activeRegistrationId, {
        score: stats.score,
        bestMs: stats.bestMs,
        accuracy: stats.accuracy,
        levelId: stats.levelId,
      }).then((updatedReg) => {
        if (updatedReg) {
          setRegistrations((prev) =>
            prev.map((r) => (r.id === updatedReg.id ? updatedReg : r))
          );
        }
      });
    }

    // Automatically submit match result to Ranking (local + Firestore cloud)
    const activePlayerReg = activeRegistrationId
      ? registrations.find((r) => r.id === activeRegistrationId)
      : undefined;
    const autoName = (activePlayerReg?.playerName || playerStats.playerName || 'Participante').trim() || 'Participante';
    const autoCountry = playerStats.country || '🇵🇹';
    const autoEntry: LeaderboardEntry = {
      id: `lead-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      playerName: autoName,
      country: autoCountry,
      avatar: playerStats.avatar,
      score: stats.score,
      averageReactionMs: stats.averageMs,
      bestReactionMs: stats.bestMs,
      accuracy: stats.accuracy,
      levelId: stats.levelId,
      tier,
      date: new Date().toISOString().split('T')[0],
      isUser: true,
    };
    const nextLeaderboard = saveLeaderboardEntry(autoEntry);
    setLeaderboard(nextLeaderboard);
    submitLeaderboardCloud(autoEntry).catch(() => {});

    // In 'every_game' kiosk capture mode, prompt for the next visitor on the next play
    if (isEveryGameCapture) {
      setHasRegisteredThisSession(false);
    }
  }, [activeRegistrationId, registrations, playerStats.playerName, playerStats.country, playerStats.avatar, isEveryGameCapture]);

  // Equip crosshair
  const handleEquipCrosshair = (crosshair: CrosshairType) => {
    const updated = updateEquippedCrosshair(crosshair);
    setPlayerStats({ ...updated });
  };

  // Equip theme
  const handleEquipTheme = (theme: FigureTheme) => {
    const updated = updateEquippedTheme(theme);
    setPlayerStats({ ...updated });
  };

  // Next level handler
  const currentLevelIndex = effectiveLevels.findIndex((l) => l.id === currentLevel.id);
  const hasNextLevel =
    effectiveLevels.length > 1 &&
    currentLevelIndex >= 0 &&
    currentLevelIndex < effectiveLevels.length - 1;

  const handleNextLevel = () => {
    setShowResultModal(false);
    if (hasNextLevel) {
      setCurrentLevelId(effectiveLevels[currentLevelIndex + 1].id);
    }
    if (adminSettings.registration.enabled && (isEveryGameCapture || !hasRegisteredThisSession)) {
      if (isEveryGameCapture) {
        setHasRegisteredThisSession(false);
        setActiveRegistrationId(null);
      }
      setActiveTab('arena');
      setArenaKey((k) => k + 1);
      setPendingPlayAfterRegistration(true);
      setShowRegistrationModal(true);
      return;
    }
    setArenaKey((k) => k + 1);
  };

  // Cheat: Unlock All
  const handleUnlockAll = () => {
    const allProgress = { ...playerStats.levelProgress };
    effectiveLevels.forEach((l) => {
      allProgress[l.id] = {
        levelId: l.id,
        completed: true,
        stars: 3,
        bestReactionMs: 185,
        averageReactionMs: 210,
        bestScore: 35000,
        accuracy: 98,
        tier: 'S+',
        completedAt: new Date().toISOString().split('T')[0],
      };
    });

    const allCrosshairs: CrosshairType[] = [
      'reticle',
      'cyan_ring',
      'ninja_shuriken',
      'quantum_vortex',
      'golden_cross',
      'cyber_eye',
    ];
    const allThemes: FigureTheme[] = ['neon', 'crystals', 'arcade', 'plasma'];

    const updatedStats: PlayerStats = {
      ...playerStats,
      levelProgress: allProgress,
      unlockedCrosshairs: allCrosshairs,
      unlockedThemes: allThemes,
      bestReactionEverMs: 185,
    };

    savePlayerStats(updatedStats);
    setPlayerStats(updatedStats);
  };

  // Cheat: Reset Progress
  const handleResetProgress = () => {
    savePlayerStats(DEFAULT_PLAYER_STATS);
    setPlayerStats(DEFAULT_PLAYER_STATS);
    localStorage.removeItem(CUSTOM_IMAGE_STORAGE_KEY);
    setCustomImage(DEFAULT_CUSTOM_IMAGE);
    setDevOverrides(DEFAULT_DEV_OVERRIDES);
    setArenaKey((k) => k + 1);
  };

  // Check if App is Locked behind Kiosk Mode
  const isAppLocked = adminSettings.lockEntireAppWithPassword && !isKioskUnlocked && !isStaffLoggedIn;
  const primaryColor = adminSettings.branding.primaryColor || '#00d2ff';
  const secondaryColor = adminSettings.branding.secondaryColor || '#6366f1';
  const bgColor = adminSettings.branding.backgroundColor || '#090d16';
  const backgroundPattern = adminSettings.branding.backgroundPattern || 'solid';
  const backgroundImageUrl = adminSettings.branding.backgroundImageUrl || '';
  const uiCustom = adminSettings.uiCustomization;
  const screenOrientation = uiCustom?.screenOrientation || 'vertical';
  const isVerticalScreen = screenOrientation === 'vertical';
  const handleToggleScreenOrientation = () => {
    const nextOrientation = isVerticalScreen ? 'horizontal' : 'vertical';
    setAdminSettings((prev) => ({
      ...prev,
      uiCustomization: {
        ...prev.uiCustomization,
        screenOrientation: nextOrientation,
      },
    }));
    saveAdminSettingsPatchToCloud({
      uiCustomization: { screenOrientation: nextOrientation },
    }).then((res) => {
      if (res.synced && res.settings) {
        setAdminSettings(res.settings);
        setConfirmedCloudSettings(res.settings);
      } else if (res.settings) {
        setAdminSettings(res.settings);
      }
    });
  };
  const watermarkImage =
    uiCustom?.watermarkEnabled && uiCustom?.watermarkUrl
      ? uiCustom.watermarkUrl
      : '';

  // Idle Slideshow (Attract Mode) Inactivity Monitor
  const idleConfig = adminSettings.idleSlideshow;
  const hasActiveIdleSlides = Boolean(
    idleConfig?.enabled !== false &&
      (idleConfig?.slides || []).some((s) => s.active && (s.url?.trim() || s.localMediaId))
  );
  const shouldMonitorIdle =
    hasActiveIdleSlides &&
    !isSlideshowOpen &&
    !isArenaBusy &&
    !showAdminDashboardModal &&
    !showAdminLoginModal &&
    !isControlPanelOpen &&
    !isAppLocked;

  useEffect(() => {
    if (!shouldMonitorIdle) return;

    const timeoutMs = Math.max(5, idleConfig?.idleTimeoutSec ?? 20) * 1000;
    let timerId: ReturnType<typeof setTimeout>;

    const triggerSlideshow = () => {
      setShowResultModal(false);
      setShowRegistrationModal(false);
      setShowCertificateModal(false);
      setPendingPlayAfterRegistration(false);
      if (isEveryGameCapture) {
        setHasRegisteredThisSession(false);
        setActiveRegistrationId(null);
      }
      setActiveTab('arena');
      setArenaKey((k) => k + 1);
      setIsSlideshowOpen(true);
    };

    const resetTimer = () => {
      clearTimeout(timerId);
      timerId = setTimeout(triggerSlideshow, timeoutMs);
    };

    resetTimer();
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'touchstart',
      'keydown',
      'mousemove',
      'wheel',
    ];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));

    return () => {
      clearTimeout(timerId);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [shouldMonitorIdle, idleConfig?.idleTimeoutSec]);

  return (
    <div 
      onContextMenu={(e) => e.preventDefault()}
      className="relative min-h-[100dvh] text-slate-100 flex flex-col font-sans transition-colors duration-300 selection:bg-cyan-500 selection:text-black overflow-x-hidden select-none"
      style={{
        backgroundColor: bgColor,
        ['--theme-primary' as string]: primaryColor,
        ['--theme-secondary' as string]: secondaryColor,
      }}
    >
      {/* Dynamic App Background Pattern / Image Layer */}
      {backgroundPattern === 'grid' && (
        <div
          className="fixed inset-0 pointer-events-none z-0"
          aria-hidden="true"
          style={{
            backgroundImage: `linear-gradient(${primaryColor}1a 1px, transparent 1px), linear-gradient(90deg, ${primaryColor}1a 1px, transparent 1px)`,
            backgroundSize: '42px 42px',
          }}
        />
      )}
      {backgroundPattern === 'dots' && (
        <div
          className="fixed inset-0 pointer-events-none z-0"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(${primaryColor}33 1.4px, transparent 1.4px)`,
            backgroundSize: '26px 26px',
          }}
        />
      )}
      {backgroundPattern === 'aurora' && (
        <div
          className="fixed inset-0 pointer-events-none z-0"
          aria-hidden="true"
          style={{
            backgroundImage: `radial-gradient(circle at 18% 20%, ${primaryColor}2e 0%, transparent 46%), radial-gradient(circle at 82% 78%, ${secondaryColor}2e 0%, transparent 50%)`,
          }}
        />
      )}
      {backgroundPattern === 'image' && backgroundImageUrl && (
        <div
          className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
          aria-hidden="true"
        >
          <img
            src={backgroundImageUrl}
            alt=""
            className="w-full h-full object-cover opacity-40"
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: `${bgColor}99` }}
          />
        </div>
      )}

      {/* Full-Page Giant Centered Background Watermark */}
      {watermarkImage && (
        <div
          className="fixed inset-0 pointer-events-none flex items-center justify-center z-0 overflow-hidden"
          aria-hidden="true"
        >
          <img
            src={watermarkImage}
            alt=""
            className="w-[75vmin] h-[75vmin] max-w-[780px] max-h-[780px] object-contain select-none"
            style={{ opacity: uiCustom?.watermarkOpacity ?? 0.08 }}
          />
        </div>
      )}

      {/* Navbar with dynamic logo & colors */}
      {uiCustom?.showNavbar !== false && (
        <Navbar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          stats={playerStats}
          soundEnabled={soundEnabled}
          isAdminLoggedIn={isStaffLoggedIn}
          staffRole={staffSession?.role ?? null}
          onOpenAdmin={handleOpenAdmin}
          onToggleSound={handleToggleSound}
          onOpenCertificate={() => setShowCertificateModal(true)}
          logo={adminSettings.logo}
          branding={adminSettings.branding}
          uiCustomization={uiCustom}
          onOpenRegistration={() => setShowRegistrationModal(true)}
          mobileAdminGestureEnabled={adminSettings.mobileConfig?.mobileTouchGestureAdmin !== false}
          screenOrientation={screenOrientation}
        />
      )}

      {/* Main Content Area */}
      <main
        className={
          isVerticalScreen
            ? 'relative z-10 flex-1 flex flex-col w-full mx-auto portrait:max-w-none landscape:max-w-[560px] px-2.5 sm:px-3 py-2 sm:py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] min-h-0'
            : 'relative z-10 flex-1 w-full max-w-6xl mx-auto px-2.5 py-3 sm:px-4 sm:py-6 pb-[max(1rem,env(safe-area-inset-bottom))]'
        }
      >
        {activeTab === 'arena' && (
          <div className={isVerticalScreen ? 'flex-1 flex flex-col min-h-0' : ''}>
            <Arena
              key={`${currentLevelId}-${arenaKey}`}
              level={currentLevel}
              theme={playerStats.equippedTheme}
              crosshair={playerStats.equippedCrosshair}
              customImage={effectiveCustomImage}
              sceneConfig={adminSettings.sceneConfig}
              uiCustomization={uiCustom}
              mobileConfig={adminSettings.mobileConfig}
              screenOrientation={screenOrientation}
              devOverrides={devOverrides}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              onRestart={handleRestartArena}
              onOpenControlPanel={handleOpenAdmin}
              onBeforeStart={handleBeforeArenaStart}
              autoStartSignal={autoStartSignal}
              onComplete={handleStageComplete}
              onPlayingStateChange={setIsArenaBusy}
              isAdminLoggedIn={isFullAdmin}
              primaryColor={primaryColor}
            />

            {/* Admin-Only Controls & Level Switcher (Hidden by default; toggleable in Admin Panel) */}
            {isFullAdmin && Boolean(uiCustom?.showBottomAdminBar) && (
              <div className="space-y-3 mt-6 animate-in fade-in duration-200">
                {/* Quick Level Switcher Below Arena */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Fase Atual:
                    </span>
                    <span className="text-xs font-bold text-white font-display">
                      {currentLevel.name}
                    </span>
                    {adminSettings.customLevelConfigs[currentLevel.id] && (
                      <span 
                        className="px-1.5 py-0.2 rounded border text-[10px] font-mono-code font-bold uppercase"
                        style={{
                          borderColor: primaryColor,
                          color: primaryColor,
                          backgroundColor: `${primaryColor}20`,
                        }}
                      >
                        MODIFICADA PELO ADMIN
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {effectiveLevels.length <= 1 ? (
                      <span className="px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-[10px] font-mono-code font-bold text-cyan-300 uppercase">
                        Modo Fase Única
                      </span>
                    ) : (
                      effectiveLevels.map((lvl) => {
                        const isUnlocked =
                          lvl.id === 1 ||
                          !lvl.unlockRequirements ||
                          (playerStats.levelProgress[lvl.unlockRequirements.prevLevelId]?.stars >=
                            lvl.unlockRequirements.minStars);

                        const isCurrent = lvl.id === currentLevelId;

                        return (
                          <button
                            key={lvl.id}
                            onClick={() => isUnlocked && handleSelectLevel(lvl.id)}
                            disabled={!isUnlocked}
                            className={`w-7 h-7 rounded-lg text-xs font-bold font-display transition ${
                              isCurrent
                                ? 'text-slate-950 shadow-md font-black'
                                : isUnlocked
                                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                : 'bg-slate-950 text-slate-700 cursor-not-allowed border border-slate-900'
                            }`}
                            style={isCurrent ? { backgroundColor: primaryColor } : undefined}
                          >
                            {lvl.id}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Admin Status & Shortcut Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-code px-2">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400 font-bold">Modo Administrador Ativo</span>
                    <span>· Atalho:</span>
                    <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-cyan-400 font-bold">ALT</kbd>
                    <span>+</span>
                    <kbd className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-cyan-400 font-bold">C</kbd>
                  </span>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      onClick={handleToggleScreenOrientation}
                      className="hover:underline flex items-center gap-1 font-semibold"
                      style={{ color: primaryColor }}
                      title="Alternar enquadramento do aplicativo entre Vertical e Horizontal"
                    >
                      {isVerticalScreen ? (
                        <Smartphone className="w-3 h-3" />
                      ) : (
                        <Monitor className="w-3 h-3" />
                      )}
                      <span>
                        Ecrã: {isVerticalScreen ? 'Na Vertical' : 'Na Horizontal'}
                      </span>
                    </button>

                    <button
                      onClick={() => setShowRegistrationModal(true)}
                      className="hover:underline flex items-center gap-1"
                      style={{ color: primaryColor }}
                    >
                      <UserPlus className="w-3 h-3" />
                      <span>Ficha de Inscrição</span>
                    </button>

                    <button
                      onClick={handleOpenAdmin}
                      className="hover:underline flex items-center gap-1"
                      style={{ color: primaryColor }}
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Configurar Painel Admin</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'levels' && (
          <LevelSelect
            levels={effectiveLevels}
            progress={playerStats.levelProgress}
            currentLevelId={currentLevelId}
            onSelectLevel={handleSelectLevel}
            playButtonColor={uiCustom?.playButtonColor}
            playButtonTextColor={uiCustom?.playButtonTextColor}
          />
        )}

        {activeTab === 'leaderboard' && (
          <LeaderboardView
            entries={leaderboard}
            onPlayLevel={handleSelectLevel}
          />
        )}

        {activeTab === 'gallery' && (
          <PrizeGallery
            stats={playerStats}
            onEquipCrosshair={handleEquipCrosshair}
            onEquipTheme={handleEquipTheme}
            onOpenCertificate={() => setShowCertificateModal(true)}
          />
        )}
      </main>

      {/* Stage Victory & Rewards Modal */}
      {showResultModal && lastStageStats && (
        <StageResultModal
          level={currentLevel}
          stats={lastStageStats}
          onReturnHome={handleReturnToHome}
          onNextLevel={hasNextLevel ? handleNextLevel : undefined}
          onGoToLeaderboard={() => {
            setShowResultModal(false);
            setActiveTab('leaderboard');
          }}
          onEquipReward={(prize: PrizeReward) => {
            if (prize.type === 'crosshair' && prize.value) {
              handleEquipCrosshair(prize.value as CrosshairType);
            } else if (prize.type === 'theme' && prize.value) {
              handleEquipTheme(prize.value as FigureTheme);
            }
          }}
          endGameImage={adminSettings.endGameImage}
          branding={adminSettings.branding}
        />
      )}

      {/* Pilot Reflex Certificate Modal */}
      {showCertificateModal && (
        <ReflexCertificateModal
          stats={playerStats}
          onClose={() => setShowCertificateModal(false)}
        />
      )}

      {/* Quick Hidden Control Panel */}
      <HiddenControlPanel
        isOpen={isControlPanelOpen}
        onClose={() => setIsControlPanelOpen(false)}
        customImage={customImage}
        onUpdateCustomImage={handleUpdateCustomImage}
        devOverrides={devOverrides}
        onUpdateDevOverrides={handleUpdateDevOverrides}
        onUnlockAll={handleUnlockAll}
        onResetProgress={handleResetProgress}
        onOpenAdmin={handleOpenAdmin}
      />

      {/* Registration Modal (Participant Form only for regular users & collaborators; Full Admin also sees Config & Leads) */}
      <RegistrationModal
        isOpen={showRegistrationModal}
        onClose={() => {
          setShowRegistrationModal(false);
          setPendingPlayAfterRegistration(false);
        }}
        config={adminSettings.registration}
        onSaveConfig={handleSaveRegistrationConfig}
        logo={adminSettings.logo}
        branding={adminSettings.branding}
        initialPlayerName={playerStats.playerName}
        onCompleteRegistration={handleCompleteRegistration}
        registrations={registrations}
        onDeleteRegistration={handleDeleteRegistration}
        onClearRegistrations={handleClearRegistrations}
        isAdminLoggedIn={isFullAdmin}
        onOpenAdminLogin={() => setShowAdminLoginModal(true)}
        playButtonColor={uiCustom?.playButtonColor}
        playButtonTextColor={uiCustom?.playButtonTextColor}
      />

      {/* Admin & Collaborator Login Modal (Triggered via ALT+C or Logo Gesture) */}
      <AdminLoginModal
        isOpen={showAdminLoginModal || isAppLocked}
        onClose={() => setShowAdminLoginModal(false)}
        onSuccess={handleAdminLoginSuccess}
        staffUsers={staffUsers}
        masterPassword={adminSettings.passwordHash}
        adminUsername={adminSettings.adminUsername}
        adminDisplayName={adminSettings.adminDisplayName}
        isKioskLock={isAppLocked}
        title={isAppLocked ? 'Aplicativo Bloqueado pelo Administrador' : 'Acesso ao Painel & Equipa'}
        subtitle={
          isAppLocked
            ? 'Este jogo foi configurado no modo restrito/kiosk. Insira seu nome/usuário e senha para desbloquear.'
            : 'Informe nome/usuário e senha para entrar como Administrador (acesso total) ou Colaborador Padrão (dados & ranking).'
        }
      />

      {/* Administrator & Collaborator Dashboard Modal */}
      <AdminDashboardModal
        isOpen={showAdminDashboardModal && Boolean(staffSession)}
        onClose={handleCloseAdminDashboard}
        onLogout={handleAdminLogout}
        currentSession={staffSession}
        adminSettings={adminSettings}
        confirmedCloudSettings={confirmedCloudSettings}
        onSaveAdminSettings={handleSaveAdminSettings}
        onSaveAdminPatch={handleSaveAdminPatch}
        leaderboardEntries={leaderboard}
        onDeleteLeaderboardEntry={handleDeleteLeaderboardEntry}
        onClearLeaderboard={handleClearLeaderboard}
        onRestoreLeaderboard={handleRestoreLeaderboard}
        registrations={registrations}
        onDeleteRegistration={handleDeleteRegistration}
        onClearRegistrations={handleClearRegistrations}
        staffUsers={staffUsers}
        onSaveStaffUser={handleSaveStaffUser}
        onDeleteStaffUser={handleDeleteStaffUser}
        onPreviewSlideshow={() => {
          setShowAdminDashboardModal(false);
          setStaffSession(null);
          setShowResultModal(false);
          setShowRegistrationModal(false);
          setActiveTab('arena');
          setArenaKey((k) => k + 1);
          setIsSlideshowOpen(true);
        }}
      />

      {/* Idle Slideshow Attract Screen (Image / Video when nobody is playing) */}
      {adminSettings.idleSlideshow && (
        <IdleSlideshowOverlay
          isOpen={isSlideshowOpen}
          config={adminSettings.idleSlideshow}
          mediaRevisions={adminSettings.mediaRevisions}
          primaryColor={primaryColor}
          logo={adminSettings.logo}
          onDismiss={() => setIsSlideshowOpen(false)}
        />
      )}

      {/* PWA Offline Banner */}
      <OfflineIndicator />
    </div>
  );
}
