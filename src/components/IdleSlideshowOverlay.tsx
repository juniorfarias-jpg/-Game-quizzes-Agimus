import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { CompanyLogoConfig, IdleSlideItem, IdleSlideshowConfig } from '../types/game';
import { getLocalMediaBlob } from '../utils/localMediaStorage';

interface IdleSlideshowOverlayProps {
  isOpen: boolean;
  config: IdleSlideshowConfig;
  primaryColor?: string;
  logo?: CompanyLogoConfig;
  onDismiss: () => void;
}

function extractYouTubeEmbedUrl(url: string, mute: boolean): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0];
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v') || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
      }
    }

    if (!videoId) return null;
    const muteParam = mute ? '1' : '0';
    return `https://www.youtube.com/embed/${encodeURIComponent(
      videoId
    )}?autoplay=1&mute=${muteParam}&controls=0&rel=0&playsinline=1&loop=1&playlist=${encodeURIComponent(
      videoId
    )}`;
  } catch {
    return null;
  }
}

export const IdleSlideshowOverlay: React.FC<IdleSlideshowOverlayProps> = ({
  isOpen,
  config,
  primaryColor = '#00d2ff',
  logo,
  onDismiss,
}) => {
  const activeSlides: IdleSlideItem[] = useMemo(
    () => (config.slides || []).filter((s) => s.active && (s.url?.trim() || s.localMediaId)),
    [config.slides]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [resolvedUrl, setResolvedUrl] = useState<string>('');

  const safeIndex = activeSlides.length > 0 ? currentIndex % activeSlides.length : 0;
  const currentSlide = activeSlides[safeIndex];

  const advanceSlide = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
  }, [activeSlides.length]);

  useEffect(() => {
    if (!isOpen) {
      setCurrentIndex(0);
    }
  }, [isOpen]);

  // Resolve local IndexedDB video blobs or direct URLs
  useEffect(() => {
    if (!isOpen || !currentSlide) {
      setResolvedUrl('');
      return;
    }

    let objectUrl: string | null = null;
    let cancelled = false;

    const resolveMedia = async () => {
      if (currentSlide.localMediaId) {
        const blob = await getLocalMediaBlob(currentSlide.localMediaId);
        if (blob && !cancelled) {
          objectUrl = URL.createObjectURL(blob);
          setResolvedUrl(objectUrl);
          return;
        }
      }
      if (!cancelled) {
        setResolvedUrl(currentSlide.url?.startsWith('idb://') ? '' : currentSlide.url || '');
      }
    };

    resolveMedia();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [isOpen, currentSlide]);

  // Timer for advancing image slides (and YouTube/fallback max duration on multi-slide playlists)
  useEffect(() => {
    if (!isOpen || !currentSlide || activeSlides.length <= 1) return;

    const ytEmbed =
      currentSlide.type === 'video' && resolvedUrl
        ? extractYouTubeEmbedUrl(resolvedUrl, config.muteVideo)
        : null;

    if (currentSlide.type === 'image' || ytEmbed) {
      const durationSec = Math.max(
        2,
        currentSlide.durationSec || config.defaultSlideDurationSec || 6
      );
      const timer = setTimeout(advanceSlide, durationSec * 1000);
      return () => clearTimeout(timer);
    }

    // Fallback safety timer for <video> if durationSec is explicitly set or if video stalls
    if (currentSlide.type === 'video' && currentSlide.durationSec && currentSlide.durationSec > 0) {
      const timer = setTimeout(advanceSlide, currentSlide.durationSec * 1000);
      return () => clearTimeout(timer);
    }
  }, [
    isOpen,
    currentSlide,
    resolvedUrl,
    activeSlides.length,
    config.defaultSlideDurationSec,
    config.muteVideo,
    advanceSlide,
  ]);

  // Dismiss on any keyboard key
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      onDismiss();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onDismiss]);

  if (!isOpen || activeSlides.length === 0 || !currentSlide) return null;

  const fitClass = config.fitMode === 'contain' ? 'object-contain' : 'object-cover';
  const youtubeEmbed =
    currentSlide.type === 'video' && resolvedUrl
      ? extractYouTubeEmbedUrl(resolvedUrl, config.muteVideo)
      : null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black flex items-center justify-center overflow-hidden select-none cursor-pointer animate-in fade-in duration-300"
      role="button"
      tabIndex={0}
      aria-label={config.touchPromptText || 'Toque no ecrã para voltar ao jogo'}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }}
    >
      {/* Active Slide Media */}
      {currentSlide.type === 'image' && resolvedUrl && (
        <img
          key={currentSlide.id}
          src={resolvedUrl}
          alt={currentSlide.title || 'Slide de apresentação'}
          draggable={false}
          className={`w-full h-full ${fitClass} animate-in fade-in duration-500 pointer-events-none`}
        />
      )}

      {currentSlide.type === 'video' && resolvedUrl && youtubeEmbed && (
        <iframe
          key={`${currentSlide.id}-yt`}
          src={youtubeEmbed}
          title={currentSlide.title || 'Vídeo de apresentação'}
          allow="autoplay; encrypted-media; picture-in-picture"
          className="w-full h-full border-0 pointer-events-none"
        />
      )}

      {currentSlide.type === 'video' && resolvedUrl && !youtubeEmbed && (
        <video
          key={`${currentSlide.id}-vid`}
          src={resolvedUrl}
          autoPlay
          playsInline
          muted={config.muteVideo !== false}
          loop={activeSlides.length === 1}
          onEnded={advanceSlide}
          onError={() => {
            if (activeSlides.length > 1) advanceSlide();
          }}
          className={`w-full h-full ${fitClass} pointer-events-none`}
        />
      )}

      {/* Bottom gradient overlay only when slide title/subtitle text exists */}
      {(currentSlide.title || currentSlide.subtitle) && (
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none z-10" />
      )}

      {/* Top-Left Company Logo (Transparent background, enlarged) */}
      {logo?.enabled && logo.logoUrl && (
        <div className="absolute top-4 left-4 sm:top-7 sm:left-7 z-20 pointer-events-none bg-transparent">
          <img
            src={logo.logoUrl}
            alt={logo.companyName || 'Logo'}
            className="w-auto object-contain bg-transparent"
            style={{
              height: `${Math.round(Math.min(180, Math.max(64, (logo.logoSizePx ?? 64) * 1.55)))}px`,
              maxWidth: 'min(72vw, 440px)',
            }}
          />
        </div>
      )}

      {/* Slide Progress Dots */}
      {activeSlides.length > 1 && (
        <div className="absolute top-5 right-5 sm:top-7 sm:right-7 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-950/55 backdrop-blur border border-white/10 pointer-events-none">
          {activeSlides.map((s, idx) => (
            <span
              key={s.id}
              className="h-2 rounded-full transition-all duration-300"
              style={{
                width: idx === safeIndex ? '20px' : '8px',
                backgroundColor: idx === safeIndex ? primaryColor : 'rgba(255,255,255,0.35)',
              }}
            />
          ))}
        </div>
      )}

      {/* Optional Slide Title & Subtitle (No Jogar button on slideshow; tap anywhere exits to home) */}
      {(currentSlide.title || currentSlide.subtitle) && (
        <div className="absolute inset-x-0 bottom-6 sm:bottom-10 z-20 px-4 flex flex-col items-center text-center pointer-events-none">
          <div className="max-w-2xl px-4 py-2 rounded-2xl bg-slate-950/55 backdrop-blur-md border border-white/10">
            {currentSlide.title && (
              <h2 className="text-lg sm:text-2xl font-display font-black text-white tracking-wide drop-shadow">
                {currentSlide.title}
              </h2>
            )}
            {currentSlide.subtitle && (
              <p className="text-xs sm:text-sm text-slate-200 mt-0.5 drop-shadow">
                {currentSlide.subtitle}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen transparent capture layer above video/iframe so any touch exits immediately */}
      <div className="absolute inset-0 z-30" aria-hidden="true" />
    </div>
  );
};
