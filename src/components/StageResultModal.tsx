import React, { useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { LevelConfig, HitRecord, DifficultyTier, PrizeReward, EndGameImageConfig, BrandingColorsConfig, PestKind } from '../types/game';
import { calculateTier, calculateStars } from '../utils/levels';
import { sound } from '../utils/sound';
import { PestSprite, PEST_META } from './PestSprite';
import { 
  Trophy, 
  Home, 
  ArrowRight, 
  Star, 
  Zap, 
  Bomb, 
  Award, 
  Globe, 
  Sparkles
} from 'lucide-react';

interface StageResultModalProps {
  level: LevelConfig;
  stats: {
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
  };
  onReturnHome: () => void;
  onNextLevel?: () => void;
  onGoToLeaderboard: () => void;
  onEquipReward?: (prize: PrizeReward) => void;
  endGameImage?: EndGameImageConfig;
  branding?: BrandingColorsConfig;
}

export const StageResultModal: React.FC<StageResultModalProps> = ({
  level,
  stats,
  onReturnHome,
  onNextLevel,
  onGoToLeaderboard,
  onEquipReward,
  endGameImage,
  branding,
}) => {
  const tier = calculateTier(stats.averageMs, stats.accuracy);
  const stars = calculateStars(tier);
  const isPassed = tier !== 'F';

  // Derive unlocked prizes directly via useMemo (avoids setState in effect)
  const unlockedPrizes = useMemo(() => {
    const list: PrizeReward[] = [];
    if (tier === 'S+') {
      list.push(level.prizes.sPlus, level.prizes.gold, level.prizes.bronze);
    } else if (tier === 'S' || tier === 'A') {
      list.push(level.prizes.gold, level.prizes.bronze);
    } else if (tier === 'B' || tier === 'C') {
      list.push(level.prizes.bronze);
    }
    return list;
  }, [tier, level.prizes]);

  // Configurable Orange Section (Stage / Stars / Classification / Message)
  const showPerformanceHeader = endGameImage?.showPerformanceHeader !== false;
  const showStageTitle = endGameImage?.showStageTitle !== false;
  const showStars = endGameImage?.showStars !== false;
  const showClassification = endGameImage?.showClassification !== false;
  const showPerformanceMessage = endGameImage?.showPerformanceMessage !== false;
  const stageHeaderText = endGameImage?.customStageTitle?.trim() || level.name;
  const performanceLabelText =
    endGameImage?.performanceLabel !== undefined
      ? endGameImage.performanceLabel.trim()
      : 'DESEMPENHO:';
  const classificationPrefixText =
    endGameImage?.classificationPrefix !== undefined
      ? endGameImage.classificationPrefix.trim()
      : 'Classificação';
  const defaultTierMessage =
    tier === 'S+'
      ? 'Velocidade cibernética sobre-humana! Reflexos no ápice do potencial biológico.'
      : tier === 'S'
      ? 'Tempo de reação excepcional de piloto de caça militar! Maestria absoluta.'
      : tier === 'A'
      ? 'Agilidade neural fantástica! Muito acima da média da população geral.'
      : tier === 'B'
      ? 'Bom tempo de resposta, com grande consistência de mira.'
      : tier === 'C'
      ? 'Fase concluída. Continue treinando para alcançar os troféus dourados!'
      : 'Tempo de reação ou precisão insuficiente. Tente novamente!';
  const performanceMessageText =
    endGameImage?.customPerformanceMessage?.trim() || defaultTierMessage;
  const hasVisibleHeaderItem =
    showPerformanceHeader &&
    (showStageTitle || showStars || showClassification || showPerformanceMessage);

  // Configurable Blue Section (Unlocked Prizes Box)
  const showPrizesSection = endGameImage?.showPrizesSection !== false;
  const prizesSectionTitle =
    endGameImage?.prizesSectionTitle?.trim() || 'PRÊMIOS DESBLOQUEADOS POR DESEMPENHO!';
  const hasCustomPrize = Boolean(
    endGameImage?.customPrizeTitle?.trim() || endGameImage?.customPrizeDescription?.trim()
  );
  const displayedPrizes = useMemo(() => {
    if (hasCustomPrize) {
      if (unlockedPrizes.length === 0 && !endGameImage?.alwaysShowCustomPrize) {
        return [];
      }
      const primary = unlockedPrizes[0];
      const customCard: PrizeReward = {
        id: primary?.id || 'custom_event_prize',
        title: endGameImage?.customPrizeTitle?.trim() || primary?.title || 'Prêmio de Participação',
        description:
          endGameImage?.customPrizeDescription?.trim() ||
          primary?.description ||
          'Parabéns pela participação!',
        icon: endGameImage?.customPrizeIcon?.trim() || primary?.icon || '🎁',
        type: primary?.type || 'badge',
        value: primary?.value,
      };
      return [customCard, ...unlockedPrizes.slice(1)];
    }
    return unlockedPrizes;
  }, [
    hasCustomPrize,
    unlockedPrizes,
    endGameImage?.alwaysShowCustomPrize,
    endGameImage?.customPrizeTitle,
    endGameImage?.customPrizeDescription,
    endGameImage?.customPrizeIcon,
  ]);

  // One-time celebrations on modal mount
  useEffect(() => {
    sound.playVictory();

    if (displayedPrizes.length > 0 && showPrizesSection) {
      const unlockTimer = setTimeout(() => sound.playUnlock(), 600);
      return () => clearTimeout(unlockTimer);
    }
  }, []);

  useEffect(() => {
    if (stars >= 2) {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#22d3ee', '#a855f7', '#fbbf24', '#34d399'],
      });
    }
  }, []);

  const getTierColor = (t: DifficultyTier) => {
    switch (t) {
      case 'S+':
        return 'text-amber-300 from-amber-400 to-pink-500';
      case 'S':
        return 'text-cyan-400 from-cyan-400 to-indigo-500';
      case 'A':
        return 'text-emerald-400 from-emerald-400 to-teal-500';
      case 'B':
        return 'text-blue-400 from-blue-400 to-indigo-400';
      case 'C':
        return 'text-yellow-500 from-yellow-400 to-amber-500';
      default:
        return 'text-red-400 from-red-400 to-rose-600';
    }
  };

  const rawCta = endGameImage?.ctaText?.trim();
  const returnHomeLabel =
    rawCta && rawCta !== 'Começar Novamente' && rawCta !== 'Jogar Novamente'
      ? rawCta
      : 'Voltar à Tela Inicial';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="relative w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-8 shadow-2xl overflow-hidden max-h-[92dvh] overflow-y-auto">
        {/* Glow backdrop */}
        <div className="absolute -top-24 -left-24 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* End Game Custom Image Banner (Configured by Administrator) */}
        {endGameImage?.enabled && endGameImage?.imageUrl && (
          <div className="mb-6 relative rounded-2xl overflow-hidden border-2 bg-slate-950/90 shadow-2xl transition-all"
            style={{
              borderColor: `${branding?.primaryColor || '#00d2ff'}88`,
              boxShadow: `0 0 35px ${branding?.primaryColor || '#00d2ff'}33`,
            }}
          >
            <div className="w-full max-h-56 overflow-hidden flex items-center justify-center bg-slate-950">
              <img
                src={endGameImage.imageUrl}
                alt={endGameImage.imageName || 'Fim de Jogo'}
                className="w-full h-auto max-h-56 object-contain"
              />
            </div>
            {(endGameImage.headline || endGameImage.subheadline) && (
              <div className="p-3 text-center bg-slate-950/80 border-t border-slate-800">
                {endGameImage.headline && (
                  <div className="text-sm font-display font-black text-white">
                    {endGameImage.headline}
                  </div>
                )}
                {endGameImage.subheadline && (
                  <div className="text-xs text-slate-400 mt-0.5">
                    {endGameImage.subheadline}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Header result (Configurable by Admin) */}
        {hasVisibleHeaderItem && (
          <div className="flex flex-col items-center text-center mb-6">
            {showStageTitle && stageHeaderText && (
              <div className="text-xs font-mono-code tracking-widest text-slate-400 uppercase">
                {stageHeaderText}
              </div>
            )}

            {showStars && (
              <div className="flex items-center gap-2 mt-2">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-7 h-7 ${
                      s <= stars
                        ? 'text-amber-400 fill-amber-400 drop-shadow-[0_0_10px_#fbbf24]'
                        : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            )}

            {showClassification && (
              <div className="mt-3 flex flex-wrap items-baseline justify-center gap-2">
                {performanceLabelText && (
                  <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
                    {performanceLabelText}
                  </span>
                )}
                <span
                  className={`text-3xl sm:text-4xl font-display font-black bg-clip-text bg-gradient-to-r ${getTierColor(
                    tier
                  )} drop-shadow`}
                >
                  {classificationPrefixText ? `${classificationPrefixText} ${tier}` : tier}
                </span>
              </div>
            )}

            {showPerformanceMessage && performanceMessageText && (
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                {performanceMessageText}
              </p>
            )}
          </div>
        )}

        {/* Performance Metrics Grid (Individually configurable & hideable by Admin) */}
        {(() => {
          const showMetricsGrid = endGameImage?.showMetricsGrid !== false;
          const showAverageTime = endGameImage?.showAverageTimeCard !== false;
          const showBestHit = endGameImage?.showBestHitCard !== false;
          const showBombsHit = endGameImage?.showBombsHitCard !== false;
          const showScore = endGameImage?.showScoreCard !== false;
          const visibleCount = [showAverageTime, showBestHit, showBombsHit, showScore].filter(Boolean).length;

          if (!showMetricsGrid || visibleCount === 0) return null;

          const gridColsClass =
            visibleCount === 1
              ? 'grid-cols-1 max-w-xs mx-auto'
              : visibleCount === 2
              ? 'grid-cols-2 max-w-md mx-auto'
              : visibleCount === 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : 'grid-cols-2 sm:grid-cols-4';

          return (
            <div className={`grid ${gridColsClass} gap-3 mb-6`}>
              {showAverageTime && (
                <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-center">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center justify-center gap-1">
                    <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
                    <span>{endGameImage?.averageTimeLabel?.trim() || 'Tempo Médio'}</span>
                  </div>
                  <div className="text-lg font-mono-code font-bold text-cyan-400 mt-1">
                    {stats.averageMs}ms
                  </div>
                </div>
              )}

              {showBestHit && (
                <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-center">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center justify-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                    <span>{endGameImage?.bestHitLabel?.trim() || 'Melhor Acerto'}</span>
                  </div>
                  <div className="text-lg font-mono-code font-bold text-amber-400 mt-1">
                    {stats.bestMs}ms
                  </div>
                </div>
              )}

              {showBombsHit && (
                <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-center">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center justify-center gap-1">
                    <Bomb className="w-3 h-3 text-rose-400 shrink-0" />
                    <span>{endGameImage?.bombsHitLabel?.trim() || 'Bombas Acertadas'}</span>
                  </div>
                  <div
                    className={`text-lg font-mono-code font-bold mt-1 ${
                      stats.trapsHit > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {stats.trapsHit}
                  </div>
                </div>
              )}

              {showScore && (
                <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl text-center">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold flex items-center justify-center gap-1">
                    <Trophy className="w-3 h-3 text-purple-400 shrink-0" />
                    <span>{endGameImage?.scoreLabel?.trim() || 'Pontuação'}</span>
                  </div>
                  <div className="text-lg font-mono-code font-bold text-purple-400 mt-1">
                    {stats.score.toLocaleString()}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Pest Elimination Breakdown (Living Room Mode - Hideable by Admin) */}
        {endGameImage?.showPestBreakdown !== false && stats.pestBreakdown && (
          <div className="mb-6 p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mb-2.5 text-center">
              {endGameImage?.pestBreakdownTitle?.trim() || 'Pragas Eliminadas na Sala'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['flea', 'tick', 'flea_egg', 'flea_larva'] as PestKind[]).map((kind) => (
                <div
                  key={kind}
                  className="flex flex-col items-center gap-1 p-2 rounded-lg bg-slate-900/90 border border-slate-800"
                >
                  <div className="w-8 h-8">
                    <PestSprite pestKind={kind} showLabel={false} />
                  </div>
                  <div className="text-sm font-mono-code font-bold text-white tabular-nums">
                    {stats.pestBreakdown?.[kind] || 0}
                  </div>
                  <div className="text-[10px] text-slate-400 text-center leading-tight">
                    {PEST_META[kind].pluralLabel}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Unlocked Prizes Showcase (Configurable by Admin) */}
        {showPrizesSection && displayedPrizes.length > 0 && (
          <div className="mb-6 p-4 bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-indigo-500/10 border border-amber-500/30 rounded-xl">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider mb-2">
              <Award className="w-4 h-4 shrink-0" />
              <span>{prizesSectionTitle}</span>
            </div>

            <div className="space-y-2">
              {displayedPrizes.map((prize) => (
                <div
                  key={prize.id}
                  className="flex items-center justify-between p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg hover:border-slate-700 transition"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{prize.icon}</span>
                    <div>
                      <div className="text-xs font-semibold text-white">{prize.title}</div>
                      <div className="text-[11px] text-slate-400">{prize.description}</div>
                    </div>
                  </div>

                  {endGameImage?.showEquipRewardButton !== false &&
                    onEquipReward &&
                    (prize.type === 'crosshair' || prize.type === 'theme') && (
                      <button
                        onClick={() => onEquipReward(prize)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-cyan-300 bg-cyan-950 border border-cyan-800 hover:bg-cyan-900 rounded-md transition"
                      >
                        Equipar
                      </button>
                    )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Modal Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <button
            onClick={onReturnHome}
            className="w-full sm:w-auto px-5 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-slate-950 rounded-xl transition shadow-lg active:scale-95"
            style={{
              backgroundColor: branding?.primaryColor || '#00d2ff',
              boxShadow: `0 0 20px ${branding?.primaryColor || '#00d2ff'}44`,
            }}
          >
            <Home className="w-4 h-4 text-slate-950" />
            <span>{returnHomeLabel}</span>
          </button>

          <div className="w-full sm:w-auto flex items-center gap-2">
            {endGameImage?.showRankingButton !== false && (
              <button
                onClick={onGoToLeaderboard}
                className="w-full sm:w-auto px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-xl transition"
              >
                <Globe className="w-4 h-4" />
                <span>{endGameImage?.rankingButtonText?.trim() || 'Ranking'}</span>
              </button>
            )}

            {onNextLevel && isPassed && (
              <button
                onClick={onNextLevel}
                className="w-full sm:w-auto px-5 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-white bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 shadow-[0_0_20px_rgba(34,211,238,0.3)] rounded-xl transition active:scale-95"
              >
                Próxima Fase
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
