import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  AppAdminSettings, 
  LevelConfig, 
  CustomTargetImageConfig, 
  LeaderboardEntry,
  PlayerRegistration,
  BrandingColorsConfig,
  CompanyLogoConfig,
  RegistrationFormConfig,
  PestKind,
  RoomThemeId,
  CustomFieldType,
  CustomRegistrationField,
  AuthenticatedStaffSession,
  StaffUser,
  StaffRole
} from '../types/game';
import { LEVELS } from '../utils/levels';
import { DEFAULT_ADMIN_SETTINGS, saveAdminSettings, updateAdminPassword } from '../utils/adminStorage';
import {
  SettingsPatch,
  applyAdminSettingsPatch,
  computeAdminSettingsPatch,
  hasPatchChanges,
} from '../utils/settingsMerge';
import { THEME_PRESETS } from '../utils/brandingPresets';
import { ROOM_THEMES, getRoomSceneImage } from '../utils/roomThemes';
import { PestSprite, PEST_META } from './PestSprite';
import { PWAInstallButton } from './PWAInstallButton';
import { DataCollectionTab } from './DataCollectionTab';
import { IdleSlideshowTab } from './IdleSlideshowTab';
import { hashStaffPassword, normalizeStaffUsername, verifyStaffPassword } from '../utils/staffAuth';
import { compressImageToDataUrl } from '../utils/localMediaStorage';
import { 
  ShieldCheck, 
  Settings, 
  Layers, 
  Image as ImageIcon, 
  Trophy, 
  Key, 
  Trash2, 
  RotateCcw, 
  Save, 
  Check, 
  X, 
  Sliders, 
  Lock, 
  Unlock, 
  Eye, 
  EyeOff, 
  Upload, 
  Link as LinkIcon, 
  AlertTriangle,
  Sparkles,
  Palette,
  Users,
  Download,
  Building,
  Mail,
  Phone,
  Briefcase,
  FileSpreadsheet,
  CheckCircle2,
  Award,
  LayoutTemplate,
  PanelTop,
  Grid3X3,
  CircleDot,
  Square,
  Zap,
  Smartphone,
  Tablet,
  Monitor,
  Plus,
  Database,
  Clock,
  ClipboardList,
  UserPlus,
  UserCheck,
  UserX,
  Shield,
  User,
  Film
} from 'lucide-react';

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
  currentSession: AuthenticatedStaffSession | null;
  adminSettings: AppAdminSettings;
  confirmedCloudSettings?: AppAdminSettings;
  onSaveAdminSettings: (
    settings: AppAdminSettings,
    baseSettings?: AppAdminSettings,
    options?: { resetArena?: boolean; force?: boolean }
  ) => Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }> | void;
  onSaveAdminPatch?: (
    patch: SettingsPatch
  ) => Promise<{ synced: boolean; error?: string; settings?: AppAdminSettings }>;
  leaderboardEntries: LeaderboardEntry[];
  onDeleteLeaderboardEntry: (id: string) => void;
  onClearLeaderboard: () => void;
  onRestoreLeaderboard: () => void;
  registrations?: PlayerRegistration[];
  onDeleteRegistration?: (id: string) => void;
  onClearRegistrations?: () => void;
  staffUsers: StaffUser[];
  onSaveStaffUser: (user: StaffUser) => Promise<{ synced: boolean; error?: string }>;
  onDeleteStaffUser: (id: string) => Promise<void>;
  onPreviewSlideshow?: () => void;
}

type DashboardTabId =
  | 'data'
  | 'branding'
  | 'layout'
  | 'mobile'
  | 'registration'
  | 'levels'
  | 'image'
  | 'endgame'
  | 'slides'
  | 'leaderboard'
  | 'security';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  onLogout,
  currentSession,
  adminSettings,
  confirmedCloudSettings,
  onSaveAdminSettings,
  onSaveAdminPatch,
  leaderboardEntries,
  onDeleteLeaderboardEntry,
  onClearLeaderboard,
  onRestoreLeaderboard,
  registrations = [],
  onDeleteRegistration,
  onClearRegistrations,
  staffUsers = [],
  onSaveStaffUser,
  onDeleteStaffUser,
  onPreviewSlideshow,
}) => {
  const isFullAdmin = currentSession?.role === 'admin';
  const isCollaborator = currentSession?.role === 'collaborator';
  const cloudBaseline = confirmedCloudSettings || adminSettings;

  const [activeTab, setActiveTab] = useState<DashboardTabId>(
    isCollaborator ? 'data' : 'data'
  );
  const [settingsDraft, setSettingsDraft] = useState<AppAdminSettings>(adminSettings);
  const [notification, setNotification] = useState<string | null>(null);
  const [notificationType, setNotificationType] = useState<'success' | 'error'>('success');
  const [mobilePreviewOrientation, setMobilePreviewOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [syncStatus, setSyncStatus] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');

  const baseSettingsRef = useRef<AppAdminSettings>(cloudBaseline);
  const settingsDraftRef = useRef<AppAdminSettings>(settingsDraft);
  const wasOpenRef = useRef<boolean>(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setNotificationType(type);
    setNotification(msg);
    setTimeout(() => setNotification(null), type === 'error' ? 6000 : 3500);
  }, []);

  // Lock Standard Collaborator strictly to the Data Collection & Ranking tab
  useEffect(() => {
    if (isCollaborator && activeTab !== 'data') {
      setActiveTab('data');
    }
  }, [isCollaborator, activeTab]);

  // Safe 3-way merge whenever confirmed cloud state arrives (never advances baseline on unconfirmed local writes)
  useEffect(() => {
    const modalActive = Boolean(isOpen && currentSession);
    if (!modalActive) {
      wasOpenRef.current = false;
      baseSettingsRef.current = cloudBaseline;
      settingsDraftRef.current = adminSettings;
      setSettingsDraft(adminSettings);
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      baseSettingsRef.current = cloudBaseline;
      settingsDraftRef.current = adminSettings;
      setSettingsDraft(adminSettings);
      const pendingPatch = computeAdminSettingsPatch(cloudBaseline, adminSettings);
      setSyncStatus(hasPatchChanges(pendingPatch) ? 'pending' : 'idle');
      return;
    }

    const dirtyPatch = computeAdminSettingsPatch(baseSettingsRef.current, settingsDraftRef.current);
    baseSettingsRef.current = cloudBaseline;
    if (!hasPatchChanges(dirtyPatch)) {
      settingsDraftRef.current = cloudBaseline;
      setSettingsDraft(cloudBaseline);
    } else {
      const merged = applyAdminSettingsPatch(cloudBaseline, dirtyPatch);
      settingsDraftRef.current = merged;
      setSettingsDraft(merged);
    }
  }, [cloudBaseline, adminSettings, isOpen, currentSession]);

  const flushChangesToCloud = useCallback(
    async (
      explicitDraft?: AppAdminSettings,
      options?: { silent?: boolean; resetArena?: boolean; force?: boolean }
    ) => {
      if (!isFullAdmin) return { synced: true };
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      const target = explicitDraft || settingsDraftRef.current;
      const base = baseSettingsRef.current;
      const patch = computeAdminSettingsPatch(base, target);

      if (!options?.force && !hasPatchChanges(patch)) {
        return { synced: true, settings: target };
      }

      saveAdminSettings(target);
      setSyncStatus('saving');

      const res = await onSaveAdminSettings(target, base, {
        resetArena: options?.resetArena,
        force: options?.force,
      });

      if (res && !res.synced) {
        setSyncStatus('error');
        if (!options?.silent) {
          showToast(
            `Salvo localmente, mas não gravou na nuvem: ${res.error || 'erro de conexão'}`,
            'error'
          );
        }
        return res;
      }

      const saved = res?.settings || target;
      const inFlightDirty = computeAdminSettingsPatch(target, settingsDraftRef.current);
      baseSettingsRef.current = saved;

      if (hasPatchChanges(inFlightDirty)) {
        const nextDraft = applyAdminSettingsPatch(saved, inFlightDirty);
        settingsDraftRef.current = nextDraft;
        setSettingsDraft(nextDraft);
      } else {
        settingsDraftRef.current = saved;
        setSettingsDraft(saved);
      }

      setSyncStatus('saved');
      return { synced: true, settings: saved };
    },
    [isFullAdmin, onSaveAdminSettings, showToast]
  );

  // Automatic local + debounced cloud persistence so edits across tabs or AI Studio never get lost
  useEffect(() => {
    settingsDraftRef.current = settingsDraft;
    if (!isOpen || !isFullAdmin) return;

    const patch = computeAdminSettingsPatch(baseSettingsRef.current, settingsDraft);
    if (!hasPatchChanges(patch)) return;

    saveAdminSettings(settingsDraft);
    setSyncStatus('pending');

    const hasMediaChange = Boolean(
      (patch.logo && typeof patch.logo === 'object' && 'logoUrl' in patch.logo) ||
        (patch.customTargetImage &&
          typeof patch.customTargetImage === 'object' &&
          'imageUrl' in patch.customTargetImage) ||
        (patch.endGameImage &&
          typeof patch.endGameImage === 'object' &&
          'imageUrl' in patch.endGameImage) ||
        (patch.branding &&
          typeof patch.branding === 'object' &&
          'backgroundImageUrl' in patch.branding) ||
        (patch.sceneConfig &&
          typeof patch.sceneConfig === 'object' &&
          'customBackgroundUrl' in patch.sceneConfig) ||
        (patch.uiCustomization &&
          typeof patch.uiCustomization === 'object' &&
          'watermarkUrl' in patch.uiCustomization) ||
        (patch.idleSlideshow &&
          typeof patch.idleSlideshow === 'object' &&
          'slides' in patch.idleSlideshow)
    );

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      flushChangesToCloud(settingsDraftRef.current, { silent: true }).catch(() => {});
    }, hasMediaChange ? 180 : 1100);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [settingsDraft, isOpen, isFullAdmin, flushChangesToCloud]);

  // Flush pending edits immediately when switching browser / Google AI Studio tabs
  useEffect(() => {
    if (!isOpen || !isFullAdmin) return;
    const handleFlush = () => {
      if (document.visibilityState === 'hidden') {
        flushChangesToCloud(settingsDraftRef.current, { silent: true }).catch(() => {});
      }
    };
    const handlePageHide = () => {
      flushChangesToCloud(settingsDraftRef.current, { silent: true }).catch(() => {});
    };
    document.addEventListener('visibilitychange', handleFlush);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleFlush);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isOpen, isFullAdmin, flushChangesToCloud]);

  // Password change form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  // Target image file input
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState('');

  // Logo file input
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoUrlInput, setLogoUrlInput] = useState('');

  // Watermark file input
  const watermarkInputRef = useRef<HTMLInputElement>(null);
  const [watermarkUrlInput, setWatermarkUrlInput] = useState('');

  // End Game image file input
  const endGameFileInputRef = useRef<HTMLInputElement>(null);
  const [endGameUrlInput, setEndGameUrlInput] = useState('');

  // App Background image file input
  const bgImageInputRef = useRef<HTMLInputElement>(null);
  const [bgImageUrlInput, setBgImageUrlInput] = useState('');

  // Room custom scene background file input
  const roomBgInputRef = useRef<HTMLInputElement>(null);
  const [roomBgUrlInput, setRoomBgUrlInput] = useState('');

  // Custom registration field builder state
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<CustomFieldType>('text');
  const [newFieldPlaceholder, setNewFieldPlaceholder] = useState('');
  const [newFieldOptions, setNewFieldOptions] = useState('');
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  // Staff / Collaborator creation & management state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>('collaborator');
  const [showNewStaffPass, setShowNewStaffPass] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [isSavingStaff, setIsSavingStaff] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [resetUserPassword, setResetUserPassword] = useState('');

  if (!isOpen || !currentSession) return null;

  const handleSwitchTab = (nextTab: DashboardTabId) => {
    flushChangesToCloud(settingsDraftRef.current, { silent: true }).catch(() => {});
    setActiveTab(nextTab);
  };

  const handleSafeClose = async () => {
    await flushChangesToCloud(settingsDraftRef.current, { silent: true, resetArena: true });
    onClose();
  };

  const handleSafeLogout = async () => {
    await flushChangesToCloud(settingsDraftRef.current, { silent: true, resetArena: true });
    onLogout();
  };

  const handleWatermarkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.76, 55_000);
      setSettingsDraft((prev) => ({
        ...prev,
        uiCustomization: {
          ...prev.uiCustomization,
          watermarkEnabled: true,
          watermarkUseCompanyLogo: false,
          watermarkUrl: dataUrl,
        },
      }));
      showToast('Imagem de marca d\'água carregada e comprimida!');
    } catch {
      showToast('Erro ao processar imagem da marca d\'água.', 'error');
    }
  };

  const handleAppBgImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Selecione uma imagem válida (PNG, JPG, WebP).', 'error');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file, 1080, 0.74, 80_000);
      setSettingsDraft((prev) => ({
        ...prev,
        branding: {
          ...prev.branding,
          backgroundPattern: 'image',
          backgroundImageUrl: dataUrl,
        },
      }));
      showToast('Imagem de fundo do aplicativo carregada e comprimida!');
    } catch {
      showToast('Erro ao processar imagem de fundo.', 'error');
    }
  };

  const handleApplyAppBgUrl = () => {
    if (!bgImageUrlInput.trim()) return;
    try {
      new URL(bgImageUrlInput);
      setSettingsDraft((prev) => ({
        ...prev,
        branding: {
          ...prev.branding,
          backgroundPattern: 'image',
          backgroundImageUrl: bgImageUrlInput.trim(),
        },
      }));
      setBgImageUrlInput('');
      showToast('URL da imagem de fundo aplicada!');
    } catch {
      showToast('URL inválida.');
    }
  };

  const handleApplyFestivalPreset = () => {
    setSettingsDraft((prev) => ({
      ...prev,
      branding: {
        ...prev.branding,
        primaryColor: '#00d2ff',
        secondaryColor: '#0284c7',
        backgroundColor: '#040915',
        themePreset: 'agimus_blue',
      },
      sceneConfig: {
        ...prev.sceneConfig,
        mode: 'classic',
      },
      uiCustomization: {
        ...prev.uiCustomization,
        watermarkEnabled: false,
        watermarkUseCompanyLogo: false,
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
        startHeadline: 'PET FESTIVAL 2027',
        startSubtitle: 'Acerte as figuras que surgem no ecrã o mais rápido possível para pontuar pelo seu tempo de reação!',
        startButtonText: 'START',
        startHelperText: 'Toque no botão para iniciar a contagem regressiva',
        showStartStageMetadata: false,
        showStartPestLegend: false,
        showInstallFramelessInStart: false,
        showHudStageInfo: true,
        showHudMetrics: true,
        showHudSoundButton: false,
        showHudAdminControls: false,
        showBottomAdminBar: false,
      },
    }));
    showToast('Layout Minimalista / Festival aplicado! Clique em "Salvar na Nuvem" para confirmar.');
  };

  const handleApplyLivingRoomPreset = () => {
    setSettingsDraft((prev) => ({
      ...prev,
      sceneConfig: {
        ...prev.sceneConfig,
        mode: 'living_room_pests',
      },
      uiCustomization: {
        ...prev.uiCustomization,
        minimalNavbar: true,
        showNavbarTabs: false,
        showNavbarRegistrationButton: false,
        showNavbarStars: false,
        showNavbarSoundButton: false,
        showFramelessButton: false,
        showNavbarAdminBadge: false,
        showNavbarPlayerBadge: false,
        showHudSoundButton: false,
        showHudAdminControls: false,
        showBottomAdminBar: false,
        startHeadline: 'ELIMINE AS PRAGAS DA SALA',
        startSubtitle: 'Pulgas, carraças, ovos e larvas começaram a surgir nos sofás, cadeirões, tapete e perto do gato. Clique rápido para eliminar!',
        startButtonText: 'COMEÇAR JOGO',
        startHelperText: 'Toque no botão para iniciar',
        showStartStageMetadata: true,
        showStartPestLegend: true,
      },
    }));
    showToast('Layout Sala com Gato & Pragas aplicado! Clique em "Salvar na Nuvem" para confirmar.');
  };

  const handleSaveAll = async () => {
    const res = await flushChangesToCloud(settingsDraftRef.current, {
      resetArena: true,
      force: true,
    });
    if (res && !res.synced) {
      return;
    }
    showToast('Configurações salvas e sincronizadas na nuvem em tempo real!');
  };

  const currentScreenOrientation = settingsDraft.uiCustomization?.screenOrientation || 'vertical';

  const handleToggleScreenOrientationImmediate = async (nextOrientation?: 'vertical' | 'horizontal') => {
    const target = nextOrientation || (currentScreenOrientation === 'vertical' ? 'horizontal' : 'vertical');
    const updated: AppAdminSettings = {
      ...settingsDraft,
      uiCustomization: {
        ...settingsDraft.uiCustomization,
        screenOrientation: target,
      },
    };
    settingsDraftRef.current = updated;
    setSettingsDraft(updated);
    const res = onSaveAdminPatch
      ? await onSaveAdminPatch({ uiCustomization: { screenOrientation: target } })
      : await flushChangesToCloud(updated, { silent: true });
    if (res?.settings) {
      baseSettingsRef.current = res.settings;
    }
    if (res && !res.synced) {
      showToast(
        `Enquadramento alterado localmente, mas falhou ao gravar na nuvem: ${res.error || ''}`,
        'error'
      );
      return;
    }
    showToast(
      target === 'vertical'
        ? 'Aplicativo enquadrado NA VERTICAL (Totem / Retrato)!'
        : 'Aplicativo enquadrado NA HORIZONTAL (Widescreen / Paisagem)!'
    );
  };

  // Preset theme selector
  const handleApplyPreset = (presetId: BrandingColorsConfig['themePreset']) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSettingsDraft((prev) => ({
      ...prev,
      branding: {
        ...prev.branding,
        themePreset: preset.id,
        primaryColor: preset.primary,
        secondaryColor: preset.secondary,
        backgroundColor: preset.background,
      },
    }));
    showToast(`Tema visual "${preset.name}" aplicado!`);
  };

  // Level config updater
  const handleUpdateLevelField = (levelId: number, field: keyof LevelConfig, value: unknown) => {
    setSettingsDraft((prev) => {
      const existing = prev.customLevelConfigs[levelId] || {};
      const updated = {
        ...prev,
        customLevelConfigs: {
          ...prev.customLevelConfigs,
          [levelId]: {
            ...existing,
            [field]: value,
          },
        },
      };
      return updated;
    });
  };

  // Reset single level
  const handleResetLevel = (levelId: number) => {
    setSettingsDraft((prev) => {
      const updatedConfigs = { ...prev.customLevelConfigs };
      delete updatedConfigs[levelId];
      return { ...prev, customLevelConfigs: updatedConfigs };
    });
    showToast(`Fase ${levelId} restaurada para os valores padrão.`);
  };

  // Change Admin Password handler
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    const validCurrent = await verifyStaffPassword(
      currentPassword,
      adminSettings.passwordHash || 'admin123'
    );
    if (!validCurrent) {
      setPasswordError('Senha atual incorreta.');
      return;
    }

    if (newPassword.length < 4) {
      setPasswordError('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('As senhas digitadas não coincidem.');
      return;
    }

    const newHash = await hashStaffPassword(newPassword);
    updateAdminPassword(newHash);
    const updated = { ...settingsDraftRef.current, passwordHash: newHash };
    settingsDraftRef.current = updated;
    setSettingsDraft(updated);

    const res = onSaveAdminPatch
      ? await onSaveAdminPatch({ passwordHash: newHash })
      : await flushChangesToCloud(updated, { silent: true });

    if (res?.settings) {
      baseSettingsRef.current = res.settings;
    } else if (res?.synced !== false) {
      baseSettingsRef.current = { ...baseSettingsRef.current, passwordHash: newHash };
    }

    setPasswordSuccess(true);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    if (res && !res.synced) {
      showToast(`Senha atualizada localmente, erro na nuvem: ${res.error || ''}`, 'error');
    } else {
      showToast('Senha de administrador alterada e salva na base de dados!');
    }
  };

  // Add new Staff User (Standard Collaborator or Administrator)
  const handleAddStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');

    const cleanName = newStaffName.trim();
    const cleanUsername = normalizeStaffUsername(newStaffUsername);
    const cleanPassword = newStaffPassword.trim();

    if (!cleanName) {
      setStaffError('Informe o nome do colaborador ou administrador.');
      return;
    }
    if (!cleanUsername || cleanUsername.length < 3) {
      setStaffError('Informe um usuário ou e-mail válido (mínimo 3 caracteres).');
      return;
    }
    if (cleanUsername === 'admin') {
      setStaffError('O usuário "admin" é reservado para a conta mestra.');
      return;
    }
    if (staffUsers.some((u) => normalizeStaffUsername(u.username) === cleanUsername)) {
      setStaffError('Já existe um usuário cadastrado com este e-mail/usuário.');
      return;
    }
    if (cleanPassword.length < 4) {
      setStaffError('A senha de acesso deve ter pelo menos 4 caracteres.');
      return;
    }

    setIsSavingStaff(true);
    try {
      const passwordHash = await hashStaffPassword(cleanPassword);
      const newUser: StaffUser = {
        id: `staff_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: cleanName.slice(0, 80),
        username: cleanUsername.slice(0, 120),
        role: newStaffRole,
        passwordHash,
        active: true,
        createdAt: new Date().toISOString(),
        createdBy: currentSession?.name || 'Administrador',
      };

      const res = await onSaveStaffUser(newUser);
      setNewStaffName('');
      setNewStaffUsername('');
      setNewStaffPassword('');
      setNewStaffRole('collaborator');
      showToast(
        res.synced
          ? `${newUser.role === 'admin' ? 'Administrador' : 'Colaborador Padrão'} "${newUser.name}" adicionado na base de dados!`
          : `Usuário "${newUser.name}" salvo localmente.`
      );
    } finally {
      setIsSavingStaff(false);
    }
  };

  const handleToggleStaffRole = async (user: StaffUser) => {
    const nextRole: StaffRole = user.role === 'admin' ? 'collaborator' : 'admin';
    await onSaveStaffUser({ ...user, role: nextRole });
    showToast(
      `Perfil de "${user.name}" alterado para ${nextRole === 'admin' ? 'Administrador' : 'Colaborador Padrão'}.`
    );
  };

  const handleToggleStaffActive = async (user: StaffUser) => {
    await onSaveStaffUser({ ...user, active: !user.active });
    showToast(`Conta "${user.name}" ${!user.active ? 'ativada' : 'desativada'}.`);
  };

  const handleResetStaffPassword = async (user: StaffUser) => {
    const clean = resetUserPassword.trim();
    if (clean.length < 4) {
      setStaffError('A nova senha do usuário deve ter pelo menos 4 caracteres.');
      return;
    }
    const passwordHash = await hashStaffPassword(clean);
    await onSaveStaffUser({ ...user, passwordHash });
    setResettingUserId(null);
    setResetUserPassword('');
    setStaffError('');
    showToast(`Senha de "${user.name}" redefinida com sucesso!`);
  };

  // File upload for admin custom image
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await compressImageToDataUrl(file, 360, 0.78, 40_000);
      setSettingsDraft((prev) => ({
        ...prev,
        customTargetImage: {
          ...prev.customTargetImage,
          enabled: true,
          imageUrl: result,
          imageName: file.name,
        },
      }));
      showToast('Imagem carregada e comprimida pelo administrador!');
    } catch {
      showToast('Erro ao carregar imagem do alvo.', 'error');
    }
  };

  const handleApplyUrl = () => {
    if (!urlInput.trim()) return;
    try {
      new URL(urlInput);
      setSettingsDraft((prev) => ({
        ...prev,
        customTargetImage: {
          ...prev.customTargetImage,
          enabled: true,
          imageUrl: urlInput.trim(),
          imageName: 'Imagem da Web (Admin)',
        },
      }));
      setUrlInput('');
      showToast('URL de imagem aplicada pelo administrador!');
    } catch {
      showToast('URL inválida.');
    }
  };

  // Logo file upload handler (preserves PNG/WebP transparency cleanly)
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const result = await compressImageToDataUrl(file, 960, 0.9, 120_000);
      setSettingsDraft((prev) => ({
        ...prev,
        logo: {
          ...prev.logo,
          enabled: true,
          logoUrl: result,
        },
        uiCustomization: {
          ...prev.uiCustomization,
          watermarkUseCompanyLogo: false,
        },
      }));
      showToast('Logotipo carregado em alta qualidade com transparência preservada!');
    } catch {
      showToast('Erro ao carregar logotipo.', 'error');
    }
  };

  const handleApplyLogoUrl = () => {
    if (!logoUrlInput.trim()) return;
    try {
      new URL(logoUrlInput);
      setSettingsDraft((prev) => ({
        ...prev,
        logo: {
          ...prev.logo,
          enabled: true,
          logoUrl: logoUrlInput.trim(),
        },
        uiCustomization: {
          ...prev.uiCustomization,
          watermarkUseCompanyLogo: false,
        },
      }));
      setLogoUrlInput('');
      showToast('URL do logotipo do cabeçalho aplicada!');
    } catch {
      showToast('URL do Logotipo inválida.');
    }
  };

  // End Game image handlers
  const handleEndGameFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Por favor, selecione um arquivo de imagem válido (PNG, JPG, SVG, WebP).', 'error');
      return;
    }

    try {
      const result = await compressImageToDataUrl(file, 840, 0.76, 70_000);
      setSettingsDraft((prev) => ({
        ...prev,
        endGameImage: {
          ...prev.endGameImage,
          enabled: true,
          imageUrl: result,
          imageName: file.name,
        },
      }));
      showToast('Imagem de fim de jogo carregada e comprimida!');
    } catch {
      showToast('Erro ao carregar imagem de fim de jogo.', 'error');
    }
  };

  const handleApplyEndGameUrl = () => {
    if (!endGameUrlInput.trim()) return;
    try {
      new URL(endGameUrlInput);
      setSettingsDraft((prev) => ({
        ...prev,
        endGameImage: {
          ...prev.endGameImage,
          enabled: true,
          imageUrl: endGameUrlInput.trim(),
          imageName: 'Imagem via URL',
        },
      }));
      setEndGameUrlInput('');
      showToast('URL da imagem de fim de jogo aplicada!');
    } catch {
      showToast('URL da imagem de fim de jogo inválida.');
    }
  };

  // Add custom registration field helper
  const handleAddCustomField = (preset?: {
    label: string;
    type: CustomFieldType;
    placeholder?: string;
    options?: string[];
    required?: boolean;
  }) => {
    const label = (preset ? preset.label : newFieldLabel).trim();
    if (!label) {
      showToast('Informe o nome do campo personalizado.');
      return;
    }

    const type = preset ? preset.type : newFieldType;
    const options =
      preset?.options ||
      (type === 'select'
        ? newFieldOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined);

    if (type === 'select' && (!options || options.length < 2)) {
      showToast('Para lista de opções, informe pelo menos 2 opções separadas por vírgula.');
      return;
    }

    const slug = label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 28);

    const trimmedPlaceholder = (preset ? preset.placeholder || '' : newFieldPlaceholder).trim();
    const newField: CustomRegistrationField = {
      id: `${slug || 'campo'}_${Date.now().toString(36)}`,
      label,
      type,
      ...(trimmedPlaceholder ? { placeholder: trimmedPlaceholder } : {}),
      ...(options && options.length > 0 ? { options } : {}),
      enabled: true,
      required: preset ? Boolean(preset.required) : newFieldRequired,
    };

    setSettingsDraft((prev) => ({
      ...prev,
      registration: {
        ...prev.registration,
        customFields: [...(prev.registration.customFields || []), newField],
      },
    }));

    if (!preset) {
      setNewFieldLabel('');
      setNewFieldPlaceholder('');
      setNewFieldOptions('');
      setNewFieldRequired(false);
    }
    showToast(`Campo "${label}" adicionado! Clique em "Salvar na Nuvem" para gravar.`);
  };

  // Export registrations as CSV (includes custom fields & performance metrics)
  const handleExportCSV = () => {
    if (registrations.length === 0) return;

    const customFieldIds: string[] = [];
    const customFieldTitles: Record<string, string> = {};
    (settingsDraft.registration.customFields || []).forEach((cf) => {
      customFieldIds.push(cf.id);
      customFieldTitles[cf.id] = cf.label;
    });
    registrations.forEach((r) => {
      if (r.customFields) {
        Object.keys(r.customFields).forEach((fid) => {
          if (!customFieldIds.includes(fid)) {
            customFieldIds.push(fid);
          }
          if (!customFieldTitles[fid]) {
            customFieldTitles[fid] = r.customFieldLabels?.[fid] || fid;
          }
        });
      }
    });

    const headers = [
      'ID',
      'Nome',
      'Email',
      'Telefone',
      'Empresa',
      'Cargo',
      ...customFieldIds.map((id) => `"${(customFieldTitles[id] || id).replace(/"/g, '""')}"`),
      'Consentimento',
      'Data de Inscrição',
      'Partidas',
      'Pontuação Máxima',
      'Melhor Tempo (ms)',
    ];
    const rows = registrations.map((r) => [
      r.id,
      `"${(r.playerName || '').replace(/"/g, '""')}"`,
      `"${(r.email || '').replace(/"/g, '""')}"`,
      `"${(r.phone || '').replace(/"/g, '""')}"`,
      `"${(r.company || '').replace(/"/g, '""')}"`,
      `"${(r.cargo || '').replace(/"/g, '""')}"`,
      ...customFieldIds.map((fid) => {
        const val = r.customFields?.[fid];
        if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
        return `"${String(val ?? '').replace(/"/g, '""')}"`;
      }),
      r.consentGiven ? 'Sim' : 'Não',
      `"${new Date(r.createdAt).toLocaleString('pt-PT')}"`,
      r.gamesPlayed || 0,
      r.bestScore || 0,
      r.bestReactionMs || 0,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `leads_quiosque_agimus_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-5 bg-slate-950/90 backdrop-blur-md">
      <div 
        className="relative w-full max-w-5xl bg-[#090e1a] border-0 sm:border-2 rounded-none sm:rounded-2xl shadow-[0_0_50px_rgba(0,210,255,0.25)] flex flex-col h-[100dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden"
        style={{ borderColor: `${settingsDraft.branding.primaryColor}88` }}
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div 
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-lg"
              style={{ backgroundColor: settingsDraft.branding.primaryColor }}
            >
              {isCollaborator ? (
                <ClipboardList className="w-6 h-6 text-slate-950" />
              ) : (
                <ShieldCheck className="w-6 h-6 text-slate-950" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-display font-black text-white tracking-wide">
                  {isCollaborator
                    ? 'Dados Recolhidos & Ranking'
                    : 'Central do Modo Administrador'}
                </h2>
                {isCollaborator ? (
                  <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/60 text-[10px] font-mono-code font-bold text-cyan-300 uppercase">
                    COLABORADOR PADRÃO · {currentSession?.name}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/60 text-[10px] font-mono-code font-bold text-emerald-400">
                    {currentSession?.name ? `ADMIN · ${currentSession.name}` : 'NUVEM SINCRONIZADA'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {isCollaborator
                  ? 'Acesso exclusivo para consulta e exportação (PDF e Excel) das inscrições e ranking.'
                  : 'Personalização de cores, logotipo da empresa, cadastro de leads, fases, equipa e banco de dados.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isFullAdmin && (
              <>
                <span
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono-code font-bold border whitespace-nowrap ${
                    syncStatus === 'error'
                      ? 'bg-rose-950/80 border-rose-500/50 text-rose-300'
                      : syncStatus === 'saving' || syncStatus === 'pending'
                      ? 'bg-amber-950/70 border-amber-500/40 text-amber-300'
                      : 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                  }`}
                >
                  {syncStatus === 'saving'
                    ? 'Sincronizando...'
                    : syncStatus === 'pending'
                    ? 'Salvando...'
                    : syncStatus === 'error'
                    ? 'Erro na Nuvem'
                    : 'Auto-Save Nuvem'}
                </span>

                <button
                  type="button"
                  onClick={() => handleToggleScreenOrientationImmediate()}
                  className="px-3 py-2 flex items-center gap-1.5 text-xs font-bold rounded-lg border transition active:scale-95 whitespace-nowrap"
                  style={{
                    borderColor: `${settingsDraft.branding.primaryColor}66`,
                    backgroundColor: `${settingsDraft.branding.primaryColor}1a`,
                    color: settingsDraft.branding.primaryColor,
                  }}
                  title="Alternar o enquadramento de todo o aplicativo entre Na Vertical e Na Horizontal"
                >
                  {currentScreenOrientation === 'vertical' ? (
                    <Smartphone className="w-3.5 h-3.5" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {currentScreenOrientation === 'vertical' ? 'Ecrã: Na Vertical' : 'Ecrã: Na Horizontal'}
                  </span>
                </button>

                <button
                  onClick={handleSaveAll}
                  className="px-4 py-2 flex items-center gap-1.5 text-xs font-bold text-white rounded-lg transition shadow-md active:scale-95"
                  style={{
                    backgroundColor: settingsDraft.branding.primaryColor,
                    boxShadow: `0 0 15px ${settingsDraft.branding.primaryColor}55`,
                  }}
                >
                  <Save className="w-3.5 h-3.5 text-slate-950" />
                  <span className="text-slate-950 font-bold">Salvar na Nuvem</span>
                </button>
              </>
            )}

            <button
              onClick={handleSafeLogout}
              className="px-3 py-2 text-xs font-semibold text-rose-300 hover:text-white bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800 rounded-lg transition"
              title="Sair da sessão"
            >
              Sair
            </button>

            <button
              onClick={handleSafeClose}
              className="p-2 text-slate-400 hover:text-white bg-slate-900 border border-slate-800 rounded-lg transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notification Toast */}
        {notification && (
          <div
            className={`mx-4 mt-3 p-2.5 rounded-xl text-xs flex items-center gap-2 ${
              notificationType === 'error'
                ? 'bg-rose-950/90 border border-rose-500/60 text-rose-200'
                : 'bg-emerald-950/90 border border-emerald-500/60 text-emerald-300 animate-pulse'
            }`}
          >
            {notificationType === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{notification}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="px-4 pt-3 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto bg-slate-950/40">
          <button
            onClick={() => handleSwitchTab('data')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
              activeTab === 'data'
                ? 'border-cyan-400 text-cyan-400'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Dados &amp; Ranking ({registrations.length})</span>
          </button>

          {isFullAdmin && (
            <>
              <button
                onClick={() => handleSwitchTab('branding')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'branding'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Palette className="w-4 h-4" />
                <span>Cores &amp; Logotipo</span>
              </button>

              <button
                onClick={() => handleSwitchTab('layout')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'layout'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <LayoutTemplate className="w-4 h-4" />
                <span>Textos &amp; Layout Total</span>
              </button>

              <button
                onClick={() => handleSwitchTab('mobile')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'mobile'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Dispositivos Móveis</span>
              </button>

              <button
                onClick={() => handleSwitchTab('registration')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'registration'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Config. Inscrição</span>
              </button>

              <button
                onClick={() => handleSwitchTab('levels')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'levels'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>Editor de Fases (1 a 6)</span>
              </button>

              <button
                onClick={() => handleSwitchTab('image')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'image'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span>Cenário &amp; Alvos</span>
              </button>

              <button
                onClick={() => handleSwitchTab('endgame')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'endgame'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Award className="w-4 h-4" />
                <span>Imagem Fim de Jogo</span>
              </button>

              <button
                onClick={() => handleSwitchTab('slides')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'slides'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Film className="w-4 h-4" />
                <span>Slides (Tela Ociosa)</span>
              </button>

              <button
                onClick={() => handleSwitchTab('leaderboard')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'leaderboard'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Trophy className="w-4 h-4" />
                <span>Gestão do Ranking</span>
              </button>

              <button
                onClick={() => handleSwitchTab('security')}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  activeTab === 'security'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Key className="w-4 h-4" />
                <span>Equipa &amp; Segurança</span>
              </button>
            </>
          )}
        </div>

        {/* Tab Contents */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* TAB 0: DADOS RECOLHIDOS DE INSCRIÇÃO & RANKING (ADMIN & COLABORADOR PADRÃO) */}
          {activeTab === 'data' && (
            <DataCollectionTab
              registrations={registrations}
              leaderboardEntries={leaderboardEntries}
              configuredCustomFields={settingsDraft.registration.customFields || []}
              companyName={settingsDraft.logo.companyName || 'AGIMUS'}
              logoUrl={settingsDraft.logo.enabled ? settingsDraft.logo.logoUrl : ''}
              primaryColor={settingsDraft.branding.primaryColor}
              pdfConfig={settingsDraft.pdfReportConfig}
              onUpdatePdfConfig={(cfg) =>
                setSettingsDraft((prev) => ({ ...prev, pdfReportConfig: cfg }))
              }
              onSavePdfConfig={async (cfg) => {
                const updated = { ...settingsDraftRef.current, pdfReportConfig: cfg };
                settingsDraftRef.current = updated;
                setSettingsDraft(updated);
                const res = onSaveAdminPatch
                  ? await onSaveAdminPatch({ pdfReportConfig: cfg })
                  : await flushChangesToCloud(updated, { silent: true });
                if (res?.settings) {
                  baseSettingsRef.current = res.settings;
                }
                if (res && !res.synced) {
                  showToast(`Salvo localmente, erro ao sincronizar PDF na nuvem: ${res.error || ''}`, 'error');
                } else {
                  showToast('Modelo de cabeçalho do PDF salvo na nuvem!');
                }
              }}
              isFullAdmin={isFullAdmin}
              onDeleteRegistration={onDeleteRegistration}
              onClearRegistrations={onClearRegistrations}
              onDeleteLeaderboardEntry={onDeleteLeaderboardEntry}
              onNotify={showToast}
            />
          )}

          {/* TAB 1: CORES & LOGOTIPO DA EMPRESA */}
          {isFullAdmin && activeTab === 'branding' && (
            <div className="space-y-6">
              {/* Theme presets */}
              <div>
                <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-cyan-400" />
                  <span>Paletas de Cores Prontas (Presets de Marca)</span>
                </h3>
                <p className="text-xs text-slate-400 mb-4">
                  Escolha um tema ou personalize livremente as cores hexadecimais para coincidir com a identidade da sua empresa.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {THEME_PRESETS.map((p) => {
                    const isSelected = settingsDraft.branding.themePreset === p.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => handleApplyPreset(p.id)}
                        className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                          isSelected
                            ? 'bg-slate-900 border-2 shadow-lg scale-[1.02]'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 hover:bg-slate-900/50'
                        }`}
                        style={{
                          borderColor: isSelected ? p.primary : undefined,
                        }}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-white font-display">
                            {p.name}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold uppercase"
                            style={{ backgroundColor: `${p.primary}33`, color: p.primary }}
                          >
                            {p.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mb-3">{p.description}</p>
                        <div className="flex items-center gap-2">
                          <div
                            className="w-5 h-5 rounded-md border border-white/20 shadow-sm"
                            style={{ backgroundColor: p.primary }}
                            title="Cor Primária"
                          />
                          <div
                            className="w-5 h-5 rounded-md border border-white/20 shadow-sm"
                            style={{ backgroundColor: p.secondary }}
                            title="Cor Secundária"
                          />
                          <div
                            className="w-5 h-5 rounded-md border border-white/20 shadow-sm"
                            style={{ backgroundColor: p.background }}
                            title="Cor de Fundo"
                          />
                          {isSelected && (
                            <span className="ml-auto text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                              <Check className="w-3 h-3" /> ATIVO
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Custom Color Pickers */}
              <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                  Cores Personalizadas (Hexadecimal)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Primary Color */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                      Cor Primária (Botões, Destaques):
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settingsDraft.branding.primaryColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              primaryColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.branding.primaryColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              primaryColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>

                  {/* Secondary Color */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                      Cor Secundária (Bordas, Gradientes):
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settingsDraft.branding.secondaryColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              secondaryColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.branding.secondaryColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              secondaryColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>

                  {/* Background Color */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                      Cor de Fundo da Aplicação:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settingsDraft.branding.backgroundColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              backgroundColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.branding.backgroundColor}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              backgroundColor: e.target.value,
                              themePreset: 'custom',
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>

                  {/* Header Background Color */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                      Cor de Fundo do Cabeçalho:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settingsDraft.branding.headerBgColor || '#060a14'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              headerBgColor: e.target.value,
                            },
                          }))
                        }
                        className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.branding.headerBgColor || '#060a14'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              headerBgColor: e.target.value,
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>
                </div>

                {/* Play Button Custom Colors */}
                <div className="pt-4 border-t border-slate-800/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                        Cor dos Botões de Jogar
                      </h5>
                      <p className="text-[11px] text-slate-400">
                        Define a cor de destaque e a cor do texto dos botões &quot;Começar Jogo&quot; / &quot;Jogar&quot;.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: {
                            ...prev.uiCustomization,
                            playButtonColor: '',
                            playButtonTextColor: '#020617',
                          },
                        }))
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-900 border border-slate-700 rounded-lg transition"
                    >
                      Usar Cor Primária do Tema
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                        Cor do Botão de Jogar:
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={
                            settingsDraft.uiCustomization?.playButtonColor?.trim() ||
                            settingsDraft.branding.primaryColor
                          }
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                playButtonColor: e.target.value,
                              },
                            }))
                          }
                          className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                        />
                        <input
                          type="text"
                          value={settingsDraft.uiCustomization?.playButtonColor ?? ''}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                playButtonColor: e.target.value,
                              },
                            }))
                          }
                          placeholder={settingsDraft.branding.primaryColor}
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                        Cor do Texto / Ícone do Botão:
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={settingsDraft.uiCustomization?.playButtonTextColor?.trim() || '#020617'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                playButtonTextColor: e.target.value,
                              },
                            }))
                          }
                          className="w-9 h-9 rounded-lg cursor-pointer bg-transparent border-0 shrink-0"
                        />
                        <input
                          type="text"
                          value={settingsDraft.uiCustomization?.playButtonTextColor ?? '#020617'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                playButtonTextColor: e.target.value,
                              },
                            }))
                          }
                          placeholder="#020617"
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-300">Pré-visualização:</span>
                      <div
                        className="px-4 py-2 rounded-xl text-xs font-display font-black uppercase tracking-wider text-center shadow-lg"
                        style={{
                          backgroundColor:
                            settingsDraft.uiCustomization?.playButtonColor?.trim() ||
                            settingsDraft.branding.primaryColor,
                          color: settingsDraft.uiCustomization?.playButtonTextColor?.trim() || '#020617',
                        }}
                      >
                        ▶ {settingsDraft.uiCustomization?.startButtonText?.trim() || 'COMEÇAR JOGO'}
                      </div>
                    </div>
                  </div>

                  {/* Quick swatches */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-slate-400">Cores rápidas:</span>
                    {[
                      { bg: '#22c55e', fg: '#ffffff', label: 'Verde' },
                      { bg: '#00d2ff', fg: '#020617', label: 'Ciano' },
                      { bg: '#ec4899', fg: '#ffffff', label: 'Rosa' },
                      { bg: '#f59e0b', fg: '#020617', label: 'Laranja' },
                      { bg: '#ef4444', fg: '#ffffff', label: 'Vermelho' },
                      { bg: '#6366f1', fg: '#ffffff', label: 'Índigo' },
                      { bg: '#ffffff', fg: '#020617', label: 'Branco' },
                    ].map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            uiCustomization: {
                              ...prev.uiCustomization,
                              playButtonColor: sw.bg,
                              playButtonTextColor: sw.fg,
                            },
                          }))
                        }
                        className="px-2 py-1 rounded-md text-[10px] font-bold border border-white/15 transition hover:scale-105"
                        style={{ backgroundColor: sw.bg, color: sw.fg }}
                      >
                        {sw.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* PERSONALIZAÇÃO DO CABEÇALHO (BARRA SUPERIOR / TOPO) */}
              <div className="p-4 sm:p-5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center gap-2">
                  <PanelTop className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                    Personalização do Cabeçalho (Barra Superior / Topo)
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'glass' as const,
                      title: 'Translúcido com Desfoque',
                      desc: 'Glassmorphism com efeito blur e transparência moderna.',
                    },
                    {
                      id: 'solid' as const,
                      title: 'Cor Sólida Opaca',
                      desc: 'Fundo 100% preenchido pela cor selecionada.',
                    },
                    {
                      id: 'neon_gradient' as const,
                      title: 'Gradiente Fluido Neon',
                      desc: 'Mistura fluida com a cor primária de destaque.',
                    },
                  ].map((option) => {
                    const currentStyle = settingsDraft.branding.headerStyle || 'glass';
                    const isSelected = currentStyle === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              headerStyle: option.id,
                            },
                          }))
                        }
                        className={`text-left p-3.5 rounded-xl border transition flex flex-col justify-between ${
                          isSelected
                            ? 'bg-slate-900/95 shadow-lg'
                            : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 hover:bg-slate-900/40'
                        }`}
                        style={{
                          borderColor: isSelected ? settingsDraft.branding.primaryColor : undefined,
                          boxShadow: isSelected
                            ? `0 0 18px ${settingsDraft.branding.primaryColor}22`
                            : undefined,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-white">{option.title}</span>
                          {isSelected && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: settingsDraft.branding.primaryColor }}
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">{option.desc}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Live Header Preview */}
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-semibold text-slate-300">
                    Pré-visualização do Cabeçalho:
                  </div>
                  {(() => {
                    const pColor = settingsDraft.branding.primaryColor || '#00d2ff';
                    const hBg = settingsDraft.branding.headerBgColor || '#060a14';
                    const hStyle = settingsDraft.branding.headerStyle || 'glass';
                    const previewStyle: React.CSSProperties =
                      hStyle === 'solid'
                        ? {
                            backgroundColor: hBg,
                            borderColor: `${pColor}44`,
                          }
                        : hStyle === 'neon_gradient'
                        ? {
                            backgroundColor: hBg,
                            backgroundImage: `linear-gradient(90deg, ${hBg} 0%, ${pColor}33 50%, ${hBg} 100%)`,
                            borderColor: `${pColor}66`,
                          }
                        : {
                            backgroundColor: `${hBg}d9`,
                            backdropFilter: 'blur(12px)',
                            borderColor: 'rgba(51, 65, 85, 0.7)',
                          };

                    return (
                      <div
                        className="w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 transition-all"
                        style={previewStyle}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {settingsDraft.logo.enabled && settingsDraft.logo.logoUrl ? (
                            <img
                              src={settingsDraft.logo.logoUrl}
                              alt="Logo Preview"
                              className="h-12 max-w-[190px] object-contain bg-transparent"
                            />
                          ) : (
                            <div
                              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                              style={{ backgroundColor: pColor }}
                            >
                              <Zap className="w-4 h-4 text-slate-950" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-display font-black text-white tracking-wider truncate">
                              {settingsDraft.logo.companyName || 'AGIMUS'}
                            </div>
                            <div className="text-[9px] text-slate-400 font-mono-code truncate uppercase">
                              {settingsDraft.logo.subTitle || 'QUIOSQUE DE REAÇÃO RÁPIDA'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="px-3 py-1 rounded-md text-[11px] font-bold text-slate-950"
                            style={{ backgroundColor: pColor }}
                          >
                            Jogar
                          </span>
                          <span className="px-3 py-1 rounded-md text-[11px] font-semibold text-slate-300 bg-slate-900/80 border border-slate-700">
                            Ranking
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* FUNDO DO APLICATIVO (PADRÃO VISUAL & IMAGEM DE FUNDO) */}
              <div className="p-4 sm:p-5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center gap-2">
                  <Grid3X3 className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                    Fundo do Aplicativo (Padrão Visual &amp; Imagem de Fundo)
                  </h4>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {[
                    { id: 'grid' as const, label: 'Grelha Sci-Fi', icon: Grid3X3 },
                    { id: 'dots' as const, label: 'Pontos Tech', icon: CircleDot },
                    { id: 'aurora' as const, label: 'Brilho Aurora', icon: Sparkles },
                    { id: 'solid' as const, label: 'Sólido Limpo', icon: Square },
                    { id: 'image' as const, label: 'Foto / Imagem', icon: Upload },
                  ].map((pat) => {
                    const Icon = pat.icon;
                    const currentPattern = settingsDraft.branding.backgroundPattern || 'solid';
                    const isSelected = currentPattern === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            branding: {
                              ...prev.branding,
                              backgroundPattern: pat.id,
                            },
                          }))
                        }
                        className={`p-3.5 rounded-xl border transition flex flex-col items-center justify-center gap-2 text-center ${
                          isSelected
                            ? 'bg-slate-900 text-white shadow-lg'
                            : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-white'
                        }`}
                        style={{
                          borderColor: isSelected ? settingsDraft.branding.primaryColor : undefined,
                          color: isSelected ? settingsDraft.branding.primaryColor : undefined,
                        }}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="text-xs font-bold">{pat.label}</span>
                      </button>
                    );
                  })}
                </div>

                {(settingsDraft.branding.backgroundPattern || 'solid') === 'image' && (
                  <div className="p-4 bg-slate-900/70 border border-slate-800 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-white">
                          Imagem de Fundo Personalizada
                        </div>
                        <div className="text-[11px] text-slate-400">
                          A imagem será exibida em tela inteira atrás da arena e menus.
                        </div>
                      </div>
                      {settingsDraft.branding.backgroundImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              branding: { ...prev.branding, backgroundImageUrl: '' },
                            }))
                          }
                          className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remover Imagem</span>
                        </button>
                      )}
                    </div>

                    {settingsDraft.branding.backgroundImageUrl && (
                      <div className="w-full h-28 rounded-lg overflow-hidden border border-slate-700 bg-slate-950">
                        <img
                          src={settingsDraft.branding.backgroundImageUrl}
                          alt="Prévia do Fundo"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <input
                          ref={bgImageInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAppBgImageUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => bgImageInputRef.current?.click()}
                          className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-2 transition"
                        >
                          <Upload className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Carregar Imagem de Fundo</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={bgImageUrlInput}
                          onChange={(e) => setBgImageUrlInput(e.target.value)}
                          placeholder="Ou cole a URL da imagem..."
                          className="flex-1 px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                        <button
                          type="button"
                          onClick={handleApplyAppBgUrl}
                          className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-cyan-400"
                        >
                          Aplicar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* COMPANY LOGO SECTION (HEADER ONLY) */}
              <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Building className="w-4 h-4 text-cyan-400" />
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                        Logotipo do Cabeçalho (Barra Superior)
                      </h4>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Exibido apenas no cabeçalho superior (não aparece no fundo de tela). O fundo de tela e a marca d&apos;água são configurados separadamente.
                    </p>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 shrink-0">
                    <span>Exibir Logo no Cabeçalho:</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.logo.enabled}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          logo: { ...prev.logo, enabled: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Nome da Empresa / Marca:
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.logo.companyName}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          logo: { ...prev.logo, companyName: e.target.value },
                        }))
                      }
                      placeholder="Ex: AGIMUS"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-display"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Subtítulo / Descrição Curta:
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.logo.subTitle || ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          logo: { ...prev.logo, subTitle: e.target.value },
                        }))
                      }
                      placeholder="Ex: QUIOSQUE OFICIAL"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                </div>

                {/* Logo Size Slider & Transparent Preview */}
                <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className="min-w-[96px] h-16 border border-slate-700 rounded-lg flex items-center justify-center p-2 overflow-hidden"
                        style={{
                          backgroundImage:
                            'repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%)',
                          backgroundSize: '12px 12px',
                        }}
                      >
                        {settingsDraft.logo.logoUrl ? (
                          <img
                            src={settingsDraft.logo.logoUrl}
                            alt="Logo Preview"
                            className="max-h-full max-w-[160px] object-contain bg-transparent"
                          />
                        ) : (
                          <span className="text-[9px] text-slate-500 font-mono-code text-center">
                            Sem Logo
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">
                          Logotipo Transparente (Sem Fundo)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {settingsDraft.logo.logoUrl
                            ? 'Exibido com fundo transparente no cabeçalho e no slideshow'
                            : 'Usando badge textual padrão'}
                        </div>
                      </div>
                    </div>

                    {settingsDraft.logo.logoUrl && (
                      <button
                        onClick={() =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            logo: { ...prev.logo, logoUrl: '' },
                          }))
                        }
                        className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover Logo
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-slate-300 font-semibold">
                        Tamanho do Logotipo (Cabeçalho &amp; Slideshow):
                      </span>
                      <span className="font-mono-code font-bold text-cyan-400">
                        {settingsDraft.logo.logoSizePx ?? 64}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={120}
                      step={4}
                      value={settingsDraft.logo.logoSizePx ?? 64}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          logo: { ...prev.logo, logoSizePx: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Upload or Link for Logo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full py-2 px-3 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg flex items-center justify-center gap-1.5 transition"
                    >
                      <Upload className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Upload do Arquivo do Logo</span>
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={logoUrlInput}
                      onChange={(e) => setLogoUrlInput(e.target.value)}
                      placeholder="Ou cole a URL do Logo..."
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                    <button
                      onClick={handleApplyLogoUrl}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: TEXTOS, MARCA D'ÁGUA & LAYOUT TOTAL DO APP */}
          {activeTab === 'layout' && (
            <div className="space-y-6">
              {/* Screen Framing Selector: Vertical vs Horizontal */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    {currentScreenOrientation === 'vertical' ? (
                      <Smartphone className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <Monitor className="w-4 h-4 text-cyan-400" />
                    )}
                    <span>Enquadramento do Ecrã (Na Vertical ou Na Horizontal)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Escolha se todo o aplicativo deve ser enquadrado para um ecrã vertical (totem/retrato) ou horizontal (monitor/paisagem).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleScreenOrientationImmediate('vertical')}
                    className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                      currentScreenOrientation === 'vertical'
                        ? 'bg-slate-950 shadow-lg'
                        : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                    }`}
                    style={{
                      borderColor:
                        currentScreenOrientation === 'vertical'
                          ? settingsDraft.branding.primaryColor
                          : undefined,
                    }}
                  >
                    <div
                      className="w-8 h-11 rounded border-2 flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        borderColor:
                          currentScreenOrientation === 'vertical'
                            ? settingsDraft.branding.primaryColor
                            : '#475569',
                      }}
                    >
                      <Smartphone
                        className="w-4 h-4"
                        style={{
                          color:
                            currentScreenOrientation === 'vertical'
                              ? settingsDraft.branding.primaryColor
                              : '#94a3b8',
                        }}
                      />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          Na Vertical (Totem / Retrato)
                        </span>
                        {currentScreenOrientation === 'vertical' && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: settingsDraft.branding.primaryColor }}
                          />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Enquadra todo o aplicativo em formato vertical, preenchendo a altura total do ecrã.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleScreenOrientationImmediate('horizontal')}
                    className={`p-3.5 rounded-xl border text-left transition flex items-start gap-3 ${
                      currentScreenOrientation === 'horizontal'
                        ? 'bg-slate-950 shadow-lg'
                        : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                    }`}
                    style={{
                      borderColor:
                        currentScreenOrientation === 'horizontal'
                          ? settingsDraft.branding.primaryColor
                          : undefined,
                    }}
                  >
                    <div
                      className="w-11 h-8 rounded border-2 flex items-center justify-center shrink-0 mt-1"
                      style={{
                        borderColor:
                          currentScreenOrientation === 'horizontal'
                            ? settingsDraft.branding.primaryColor
                            : '#475569',
                      }}
                    >
                      <Monitor
                        className="w-4 h-4"
                        style={{
                          color:
                            currentScreenOrientation === 'horizontal'
                              ? settingsDraft.branding.primaryColor
                              : '#94a3b8',
                        }}
                      />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          Na Horizontal (Paisagem / Widescreen)
                        </span>
                        {currentScreenOrientation === 'horizontal' && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: settingsDraft.branding.primaryColor }}
                          />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Enquadra o aplicativo em formato largo para monitores, TVs e tablets na horizontal.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* 1-Click Presets */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    <LayoutTemplate className="w-4 h-4 text-cyan-400" />
                    <span>Modelos Prontos (1 Clique)</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Aplique instantaneamente o visual minimalista de evento (com marca d&apos;água, barra limpa e botão START) ou o modo Sala com Gato & Pragas, e depois ajuste qualquer detalhe abaixo.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleApplyFestivalPreset}
                    className="p-3.5 rounded-xl border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-950/50 text-left transition"
                  >
                    <div className="text-xs font-bold text-cyan-300">
                      Estilo Minimalista / Evento (Como Imagem)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Barra superior limpa apenas com o logotipo da empresa, título customizado e botão START.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleApplyLivingRoomPreset}
                    className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-950/25 hover:bg-amber-950/45 text-left transition"
                  >
                    <div className="text-xs font-bold text-amber-300">
                      Estilo Sala com Gato & Pragas
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Cenário doméstico com sofás, cadeirões, gatos andando e eliminação de pulgas, carraças, ovos e larvas.
                    </div>
                  </button>
                </div>
              </div>

              {/* App Title & Start Screen Texts */}
              <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                  Textos da Aplicação & Tela Inicial
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Título da Janela / Navegador:
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.uiCustomization?.appTitle || ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: { ...prev.uiCustomization, appTitle: e.target.value },
                        }))
                      }
                      placeholder="Ex: Kiosk Game - Pet Festival 2027"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Título Principal da Tela Inicial (deixe vazio para automático):
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.uiCustomization?.startHeadline || ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: { ...prev.uiCustomization, startHeadline: e.target.value },
                        }))
                      }
                      placeholder="Ex: PET FESTIVAL 2027"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-display"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Subtítulo / Instrução na Tela Inicial (deixe vazio para automático):
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.uiCustomization?.startSubtitle || ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: { ...prev.uiCustomization, startSubtitle: e.target.value },
                        }))
                      }
                      placeholder="Ex: Acerte as figuras que surgem no ecrã o mais rápido possível para pontuar pelo seu tempo de reação!"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Texto do Botão Principal:
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.uiCustomization?.startButtonText || ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: { ...prev.uiCustomization, startButtonText: e.target.value },
                        }))
                      }
                      placeholder="Ex: START ou COMEÇAR JOGO"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-display font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Texto Auxiliar Abaixo do Botão (vazio para ocultar):
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.uiCustomization?.startHelperText ?? ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: { ...prev.uiCustomization, startHelperText: e.target.value },
                        }))
                      }
                      placeholder="Ex: Toque no botão para iniciar a contagem regressiva"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Cor dos Botões de Jogar:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={
                          settingsDraft.uiCustomization?.playButtonColor?.trim() ||
                          settingsDraft.branding.primaryColor
                        }
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            uiCustomization: {
                              ...prev.uiCustomization,
                              playButtonColor: e.target.value,
                            },
                          }))
                        }
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.uiCustomization?.playButtonColor ?? ''}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            uiCustomization: {
                              ...prev.uiCustomization,
                              playButtonColor: e.target.value,
                            },
                          }))
                        }
                        placeholder={settingsDraft.branding.primaryColor}
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Cor do Texto do Botão de Jogar:
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settingsDraft.uiCustomization?.playButtonTextColor?.trim() || '#020617'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            uiCustomization: {
                              ...prev.uiCustomization,
                              playButtonTextColor: e.target.value,
                            },
                          }))
                        }
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.uiCustomization?.playButtonTextColor ?? '#020617'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            uiCustomization: {
                              ...prev.uiCustomization,
                              playButtonTextColor: e.target.value,
                            },
                          }))
                        }
                        placeholder="#020617"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Background Watermark (Independent from Header Logo) */}
              <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Marca d&apos;Água no Fundo da Tela (Independente do Cabeçalho)
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Exibe uma imagem exclusiva e translúcida atrás da página. Configurada separadamente do logotipo do cabeçalho.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(settingsDraft.uiCustomization?.watermarkEnabled)}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        uiCustomization: {
                          ...prev.uiCustomization,
                          watermarkEnabled: e.target.checked,
                          watermarkUseCompanyLogo: false,
                        },
                      }))
                    }
                    className="w-5 h-5 accent-cyan-400 cursor-pointer shrink-0"
                  />
                </div>

                {settingsDraft.uiCustomization?.watermarkEnabled && (
                  <div className="space-y-3 pt-3 border-t border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-slate-950 border border-slate-700 rounded-lg flex items-center justify-center p-1 overflow-hidden">
                          {settingsDraft.uiCustomization?.watermarkUrl ? (
                            <img
                              src={settingsDraft.uiCustomization.watermarkUrl}
                              alt="Prévia Marca d'Água"
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <span className="text-[9px] text-slate-500 font-mono-code text-center">
                              Vazio
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Imagem da Marca d&apos;Água de Fundo
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {settingsDraft.uiCustomization?.watermarkUrl
                              ? 'Imagem exclusiva de fundo carregada'
                              : 'Nenhuma imagem de fundo selecionada'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        {settingsDraft.uiCustomization?.watermarkUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                uiCustomization: {
                                  ...prev.uiCustomization,
                                  watermarkUrl: '',
                                  watermarkUseCompanyLogo: false,
                                },
                              }))
                            }
                            className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remover</span>
                          </button>
                        )}

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-400">
                            Opacidade: {Math.round((settingsDraft.uiCustomization?.watermarkOpacity ?? 0.08) * 100)}%
                          </span>
                          <input
                            type="range"
                            min={2}
                            max={35}
                            value={Math.round((settingsDraft.uiCustomization?.watermarkOpacity ?? 0.08) * 100)}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                uiCustomization: {
                                  ...prev.uiCustomization,
                                  watermarkOpacity: Number(e.target.value) / 100,
                                },
                              }))
                            }
                            className="w-28 accent-cyan-400"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <input
                          ref={watermarkInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleWatermarkUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => watermarkInputRef.current?.click()}
                          className="w-full py-2 px-3 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg flex items-center justify-center gap-1.5 transition"
                        >
                          <Upload className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Carregar Imagem para Fundo (Marca d&apos;Água)</span>
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={watermarkUrlInput}
                          onChange={(e) => setWatermarkUrlInput(e.target.value)}
                          placeholder="Ou cole a URL da imagem de fundo..."
                          className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!watermarkUrlInput.trim()) return;
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                watermarkEnabled: true,
                                watermarkUseCompanyLogo: false,
                                watermarkUrl: watermarkUrlInput.trim(),
                              },
                            }));
                            setWatermarkUrlInput('');
                            showToast('URL da marca d\'água de fundo aplicada!');
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition"
                        >
                          Aplicar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Visibility Toggles for Entire App */}
              <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Visibilidade dos Elementos da Interface
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Oculte ou exiba barras, menus, botões de áudio e atalhos de administrador. (O painel abre sempre com <kbd className="px-1 py-0.2 bg-slate-800 rounded text-cyan-300 font-mono-code">ALT+C</kbd> ou segurando o logotipo por 1,5s).
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: {
                            ...prev.uiCustomization,
                            minimalNavbar: true,
                            showNavbarTabs: false,
                            showNavbarRegistrationButton: false,
                            showNavbarStars: false,
                            showNavbarSoundButton: false,
                            showFramelessButton: false,
                            showNavbarAdminBadge: false,
                            showNavbarPlayerBadge: false,
                            showInstallFramelessInStart: false,
                            showHudSoundButton: false,
                            showHudAdminControls: false,
                            showBottomAdminBar: false,
                          },
                        }));
                        showToast('Controles extras ocultados! Clique em "Salvar na Nuvem" para aplicar.');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-950/60 hover:bg-cyan-900/60 border border-cyan-500/40 text-cyan-300 transition"
                    >
                      Ocultar Todos Extras (Tela Limpa)
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSettingsDraft((prev) => ({
                          ...prev,
                          uiCustomization: {
                            ...prev.uiCustomization,
                            showNavbarTabs: true,
                            showNavbarRegistrationButton: true,
                            showNavbarAdminBadge: true,
                            showHudAdminControls: true,
                            showBottomAdminBar: true,
                          },
                        }));
                        showToast('Controles de Administrador ativados para visualização.');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
                    >
                      Exibir Controles Admin
                    </button>
                  </div>
                </div>

                {/* Subgrupo 1: Barra Superior (Cabeçalho) */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 font-mono-code">
                    Barra Superior (Cabeçalho)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {(
                      [
                        ['showNavbar', 'Exibir Barra Superior (Logotipo / Cabeçalho)'],
                        ['showNavbarTabs', 'Abas de Navegação (Jogar, Fases, Ranking, Prêmios)'],
                        ['showNavbarRegistrationButton', 'Botão "Inscrição" no Cabeçalho'],
                        ['showNavbarStars', 'Contador de Estrelas (★) no Cabeçalho'],
                        ['showNavbarSoundButton', 'Botão de Áudio no Cabeçalho'],
                        ['showNavbarAdminBadge', 'Botão Verde "ADMIN" no Cabeçalho'],
                        ['showNavbarPlayerBadge', 'Crachá do Jogador (Nome / Bandeira) no Cabeçalho'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between gap-3 p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg cursor-pointer hover:border-slate-700"
                      >
                        <span className="text-slate-200">{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settingsDraft.uiCustomization?.[key])}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Subgrupo 2: Arena, Tela Inicial & Barra Inferior */}
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300 font-mono-code">
                    Arena, Tela Inicial &amp; Barra Inferior
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {(
                      [
                        ['showHudStageInfo', 'Info da Fase no Topo da Arena'],
                        ['showHudMetrics', 'Métricas (Reação, Combo, Precisão e Pontos)'],
                        ['showHudSoundButton', 'Botão de Áudio no Topo da Arena'],
                        ['showHudAdminControls', 'Botões "PAINEL" e "Reiniciar" no Topo da Arena'],
                        ['showBottomAdminBar', 'Barra Inferior de Fases &amp; Atalhos Admin'],
                        ['showStartStageMetadata', 'Fase e Alvos na Tela Inicial'],
                        ['showStartPestLegend', 'Miniaturas das Pragas na Tela Inicial'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center justify-between gap-3 p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg cursor-pointer hover:border-slate-700"
                      >
                        <span className="text-slate-200">{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settingsDraft.uiCustomization?.[key])}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              uiCustomization: {
                                ...prev.uiCustomization,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* PWA Standalone Installation Card */}
              <div className="p-5 bg-slate-900/90 border border-cyan-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-cyan-400" />
                    <span>Instalar Aplicativo (Sem Barra do Browser)</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Instale o jogo no Android, iPhone/iPad ou Windows/Mac como aplicativo nativo (PWA) para abrir em tela cheia sem a barra de endereços do navegador.
                  </p>
                </div>
                <div className="shrink-0">
                  <PWAInstallButton
                    primaryColor={settingsDraft.branding.primaryColor || '#00d2ff'}
                    showFallbackGuide
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB: DISPOSITIVOS MÓVEIS (CELULARES & TABLETS) */}
          {activeTab === 'mobile' && (
            <div className="space-y-6">
              {/* Master Mobile Optimization Toggle */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-cyan-400" />
                    <span>Configuração para Celulares e Tablets</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Ajuste o tamanho dos alvos para toque com o dedo, tolerância extra, HUD compacto, vibração tátil e atalho secreto do Admin sem teclado.
                  </p>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl">
                  <span className="text-xs font-bold text-white">
                    {settingsDraft.mobileConfig?.enabled !== false ? 'Ativo' : 'Desativado'}
                  </span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.mobileConfig?.enabled !== false}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        mobileConfig: {
                          ...prev.mobileConfig,
                          enabled: e.target.checked,
                        },
                      }))
                    }
                    className="w-5 h-5 accent-cyan-400 cursor-pointer"
                  />
                </label>
              </div>

              {/* 1-Click Mobile Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsDraft((prev) => ({
                      ...prev,
                      mobileConfig: {
                        ...prev.mobileConfig,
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
                    }));
                    setMobilePreviewOrientation('portrait');
                    showToast('Predefinição Smartphone Retrato aplicada!');
                  }}
                  className="p-3.5 rounded-xl border border-cyan-500/40 bg-cyan-950/25 hover:bg-cyan-950/45 text-left transition flex items-start gap-3"
                >
                  <Smartphone className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-cyan-300">
                      Perfil Smartphone (Retrato / 1 Mão)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alvos +25% maiores, +150ms no toque, HUD compacto, vibração e altura adaptativa.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsDraft((prev) => ({
                      ...prev,
                      mobileConfig: {
                        ...prev.mobileConfig,
                        enabled: true,
                        targetSizeMultiplier: 1.15,
                        extraReactionTimeMs: 100,
                        arenaHeightMode: 'auto',
                        compactHudOnMobile: true,
                        hideCrosshairOnTouch: true,
                        hapticFeedback: true,
                        mobileTouchGestureAdmin: true,
                        recommendedOrientation: 'landscape',
                      },
                    }));
                    setMobilePreviewOrientation('landscape');
                    showToast('Predefinição Tablet / Paisagem aplicada!');
                  }}
                  className="p-3.5 rounded-xl border border-indigo-500/40 bg-indigo-950/25 hover:bg-indigo-950/45 text-left transition flex items-start gap-3"
                >
                  <Tablet className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-indigo-300">
                      Perfil Tablet / Paisagem (Recomendado p/ Sala)
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alvos +15%, +100ms e aviso amigável para girar o celular na horizontal.
                    </div>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left Column: Sliders & Toggles */}
                <div className="lg:col-span-7 space-y-4">
                  {/* Touch Target Size & Timing */}
                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Precisão de Toque &amp; Velocidade no Celular
                    </h4>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-300 font-semibold">
                          Escala dos Alvos no Toque:
                        </span>
                        <span className="font-mono-code font-bold text-cyan-400">
                          {Math.round((settingsDraft.mobileConfig?.targetSizeMultiplier ?? 1.25) * 100)}% (
                          {(settingsDraft.mobileConfig?.targetSizeMultiplier ?? 1.25).toFixed(2)}x)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={1.6}
                        step={0.05}
                        value={settingsDraft.mobileConfig?.targetSizeMultiplier ?? 1.25}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            mobileConfig: {
                              ...prev.mobileConfig,
                              targetSizeMultiplier: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500 mt-1 font-mono-code">
                        <span>1.0x (Original)</span>
                        <span>1.25x (Recomendado)</span>
                        <span>1.6x (Extra Grande)</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-300 font-semibold">
                          Tolerância Extra de Tempo no Celular:
                        </span>
                        <span className="font-mono-code font-bold text-emerald-400">
                          +{settingsDraft.mobileConfig?.extraReactionTimeMs ?? 150}ms
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={500}
                        step={50}
                        value={settingsDraft.mobileConfig?.extraReactionTimeMs ?? 150}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            mobileConfig: {
                              ...prev.mobileConfig,
                              extraReactionTimeMs: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-emerald-400 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] text-slate-500 mt-1 font-mono-code">
                        <span>0ms (Igual Desktop)</span>
                        <span>+150ms</span>
                        <span>+500ms</span>
                      </div>
                    </div>
                  </div>

                  {/* Layout & Orientation */}
                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Tela &amp; Orientação no Dispositivo Móvel
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                          Altura da Arena (Tela Inicial):
                        </label>
                        <select
                          value={settingsDraft.mobileConfig?.arenaHeightMode || 'auto'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              mobileConfig: {
                                ...prev.mobileConfig,
                                arenaHeightMode: e.target.value as 'auto' | 'compact' | 'tall',
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        >
                          <option value="auto">Automática (Preenche a Tela)</option>
                          <option value="compact">Compacta (400px)</option>
                          <option value="tall">Alta (540px)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                          Orientação Recomendada:
                        </label>
                        <select
                          value={settingsDraft.mobileConfig?.recommendedOrientation || 'any'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              mobileConfig: {
                                ...prev.mobileConfig,
                                recommendedOrientation: e.target.value as 'any' | 'portrait' | 'landscape',
                              },
                            }))
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        >
                          <option value="any">Qualquer (Retrato ou Paisagem)</option>
                          <option value="portrait">Vertical (Retrato)</option>
                          <option value="landscape">Horizontal (Paisagem)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
                      {(
                        [
                          ['compactHudOnMobile', 'HUD Compacto durante o jogo'],
                          ['hideCrosshairOnTouch', 'Ocultar mira ao tocar na tela'],
                          ['hapticFeedback', 'Vibração tátil nos acertos'],
                          ['mobileTouchGestureAdmin', 'Abrir Admin ao segurar/tocar 5x logo'],
                        ] as const
                      ).map(([key, label]) => (
                        <label
                          key={key}
                          className="flex items-center justify-between gap-2 p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg cursor-pointer hover:border-slate-700"
                        >
                          <span className="text-slate-200 text-[11px]">{label}</span>
                          <input
                            type="checkbox"
                            checked={settingsDraft.mobileConfig?.[key] !== false}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                mobileConfig: {
                                  ...prev.mobileConfig,
                                  [key]: e.target.checked,
                                },
                              }))
                            }
                            className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Mobile Device Preview */}
                <div className="lg:col-span-5 p-4 bg-slate-950/80 border border-slate-800 rounded-xl flex flex-col items-center justify-between gap-3">
                  <div className="w-full flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white font-display uppercase tracking-wider">
                      Prévia Mobile
                    </span>
                    <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setMobilePreviewOrientation('portrait')}
                        className={`px-2 py-1 text-[10px] font-semibold rounded transition ${
                          mobilePreviewOrientation === 'portrait'
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Retrato
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobilePreviewOrientation('landscape')}
                        className={`px-2 py-1 text-[10px] font-semibold rounded transition ${
                          mobilePreviewOrientation === 'landscape'
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Paisagem
                      </button>
                    </div>
                  </div>

                  {/* Phone Mockup */}
                  <div
                    className={`border-[3px] border-slate-700 rounded-[24px] overflow-hidden shadow-2xl flex flex-col transition-all ${
                      mobilePreviewOrientation === 'portrait' ? 'w-[220px] h-[390px]' : 'w-full max-w-[330px] h-[205px]'
                    }`}
                    style={{ backgroundColor: settingsDraft.branding.backgroundColor || '#070c18' }}
                  >
                    {/* Simulated Mobile Header */}
                    <div
                      className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between shrink-0"
                      style={{
                        backgroundColor: settingsDraft.branding.headerBgColor || '#060a14',
                      }}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {settingsDraft.logo.enabled && settingsDraft.logo.logoUrl ? (
                          <img
                            src={settingsDraft.logo.logoUrl}
                            alt="Logo"
                            className="h-6 max-w-[100px] object-contain bg-transparent"
                          />
                        ) : (
                          <div
                            className="w-4 h-4 rounded flex items-center justify-center text-[8px] font-black text-slate-950 shrink-0"
                            style={{ backgroundColor: settingsDraft.branding.primaryColor }}
                          >
                            A
                          </div>
                        )}
                        <span className="text-[10px] font-bold text-white truncate">
                          {settingsDraft.logo.companyName || 'AGIMUS'}
                        </span>
                      </div>
                    </div>

                    {/* Simulated Mobile Arena Ready Screen */}
                    <div className="relative flex-1 p-3 flex flex-col items-center justify-center text-center overflow-hidden">
                      {settingsDraft.sceneConfig?.mode === 'living_room_pests' && (
                        <img
                          src={
                            settingsDraft.sceneConfig.customBackgroundUrl ||
                            getRoomSceneImage(
                              settingsDraft.sceneConfig?.roomTheme,
                              mobilePreviewOrientation === 'portrait'
                            )
                          }
                          alt=""
                          className="absolute inset-0 w-full h-full object-cover opacity-40"
                        />
                      )}
                      <div className="relative z-10 flex flex-col items-center gap-1.5">
                        <div className="text-[11px] font-display font-black text-white leading-tight">
                          {settingsDraft.uiCustomization?.startHeadline?.trim() ||
                            (settingsDraft.sceneConfig?.mode === 'living_room_pests'
                              ? 'ELIMINE AS PRAGAS DA SALA'
                              : 'ARENA DE REFLEXOS')}
                        </div>
                        <div
                          className="mt-1 px-4 py-1.5 rounded-lg text-[10px] font-display font-black shadow"
                          style={{
                            backgroundColor:
                              settingsDraft.uiCustomization?.playButtonColor?.trim() ||
                              settingsDraft.branding.primaryColor,
                            color:
                              settingsDraft.uiCustomization?.playButtonTextColor?.trim() ||
                              '#020617',
                          }}
                        >
                          {settingsDraft.uiCustomization?.startButtonText?.trim() || 'Começar Jogo'}
                        </div>
                        <div className="text-[8px] text-slate-300 font-mono-code mt-0.5">
                          Alvo {Math.round((settingsDraft.mobileConfig?.targetSizeMultiplier ?? 1.25) * 100)}% · +
                          {settingsDraft.mobileConfig?.extraReactionTimeMs ?? 150}ms
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-400 text-center leading-relaxed">
                    No celular sem teclado, segure o logotipo por <strong>1,5s</strong> ou toque <strong>5x rápidas</strong> para abrir este painel.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INSCRIÇÕES & CAPTURA DE DADOS NA BASE DE DADOS */}
          {isFullAdmin && activeTab === 'registration' && (
            <div className="space-y-6">
              {/* Gate & Frequency Settings */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-cyan-400" />
                      <span>Capturar Dados do Jogador ao Iniciar o Jogo</span>
                      {settingsDraft.registration.enabled && (
                        <span className="px-1.5 py-0.2 bg-cyan-400 text-slate-950 text-[9px] font-bold rounded">
                          ATIVO NA BASE DE DADOS
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Quando ativado, os campos configurados abaixo são solicitados ao clicar em começar e gravados automaticamente no Firestore.
                    </div>
                  </div>

                  <input
                    type="checkbox"
                    checked={settingsDraft.registration.enabled}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        registration: { ...prev.registration, enabled: e.target.checked },
                      }))
                    }
                    className="w-5 h-5 accent-cyan-500 cursor-pointer shrink-0"
                  />
                </div>

                {settingsDraft.registration.enabled && (
                  <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, captureFrequency: 'once_per_session' },
                        }))
                      }
                      className={`p-3 rounded-xl border text-left transition ${
                        settingsDraft.registration.captureFrequency === 'once_per_session'
                          ? 'bg-cyan-950/40 border-cyan-400'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">1x por Sessão (Jogador Único)</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Pede os dados apenas na primeira partida; o mesmo jogador pode jogar várias vezes seguidas.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, captureFrequency: 'every_game' },
                        }))
                      }
                      className={`p-3 rounded-xl border text-left transition ${
                        (settingsDraft.registration.captureFrequency || 'every_game') === 'every_game'
                          ? 'bg-cyan-950/40 border-cyan-400'
                          : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">A Cada Nova Partida (Modo Quiosque)</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Solicita os dados sempre que um novo visitante inicia o jogo no estande / tablet.
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* Modal Header, Form Texts & Start Button */}
              <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                    Cabeçalho, Textos &amp; Botão da Ficha de Inscrição
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Configure ou oculte o cabeçalho superior (logo/nome/selo), o título, o consentimento e o botão de iniciar partida.
                  </p>
                </div>

                {/* Visibility Checkboxes for Header & Title Block */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer">
                    <span className="text-slate-200">Exibir Cabeçalho do Topo</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.registration.showModalHeader !== false}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, showModalHeader: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer">
                    <span className="text-slate-200">Exibir Logo no Topo</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.registration.showHeaderLogo !== false}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, showHeaderLogo: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer">
                    <span className="text-slate-200">Exibir Nome &amp; Selo</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.registration.showHeaderCompanyText !== false}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, showHeaderCompanyText: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 cursor-pointer">
                    <span className="text-slate-200">Exibir Título &amp; Descrição</span>
                    <input
                      type="checkbox"
                      checked={settingsDraft.registration.showTitleAndDescription !== false}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, showTitleAndDescription: e.target.checked },
                        }))
                      }
                      className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Header Texts */}
                {settingsDraft.registration.showModalHeader !== false && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Nome no Topo (vazio = Nome da Empresa):
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.registration.headerTitle ?? ''}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, headerTitle: e.target.value },
                          }))
                        }
                        placeholder={settingsDraft.logo.companyName || 'AGIMUS'}
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Selo / Tag (deixe vazio para ocultar):
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.registration.headerBadgeText ?? 'QUIOSQUE OFICIAL'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, headerBadgeText: e.target.value },
                          }))
                        }
                        placeholder="Ex: QUIOSQUE OFICIAL"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Subtítulo do Topo (vazio para ocultar):
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.registration.headerSubtitle ?? 'Ficha de Inscrição do Participante'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, headerSubtitle: e.target.value },
                          }))
                        }
                        placeholder="Ex: Ficha de Inscrição do Participante"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                  </div>
                )}

                {/* Title & Description */}
                {settingsDraft.registration.showTitleAndDescription !== false && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Título do Formulário:
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.registration.title}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, title: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Subtítulo / Instrução:
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.registration.description}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, description: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                  </div>
                )}

                {/* Submit Button Customization */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Texto do Botão de Iniciar:
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.registration.submitButtonText ?? 'Iniciar Partida & Desafiar Reflexos!'}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, submitButtonText: e.target.value },
                        }))
                      }
                      placeholder="Iniciar Partida & Desafiar Reflexos!"
                      className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Cor do Botão (opcional):
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={
                          settingsDraft.registration.submitButtonColor?.trim() ||
                          settingsDraft.branding.primaryColor
                        }
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, submitButtonColor: e.target.value },
                          }))
                        }
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0 shrink-0"
                      />
                      <input
                        type="text"
                        value={settingsDraft.registration.submitButtonColor ?? ''}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, submitButtonColor: e.target.value },
                          }))
                        }
                        placeholder="Padrão (Cor Primária)"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Cor do Texto do Botão:
                    </label>
                    <select
                      value={settingsDraft.registration.submitButtonTextColor || '#020617'}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          registration: { ...prev.registration, submitButtonTextColor: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                    >
                      <option value="#020617">Escuro (Preto)</option>
                      <option value="#ffffff">Claro (Branco)</option>
                    </select>
                  </div>
                </div>

                {/* Standard Fields toggle grid */}
                <div className="space-y-2 pt-3 border-t border-slate-800">
                  <div className="text-[11px] font-bold text-cyan-300 uppercase font-mono-code">
                    Campos Padrão Capturados ao Iniciar
                  </div>

                  {/* Name */}
                  <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-slate-900 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-200 font-medium">Nome / Apelido</span>
                      <input
                        type="text"
                        value={settingsDraft.registration.nameLabel ?? 'Nome Completo / Apelido no Jogo'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, nameLabel: e.target.value },
                          }))
                        }
                        placeholder="Rótulo do campo nome"
                        className="px-2 py-0.5 text-[11px] bg-slate-900 border border-slate-700 rounded text-slate-300 w-48"
                      />
                    </div>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.registration.showName !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, showName: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Exibir</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={settingsDraft.registration.showName === false}
                          checked={settingsDraft.registration.requireName !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, requireName: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Obrigatório</span>
                      </label>
                    </div>
                  </div>

                  {/* Email */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-900 text-xs">
                    <span className="text-slate-300">E-mail corporativo / pessoal</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.registration.showEmail}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, showEmail: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Exibir</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!settingsDraft.registration.showEmail}
                          checked={settingsDraft.registration.requireEmail}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, requireEmail: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Obrigatório</span>
                      </label>
                    </div>
                  </div>

                  {/* Phone */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-900 text-xs">
                    <span className="text-slate-300">Telefone / WhatsApp</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.registration.showPhone}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, showPhone: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Exibir</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!settingsDraft.registration.showPhone}
                          checked={settingsDraft.registration.requirePhone}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, requirePhone: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Obrigatório</span>
                      </label>
                    </div>
                  </div>

                  {/* Company */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-900 text-xs">
                    <span className="text-slate-300">Empresa / Organização</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.registration.showCompany}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, showCompany: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Exibir</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!settingsDraft.registration.showCompany}
                          checked={settingsDraft.registration.requireCompany}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, requireCompany: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Obrigatório</span>
                      </label>
                    </div>
                  </div>

                  {/* Cargo */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-900 text-xs">
                    <span className="text-slate-300">Cargo / Função</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.registration.showCargo}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, showCargo: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Exibir</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!settingsDraft.registration.showCargo}
                          checked={settingsDraft.registration.requireCargo}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              registration: { ...prev.registration, requireCargo: e.target.checked },
                            }))
                          }
                          className="accent-cyan-400"
                        />
                        <span>Obrigatório</span>
                      </label>
                    </div>
                  </div>

                  {/* Consent toggle + default + text */}
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">Caixa de Consentimento RGPD / LGPD</span>
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settingsDraft.registration.showConsent}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                registration: { ...prev.registration, showConsent: e.target.checked },
                              }))
                            }
                            className="accent-cyan-400"
                          />
                          <span>Exibir</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!settingsDraft.registration.showConsent}
                            checked={settingsDraft.registration.defaultConsentChecked !== false}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                registration: { ...prev.registration, defaultConsentChecked: e.target.checked },
                              }))
                            }
                            className="accent-cyan-400"
                          />
                          <span>Marcado por padrão</span>
                        </label>
                      </div>
                    </div>
                    {settingsDraft.registration.showConsent && (
                      <textarea
                        rows={2}
                        value={settingsDraft.registration.consentText}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            registration: { ...prev.registration, consentText: e.target.value },
                          }))
                        }
                        placeholder="Texto de consentimento..."
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Custom Dynamic Fields Builder */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div>
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span>Campos Personalizados para Captura (Qualquer Tipo de Dado)</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Crie campos extras (texto, número, lista de seleção, data ou sim/não) ou adicione modelos rápidos abaixo. Todos são gravados na base de dados Firestore.
                  </p>
                </div>

                {/* 1-Click Quick Field Templates */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Cidade / Localidade', type: 'text' as CustomFieldType, placeholder: 'Ex: Lisboa / Porto' },
                    { label: 'Tem Animal de Estimação?', type: 'select' as CustomFieldType, options: ['Cão', 'Gato', 'Cão e Gato', 'Outro', 'Não tenho'] },
                    { label: 'Nome do Pet', type: 'text' as CustomFieldType, placeholder: 'Ex: Mia / Rex' },
                    { label: 'Idade', type: 'number' as CustomFieldType, placeholder: 'Ex: 28' },
                    { label: 'NIF / Contribuinte', type: 'text' as CustomFieldType, placeholder: 'Número fiscal' },
                    { label: 'Data de Nascimento', type: 'date' as CustomFieldType },
                    { label: 'Aceita Novidades por WhatsApp', type: 'checkbox' as CustomFieldType },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleAddCustomField(preset)}
                      className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-300 font-semibold flex items-center gap-1 transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>

                {/* New Custom Field Form */}
                <div className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl space-y-3">
                  <div className="text-[11px] font-bold text-slate-300 uppercase">
                    Criar Novo Campo Personalizado
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Nome do Campo:</label>
                      <input
                        type="text"
                        value={newFieldLabel}
                        onChange={(e) => setNewFieldLabel(e.target.value)}
                        placeholder="Ex: Raça do Gato / Distrito"
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">Tipo de Dado:</label>
                      <select
                        value={newFieldType}
                        onChange={(e) => setNewFieldType(e.target.value as CustomFieldType)}
                        className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      >
                        <option value="text">Texto curto</option>
                        <option value="number">Número</option>
                        <option value="select">Lista de opções (Dropdown)</option>
                        <option value="checkbox">Caixa Sim / Não</option>
                        <option value="tel">Telefone</option>
                        <option value="email">E-mail</option>
                        <option value="date">Data</option>
                      </select>
                    </div>

                    {newFieldType === 'select' ? (
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Opções (separadas por vírgula):</label>
                        <input
                          type="text"
                          value={newFieldOptions}
                          onChange={(e) => setNewFieldOptions(e.target.value)}
                          placeholder="Cão, Gato, Ambos"
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Exemplo / Dica (opcional):</label>
                        <input
                          type="text"
                          value={newFieldPlaceholder}
                          onChange={(e) => setNewFieldPlaceholder(e.target.value)}
                          placeholder="Texto dentro do campo"
                          className="w-full px-2.5 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newFieldRequired}
                        onChange={(e) => setNewFieldRequired(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      <span>Preenchimento obrigatório</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleAddCustomField()}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Campo ao Formulário</span>
                    </button>
                  </div>
                </div>

                {/* Configured Custom Fields List */}
                {(settingsDraft.registration.customFields || []).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-slate-300 uppercase">
                      Campos Personalizados Ativos ({(settingsDraft.registration.customFields || []).length})
                    </div>
                    {(settingsDraft.registration.customFields || []).map((cf) => (
                      <div
                        key={cf.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white flex items-center gap-2">
                            <span>{cf.label}</span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-800 text-[10px] font-mono-code text-cyan-300 uppercase">
                              {cf.type}
                            </span>
                          </div>
                          {cf.options && cf.options.length > 0 && (
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              Opções: {cf.options.join(' · ')}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <label className="flex items-center gap-1 text-slate-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cf.enabled}
                              onChange={(e) =>
                                setSettingsDraft((prev) => ({
                                  ...prev,
                                  registration: {
                                    ...prev.registration,
                                    customFields: (prev.registration.customFields || []).map((item) =>
                                      item.id === cf.id ? { ...item, enabled: e.target.checked } : item
                                    ),
                                  },
                                }))
                              }
                              className="accent-cyan-400"
                            />
                            <span>Exibir</span>
                          </label>

                          <label className="flex items-center gap-1 text-slate-400 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!cf.enabled}
                              checked={cf.required}
                              onChange={(e) =>
                                setSettingsDraft((prev) => ({
                                  ...prev,
                                  registration: {
                                    ...prev.registration,
                                    customFields: (prev.registration.customFields || []).map((item) =>
                                      item.id === cf.id ? { ...item, required: e.target.checked } : item
                                    ),
                                  },
                                }))
                              }
                              className="accent-cyan-400"
                            />
                            <span>Obrigatório</span>
                          </label>

                          <button
                            type="button"
                            onClick={() =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                registration: {
                                  ...prev.registration,
                                  customFields: (prev.registration.customFields || []).filter(
                                    (item) => item.id !== cf.id
                                  ),
                                },
                              }))
                            }
                            className="p-1 text-rose-400 hover:text-rose-200"
                            title="Remover campo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Collected Leads Database Table */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Registos Gravados na Base de Dados ({registrations.length})
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Sincronizados em tempo real no Firestore (inclui campos personalizados e pontuação da partida).
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleExportCSV}
                      disabled={registrations.length === 0}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg flex items-center gap-1.5 transition disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar CSV Completo</span>
                    </button>

                    {onClearRegistrations && (
                      <button
                        onClick={() => {
                          if (confirm('Deseja excluir todos os leads gravados da base de dados?')) {
                            onClearRegistrations();
                            showToast('Lista de participantes zerada na base de dados.');
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs text-rose-300 bg-rose-950/70 border border-rose-800 rounded-lg hover:bg-rose-900"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/70">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 font-mono-code uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Participante</th>
                        <th className="py-2.5 px-3">Contato &amp; Campos Capturados</th>
                        <th className="py-2.5 px-3">Desempenho</th>
                        <th className="py-2.5 px-3 text-right">Data</th>
                        {onDeleteRegistration && <th className="py-2.5 px-3 text-center">Ação</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {registrations.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500">
                            Nenhum participante registrado até o momento.
                          </td>
                        </tr>
                      ) : (
                        registrations.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-900/50 align-top">
                            <td className="py-2 px-3 font-semibold text-white">
                              {r.playerName}
                              {(r.company || r.cargo) && (
                                <div className="text-[11px] font-normal text-slate-400">
                                  {[r.company, r.cargo].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-300 font-mono-code text-[11px] space-y-1">
                              {r.email && <div>{r.email}</div>}
                              {r.phone && <div className="text-slate-400">{r.phone}</div>}
                              {r.customFields && Object.keys(r.customFields).length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {Object.entries(r.customFields).map(([k, v]) => {
                                    const label =
                                      r.customFieldLabels?.[k] ||
                                      settingsDraft.registration.customFields?.find((f) => f.id === k)?.label ||
                                      k;
                                    const displayVal = typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v);
                                    return (
                                      <span
                                        key={k}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-cyan-300"
                                      >
                                        <span className="text-slate-400">{label}:</span>
                                        <span className="font-semibold text-white">{displayVal}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-[11px] font-mono-code">
                              {r.gamesPlayed > 0 ? (
                                <div>
                                  <div className="text-emerald-400 font-bold">{r.bestScore.toLocaleString()} pts</div>
                                  <div className="text-slate-400">{r.bestReactionMs}ms · {r.gamesPlayed} partida(s)</div>
                                </div>
                              ) : (
                                <span className="text-slate-500">Aguardando jogo</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-400 font-mono-code text-[11px] whitespace-nowrap">
                              {new Date(r.createdAt).toLocaleDateString('pt-PT')}
                            </td>
                            {onDeleteRegistration && (
                              <td className="py-2 px-3 text-center">
                                <button
                                  onClick={() => {
                                    onDeleteRegistration(r.id);
                                    showToast(`Participante ${r.playerName} removido da base de dados.`);
                                  }}
                                  className="p-1 text-rose-400 hover:text-rose-200"
                                  title="Remover"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Editor de Fases */}
          {isFullAdmin && activeTab === 'levels' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider">
                    Configuração de Tempo &amp; Fases do Jogo
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Defina se o jogo terá somente 1 fase ou múltiplas fases, e configure a duração (em segundos) e dificuldade de cada fase.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsDraft((prev) => ({
                      ...prev,
                      customLevelConfigs: {},
                      singleStageOnly: false,
                      singleStageId: 1,
                    }));
                    showToast('Todas as fases e o modo multi-fases foram restaurados para o padrão.');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition"
                >
                  Restaurar Padrões
                </button>
              </div>

              {/* Single-Stage vs Multi-Stage Mode Selector */}
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Modo de Progressão de Fases</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Ative &quot;Somente 1 Fase&quot; para eventos/quiosques onde todos os participantes jogam apenas uma fase configurável.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          singleStageOnly: false,
                        }))
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-bold transition ${
                        !settingsDraft.singleStageOnly
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      Multi-Fases (6 Fases)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          singleStageOnly: true,
                          singleStageId: prev.singleStageId ?? 1,
                        }))
                      }
                      className={`px-3 py-2 rounded-lg border text-xs font-bold transition ${
                        settingsDraft.singleStageOnly
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      Somente 1 Fase
                    </button>
                  </div>
                </div>

                {settingsDraft.singleStageOnly && (
                  <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-emerald-300">
                        Base da Fase Única Ativa:
                      </div>
                      <div className="text-[11px] text-slate-400">
                        O botão &quot;Próxima Fase&quot; e os outros níveis ficam ocultos para o jogador.
                      </div>
                    </div>
                    <select
                      value={settingsDraft.singleStageId ?? 1}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          singleStageId: Number(e.target.value),
                        }))
                      }
                      className="px-3 py-2 text-xs bg-slate-950 border border-emerald-500/40 rounded-lg text-white font-semibold"
                    >
                      {LEVELS.map((l) => (
                        <option key={l.id} value={l.id}>
                          {settingsDraft.customLevelConfigs[l.id]?.name || l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div
                className={`grid gap-4 ${
                  settingsDraft.singleStageOnly ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {LEVELS.filter(
                  (lvl) => !settingsDraft.singleStageOnly || lvl.id === (settingsDraft.singleStageId ?? 1)
                ).map((lvl) => {
                  const custom = settingsDraft.customLevelConfigs[lvl.id] || {};
                  const stageName = custom.name ?? lvl.name;
                  const stageDurationSec = custom.stageDurationSec ?? lvl.stageDurationSec ?? 0;
                  const isTimed = stageDurationSec > 0;
                  const duration = custom.baseDurationMs ?? lvl.baseDurationMs;
                  const size = custom.targetSize ?? lvl.targetSize;
                  const count = custom.targetCount ?? lvl.targetCount;
                  const trapChance = custom.trapChance ?? lvl.trapChance;
                  const moving = custom.movingTargets ?? lvl.movingTargets;
                  const multiMax = custom.multiTargetMax ?? lvl.multiTargetMax;

                  const isModified = Boolean(settingsDraft.customLevelConfigs[lvl.id]);

                  return (
                    <div
                      key={lvl.id}
                      className={`p-4 rounded-xl border transition ${
                        isModified
                          ? 'bg-slate-900/90 border-cyan-500/50 shadow-md'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3 gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="w-6 h-6 rounded-md bg-cyan-950 border border-cyan-800 flex items-center justify-center text-xs font-bold font-mono-code text-cyan-400 shrink-0">
                            {lvl.id}
                          </span>
                          <input
                            type="text"
                            value={stageName}
                            onChange={(e) => handleUpdateLevelField(lvl.id, 'name', e.target.value)}
                            placeholder={lvl.name}
                            className="w-full px-2 py-1 text-xs font-bold text-white font-display bg-slate-900/80 border border-slate-800 focus:border-cyan-500/60 rounded-lg outline-none"
                          />
                        </div>

                        {isModified && (
                          <button
                            type="button"
                            onClick={() => handleResetLevel(lvl.id)}
                            className="text-[10px] text-cyan-400 hover:underline flex items-center gap-1 shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Padrão
                          </button>
                        )}
                      </div>

                      {/* Stage Time Limit + Sliders Grid */}
                      <div className="space-y-3 text-xs">
                        {/* Total Stage Duration (Seconds) */}
                        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-indigo-500/30 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-slate-200 font-semibold">
                              <Clock className="w-3.5 h-3.5 text-indigo-400" />
                              <span>Tempo Total da Fase:</span>
                            </span>
                            <span
                              className={`font-mono-code font-bold ${
                                isTimed ? 'text-indigo-300' : 'text-slate-400'
                              }`}
                            >
                              {isTimed ? `${stageDurationSec}s (Cronometrado)` : 'Por Qtd. de Alvos'}
                            </span>
                          </div>

                          <input
                            type="range"
                            min="0"
                            max="180"
                            step="5"
                            value={stageDurationSec}
                            onChange={(e) =>
                              handleUpdateLevelField(lvl.id, 'stageDurationSec', Number(e.target.value))
                            }
                            className="w-full accent-indigo-400 cursor-pointer"
                          />

                          <div className="flex flex-wrap items-center gap-1.5">
                            {[
                              { label: 'Por Alvos (0s)', val: 0 },
                              { label: '15s', val: 15 },
                              { label: '30s', val: 30 },
                              { label: '45s', val: 45 },
                              { label: '60s', val: 60 },
                              { label: '90s', val: 90 },
                            ].map((preset) => (
                              <button
                                key={preset.val}
                                type="button"
                                onClick={() =>
                                  handleUpdateLevelField(lvl.id, 'stageDurationSec', preset.val)
                                }
                                className={`px-2 py-0.5 rounded text-[10px] font-mono-code font-bold border transition ${
                                  stageDurationSec === preset.val
                                    ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Exposure Duration per Target Slider */}
                        <div>
                          <div className="flex justify-between text-slate-300 mb-1">
                            <span>Exposição por Alvo (Velocidade):</span>
                            <span className="font-mono-code font-bold text-cyan-400">{duration}ms</span>
                          </div>
                          <input
                            type="range"
                            min="250"
                            max="2000"
                            step="25"
                            value={duration}
                            onChange={(e) =>
                              handleUpdateLevelField(lvl.id, 'baseDurationMs', Number(e.target.value))
                            }
                            className="w-full accent-cyan-400 cursor-pointer"
                          />
                        </div>

                        {/* Size Slider */}
                        <div>
                          <div className="flex justify-between text-slate-300 mb-1">
                            <span>Tamanho dos Alvos:</span>
                            <span className="font-mono-code font-bold text-emerald-400">{size}px</span>
                          </div>
                          <input
                            type="range"
                            min="35"
                            max="110"
                            step="2"
                            value={size}
                            onChange={(e) =>
                              handleUpdateLevelField(lvl.id, 'targetSize', Number(e.target.value))
                            }
                            className="w-full accent-emerald-400 cursor-pointer"
                          />
                        </div>

                        {/* Count, Simultaneous Targets & Traps */}
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          <div>
                            <span className="text-[11px] text-slate-400 block mb-1">
                              {isTimed ? 'Qtd. (desat.)' : 'Qtd. Alvos:'}
                            </span>
                            <input
                              type="number"
                              min="5"
                              max="120"
                              disabled={isTimed}
                              value={count}
                              onChange={(e) =>
                                handleUpdateLevelField(lvl.id, 'targetCount', Number(e.target.value))
                              }
                              className={`w-full px-2 py-1 text-xs border rounded-lg font-mono-code ${
                                isTimed
                                  ? 'bg-slate-900/40 border-slate-800 text-slate-500 cursor-not-allowed'
                                  : 'bg-slate-900 border-slate-700 text-white'
                              }`}
                            />
                          </div>

                          <div>
                            <span className="text-[11px] text-slate-400 block mb-1">Simultâneos:</span>
                            <select
                              value={multiMax}
                              onChange={(e) =>
                                handleUpdateLevelField(lvl.id, 'multiTargetMax', Number(e.target.value))
                              }
                              className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                            >
                              <option value="1">1 por vez</option>
                              <option value="2">Até 2</option>
                              <option value="3">Até 3</option>
                              <option value="4">Até 4</option>
                            </select>
                          </div>

                          <div>
                            <span className="text-[11px] text-slate-400 block mb-1">Armadilhas:</span>
                            <select
                              value={Math.round(trapChance * 100)}
                              onChange={(e) =>
                                handleUpdateLevelField(lvl.id, 'trapChance', Number(e.target.value) / 100)
                              }
                              className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                            >
                              <option value="0">0% (Sem)</option>
                              <option value="10">10%</option>
                              <option value="20">20%</option>
                              <option value="30">30%</option>
                              <option value="40">40%</option>
                              <option value="50">50%</option>
                            </select>
                          </div>
                        </div>

                        {/* Moving toggle */}
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-slate-400">Alvos em Movimento:</span>
                          <button
                            type="button"
                            onClick={() => handleUpdateLevelField(lvl.id, 'movingTargets', !moving)}
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              moving
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {moving ? 'Ativado' : 'Desativado'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: Cenário da Divisão & Alvos */}
          {isFullAdmin && activeTab === 'image' && (
            <div className="space-y-5">
              {/* Arena Scene Mode Selector */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div>
                  <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                    Cenário do Jogo na Arena
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Escolha entre a divisão da casa com pragas (sofás, cadeirões, gato, pulgas, carraças, ovos e larvas) ou a arena clássica.
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        sceneConfig: {
                          ...prev.sceneConfig,
                          mode: 'living_room_pests',
                        },
                      }))
                    }
                    className={`p-3 rounded-xl border text-left transition flex items-start gap-3 ${
                      settingsDraft.sceneConfig?.mode === 'living_room_pests'
                        ? 'bg-cyan-950/50 border-cyan-400 shadow-md'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <img
                      src={
                        settingsDraft.sceneConfig?.customBackgroundUrl ||
                        getRoomSceneImage(
                          settingsDraft.sceneConfig?.roomTheme,
                          settingsDraft.uiCustomization?.screenOrientation !== 'horizontal'
                        )
                      }
                      alt="Sala com gato"
                      className="w-16 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                    <div>
                      <div className="text-xs font-bold text-white">
                        Sala com Gato & Pragas
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Pulgas, carraças, ovos e larvas aparecem nos sofás, cadeirões e perto do gato.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        sceneConfig: {
                          ...prev.sceneConfig,
                          mode: 'classic',
                        },
                      }))
                    }
                    className={`p-3 rounded-xl border text-left transition flex items-start gap-3 ${
                      settingsDraft.sceneConfig?.mode === 'classic'
                        ? 'bg-cyan-950/50 border-cyan-400 shadow-md'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="w-16 h-12 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center shrink-0 text-cyan-400 font-display font-black text-xs">
                      NEON
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        Arena Clássica / Alvo Livre
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Alvos geométricos neon ou imagem personalizada carregada abaixo.
                      </div>
                    </div>
                  </button>
                </div>

                {/* Room Themes & Living room pest options */}
                {settingsDraft.sceneConfig?.mode === 'living_room_pests' && (
                  <div className="pt-4 border-t border-slate-800 space-y-5">
                    {/* Room Theme Picker (Vertical 9:16 & Horizontal 16:9) */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                            Temas de Sala do Jogo (Vertical 9:16 & Horizontal 16:9)
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Cada tema possui versão na proporção Vertical e Horizontal, aplicada automaticamente conforme a orientação do ecrã ({settingsDraft.uiCustomization?.screenOrientation === 'horizontal' ? 'Horizontal 16:9 ativo' : 'Vertical 9:16 ativo'}).
                          </div>
                        </div>
                        {settingsDraft.sceneConfig?.customBackgroundUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettingsDraft((prev) => ({
                                ...prev,
                                sceneConfig: {
                                  ...prev.sceneConfig,
                                  customBackgroundUrl: '',
                                },
                              }));
                              showToast('Fundo personalizado removido; tema da sala restaurado!');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] font-semibold hover:bg-amber-500/25 transition"
                          >
                            Usar Tema Selecionado (Remover Fundo Manual)
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {ROOM_THEMES.map((roomTheme) => {
                          const selectedId: RoomThemeId =
                            settingsDraft.sceneConfig?.roomTheme || 'living_room_classic';
                          const isSelected =
                            selectedId === roomTheme.id &&
                            !settingsDraft.sceneConfig?.customBackgroundUrl;
                          const isVerticalActive =
                            settingsDraft.uiCustomization?.screenOrientation !== 'horizontal';

                          return (
                            <button
                              key={roomTheme.id}
                              type="button"
                              onClick={() => {
                                setSettingsDraft((prev) => ({
                                  ...prev,
                                  sceneConfig: {
                                    ...prev.sceneConfig,
                                    mode: 'living_room_pests',
                                    roomTheme: roomTheme.id,
                                    customBackgroundUrl: '',
                                  },
                                }));
                                showToast(`Tema "${roomTheme.name}" selecionado (Vertical & Horizontal)!`);
                              }}
                              className={`p-3 rounded-xl border text-left transition flex flex-col gap-2.5 ${
                                isSelected
                                  ? 'bg-cyan-950/45 border-cyan-400 shadow-lg'
                                  : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              {/* Dual Aspect Preview: Vertical 9:16 + Horizontal 16:9 */}
                              <div className="flex items-end gap-2 w-full">
                                <div
                                  className={`relative w-12 aspect-[9/16] rounded-lg overflow-hidden border shrink-0 bg-slate-900 ${
                                    isVerticalActive
                                      ? 'border-cyan-400 ring-1 ring-cyan-400/50'
                                      : 'border-slate-700 opacity-85'
                                  }`}
                                >
                                  <img
                                    src={roomTheme.verticalImage}
                                    alt={`${roomTheme.name} Vertical 9:16`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0.5 inset-x-0.5 text-[8px] font-mono-code font-bold text-center bg-slate-950/85 text-white rounded py-0.2">
                                    9:16
                                  </span>
                                </div>

                                <div
                                  className={`relative flex-1 aspect-[16/9] rounded-lg overflow-hidden border bg-slate-900 ${
                                    !isVerticalActive
                                      ? 'border-cyan-400 ring-1 ring-cyan-400/50'
                                      : 'border-slate-700 opacity-85'
                                  }`}
                                >
                                  <img
                                    src={roomTheme.horizontalImage}
                                    alt={`${roomTheme.name} Horizontal 16:9`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0.5 right-1 text-[8px] font-mono-code font-bold px-1 bg-slate-950/85 text-white rounded">
                                    16:9
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                                    <span className="truncate">{roomTheme.name}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                                    {roomTheme.subtitle}
                                  </div>
                                </div>
                                {isSelected ? (
                                  <span className="w-5 h-5 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-mono-code text-slate-300 shrink-0">
                                    {roomTheme.badge}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Optional custom room background override */}
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="text-[11px] text-slate-300 font-semibold shrink-0">
                          Ou imagem própria da sala (opcional):
                        </div>
                        <div className="flex flex-1 gap-2">
                          <input
                            ref={roomBgInputRef}
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              compressImageToDataUrl(file, 1080, 0.74, 80_000)
                                .then((result) => {
                                  setSettingsDraft((prev) => ({
                                    ...prev,
                                    sceneConfig: {
                                      ...prev.sceneConfig,
                                      mode: 'living_room_pests',
                                      customBackgroundUrl: result,
                                    },
                                  }));
                                  showToast('Foto personalizada da sala carregada e comprimida!');
                                })
                                .catch(() => {
                                  showToast('Erro ao processar foto da sala.', 'error');
                                });
                            }}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => roomBgInputRef.current?.click()}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 font-semibold flex items-center gap-1.5 shrink-0 transition"
                          >
                            <Upload className="w-3 h-3 text-cyan-400" />
                            Carregar Foto
                          </button>
                          <input
                            type="text"
                            value={roomBgUrlInput}
                            onChange={(e) => setRoomBgUrlInput(e.target.value)}
                            placeholder="https://exemplo.com/sala.jpg"
                            className="flex-1 min-w-0 px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded-lg text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!roomBgUrlInput.trim()) return;
                              try {
                                new URL(roomBgUrlInput.trim());
                                setSettingsDraft((prev) => ({
                                  ...prev,
                                  sceneConfig: {
                                    ...prev.sceneConfig,
                                    mode: 'living_room_pests',
                                    customBackgroundUrl: roomBgUrlInput.trim(),
                                  },
                                }));
                                setRoomBgUrlInput('');
                                showToast('URL de fundo da sala aplicada!');
                              } catch {
                                showToast('URL inválida.');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-cyan-300 border border-slate-700 shrink-0 transition"
                          >
                            Usar URL
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Pest Checkboxes */}
                    <div className="pt-3 border-t border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-200">
                          Pragas ativas para eliminar na sala:
                        </span>
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settingsDraft.sceneConfig?.showPestLabels !== false}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                sceneConfig: {
                                  ...prev.sceneConfig,
                                  showPestLabels: e.target.checked,
                                },
                              }))
                            }
                            className="accent-cyan-400"
                          />
                          <span>Mostrar nome da praga no alvo</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(['flea', 'tick', 'flea_egg', 'flea_larva'] as PestKind[]).map((kind) => {
                          const active = settingsDraft.sceneConfig?.enabledPests?.[kind] !== false;
                          return (
                            <label
                              key={kind}
                              className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition ${
                                active
                                  ? 'bg-slate-900 border-cyan-500/50 text-white'
                                  : 'bg-slate-950/60 border-slate-800 text-slate-500'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={active}
                                onChange={(e) =>
                                  setSettingsDraft((prev) => ({
                                    ...prev,
                                    sceneConfig: {
                                      ...prev.sceneConfig,
                                      enabledPests: {
                                        ...prev.sceneConfig.enabledPests,
                                        [kind]: e.target.checked,
                                      },
                                    },
                                  }))
                                }
                                className="accent-cyan-400"
                              />
                              <div className="w-6 h-6 shrink-0">
                                <PestSprite pestKind={kind} showLabel={false} />
                              </div>
                              <span className="text-[11px] font-semibold truncate">
                                {PEST_META[kind].label}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>Substituir Alvos por Imagem Personalizada</span>
                    {settingsDraft.customImageMandatory && (
                      <span className="px-1.5 py-0.2 bg-cyan-400 text-slate-950 text-[9px] font-bold rounded">
                        OBRIGATÓRIA
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Quando ativado, todos os usuários jogarão com a imagem definida pelo administrador.
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={settingsDraft.customImageMandatory}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, customImageMandatory: e.target.checked }))
                  }
                  className="w-5 h-5 accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* Preview */}
              <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center gap-4">
                <div
                  className="relative w-20 h-20 rounded-full overflow-hidden flex items-center justify-center border-2 shadow-xl"
                  style={{
                    borderColor: settingsDraft.customTargetImage.customBorderColor || '#22d3ee',
                    boxShadow: `0 0 20px ${settingsDraft.customTargetImage.customBorderColor || '#22d3ee'}88`,
                    backgroundColor: '#050b14',
                  }}
                >
                  {settingsDraft.customTargetImage.imageUrl ? (
                    <img
                      src={settingsDraft.customTargetImage.imageUrl}
                      alt="Alvo do Admin"
                      className={`w-full h-full ${
                        settingsDraft.customTargetImage.shapeFit === 'contain' ? 'object-contain p-1' : 'object-cover'
                      }`}
                    />
                  ) : (
                    <span className="text-[10px] text-slate-500 text-center font-mono-code">
                      Sem Imagem
                    </span>
                  )}
                </div>

                <div>
                  <div className="text-xs font-bold text-white">Imagem Atual do Alvo Master</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {settingsDraft.customTargetImage.imageUrl
                      ? settingsDraft.customTargetImage.imageName || 'Imagem Carregada'
                      : 'Nenhuma imagem configurada.'}
                  </div>
                  {settingsDraft.customTargetImage.imageUrl && (
                    <button
                      onClick={() =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          customTargetImage: {
                            ...prev.customTargetImage,
                            imageUrl: '',
                            enabled: false,
                          },
                        }))
                      }
                      className="mt-2 text-rose-400 text-xs hover:underline flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remover Imagem
                    </button>
                  )}
                </div>
              </div>

              {/* Upload file */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl">
                <div className="text-xs font-bold text-white mb-2 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Upload de Arquivo Local para o Alvo</span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2 px-4 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 rounded-xl transition border border-cyan-400/40"
                >
                  Selecionar Foto / Imagem do Computador
                </button>
              </div>

              {/* Paste URL */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl">
                <div className="text-xs font-bold text-white mb-2 flex items-center gap-1.5">
                  <LinkIcon className="w-3.5 h-3.5 text-purple-400" />
                  <span>Definir Imagem por Link (URL da Web)</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://exemplo.com/alvo.png"
                    className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                  <button
                    onClick={handleApplyUrl}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 rounded-lg transition"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: Imagem de Fim de Jogo */}
          {isFullAdmin && activeTab === 'endgame' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Imagem e Banner de Fim de Jogo (Tela de Encerramento)</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Esta imagem é exibida com destaque quando a partida termina, acompanhada da pontuação, tempo de reação alcançado e botão para começar de novo.
                </p>
              </div>

              {/* Toggle Enable */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <span>Exibir Imagem Personalizada no Fim de Jogo</span>
                    {settingsDraft.endGameImage.enabled && (
                      <span className="px-1.5 py-0.2 bg-emerald-400 text-slate-950 text-[9px] font-bold rounded">
                        ATIVADA
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Quando ativado, a imagem configurada será apresentada na tela de encerramento para todos os jogadores.
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={settingsDraft.endGameImage.enabled}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      endGameImage: {
                        ...prev.endGameImage,
                        enabled: e.target.checked,
                      },
                    }))
                  }
                  className="w-5 h-5 accent-emerald-500 cursor-pointer"
                />
              </div>

              {/* Live Preview Card */}
              <div className="p-5 bg-slate-950/90 border border-slate-800 rounded-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-mono-code uppercase font-bold text-slate-400 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Pré-Visualização ao Vivo da Tela de Fim de Jogo</span>
                  </div>
                  {settingsDraft.endGameImage.imageUrl && (
                    <button
                      onClick={() => {
                        setSettingsDraft((prev) => ({
                          ...prev,
                          endGameImage: {
                            ...prev.endGameImage,
                            imageUrl: '',
                            imageName: '',
                          },
                        }));
                        showToast('Imagem de fim de jogo removida.');
                      }}
                      className="text-xs text-rose-400 hover:text-rose-200 flex items-center gap-1 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remover Imagem</span>
                    </button>
                  )}
                </div>

                <div 
                  className="p-5 rounded-xl border border-slate-700/80 bg-gradient-to-b from-slate-900/90 to-slate-950/90 shadow-xl max-w-lg mx-auto flex flex-col items-center text-center space-y-3"
                  style={{
                    boxShadow: `0 0 30px ${settingsDraft.branding.primaryColor}25`,
                  }}
                >
                  {/* Image display */}
                  {settingsDraft.endGameImage.imageUrl ? (
                    <div className="w-full relative rounded-xl overflow-hidden border border-slate-700 max-h-56 bg-slate-950 flex items-center justify-center shadow-lg">
                      <img
                        src={settingsDraft.endGameImage.imageUrl}
                        alt="Fim de jogo"
                        className="w-full h-auto max-h-56 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-40 border-2 border-dashed border-slate-700 rounded-xl flex flex-col items-center justify-center p-4 bg-slate-900/40 text-slate-500">
                      <ImageIcon className="w-8 h-8 mb-1 text-slate-600" />
                      <span className="text-xs font-semibold">Nenhuma imagem carregada</span>
                      <span className="text-[10px] text-slate-600">Carregue um banner ou foto abaixo</span>
                    </div>
                  )}

                  {/* Orange Header Preview (Desempenho & Estrelas) */}
                  {settingsDraft.endGameImage.showPerformanceHeader !== false && (
                    <div className="w-full py-2 px-3 rounded-lg bg-slate-900/60 border border-slate-800/80 space-y-1">
                      {settingsDraft.endGameImage.showStageTitle !== false && (
                        <div className="text-[10px] font-mono-code tracking-widest text-slate-400 uppercase">
                          {settingsDraft.endGameImage.customStageTitle?.trim() || 'FASE 1: AQUECIMENTO SINÁPTICO'}
                        </div>
                      )}
                      {settingsDraft.endGameImage.showStars !== false && (
                        <div className="flex items-center justify-center gap-1 text-amber-400 text-xs">
                          <span>★</span>
                          <span>★</span>
                          <span className="text-slate-600">☆</span>
                        </div>
                      )}
                      {settingsDraft.endGameImage.showClassification !== false && (
                        <div className="text-sm font-display font-black text-amber-400">
                          <span className="text-[10px] text-slate-400 font-semibold mr-1.5 uppercase">
                            {settingsDraft.endGameImage.performanceLabel !== undefined
                              ? settingsDraft.endGameImage.performanceLabel
                              : 'DESEMPENHO:'}
                          </span>
                          {settingsDraft.endGameImage.classificationPrefix !== undefined
                            ? `${settingsDraft.endGameImage.classificationPrefix} B`
                            : 'Classificação B'}
                        </div>
                      )}
                      {settingsDraft.endGameImage.showPerformanceMessage !== false && (
                        <div className="text-[11px] text-slate-400">
                          {settingsDraft.endGameImage.customPerformanceMessage?.trim() ||
                            'Bom tempo de resposta, com grande consistência de mira.'}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Headline */}
                  {settingsDraft.endGameImage.headline && (
                    <div className="text-base font-display font-black text-white">
                      {settingsDraft.endGameImage.headline}
                    </div>
                  )}

                  {/* Subheadline */}
                  {settingsDraft.endGameImage.subheadline && (
                    <div className="text-xs text-slate-400 max-w-xs">
                      {settingsDraft.endGameImage.subheadline}
                    </div>
                  )}

                  {/* Dummy Stats Preview (with Bombas Acertadas) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full pt-1">
                    <div className="p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-center">
                      <div className="text-[9px] uppercase font-mono-code text-slate-400">Tempo Médio</div>
                      <div className="text-xs font-bold text-cyan-400 font-mono-code">218ms</div>
                    </div>
                    <div className="p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-center">
                      <div className="text-[9px] uppercase font-mono-code text-slate-400">Melhor Acerto</div>
                      <div className="text-xs font-bold text-amber-400 font-mono-code">164ms</div>
                    </div>
                    <div className="p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-center">
                      <div className="text-[9px] uppercase font-mono-code text-slate-400">Bombas Acertadas</div>
                      <div className="text-xs font-bold text-rose-400 font-mono-code">1</div>
                    </div>
                    <div className="p-2 bg-slate-950/70 border border-slate-800 rounded-lg text-center">
                      <div className="text-[9px] uppercase font-mono-code text-slate-400">Pontuação</div>
                      <div className="text-xs font-bold text-purple-400 font-display">24.500</div>
                    </div>
                  </div>

                  {/* Blue Prizes Box Preview */}
                  {settingsDraft.endGameImage.showPrizesSection !== false && (
                    <div className="w-full p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-left space-y-1">
                      <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                        {settingsDraft.endGameImage.prizesSectionTitle?.trim() ||
                          'PRÊMIOS DESBLOQUEADOS POR DESEMPENHO!'}
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded bg-slate-900/90 border border-slate-800">
                        <span className="text-lg">
                          {settingsDraft.endGameImage.customPrizeIcon?.trim() || '⚡'}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-white truncate">
                            {settingsDraft.endGameImage.customPrizeTitle?.trim() || 'Distintivo Faísca Neural'}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {settingsDraft.endGameImage.customPrizeDescription?.trim() ||
                              'Certificado de ativação dos reflexos em combate visual.'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Dummy CTA button */}
                  <button 
                    type="button"
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold font-display uppercase tracking-wider text-slate-950 shadow-md transition"
                    style={{ backgroundColor: settingsDraft.branding.primaryColor }}
                  >
                    {settingsDraft.endGameImage.ctaText &&
                    settingsDraft.endGameImage.ctaText !== 'Começar Novamente' &&
                    settingsDraft.endGameImage.ctaText !== 'Jogar Novamente'
                      ? settingsDraft.endGameImage.ctaText
                      : 'Voltar à Tela Inicial'}
                  </button>
                </div>
              </div>

              {/* Upload image controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* File Upload */}
                <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Upload de Arquivo (PNG, JPG, WebP)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Selecione um arquivo de imagem do seu computador ou dispositivo.
                  </p>
                  <input
                    ref={endGameFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleEndGameFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => endGameFileInputRef.current?.click()}
                    className="w-full py-2 px-4 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 rounded-xl transition border border-cyan-400/40"
                  >
                    Selecionar Imagem do Computador
                  </button>
                </div>

                {/* Direct URL */}
                <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <LinkIcon className="w-3.5 h-3.5 text-purple-400" />
                    <span>Definir Imagem por Link (URL)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Insira a URL direta da imagem hospedada na web.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={endGameUrlInput}
                      onChange={(e) => setEndGameUrlInput(e.target.value)}
                      placeholder="https://exemplo.com/fim-de-jogo.png"
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                    <button
                      type="button"
                      onClick={handleApplyEndGameUrl}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 rounded-lg transition"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>

              {/* Text Customization Fields */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-3">
                <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                  Textos da Tela de Encerramento
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Título Principal (Headline):</label>
                    <input
                      type="text"
                      value={settingsDraft.endGameImage.headline ?? ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          endGameImage: {
                            ...prev.endGameImage,
                            headline: e.target.value,
                          },
                        }))
                      }
                      placeholder="Ex: Parabéns pelo Desafio!"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Texto do Botão (Voltar à Tela Inicial):</label>
                    <input
                      type="text"
                      value={settingsDraft.endGameImage.ctaText ?? ''}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          endGameImage: {
                            ...prev.endGameImage,
                            ctaText: e.target.value,
                          },
                        }))
                      }
                      placeholder="Ex: Voltar à Tela Inicial"
                      className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Subtítulo / Mensagem para o Jogador:</label>
                  <textarea
                    rows={2}
                    value={settingsDraft.endGameImage.subheadline ?? ''}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        endGameImage: {
                          ...prev.endGameImage,
                          subheadline: e.target.value,
                        },
                      }))
                    }
                    placeholder="Ex: Obrigado por participar! Consulte a sua pontuação e tempo de reação."
                    className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              {/* Orange Section Config: Performance Header, Stars & Classification */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Cabeçalho de Desempenho, Estrelas &amp; Classificação
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Configure o bloco superior da tela de resultado (nome da fase, estrelas, classificação e mensagem).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settingsDraft.endGameImage.showPerformanceHeader !== false}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        endGameImage: {
                          ...prev.endGameImage,
                          showPerformanceHeader: e.target.checked,
                        },
                      }))
                    }
                    className="w-5 h-5 accent-cyan-500 cursor-pointer shrink-0"
                  />
                </div>

                {settingsDraft.endGameImage.showPerformanceHeader !== false && (
                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">Nome da Fase</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showStageTitle !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, showStageTitle: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">Estrelas (★)</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showStars !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, showStars: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">Classificação</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showClassification !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, showClassification: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">Frase de Feedback</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showPerformanceMessage !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, showPerformanceMessage: e.target.checked },
                            }))
                          }
                          className="w-4 h-4 accent-cyan-500"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Título Superior (Fase / Evento):
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.customStageTitle ?? ''}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, customStageTitle: e.target.value },
                            }))
                          }
                          placeholder="Vazio = nome automático da fase"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Rótulo de Desempenho:
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.performanceLabel ?? 'DESEMPENHO:'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, performanceLabel: e.target.value },
                            }))
                          }
                          placeholder="Ex: DESEMPENHO:"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Prefixo da Classificação:
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.classificationPrefix ?? 'Classificação'}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, classificationPrefix: e.target.value },
                            }))
                          }
                          placeholder="Ex: Classificação (ou deixe vazio)"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Mensagem Personalizada de Desempenho (Opcional):
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.endGameImage.customPerformanceMessage ?? ''}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: { ...prev.endGameImage, customPerformanceMessage: e.target.value },
                          }))
                        }
                        placeholder="Deixe vazio para usar a frase automática da classificação (ou escreva sua mensagem)"
                        className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Green Section Config: Performance Metrics Cards, Pest Breakdown & Footer Ranking Button */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Cartões de Métricas, Pragas &amp; Botão Ranking
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Oculte ou personalize o nome de cada cartão de resultado (Tempo Médio, Melhor Acerto, Bombas Acertadas, Pontuação), contagem de pragas e botão Ranking.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settingsDraft.endGameImage.showMetricsGrid !== false}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        endGameImage: {
                          ...prev.endGameImage,
                          showMetricsGrid: e.target.checked,
                        },
                      }))
                    }
                    className="w-5 h-5 accent-emerald-500 cursor-pointer shrink-0"
                    title="Mostrar ou ocultar toda a barra de métricas"
                  />
                </div>

                {settingsDraft.endGameImage.showMetricsGrid !== false && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800 text-xs">
                    {/* Tempo Médio */}
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-cyan-300 font-semibold">Tempo Médio</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showAverageTimeCard !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                showAverageTimeCard: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.endGameImage.averageTimeLabel ?? 'Tempo Médio'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              averageTimeLabel: e.target.value,
                            },
                          }))
                        }
                        placeholder="Tempo Médio"
                        className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                      />
                    </div>

                    {/* Melhor Acerto */}
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-amber-300 font-semibold">Melhor Acerto</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showBestHitCard !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                showBestHitCard: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.endGameImage.bestHitLabel ?? 'Melhor Acerto'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              bestHitLabel: e.target.value,
                            },
                          }))
                        }
                        placeholder="Melhor Acerto"
                        className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                      />
                    </div>

                    {/* Bombas Acertadas */}
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-rose-300 font-semibold">Bombas Acertadas</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showBombsHitCard !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                showBombsHitCard: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.endGameImage.bombsHitLabel ?? 'Bombas Acertadas'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              bombsHitLabel: e.target.value,
                            },
                          }))
                        }
                        placeholder="Bombas Acertadas"
                        className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                      />
                    </div>

                    {/* Pontuação */}
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="text-purple-300 font-semibold">Pontuação</span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showScoreCard !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                showScoreCard: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-emerald-500"
                        />
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.endGameImage.scoreLabel ?? 'Pontuação'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              scoreLabel: e.target.value,
                            },
                          }))
                        }
                        placeholder="Pontuação"
                        className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                      />
                    </div>
                  </div>
                )}

                {/* Pest Breakdown & Footer Ranking Button Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-slate-200 font-semibold">
                        Caixa &quot;Pragas Eliminadas na Sala&quot;
                      </span>
                      <input
                        type="checkbox"
                        checked={settingsDraft.endGameImage.showPestBreakdown !== false}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              showPestBreakdown: e.target.checked,
                            },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-500"
                      />
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.endGameImage.pestBreakdownTitle ?? 'Pragas Eliminadas na Sala'}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          endGameImage: {
                            ...prev.endGameImage,
                            pestBreakdownTitle: e.target.value,
                          },
                        }))
                      }
                      placeholder="Pragas Eliminadas na Sala"
                      className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-slate-200 font-semibold">
                        Botão &quot;Ranking&quot; no Rodapé
                      </span>
                      <input
                        type="checkbox"
                        checked={settingsDraft.endGameImage.showRankingButton !== false}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            endGameImage: {
                              ...prev.endGameImage,
                              showRankingButton: e.target.checked,
                            },
                          }))
                        }
                        className="w-4 h-4 accent-emerald-500"
                      />
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.endGameImage.rankingButtonText ?? 'Ranking'}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          endGameImage: {
                            ...prev.endGameImage,
                            rankingButtonText: e.target.value,
                          },
                        }))
                      }
                      placeholder="Ranking"
                      className="w-full px-2.5 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Blue Section Config: Unlocked Prizes Box */}
              <div className="p-4 bg-slate-900/80 border border-slate-800 rounded-xl space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
                      Caixa de Prêmios Desbloqueados por Desempenho
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Personalize o título, ícone, nome e descrição do prêmio exibido no rodapé dos resultados (ou oculte esta caixa).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settingsDraft.endGameImage.showPrizesSection !== false}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        endGameImage: {
                          ...prev.endGameImage,
                          showPrizesSection: e.target.checked,
                        },
                      }))
                    }
                    className="w-5 h-5 accent-amber-500 cursor-pointer shrink-0"
                  />
                </div>

                {settingsDraft.endGameImage.showPrizesSection !== false && (
                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Título da Caixa de Prêmios:
                        </label>
                        <input
                          type="text"
                          value={
                            settingsDraft.endGameImage.prizesSectionTitle ??
                            'PRÊMIOS DESBLOQUEADOS POR DESEMPENHO!'
                          }
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, prizesSectionTitle: e.target.value },
                            }))
                          }
                          placeholder="Ex: PRÊMIOS DESBLOQUEADOS POR DESEMPENHO!"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Ícone / Emoji do Prêmio:
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.customPrizeIcon ?? ''}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, customPrizeIcon: e.target.value },
                            }))
                          }
                          placeholder="Ex: 🎁 🏆 ⚡ (opcional)"
                          maxLength={8}
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Nome / Título Personalizado do Prêmio:
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.customPrizeTitle ?? ''}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, customPrizeTitle: e.target.value },
                            }))
                          }
                          placeholder="Vazio = usa prêmio padrão da fase"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Descrição / Instrução de Retirada:
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.endGameImage.customPrizeDescription ?? ''}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: { ...prev.endGameImage, customPrizeDescription: e.target.value },
                            }))
                          }
                          placeholder="Ex: Apresente esta tela no stand para retirar seu brinde!"
                          className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">
                          Mostrar Prêmio Personalizado em Todas as Notas (incl. F)
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(settingsDraft.endGameImage.alwaysShowCustomPrize)}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                alwaysShowCustomPrize: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-amber-500"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 cursor-pointer">
                        <span className="text-slate-200 font-semibold">
                          Exibir Botão "Equipar" nos Prêmios
                        </span>
                        <input
                          type="checkbox"
                          checked={settingsDraft.endGameImage.showEquipRewardButton !== false}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              endGameImage: {
                                ...prev.endGameImage,
                                showEquipRewardButton: e.target.checked,
                              },
                            }))
                          }
                          className="w-4 h-4 accent-amber-500"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: Slides de Espera / Protetor de Ecrã */}
          {isFullAdmin && activeTab === 'slides' && (
            <IdleSlideshowTab
              config={settingsDraft.idleSlideshow || DEFAULT_ADMIN_SETTINGS.idleSlideshow!}
              mediaRevisions={settingsDraft.mediaRevisions}
              primaryColor={settingsDraft.branding.primaryColor}
              onChange={(nextIdle) =>
                setSettingsDraft((prev) => ({
                  ...prev,
                  idleSlideshow: nextIdle,
                }))
              }
              onPreviewNow={async () => {
                await flushChangesToCloud(settingsDraftRef.current, { silent: true, resetArena: true });
                onPreviewSlideshow?.();
              }}
              onNotify={showToast}
            />
          )}

          {/* TAB 5: Gestão do Ranking */}
          {isFullAdmin && activeTab === 'leaderboard' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider">
                    Gerenciador de Placar & Recordes Mundiais
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Modere recordes, remova trapaceiros ou reinicie o ranking para um novo campeonato.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      if (confirm('Zerar todas as pontuações e iniciar um novo torneio do zero?')) {
                        onClearLeaderboard();
                        showToast('Ranking global zerado para novo torneio!');
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-rose-300 bg-rose-950/70 border border-rose-800 hover:bg-rose-900 rounded-lg transition"
                  >
                    Zerar Todo o Ranking
                  </button>

                  <button
                    onClick={() => {
                      onRestoreLeaderboard();
                      showToast('Recordes padrão restaurados com sucesso.');
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition"
                  >
                    Restaurar Padrão
                  </button>
                </div>
              </div>

              {/* Table of entries */}
              <div className="border border-slate-800 rounded-xl overflow-hidden bg-slate-950/70">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 font-mono-code uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Jogador</th>
                      <th className="py-2.5 px-3 text-right">Pontuação</th>
                      <th className="py-2.5 px-3 text-right">Tempo Médio</th>
                      <th className="py-2.5 px-3 text-center">Fase</th>
                      <th className="py-2.5 px-3 text-center">Data</th>
                      <th className="py-2.5 px-3 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {leaderboardEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          Nenhum recorde registrado no momento.
                        </td>
                      </tr>
                    ) : (
                      leaderboardEntries.map((e) => (
                        <tr key={e.id} className="hover:bg-slate-900/50">
                          <td className="py-2 px-3 font-semibold text-white flex items-center gap-2">
                            <span>{e.country}</span>
                            <span>{e.playerName}</span>
                            {e.isUser && (
                              <span className="text-[9px] bg-cyan-950 text-cyan-400 px-1 rounded border border-cyan-800">
                                VOCÊ
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-display font-bold text-white">
                            {e.score.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-code text-cyan-400">
                            {e.averageReactionMs}ms
                          </td>
                          <td className="py-2 px-3 text-center font-mono-code text-slate-400">
                            {e.levelId === 'all' ? 'Geral' : `Fase ${e.levelId}`}
                          </td>
                          <td className="py-2 px-3 text-center text-slate-400 font-mono-code">
                            {e.date}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <button
                              onClick={() => {
                                onDeleteLeaderboardEntry(e.id);
                                showToast(`Recorde de ${e.playerName} excluído.`);
                              }}
                              className="p-1 text-rose-400 hover:text-rose-200 hover:bg-rose-950/80 rounded transition"
                              title="Excluir recorde"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: Equipa, Colaboradores & Segurança */}
          {isFullAdmin && activeTab === 'security' && (
            <div className="space-y-5">
              {/* Team & Collaborator Roles Management */}
              <div className="p-5 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                    <Users className="w-4 h-4 text-cyan-400" />
                    <span>Equipa: Adicionar Colaborador Padrão ou Administrador</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-1">
                    O <strong className="text-cyan-300">Colaborador Padrão</strong> tem acesso exclusivo à aba <strong>Dados &amp; Ranking</strong> (para visualizar e exportar em PDF/Excel os dados recolhidos dos participantes). O <strong className="text-emerald-300">Administrador</strong> tem acesso total ao painel.
                  </p>
                </div>

                <form onSubmit={handleAddStaffUser} className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-3">
                  <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                    Novo Usuário de Acesso
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Nome Completo:</label>
                      <input
                        type="text"
                        value={newStaffName}
                        onChange={(e) => {
                          setNewStaffName(e.target.value);
                          setStaffError('');
                        }}
                        placeholder="Ex: Ana Costa"
                        maxLength={80}
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Usuário / E-mail:</label>
                      <input
                        type="text"
                        value={newStaffUsername}
                        onChange={(e) => {
                          setNewStaffUsername(e.target.value);
                          setStaffError('');
                        }}
                        placeholder="Ex: ana@agimus.pt"
                        maxLength={120}
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Senha de Acesso:</label>
                      <div className="relative">
                        <input
                          type={showNewStaffPass ? 'text' : 'password'}
                          value={newStaffPassword}
                          onChange={(e) => {
                            setNewStaffPassword(e.target.value);
                            setStaffError('');
                          }}
                          placeholder="Mínimo 4 caracteres"
                          className="w-full pl-3 pr-8 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewStaffPass(!showNewStaffPass)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                        >
                          {showNewStaffPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tipo de Conta:</label>
                      <select
                        value={newStaffRole}
                        onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold"
                      >
                        <option value="collaborator">Colaborador Padrão (Só Dados/Ranking)</option>
                        <option value="admin">Administrador (Acesso Total)</option>
                      </select>
                    </div>
                  </div>

                  {staffError && (
                    <div className="text-xs text-rose-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{staffError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-400">
                      {newStaffRole === 'collaborator'
                        ? 'Permissão: verá apenas a aba de Dados Recolhidos & Ranking (PDF/Excel).'
                        : 'Permissão: acesso completo a todas as configurações, fases e exclusões.'}
                    </span>
                    <button
                      type="submit"
                      disabled={isSavingStaff}
                      className="px-4 py-2 text-xs font-bold text-slate-950 rounded-lg flex items-center gap-1.5 transition shadow active:scale-95 disabled:opacity-50"
                      style={{ backgroundColor: settingsDraft.branding.primaryColor }}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isSavingStaff ? 'Adicionando...' : 'Adicionar Usuário'}</span>
                    </button>
                  </div>
                </form>

                {/* Registered Staff List */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-slate-300 uppercase font-mono-code">
                    Usuários Cadastrados ({staffUsers.length})
                  </div>

                  {staffUsers.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-500 text-center">
                      Nenhum colaborador padrão ou administrador adicional cadastrado. Apenas a Senha Mestra está ativa.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {staffUsers.map((user) => {
                        const isSelf = currentSession?.userId === user.id;
                        return (
                          <div
                            key={user.id}
                            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              user.active
                                ? 'bg-slate-950/75 border-slate-800'
                                : 'bg-slate-950/40 border-slate-800/50 opacity-70'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                                  {user.role === 'admin' ? (
                                    <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  ) : (
                                    <User className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  )}
                                  <span>{user.name}</span>
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold uppercase ${
                                    user.role === 'admin'
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                                  }`}
                                >
                                  {user.role === 'admin' ? 'Administrador' : 'Colaborador Padrão'}
                                </span>
                                {!user.active && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold uppercase bg-rose-950 text-rose-300 border border-rose-800">
                                    Desativado
                                  </span>
                                )}
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/40">
                                    Você
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono-code text-slate-400 flex flex-wrap items-center gap-3">
                                <span>Login: <strong className="text-slate-200">{user.username}</strong></span>
                                {user.lastLoginAt && (
                                  <span>
                                    Último acesso: {new Date(user.lastLoginAt).toLocaleString('pt-PT')}
                                  </span>
                                )}
                              </div>

                              {resettingUserId === user.id && (
                                <div className="flex items-center gap-2 pt-1.5">
                                  <input
                                    type="password"
                                    value={resetUserPassword}
                                    onChange={(e) => setResetUserPassword(e.target.value)}
                                    placeholder="Nova senha (mín. 4 caracteres)"
                                    className="px-2.5 py-1 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleResetStaffPassword(user)}
                                    className="px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResettingUserId(null);
                                      setResetUserPassword('');
                                    }}
                                    className="px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleToggleStaffRole(user)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 transition disabled:opacity-40"
                                title="Alternar entre Colaborador Padrão e Administrador"
                              >
                                {user.role === 'admin' ? 'Mudar p/ Colaborador' : 'Tornar Admin'}
                              </button>

                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleToggleStaffActive(user)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-200 flex items-center gap-1 transition disabled:opacity-40"
                              >
                                {user.active ? (
                                  <>
                                    <UserX className="w-3 h-3 text-amber-400" />
                                    <span>Desativar</span>
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3 h-3 text-emerald-400" />
                                    <span>Ativar</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setResettingUserId(resettingUserId === user.id ? null : user.id);
                                  setResetUserPassword('');
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-cyan-300 transition"
                              >
                                Redefinir Senha
                              </button>

                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => {
                                  if (confirm(`Remover o usuário "${user.name}" (${user.username})?`)) {
                                    onDeleteStaffUser(user.id);
                                    showToast(`Usuário "${user.name}" removido.`);
                                  }
                                }}
                                className="p-1.5 text-rose-400 hover:text-rose-200 hover:bg-rose-950/60 rounded-lg transition disabled:opacity-30"
                                title="Remover usuário"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Lock Entire App with Password */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400" />
                    <span>Bloquear Todo o Aplicativo com Senha (Modo Kiosk)</span>
                    {settingsDraft.lockEntireAppWithPassword && (
                      <span className="px-1.5 py-0.2 bg-amber-400 text-slate-950 text-[9px] font-bold rounded">
                        BLOQUEIO ATIVO
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Exige que qualquer pessoa insira uma senha de acesso para jogar ou visualizar o app.
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={settingsDraft.lockEntireAppWithPassword}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      lockEntireAppWithPassword: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 accent-amber-500 cursor-pointer"
                />
              </div>

              {/* Tournament Mode */}
              <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    <span>Modo Torneio Competitivo Oficial</span>
                    {settingsDraft.tournamentMode && (
                      <span className="px-1.5 py-0.2 bg-cyan-400 text-slate-950 text-[9px] font-bold rounded">
                        TORNEIO ATIVO
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Desativa cheats de sandbox durante partidas para garantir integridade competitiva.
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={settingsDraft.tournamentMode}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      tournamentMode: e.target.checked,
                    }))
                  }
                  className="w-5 h-5 accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* Master Admin Identity & Change Password Form */}
              <div className="p-5 bg-slate-950/80 border border-slate-800 rounded-xl space-y-5">
                <div>
                  <div className="text-xs font-bold text-white uppercase tracking-wider mb-1 flex items-center gap-1.5 font-display">
                    <Shield className="w-4 h-4 text-emerald-400" />
                    <span>Identificação do Administrador Mestre (Obrigatório no Login)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mb-3">
                    O acesso ao Modo Administrador exige sempre o preenchimento conjunto do <strong>Nome / Usuário</strong> e da <strong>Senha</strong>.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Usuário / Login do Admin Mestre:
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.adminUsername ?? 'admin'}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            adminUsername: e.target.value.replace(/\s+/g, '').slice(0, 60),
                          }))
                        }
                        onBlur={() => {
                          if (!settingsDraft.adminUsername?.trim()) {
                            setSettingsDraft((prev) => ({ ...prev, adminUsername: 'admin' }));
                          }
                        }}
                        placeholder="Ex: admin"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Nome de Exibição do Administrador:
                      </label>
                      <input
                        type="text"
                        value={settingsDraft.adminDisplayName || ''}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            adminDisplayName: e.target.value.slice(0, 80),
                          }))
                        }
                        placeholder="Ex: Administrador Agimus"
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-800/80 pt-4">
                  <div className="text-xs font-bold text-white uppercase tracking-wider mb-3 flex items-center gap-1.5 font-display">
                    <Key className="w-4 h-4 text-cyan-400" />
                    <span>Alterar Senha Mestra do Administrador</span>
                  </div>

                  {(!adminSettings.passwordHash || adminSettings.passwordHash === 'admin123') && (
                    <div className="mb-3 p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/40 text-[11px] text-amber-200 flex items-center gap-2 max-w-md">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>A senha inicial ainda está ativa. Recomendamos definir uma senha personalizada abaixo.</span>
                    </div>
                  )}

                  <form onSubmit={handleChangePassword} className="space-y-3 max-w-md">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Senha Atual:</label>
                      <div className="relative">
                        <input
                          type={showPasswords ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Digite a senha atual..."
                          className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPasswords(!showPasswords)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                        >
                          {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Nova Senha:</label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 4 caracteres..."
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Confirmar Nova Senha:</label>
                      <input
                        type={showPasswords ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita a nova senha..."
                        className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                      />
                    </div>

                    {passwordError && (
                      <div className="text-xs text-rose-400 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{passwordError}</span>
                      </div>
                    )}

                    {passwordSuccess && (
                      <div className="text-xs text-emerald-400 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Senha atualizada com sucesso!</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition"
                    >
                      Atualizar Senha Mestra
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <span className="text-slate-400 font-mono-code text-[10px] sm:text-[11px]">
            Atalho: <strong className="text-cyan-400">ALT + C</strong> · Mobile:{' '}
            <strong className="text-cyan-400">5 toques / segurar logo</strong>
          </span>

          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={handleSafeClose}
              className="px-4 py-2 text-slate-300 hover:text-white bg-slate-900 border border-slate-800 rounded-xl transition"
            >
              Fechar Painel
            </button>
            {isFullAdmin && (
              <button
                onClick={handleSaveAll}
                className="px-5 py-2 font-bold text-slate-950 rounded-xl transition shadow-lg active:scale-95"
                style={{
                  backgroundColor: settingsDraft.branding.primaryColor,
                  boxShadow: `0 0 15px ${settingsDraft.branding.primaryColor}55`,
                }}
              >
                Salvar Tudo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
