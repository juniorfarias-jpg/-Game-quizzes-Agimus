import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  LevelConfig, 
  TargetFigureData, 
  FigureShapeType, 
  HitRecord, 
  FigureTheme, 
  CrosshairType,
  CustomTargetImageConfig,
  DevControlOverrides,
  ArenaSceneConfig,
  PestKind,
  AppCustomizationConfig,
  MobileOptimizationConfig,
  AppScreenOrientationMode
} from '../types/game';
import { sound } from '../utils/sound';
import { TargetFigure } from './TargetFigure';
import { CustomCrosshair } from './CustomCrosshair';
import { PestSprite, PEST_META } from './PestSprite';
import { WalkingCats } from './WalkingCats';
import { getRoomTheme, getRoomSceneImage } from '../utils/roomThemes';
import { Volume2, VolumeX, RotateCcw, Play, Flame, Target, Zap, ShieldAlert, Sliders, Minimize2, Maximize2, Smartphone, X, Clock } from 'lucide-react';

interface ArenaProps {
  level: LevelConfig;
  theme: FigureTheme;
  crosshair: CrosshairType;
  customImage?: CustomTargetImageConfig;
  sceneConfig?: ArenaSceneConfig;
  uiCustomization?: AppCustomizationConfig;
  mobileConfig?: MobileOptimizationConfig;
  screenOrientation?: AppScreenOrientationMode;
  onInstallOrFrameless?: () => void;
  devOverrides?: DevControlOverrides;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onRestart: () => void;
  onOpenControlPanel?: () => void;
  onBeforeStart?: () => boolean;
  autoStartSignal?: number;
  onComplete: (stats: {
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
  }) => void;
  isAdminLoggedIn?: boolean;
  primaryColor?: string;
}

interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  subText?: string;
  color: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  size: number;
}

const NEON_COLORS = [
  '#22d3ee', // Cyan
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#3b82f6', // Electric Blue
];

const SHAPES: FigureShapeType[] = ['circle', 'star', 'diamond', 'hexagon', 'triangle'];


export const Arena: React.FC<ArenaProps> = ({
  level,
  theme,
  crosshair,
  customImage,
  sceneConfig,
  uiCustomization,
  mobileConfig,
  screenOrientation = 'vertical',
  onInstallOrFrameless,
  devOverrides,
  soundEnabled,
  onToggleSound,
  onRestart,
  onOpenControlPanel,
  onBeforeStart,
  autoStartSignal = 0,
  onComplete,
  isAdminLoggedIn = false,
  primaryColor = '#00d2ff',
}) => {
  const arenaRootRef = useRef<HTMLDivElement>(null);
  const arenaRef = useRef<HTMLDivElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);

  // Game state ('ready' = kiosk idle screen with big start button)
  const [gameState, setGameState] = useState<'ready' | 'countdown' | 'playing' | 'paused' | 'ended'>('ready');
  const [countdown, setCountdown] = useState<number>(3);
  const [activeFigures, setActiveFigures] = useState<TargetFigureData[]>([]);
  const [floatingTexts, setFloatingTexts] = useState<FloatingText[]>([]);
  
  // Stats & Stage Timer
  const stageDurationSec = Math.max(0, Math.round(level.stageDurationSec ?? 0));
  const isTimedStage = stageDurationSec > 0;
  const [timeLeftSec, setTimeLeftSec] = useState<number>(stageDurationSec);
  const [spawnedCount, setSpawnedCount] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [hits, setHits] = useState<number>(0);
  const [misses, setMisses] = useState<number>(0);
  const [trapsHit, setTrapsHit] = useState<number>(0);
  const [hitRecords, setHitRecords] = useState<HitRecord[]>([]);
  const [lastReactionMs, setLastReactionMs] = useState<number | null>(null);

  // Mouse/Touch coords & device capabilities
  const [mousePos, setMousePos] = useState({ x: -100, y: -100 });
  const [isHoveringArena, setIsHoveringArena] = useState(false);
  const [screenShake, setScreenShake] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const [isTouchInput, setIsTouchInput] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false
  );
  const [dismissOrientationTip, setDismissOrientationTip] = useState<boolean>(false);

  useEffect(() => {
    const updateViewport = () => {
      setIsMobileViewport(window.innerWidth < 768);
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
    };
  }, []);

  // Refs for tracking mutable loops
  const particlesRef = useRef<Particle[]>([]);
  const timeoutRefs = useRef<NodeJS.Timeout[]>([]);
  const animFrameRef = useRef<number | null>(null);

  const clearAllTimeouts = () => {
    timeoutRefs.current.forEach(clearTimeout);
    timeoutRefs.current = [];
  };

  // Particles animation loop
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particlesRef.current = particlesRef.current.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.1; // gravity
        p.alpha -= 0.025;

        if (p.alpha <= 0) return false;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        return true;
      });

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const spawnParticles = (x: number, y: number, color: string, count = 18) => {
    const newParticles: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5);
      const speed = 2 + Math.random() * 5;
      newParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        alpha: 1,
        size: 2 + Math.random() * 3,
      });
    }
    particlesRef.current.push(...newParticles);
  };

  // Trigger floating text feedback
  const addFloatingText = (x: number, y: number, text: string, subText: string | undefined, color: string) => {
    const id = `float-${Date.now()}-${Math.random()}`;
    setFloatingTexts((prev) => [...prev, { id, x, y, text, subText, color }]);
    setTimeout(() => {
      setFloatingTexts((prev) => prev.filter((item) => item.id !== id));
    }, 800);
  };

  // Countdown timer on start
  useEffect(() => {
    if (gameState !== 'countdown') return;

    sound.playCountdown(countdown === 1);

    if (countdown > 1) {
      const timer = setTimeout(() => {
        setCountdown((c) => c - 1);
      }, 850);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        setGameState('playing');
        sound.playCountdown(true);
      }, 850);
      return () => clearTimeout(timer);
    }
  }, [countdown, gameState]);

  const tryEnterFullscreen = useCallback(() => {
    try {
      const el = arenaRootRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> }) | null;
      if (el && !document.fullscreenElement) {
        if (el.requestFullscreen) {
          el.requestFullscreen().catch(() => {});
        } else if (el.webkitRequestFullscreen) {
          el.webkitRequestFullscreen().catch(() => {});
        }
      }
    } catch {}
  }, []);

  const tryExitFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}
  }, []);

  useEffect(() => {
    setTimeLeftSec(stageDurationSec);
  }, [stageDurationSec, level.id]);

  // Timed stage countdown (when stageDurationSec > 0)
  useEffect(() => {
    if (gameState !== 'playing' || !isTimedStage) return;
    if (timeLeftSec <= 0) {
      clearAllTimeouts();
      setActiveFigures([]);
      setGameState('ended');
      return;
    }
    const timer = setTimeout(() => {
      setTimeLeftSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [gameState, isTimedStage, timeLeftSec]);

  const handleStartGame = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (onBeforeStart && !onBeforeStart()) {
      return;
    }
    tryEnterFullscreen();
    setTimeLeftSec(stageDurationSec);
    setCountdown(3);
    setGameState('countdown');
  };

  // Auto-start trigger after completing registration from Play click
  const prevAutoStartRef = useRef(autoStartSignal);
  useEffect(() => {
    if (autoStartSignal > 0 && autoStartSignal !== prevAutoStartRef.current) {
      prevAutoStartRef.current = autoStartSignal;
      tryEnterFullscreen();
      setTimeLeftSec(stageDurationSec);
      setCountdown(3);
      setGameState('countdown');
    }
  }, [autoStartSignal, tryEnterFullscreen, stageDurationSec]);

  const isLivingRoomMode =
    sceneConfig?.mode === 'living_room_pests' && !(customImage?.enabled && customImage.imageUrl);
  const isVerticalMode = screenOrientation === 'vertical';
  const useVerticalSceneImg = isVerticalMode || (isMobileViewport && isPortrait);
  const activeRoomTheme = getRoomTheme(sceneConfig?.roomTheme);
  const activeRoomImageUrl =
    sceneConfig?.customBackgroundUrl ||
    getRoomSceneImage(sceneConfig?.roomTheme, useVerticalSceneImg);

  // Target spawner logic
  const spawnTarget = useCallback(() => {
    if (gameState !== 'playing') return;

    setSpawnedCount((prev) => {
      if (!isTimedStage && prev >= level.targetCount) {
        return prev;
      }

      const trapChance = devOverrides?.trapChanceOverride != null 
        ? devOverrides.trapChanceOverride 
        : level.trapChance;
      const isTrap = Math.random() < trapChance && prev > 2;
      const isGolden = !isTrap && Math.random() < level.goldenChance;
      const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];

      // Choose pest kind if Living Room Pest Mode is active
      let pestKind: PestKind | undefined = undefined;
      if (isLivingRoomMode && !isTrap) {
        const enabledList: PestKind[] = [];
        if (sceneConfig?.enabledPests?.flea !== false) enabledList.push('flea');
        if (sceneConfig?.enabledPests?.tick !== false) enabledList.push('tick');
        if (sceneConfig?.enabledPests?.flea_egg !== false) enabledList.push('flea_egg');
        if (sceneConfig?.enabledPests?.flea_larva !== false) enabledList.push('flea_larva');
        const pool: PestKind[] = enabledList.length > 0 ? enabledList : ['flea', 'tick', 'flea_egg', 'flea_larva'];
        pestKind = pool[Math.floor(Math.random() * pool.length)];
      }

      const color = isTrap 
        ? '#ef4444' 
        : isGolden 
        ? '#fbbf24' 
        : pestKind
        ? PEST_META[pestKind].color
        : NEON_COLORS[Math.floor(Math.random() * NEON_COLORS.length)];

      const isMoving = devOverrides?.movingTargetsOverride != null
        ? devOverrides.movingTargetsOverride
        : level.movingTargets;

      // Drift velocities for moving targets (or subtle crawling for fleas/ticks in higher levels)
      const vx = isMoving ? (Math.random() - 0.5) * 0.4 : 0;
      const vy = isMoving ? (Math.random() - 0.5) * 0.4 : 0;

      const isMobileBoostActive = isMobileViewport && mobileConfig?.enabled !== false;
      const baseDur = devOverrides?.targetDurationOverrideMs != null
        ? devOverrides.targetDurationOverrideMs
        : level.baseDurationMs;
      const extraMobileMs = isMobileBoostActive ? (mobileConfig?.extraReactionTimeMs ?? 150) : 0;
      const durationMs = (isGolden ? Math.round(baseDur * 0.85) : baseDur) + extraMobileMs;

      const rawSize = devOverrides?.targetSizeOverridePx != null
        ? devOverrides.targetSizeOverridePx
        : level.targetSize;
      const baseTargetSize = pestKind ? Math.max(rawSize, 62) : rawSize;
      const mobileScale = isMobileBoostActive ? (mobileConfig?.targetSizeMultiplier ?? 1.25) : 1;
      const targetSize = isMobileBoostActive
        ? Math.min(124, Math.max(52, Math.round(baseTargetSize * mobileScale)))
        : baseTargetSize;

      // Position selection: in living room mode spawn preferentially on sofa, armchairs, cat & rug
      let x = isMobileViewport ? 14 + Math.random() * 72 : 12 + Math.random() * 76;
      let y = isMobileViewport ? 16 + Math.random() * 68 : 14 + Math.random() * 72;

      if (isLivingRoomMode) {
        const activeHotspots = useVerticalSceneImg
          ? activeRoomTheme.verticalHotspots
          : activeRoomTheme.horizontalHotspots;
        const totalWeight = activeHotspots.reduce((acc, h) => acc + h.weight, 0);
        let roll = Math.random() * totalWeight;
        let chosen = activeHotspots[0];
        for (const spot of activeHotspots) {
          roll -= spot.weight;
          if (roll <= 0) {
            chosen = spot;
            break;
          }
        }
        x = chosen.xMin + Math.random() * (chosen.xMax - chosen.xMin);
        y = chosen.yMin + Math.random() * (chosen.yMax - chosen.yMin);
      }

      if (isMobileViewport) {
        x = Math.min(88, Math.max(12, x));
        y = Math.min(84, Math.max(14, y));
      }

      const newFigure: TargetFigureData = {
        id: `fig-${Date.now()}-${Math.random()}`,
        x,
        y,
        size: targetSize,
        shape,
        pestKind,
        color,
        spawnTime: performance.now(),
        durationMs,
        isTrap,
        isGolden,
        points: isGolden ? 3000 : 1000,
        vx,
        vy,
      };

      setActiveFigures((current) => [...current, newFigure]);

      // Schedule auto-expire if player fails to click
      const expireTimeout = setTimeout(() => {
        setActiveFigures((current) => {
          const exists = current.find((f) => f.id === newFigure.id);
          if (exists) {
            if (!exists.isTrap) {
              // Missed target!
              setMisses((m) => m + 1);
              setCombo(0);
              sound.playMiss();
            }
            return current.filter((f) => f.id !== newFigure.id);
          }
          return current;
        });
      }, durationMs);

      timeoutRefs.current.push(expireTimeout);

      return prev + 1;
    });
  }, [gameState, level, isLivingRoomMode, sceneConfig, devOverrides, isMobileViewport, mobileConfig, useVerticalSceneImg, activeRoomTheme, isTimedStage]);

  // Schedule next spawns while playing
  useEffect(() => {
    if (gameState !== 'playing') return;

    if (!isTimedStage && spawnedCount >= level.targetCount && activeFigures.length === 0) {
      // Level complete!
      const endTimer = setTimeout(() => {
        setGameState('ended');
      }, 500);
      return () => clearTimeout(endTimer);
    }

    if (isTimedStage || spawnedCount < level.targetCount) {
      const activeCount = activeFigures.length;
      if (activeCount < level.multiTargetMax) {
        const delay = Math.random() * (level.spawnDelayMaxMs - level.spawnDelayMinMs) + level.spawnDelayMinMs;
        const timer = setTimeout(() => {
          spawnTarget();
        }, delay);
        timeoutRefs.current.push(timer);
        return () => clearTimeout(timer);
      }
    }
  }, [gameState, spawnedCount, activeFigures.length, level, spawnTarget, isTimedStage]);

  // Moving targets tick loop (Levels 4, 5, 6 or Dev Override)
  const isMovingActive = devOverrides?.movingTargetsOverride != null
    ? devOverrides.movingTargetsOverride
    : level.movingTargets;

  useEffect(() => {
    if (gameState !== 'playing' || !isMovingActive) return;

    let animId: number;

    const moveTick = () => {
      setActiveFigures((prev) =>
        prev.map((fig) => {
          if (!fig.vx && !fig.vy) return fig;
          let nx = fig.x + (fig.vx || 0);
          let ny = fig.y + (fig.vy || 0);
          let nvx = fig.vx || 0;
          let nvy = fig.vy || 0;

          if (nx < 8 || nx > 92) nvx = -nvx;
          if (ny < 12 || ny > 88) nvy = -nvy;

          return { ...fig, x: nx, y: ny, vx: nvx, vy: nvy };
        })
      );
      animId = requestAnimationFrame(moveTick);
    };

    animId = requestAnimationFrame(moveTick);
    return () => cancelAnimationFrame(animId);
  }, [gameState, isMovingActive]);

  // Stable ref for onComplete callback to avoid re-triggering completion effect
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const hasCompletedRef = useRef(false);

  // Reset completion flag when level changes
  useEffect(() => {
    hasCompletedRef.current = false;
  }, [level.id]);

  // Handle stage completion - executes strictly once per stage run
  useEffect(() => {
    if (gameState === 'ended' && !hasCompletedRef.current) {
      hasCompletedRef.current = true;
      clearAllTimeouts();
      const validRecords = hitRecords.filter((r) => !r.isTrap);
      const totalAttempts = validRecords.length + misses;
      const accuracy = totalAttempts > 0 ? Math.round((validRecords.length / totalAttempts) * 1000) / 10 : 0;
      const averageMs = validRecords.length > 0 
        ? Math.round(validRecords.reduce((acc, r) => acc + r.reactionTimeMs, 0) / validRecords.length) 
        : 0;
      const bestMs = validRecords.length > 0 
        ? Math.min(...validRecords.map((r) => r.reactionTimeMs)) 
        : 0;

      const pestBreakdown: Record<PestKind, number> = {
        flea: 0,
        tick: 0,
        flea_egg: 0,
        flea_larva: 0,
      };
      validRecords.forEach((r) => {
        if (r.pestKind) {
          pestBreakdown[r.pestKind] = (pestBreakdown[r.pestKind] || 0) + 1;
        }
      });

      onCompleteRef.current({
        levelId: level.id,
        score,
        averageMs,
        bestMs,
        accuracy,
        hits,
        misses,
        trapsHit,
        records: hitRecords,
        pestBreakdown: isLivingRoomMode ? pestBreakdown : undefined,
      });
      tryExitFullscreen();
    }
  }, [gameState, hitRecords, misses, score, hits, trapsHit, level.id, isLivingRoomMode, tryExitFullscreen]);

  // Target figure tapped/clicked (supports zero-latency PointerEvent on mobile)
  const triggerHaptic = (pattern: number | number[]) => {
    if (mobileConfig?.enabled === false || mobileConfig?.hapticFeedback === false) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {}
  };

  const handleFigureClick = (
    figure: TargetFigureData,
    e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    if (gameState !== 'playing') return;

    if ('pointerType' in e) {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        setIsTouchInput(true);
      } else if (e.pointerType === 'mouse') {
        setIsTouchInput(false);
      }
    }

    const rect = arenaRef.current?.getBoundingClientRect();
    const clickX = rect ? e.clientX - rect.left : 100;
    const clickY = rect ? e.clientY - rect.top : 100;

    // Remove clicked figure
    setActiveFigures((prev) => prev.filter((f) => f.id !== figure.id));

    if (figure.isTrap) {
      // Hit a prohibited trap bomb!
      sound.playTrap();
      triggerHaptic(75);
      setScreenShake(true);
      setTimeout(() => setScreenShake(false), 350);
      setCombo(0);
      setTrapsHit((t) => t + 1);
      const penalty = 500;
      setScore((s) => Math.max(0, s - penalty));

      addFloatingText(clickX, clickY, `-${penalty} ALVO PROIBIDO!`, 'Reset de Combo!', '#ef4444');
      spawnParticles(clickX, clickY, '#ef4444', 24);

      setHitRecords((prev) => [
        ...prev,
        {
          reactionTimeMs: 0,
          points: -penalty,
          combo: 0,
          isGolden: false,
          isTrap: true,
          ratingText: 'ARMADILHA',
          x: clickX,
          y: clickY,
        },
      ]);
      return;
    }

    // Valid target hit!
    const reactionTimeMs = Math.round(performance.now() - figure.spawnTime);
    setLastReactionMs(reactionTimeMs);

    // Calculate rating and points
    let ratingText = 'BOM';
    let ratingColor = '#3b82f6';
    let baseBonus = 0;

    if (reactionTimeMs < 195) {
      ratingText = 'INUMANO! ⚡';
      ratingColor = '#a855f7';
      baseBonus = 550;
      sound.playGodlike();
    } else if (reactionTimeMs < 255) {
      ratingText = 'DEUS DO REFLEXO 🔥';
      ratingColor = '#22d3ee';
      baseBonus = 350;
      sound.playHit(combo + 1);
    } else if (reactionTimeMs < 340) {
      ratingText = 'EXCELENTE ✨';
      ratingColor = '#10b981';
      baseBonus = 200;
      sound.playHit(combo + 1);
    } else if (reactionTimeMs < 440) {
      ratingText = 'BOM 👍';
      ratingColor = '#f59e0b';
      baseBonus = 80;
      sound.playHit(combo + 1);
    } else {
      ratingText = 'LENTO 🐢';
      ratingColor = '#94a3b8';
      baseBonus = 0;
      sound.playHit(1);
    }

    if (figure.isGolden) {
      sound.playGoldenHit();
      triggerHaptic([20, 25, 20]);
      ratingText = `3X OURO! (${reactionTimeMs}ms)`;
      ratingColor = '#fbbf24';
    } else {
      triggerHaptic(14);
    }

    // Multiplier based on combo streak
    const nextCombo = combo + 1;
    setCombo(nextCombo);
    setMaxCombo((max) => Math.max(max, nextCombo));
    setHits((h) => h + 1);

    const pestMeta = figure.pestKind ? PEST_META[figure.pestKind] : null;
    const comboMultiplier = 1 + Math.min(nextCombo * 0.1, 2.0);
    const speedPoints = Math.max(150, Math.round(1100 - reactionTimeMs * 1.4)) + baseBonus;
    const pestBonus = pestMeta ? pestMeta.bonusMultiplier : 1;
    const finalPoints = Math.round(speedPoints * comboMultiplier * pestBonus * (figure.isGolden ? 3 : 1));

    setScore((s) => s + finalPoints);

    addFloatingText(
      clickX, 
      clickY, 
      pestMeta ? `${pestMeta.eliminatedText} +${finalPoints}` : `+${finalPoints}`, 
      `${reactionTimeMs}ms · ${ratingText}`, 
      pestMeta ? pestMeta.color : ratingColor
    );

    spawnParticles(clickX, clickY, figure.isGolden ? '#fbbf24' : figure.color, figure.isGolden ? 30 : 16);

    setHitRecords((prev) => [
      ...prev,
      {
        reactionTimeMs,
        points: finalPoints,
        combo: nextCombo,
        isGolden: figure.isGolden,
        isTrap: false,
        pestKind: figure.pestKind,
        ratingText,
        x: clickX,
        y: clickY,
      },
    ]);
  };

  // Empty arena tapped/clicked (Miss)
  const handleArenaMiss = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gameState !== 'playing') return;

    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      setIsTouchInput(true);
    } else if (e.pointerType === 'mouse') {
      setIsTouchInput(false);
    }

    const rect = arenaRef.current?.getBoundingClientRect();
    const clickX = rect ? e.clientX - rect.left : 100;
    const clickY = rect ? e.clientY - rect.top : 100;

    sound.playMiss();
    triggerHaptic(35);
    setCombo(0);
    setMisses((m) => m + 1);
    const penalty = 80;
    setScore((s) => Math.max(0, s - penalty));

    addFloatingText(clickX, clickY, `-${penalty}`, 'CLIQUE EM FALSO', '#94a3b8');
    spawnParticles(clickX, clickY, '#64748b', 8);
  };

  // Mouse move handler for reticle (desktop mouse only)
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      setIsTouchInput(false);
      setMousePos({ x: e.clientX, y: e.clientY });
    }
  };

  // Sync canvas size (including fullscreen / full-viewport transitions)
  useEffect(() => {
    const handleResize = () => {
      if (arenaRef.current && particleCanvasRef.current) {
        particleCanvasRef.current.width = arenaRef.current.clientWidth;
        particleCanvasRef.current.height = arenaRef.current.clientHeight;
      }
    };
    handleResize();

    let observer: ResizeObserver | null = null;
    if (arenaRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleResize);
      observer.observe(arenaRef.current);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [gameState]);

  const totalAttempts = hits + misses;
  const currentAccuracy = totalAttempts > 0 ? Math.round((hits / totalAttempts) * 100) : 100;
  const validHits = hitRecords.filter((r) => !r.isTrap);
  const currentAvgMs = validHits.length > 0 
    ? Math.round(validHits.reduce((acc, r) => acc + r.reactionTimeMs, 0) / validHits.length) 
    : 0;

  const isFullScreenPlay = gameState === 'countdown' || gameState === 'playing';
  const showCrosshair =
    isHoveringArena &&
    gameState === 'playing' &&
    !(isTouchInput && (mobileConfig?.hideCrosshairOnTouch ?? true));
  const compactMobileHud = (isMobileViewport || isVerticalMode) && (mobileConfig?.compactHudOnMobile ?? true);
  const arenaHeightClass = isFullScreenPlay
    ? 'flex-1 min-h-0'
    : isVerticalMode
    ? 'flex-1 min-h-[440px]'
    : mobileConfig?.arenaHeightMode === 'compact'
    ? 'h-[400px] sm:h-[520px]'
    : mobileConfig?.arenaHeightMode === 'tall'
    ? 'h-[540px] sm:h-[560px]'
    : 'min-h-[430px] h-[calc(100dvh-11rem)] sm:h-[540px] max-h-[680px]';

  const orientationMismatch =
    isMobileViewport &&
    !dismissOrientationTip &&
    mobileConfig?.enabled !== false &&
    ((mobileConfig?.recommendedOrientation === 'landscape' && isPortrait) ||
      (mobileConfig?.recommendedOrientation === 'portrait' && !isPortrait));

  const verticalFramingWidthClass = isVerticalMode
    ? 'w-full portrait:max-w-none landscape:max-w-[560px]'
    : 'w-full';

  return (
    <div 
      ref={arenaRootRef}
      className={
        isFullScreenPlay
          ? 'fixed inset-0 z-50 w-screen h-[100dvh] bg-[#070b14] flex flex-col items-center p-1.5 sm:p-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] overflow-hidden'
          : isVerticalMode
          ? 'relative flex flex-col items-center w-full flex-1 min-h-0 mx-auto'
          : 'relative flex flex-col items-center w-full max-w-5xl mx-auto'
      }
      onPointerMove={handlePointerMove}
    >
      <CustomCrosshair
        x={mousePos.x}
        y={mousePos.y}
        type={crosshair}
        visible={showCrosshair}
      />

      {/* Top HUD Bar */}
      <div
        className={`${verticalFramingWidthClass} flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-4 bg-slate-900/85 backdrop-blur border border-slate-800 rounded-xl shadow-lg ${
          isFullScreenPlay
            ? compactMobileHud
              ? 'py-1.5 sm:py-2 mb-1.5 sm:mb-2 shrink-0'
              : 'py-2 mb-2 shrink-0'
            : compactMobileHud
            ? 'py-2 sm:py-2.5 mb-2'
            : 'py-3 mb-3'
        }`}
      >
        {/* Stage & Progress info */}
        {uiCustomization?.showHudStageInfo !== false ? (
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center font-display font-bold text-xs sm:text-base text-indigo-400 shrink-0">
              {level.id}
            </div>
              <div className="min-w-0">
              <div className="text-[10px] sm:text-xs font-semibold tracking-wider text-indigo-400 uppercase font-display truncate max-w-[115px] sm:max-w-none">
                {level.name}
              </div>
              {isTimedStage ? (
                <div className="text-[11px] sm:text-xs text-slate-300 flex items-center gap-1.5">
                  <span>Tempo:</span>
                  <span
                    className={`font-mono-code font-bold ${
                      timeLeftSec <= 5
                        ? 'text-rose-400 animate-pulse'
                        : timeLeftSec <= 10
                        ? 'text-amber-400'
                        : 'text-cyan-400'
                    }`}
                  >
                    {timeLeftSec}s
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">
                    Acertos: <strong className="text-white font-mono-code">{hits}</strong>
                  </span>
                </div>
              ) : (
                <div className="text-[11px] sm:text-xs text-slate-400">
                  Alvos: <span className="text-white font-mono-code font-bold">{spawnedCount}/{level.targetCount}</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div />
        )}

        {/* Standalone Timer Pill if HUD Metrics and Stage Info are hidden during timed stage */}
        {isTimedStage && uiCustomization?.showHudMetrics === false && uiCustomization?.showHudStageInfo === false && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-950/80 border border-cyan-500/40">
            <Clock className={`w-3.5 h-3.5 ${timeLeftSec <= 5 ? 'text-rose-400 animate-pulse' : 'text-cyan-400'}`} />
            <span className={`font-mono-code text-xs sm:text-sm font-bold ${timeLeftSec <= 5 ? 'text-rose-400' : 'text-white'}`}>
              {timeLeftSec}s
            </span>
          </div>
        )}

        {/* Real-time Reflex Metrics */}
        {uiCustomization?.showHudMetrics !== false && (
          <div className="flex items-center gap-2.5 sm:gap-6">
            {/* Timed Stage Countdown */}
            {isTimedStage && (
              <div className="flex items-center gap-1 sm:gap-2 px-2 py-0.5 rounded-lg bg-slate-950/70 border border-slate-700/70">
                <Clock
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                    timeLeftSec <= 5
                      ? 'text-rose-400 animate-pulse'
                      : timeLeftSec <= 10
                      ? 'text-amber-400'
                      : 'text-cyan-400'
                  }`}
                />
                <div>
                  <div className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Tempo</div>
                  <div
                    className={`font-mono-code text-xs sm:text-sm font-bold tabular-nums ${
                      timeLeftSec <= 5
                        ? 'text-rose-400'
                        : timeLeftSec <= 10
                        ? 'text-amber-400'
                        : 'text-white'
                    }`}
                  >
                    {timeLeftSec}s
                  </div>
                </div>
              </div>
            )}

            {/* Reaction Speed Indicator */}
            <div className="flex items-center gap-1 sm:gap-2">
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
              <div>
                <div className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Reação</div>
                <div className="font-mono-code text-xs sm:text-sm font-bold text-white flex items-center gap-1">
                  <span className={lastReactionMs && lastReactionMs < 250 ? 'text-cyan-400' : 'text-slate-200'}>
                    {lastReactionMs ? `${lastReactionMs}ms` : '--'}
                  </span>
                  {currentAvgMs > 0 && (
                    <span className="hidden sm:inline text-emerald-400">
                      <span className="text-slate-500 mr-1">/</span>
                      {currentAvgMs}ms
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Combo Multiplier */}
            <div className="flex items-center gap-1 sm:gap-2">
              <Flame className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${combo > 3 ? 'text-amber-400 animate-bounce' : 'text-slate-500'}`} />
              <div>
                <div className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Combo</div>
                <div className="font-mono-code text-xs sm:text-sm font-bold text-amber-400">
                  {combo}x
                </div>
              </div>
            </div>

            {/* Accuracy */}
            <div className="hidden xs:flex sm:flex items-center gap-1 sm:gap-2">
              <Target className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Precisão</div>
                <div className="font-mono-code text-xs sm:text-sm font-bold text-emerald-400">
                  {currentAccuracy}%
                </div>
              </div>
            </div>

            {/* Score */}
            <div className="px-2 sm:px-3 py-0.5 sm:py-1 bg-slate-950/70 border border-slate-700/60 rounded-lg">
              <div className="hidden sm:block text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Pontos</div>
              <div className="font-display text-xs sm:text-base font-bold text-white tracking-wide tabular-nums">
                {score.toLocaleString()}
              </div>
            </div>
          </div>
        )}

        {/* Action Controls */}
        {(
          (isAdminLoggedIn && Boolean(uiCustomization?.showHudAdminControls)) ||
          Boolean(uiCustomization?.showHudSoundButton) ||
          (isAdminLoggedIn && isFullScreenPlay)
        ) && (
          <div className="flex items-center gap-1.5 sm:gap-2">
            {isAdminLoggedIn && Boolean(uiCustomization?.showHudAdminControls) && onOpenControlPanel && (
              <button
                onClick={onOpenControlPanel}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 min-h-[36px] text-slate-300 hover:text-cyan-300 bg-slate-800/90 hover:bg-slate-700/90 rounded-lg transition-colors border border-cyan-500/30 shadow-sm"
                title="Painel de Controle Oculto (ALT + C)"
              >
                <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline text-[10px] font-mono-code font-bold tracking-wider">PAINEL</span>
              </button>
            )}

            {Boolean(uiCustomization?.showHudSoundButton) && (
              <button
                onClick={onToggleSound}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 rounded-lg transition-colors"
                title={soundEnabled ? 'Silenciar Áudio' : 'Ativar Áudio'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
              </button>
            )}
            {isAdminLoggedIn && isFullScreenPlay && (
              <button
                onClick={() => {
                  tryExitFullscreen();
                  onRestart();
                }}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 rounded-lg transition-colors"
                title="Sair da Tela Cheia (Admin)"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            )}
            {isAdminLoggedIn && Boolean(uiCustomization?.showHudAdminControls) && (
              <button
                onClick={onRestart}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 rounded-lg transition-colors"
                title="Reiniciar Fase (Admin)"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Interactive Arena Area */}
      <div
        ref={arenaRef}
        onPointerDown={handleArenaMiss}
        onMouseEnter={() => setIsHoveringArena(true)}
        onMouseLeave={() => setIsHoveringArena(false)}
        className={`relative ${verticalFramingWidthClass} ${arenaHeightClass} ${
          gameState === 'playing' ? 'touch-none' : ''
        } bg-gradient-to-b from-[#0a0f1d] via-[#070b14] to-[#04070e] border-2 rounded-2xl overflow-hidden select-none cursor-crosshair shadow-2xl transition-transform ${
          screenShake ? 'scale-[0.98] border-red-500 translate-x-1 translate-y-1' : 'border-indigo-500/20'
        }`}
      >
        {/* Room Background Scene (Vertical 9:16 / Horizontal 16:9 + Gatos a Andar) */}
        {isLivingRoomMode ? (
          <>
            <img
              src={activeRoomImageUrl}
              alt={`${activeRoomTheme.name} com móveis e gato`}
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-slate-950/15 pointer-events-none" />
            <WalkingCats active={gameState !== 'ended'} />
          </>
        ) : (
          <>
            {/* Subtle Sci-Fi Grid lines */}
            <div 
              className="absolute inset-0 pointer-events-none opacity-20"
              style={{
                backgroundImage: `linear-gradient(to right, #38bdf818 1px, transparent 1px), linear-gradient(to bottom, #38bdf818 1px, transparent 1px)`,
                backgroundSize: '40px 40px',
              }}
            />

            {/* Radar concentric target circles in background */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-10">
              <div className="w-96 h-96 rounded-full border border-cyan-400" />
              <div className="absolute w-64 h-64 rounded-full border border-indigo-400" />
              <div className="absolute w-32 h-32 rounded-full border border-purple-400" />
            </div>
          </>
        )}

        {/* Particles Canvas Overlay */}
        <canvas
          ref={particleCanvasRef}
          className="absolute inset-0 pointer-events-none z-30"
        />

        {/* Floating Numbers & Text Feedback */}
        {floatingTexts.map((f) => (
          <div
            key={f.id}
            className="absolute pointer-events-none z-40 animate-float-score -translate-x-1/2 flex flex-col items-center"
            style={{ left: `${f.x}px`, top: `${f.y}px` }}
          >
            <span
              className="text-sm sm:text-lg font-display font-bold tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] bg-slate-950/75 px-2 py-0.5 rounded-lg whitespace-nowrap"
              style={{ color: f.color }}
            >
              {f.text}
            </span>
            {f.subText && (
              <span className="text-[10px] sm:text-[11px] font-mono-code font-semibold text-white/95 bg-black/80 px-1.5 py-0.5 rounded shadow mt-0.5 whitespace-nowrap">
                {f.subText}
              </span>
            )}
          </div>
        ))}

        {/* Active Target Figures */}
        {gameState === 'playing' &&
          activeFigures.map((fig) => (
            <TargetFigure
              key={fig.id}
              figure={fig}
              theme={theme}
              customImage={customImage}
              showPestLabels={sceneConfig?.showPestLabels !== false}
              showHitbox={devOverrides?.showHitboxes}
              onClick={handleFigureClick}
            />
          ))}

        {/* Custom Target Image Active Badge Indicator */}
        {customImage?.enabled && customImage.imageUrl && (
          <div className="absolute top-3 right-3 sm:right-4 flex items-center gap-1.5 text-[10px] text-cyan-300 font-mono-code bg-cyan-950/80 border border-cyan-700/60 px-2 py-0.5 rounded shadow z-30">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>Alvo Personalizado Ativo</span>
          </div>
        )}

        {/* Ready / Start Screen Overlay for Kiosk Mode */}
        {gameState === 'ready' && (
          <div 
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur-[3px] z-50 p-4 sm:p-6 text-center select-none overflow-y-auto"
          >
            {/* Ambient glows */}
            <div 
              className="absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full blur-3xl opacity-20 pointer-events-none"
              style={{ backgroundColor: primaryColor }}
            />

            <div className="relative z-10 flex flex-col items-center max-w-xl w-full space-y-3 sm:space-y-4 my-auto animate-in fade-in zoom-in-95 duration-200">
              {/* Optional Mobile Orientation Hint */}
              {orientationMismatch && (
                <div className="w-full max-w-md px-3 py-2 rounded-xl bg-amber-950/80 border border-amber-500/40 text-amber-200 text-[11px] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-left">
                    <Smartphone className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Para melhor visualização, gire o aparelho para{' '}
                      <strong>
                        {mobileConfig?.recommendedOrientation === 'landscape' ? 'Horizontal (Paisagem)' : 'Vertical (Retrato)'}
                      </strong>.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissOrientationTip(true)}
                    className="p-1 text-amber-300 hover:text-white shrink-0"
                    aria-label="Fechar aviso"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Stage Subtitle */}
              {uiCustomization?.showStartStageMetadata !== false && (
                <div 
                  className="text-[11px] sm:text-xs font-mono-code font-bold uppercase tracking-widest"
                  style={{ color: primaryColor }}
                >
                  Fase {level.id} · {level.name}
                </div>
              )}

              {/* Headline */}
              <div>
                <h1 className="text-2xl sm:text-4xl font-display font-black text-white tracking-wide drop-shadow-md text-balance">
                  {uiCustomization?.startHeadline?.trim() ||
                    (isLivingRoomMode ? 'ELIMINE AS PRAGAS DA SALA' : 'ARENA DE REFLEXOS')}
                </h1>
                <p className="text-xs sm:text-sm text-slate-200 mt-1.5 max-w-lg drop-shadow mx-auto">
                  {uiCustomization?.startSubtitle?.trim() ||
                    (isLivingRoomMode
                      ? 'Pulgas, carraças, ovos e larvas começaram a surgir nos sofás, cadeirões, tapete e perto do gato. Toque rápido para eliminar!'
                      : 'Acerte as figuras que surgem no ecrã o mais rápido possível para pontuar pelo seu tempo de reação!')}
                </p>
              </div>

              {/* Pest Legend in Living Room Mode */}
              {isLivingRoomMode && uiCustomization?.showStartPestLegend !== false && (
                <div
                  className={`grid ${
                    isVerticalMode ? 'grid-cols-2 gap-2.5' : 'grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3'
                  } w-full max-w-md pt-1`}
                >
                  {(['flea', 'tick', 'flea_egg', 'flea_larva'] as PestKind[]).map((kind) => (
                    <div
                      key={kind}
                      className="flex flex-col items-center gap-1 p-2 rounded-xl bg-slate-900/85 border border-slate-700/80 shadow"
                    >
                      <div className="w-9 h-9 sm:w-10 sm:h-10">
                        <PestSprite pestKind={kind} showLabel={false} />
                      </div>
                      <span className="text-[11px] font-semibold text-white whitespace-nowrap">
                        {PEST_META[kind].label}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Stage Parameters Clean Metadata */}
              {uiCustomization?.showStartStageMetadata !== false && (
                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[11px] sm:text-xs font-mono-code text-slate-300">
                  {isTimedStage ? (
                    <span>Duração: {stageDurationSec}s</span>
                  ) : (
                    <span>{level.targetCount} Alvos</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>Tolerância: {level.baseDurationMs}ms</span>
                  {level.trapChance > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-red-300">Evite alvos proibidos</span>
                    </>
                  )}
                </div>
              )}

              {/* Primary Start Game Button */}
              <button
                type="button"
                onClick={handleStartGame}
                className="mt-1 px-8 sm:px-10 py-3.5 sm:py-4 min-h-[48px] rounded-2xl font-display font-black text-base sm:text-xl uppercase tracking-wider text-slate-950 flex items-center gap-3 shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: primaryColor,
                  boxShadow: `0 0 35px ${primaryColor}77`,
                }}
              >
                <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-slate-950" />
                <span>{uiCustomization?.startButtonText?.trim() || 'Começar Jogo'}</span>
              </button>

              {uiCustomization?.startHelperText !== '' && (
                <div className="text-[11px] text-slate-300 font-mono-code">
                  {uiCustomization?.startHelperText ?? 'Toque no botão para iniciar'}
                </div>
              )}

              {uiCustomization?.showInstallFramelessInStart && onInstallOrFrameless && (
                <button
                  type="button"
                  onClick={onInstallOrFrameless}
                  className="mt-1 px-4 py-2 min-h-[40px] rounded-xl text-xs font-mono-code border border-slate-700/80 bg-slate-900/75 hover:bg-slate-800 transition flex items-center gap-2 whitespace-nowrap"
                  style={{ color: primaryColor, borderColor: `${primaryColor}44` }}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Instalar App / Modo Sem Barra</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Countdown Screen Overlay */}
        {gameState === 'countdown' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-sm z-50">
            <div className="text-xs font-mono-code tracking-widest text-cyan-400 uppercase mb-2">
              PREPARE OS SEUS REFLEXOS
            </div>
            <div className="text-8xl font-display font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-indigo-300 to-pink-500 animate-pulse">
              {countdown}
            </div>
            <div className="mt-4 text-xs text-slate-400 flex items-center gap-2">
              <span>{level.name}</span>
              <span>·</span>
              <span>
                {isTimedStage ? `Duração: ${stageDurationSec}s` : `${level.targetCount} alvos`} · {level.baseDurationMs}ms/alvo
              </span>
            </div>
          </div>
        )}

        {/* Prohibited Alert Hint */}
        {level.trapChance > 0 && gameState === 'playing' && (
          <div className="absolute bottom-3 left-4 flex items-center gap-1.5 text-[11px] text-red-400/80 bg-red-950/40 border border-red-900/30 px-2 py-1 rounded">
            <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
            <span>Alvo Proibido ativo nesta fase: não clique nas bombas!</span>
          </div>
        )}
      </div>
    </div>
  );
};
