import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { CompanyLogoConfig, IdleSlideItem, IdleSlideshowConfig } from '../types/game';
import { resolveCloudSlideMediaUrl } from '../services/firestoreSync';

interface IdleSlideshowOverlayProps {
  isOpen: boolean;
  config: IdleSlideshowConfig;
  mediaRevisions?: Record<string, string>;
  primaryColor?: string;
  logo?: CompanyLogoConfig;
  onDismiss: () => void;
}

function extractExternalVideoEmbedUrl(url: string, mute: boolean): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    const muteParam = mute ? '1' : '0';

    // YouTube
    let ytId = '';
    if (host === 'youtu.be') {
      ytId = parsed.pathname.slice(1).split('/')[0];
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        ytId = parsed.searchParams.get('v') || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        ytId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        ytId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/live/')) {
        ytId = parsed.pathname.split('/live/')[1]?.split('/')[0] || '';
      }
    }
    if (ytId) {
      return `https://www.youtube.com/embed/${encodeURIComponent(
        ytId
      )}?autoplay=1&mute=${muteParam}&controls=0&rel=0&playsinline=1&loop=1&playlist=${encodeURIComponent(
        ytId
      )}`;
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/(\d+)/);
      if (match?.[1]) {
        return `https://player.vimeo.com/video/${match[1]}?autoplay=1&muted=${muteParam}&loop=1&background=1`;
      }
    }

    // Google Drive preview
    if (host === 'drive.google.com') {
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      if (match?.[1]) {
        return `https://drive.google.com/file/d/${encodeURIComponent(match[1])}/preview`;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export const IdleSlideshowOverlay: React.FC<IdleSlideshowOverlayProps> = ({
  isOpen,
  config,
  mediaRevisions,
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
  const [isResolvingMedia, setIsResolvingMedia] = useState<boolean>(false);
  const [videoPlaybackFailed, setVideoPlaybackFailed] = useState<boolean>(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const safeIndex = activeSlides.length > 0 ? currentIndex % activeSlides.length : 0;
  const currentSlide = activeSlides[safeIndex];

  const slideId = currentSlide?.id || '';
  const slideType = currentSlide?.type || 'image';
  const slideUrl = currentSlide?.url || '';
  const slideLocalMediaId = currentSlide?.localMediaId || '';
  const slideDurationSec = currentSlide?.durationSec;
  const slideCloudDocId = slideUrl.startsWith('cloud://settings/')
    ? slideUrl.slice('cloud://settings/'.length)
    : '';
  const expectedRevision = slideCloudDocId ? mediaRevisions?.[slideCloudDocId] : undefined;

  const advanceSlide = useCallback(() => {
    if (activeSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
  }, [activeSlides.length]);

  useEffect(() => {
    if (!isOpen) {
      setCurrentIndex(0);
      setResolvedUrl('');
      setVideoPlaybackFailed(false);
    }
  }, [isOpen]);

  // Resolve local IndexedDB blobs, cloud-synced video chunks, or direct URLs using primitive deps
  useEffect(() => {
    if (!isOpen || !slideId) {
      setResolvedUrl('');
      setIsResolvingMedia(false);
      return;
    }

    let revokeFn: (() => void) | undefined;
    let cancelled = false;
    setIsResolvingMedia(true);
    setVideoPlaybackFailed(false);
    setResolvedUrl('');

    resolveCloudSlideMediaUrl(
      { type: slideType, url: slideUrl, localMediaId: slideLocalMediaId },
      expectedRevision
    )
      .then((res) => {
        if (cancelled) {
          res.revoke?.();
          return;
        }
        revokeFn = res.revoke;
        setResolvedUrl(res.url || '');
        setIsResolvingMedia(false);
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedUrl('');
          setIsResolvingMedia(false);
        }
      });

    return () => {
      cancelled = true;
      revokeFn?.();
    };
  }, [isOpen, slideId, slideType, slideUrl, slideLocalMediaId, expectedRevision]);

  const externalEmbed =
    slideType === 'video' && resolvedUrl
      ? extractExternalVideoEmbedUrl(resolvedUrl, config.muteVideo !== false)
      : null;

  // Force explicit DOM muted + play() so React's muted prop quirk / iframe autoplay blocks never stall <video>
  const attemptVideoPlay = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el || !isOpen) return;
      const shouldMute = config.muteVideo !== false;
      el.muted = shouldMute;
      el.defaultMuted = shouldMute;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If unmuted autoplay is rejected by browser policy, force mute and retry immediately
          el.muted = true;
          el.defaultMuted = true;
          el.play().catch(() => {});
        });
      }
    },
    [isOpen, config.muteVideo]
  );

  useEffect(() => {
    if (!isOpen || slideType !== 'video' || !resolvedUrl || externalEmbed) return;
    attemptVideoPlay(videoRef.current);
  }, [isOpen, slideId, slideType, resolvedUrl, externalEmbed, attemptVideoPlay]);

  // Skip immediately to next slide if a slide could not be resolved or decoded (avoid black screen stalls)
  useEffect(() => {
    if (!isOpen || !slideId || isResolvingMedia) return;
    if ((!resolvedUrl || videoPlaybackFailed) && activeSlides.length > 1) {
      const timer = setTimeout(advanceSlide, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen, slideId, isResolvingMedia, resolvedUrl, videoPlaybackFailed, activeSlides.length, advanceSlide]);

  // Timer for advancing image slides (and external iframe embeds or explicit max duration on multi-slide playlists)
  useEffect(() => {
    if (!isOpen || !slideId || activeSlides.length <= 1) return;

    if (slideType === 'image' || externalEmbed) {
      const durationSec = Math.max(
        2,
        slideDurationSec || config.defaultSlideDurationSec || 6
      );
      const timer = setTimeout(advanceSlide, durationSec * 1000);
      return () => clearTimeout(timer);
    }

    if (slideType === 'video' && slideDurationSec && slideDurationSec > 0) {
      const timer = setTimeout(advanceSlide, slideDurationSec * 1000);
      return () => clearTimeout(timer);
    }
  }, [
    isOpen,
    slideId,
    slideType,
    slideDurationSec,
    externalEmbed,
    activeSlides.length,
    config.defaultSlideDurationSec,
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
      {slideType === 'image' && resolvedUrl && (
        <img
          key={currentSlide.id}
          src={resolvedUrl}
          alt={currentSlide.title || 'Slide de apresentação'}
          draggable={false}
          className={`w-full h-full ${fitClass} animate-in fade-in duration-500 pointer-events-none`}
        />
      )}

      {slideType === 'video' && resolvedUrl && externalEmbed && (
        <iframe
          key={`${currentSlide.id}-yt`}
          src={externalEmbed}
          title={currentSlide.title || 'Vídeo de apresentação'}
          allow="autoplay; encrypted-media; picture-in-picture"
          className="w-full h-full border-0 pointer-events-none"
        />
      )}

      {slideType === 'video' && resolvedUrl && !externalEmbed && (
        <video
          ref={videoRef}
          key={`${currentSlide.id}-vid`}
          src={resolvedUrl}
          autoPlay
          playsInline
          preload="auto"
          muted={config.muteVideo !== false}
          loop={activeSlides.length === 1}
          onLoadedMetadata={(e) => attemptVideoPlay(e.currentTarget)}
          onCanPlay={(e) => attemptVideoPlay(e.currentTarget)}
          onEnded={advanceSlide}
          onError={() => {
            setVideoPlaybackFailed(true);
            if (activeSlides.length > 1) advanceSlide();
          }}
          className={`w-full h-full ${fitClass} pointer-events-none`}
        />
      )}

      {slideType === 'video' && !isResolvingMedia && (!resolvedUrl || videoPlaybackFailed) && activeSlides.length === 1 && (
        <div className="px-6 text-center max-w-md space-y-2 pointer-events-none">
          <div className="text-sm font-display font-bold text-white">
            Não foi possível reproduzir este vídeo neste navegador
          </div>
          <p className="text-xs text-slate-400">
            Envie um vídeo MP4/WebM até 8 MB no Painel Admin (ou adicione via link URL) para sincronizar em todos os dispositivos.
          </p>
        </div>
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
