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
  logo,
  onDismiss,
}) => {
  const activeSlides: IdleSlideItem[] = useMemo(
    () => (config.slides || []).filter((s) => s.active && (s.url?.trim() || s.localMediaId)),
    [config.slides]
  );

  const slidesSignature = useMemo(
    () =>
      activeSlides
        .map((s) => {
          const docId = s.url?.startsWith('cloud://settings/')
            ? s.url.slice('cloud://settings/'.length)
            : '';
          const rev = docId ? mediaRevisions?.[docId] || '' : '';
          return `${s.id}:${s.type}:${s.localMediaId || ''}:${s.url || ''}:${rev}`;
        })
        .join('|'),
    [activeSlides, mediaRevisions]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [isResolvingAll, setIsResolvingAll] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const openedAtRef = useRef<number>(0);

  useEffect(() => {
    if (isOpen) {
      openedAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    } else {
      setCurrentIndex(0);
      setResolvedMap({});
      setFailedIds({});
      setIsResolvingAll(false);
    }
  }, [isOpen]);

  // Pre-resolve ALL active slides upfront so transitions never flash black and cross-device gaps are skipped cleanly
  useEffect(() => {
    if (!isOpen || activeSlides.length === 0) {
      setResolvedMap({});
      setFailedIds({});
      setIsResolvingAll(false);
      return;
    }

    let cancelled = false;
    const revokers: Array<() => void> = [];
    setIsResolvingAll(true);
    setFailedIds({});

    Promise.all(
      activeSlides.map(async (slide) => {
        const docId = slide.url?.startsWith('cloud://settings/')
          ? slide.url.slice('cloud://settings/'.length)
          : '';
        const expectedRevision = docId ? mediaRevisions?.[docId] : undefined;
        try {
          const res = await resolveCloudSlideMediaUrl(
            { type: slide.type, url: slide.url, localMediaId: slide.localMediaId },
            expectedRevision
          );
          if (res.revoke) revokers.push(res.revoke);
          return { id: slide.id, url: res.url || '' };
        } catch {
          return { id: slide.id, url: '' };
        }
      })
    ).then((results) => {
      if (cancelled) {
        revokers.forEach((fn) => {
          try {
            fn();
          } catch {}
        });
        return;
      }
      const nextMap: Record<string, string> = {};
      for (const item of results) {
        if (item.url) {
          nextMap[item.id] = item.url;
        }
      }
      setResolvedMap(nextMap);
      setIsResolvingAll(false);
    });

    return () => {
      cancelled = true;
      revokers.forEach((fn) => {
        try {
          fn();
        } catch {}
      });
    };
  }, [isOpen, slidesSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const playableSlides = useMemo(
    () => activeSlides.filter((s) => Boolean(resolvedMap[s.id]) && !failedIds[s.id]),
    [activeSlides, resolvedMap, failedIds]
  );

  const safeIndex = playableSlides.length > 0 ? currentIndex % playableSlides.length : 0;
  const currentSlide = playableSlides[safeIndex];
  const slideId = currentSlide?.id || '';
  const slideType = currentSlide?.type || 'image';
  const slideDurationSec = currentSlide?.durationSec;
  const resolvedUrl = currentSlide ? resolvedMap[currentSlide.id] || '' : '';

  const externalEmbed =
    slideType === 'video' && resolvedUrl
      ? extractExternalVideoEmbedUrl(resolvedUrl, config.muteVideo !== false)
      : null;

  const advanceSlide = useCallback(() => {
    if (playableSlides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % playableSlides.length);
  }, [playableSlides.length]);

  const applyMobileVideoAttributes = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el) return;
      const shouldMute = config.muteVideo !== false;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', 'true');
      el.muted = shouldMute;
      el.defaultMuted = shouldMute;
      if (shouldMute) {
        el.setAttribute('muted', '');
      } else {
        el.removeAttribute('muted');
      }
    },
    [config.muteVideo]
  );

  const attemptVideoPlay = useCallback(
    (el: HTMLVideoElement | null) => {
      if (!el || !isOpen) return;
      applyMobileVideoAttributes(el);
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Mobile Safari/Chrome strictly rejects unmuted autoplay -> force mute and retry immediately
          el.muted = true;
          el.defaultMuted = true;
          el.setAttribute('muted', '');
          el.play().catch(() => {});
        });
      }
    },
    [isOpen, applyMobileVideoAttributes]
  );

  const setVideoElementRef = useCallback(
    (el: HTMLVideoElement | null) => {
      videoRef.current = el;
      if (el) {
        applyMobileVideoAttributes(el);
      }
    },
    [applyMobileVideoAttributes]
  );

  useEffect(() => {
    if (!isOpen || slideType !== 'video' || !resolvedUrl || externalEmbed) return;
    attemptVideoPlay(videoRef.current);
  }, [isOpen, slideId, slideType, resolvedUrl, externalEmbed, attemptVideoPlay]);

  // Timer for advancing image slides (and external iframe embeds or explicit max duration on multi-slide playlists)
  useEffect(() => {
    if (!isOpen || !slideId || playableSlides.length <= 1) return;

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
    playableSlides.length,
    config.defaultSlideDurationSec,
    advanceSlide,
  ]);

  const handleSafeDismiss = useCallback(
    (e?: React.SyntheticEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - openedAtRef.current < 400) {
        return;
      }
      onDismiss();
    },
    [onDismiss]
  );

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

  if (!isOpen || activeSlides.length === 0) return null;

  const fitClass = config.fitMode === 'contain' ? 'object-contain' : 'object-cover';

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-screen z-[70] bg-black flex items-center justify-center overflow-hidden select-none cursor-pointer animate-in fade-in duration-300"
      role="button"
      tabIndex={0}
      aria-label={config.touchPromptText || 'Toque no ecrã para voltar ao jogo'}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={handleSafeDismiss}
      onClick={handleSafeDismiss}
    >
      {/* Initial Loading Indicator while preloading cloud slides / videos */}
      {isResolvingAll && playableSlides.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 text-slate-300 pointer-events-none px-6">
          <div className="w-9 h-9 rounded-full border-2 border-cyan-400/30 border-t-cyan-400 animate-spin" />
          <span className="text-xs font-mono-code tracking-wider uppercase text-slate-400">
            A carregar apresentação...
          </span>
        </div>
      )}

      {/* Active Slide Media */}
      {currentSlide && slideType === 'image' && resolvedUrl && (
        <img
          key={currentSlide.id}
          src={resolvedUrl}
          alt={currentSlide.title || 'Slide de apresentação'}
          draggable={false}
          onError={() => {
            setFailedIds((prev) => ({ ...prev, [currentSlide.id]: true }));
          }}
          className={`w-full h-full ${fitClass} animate-in fade-in duration-500 pointer-events-none`}
        />
      )}

      {currentSlide && slideType === 'video' && resolvedUrl && externalEmbed && (
        <iframe
          key={`${currentSlide.id}-yt`}
          src={externalEmbed}
          title={currentSlide.title || 'Vídeo de apresentação'}
          allow="autoplay; encrypted-media; picture-in-picture"
          className="w-full h-full border-0 pointer-events-none"
        />
      )}

      {currentSlide && slideType === 'video' && resolvedUrl && !externalEmbed && (
        <video
          ref={setVideoElementRef}
          key={`${currentSlide.id}-vid`}
          src={resolvedUrl}
          autoPlay
          playsInline
          preload="auto"
          disablePictureInPicture
          muted={config.muteVideo !== false}
          loop={playableSlides.length === 1}
          onLoadedMetadata={(e) => attemptVideoPlay(e.currentTarget)}
          onLoadedData={(e) => attemptVideoPlay(e.currentTarget)}
          onCanPlay={(e) => attemptVideoPlay(e.currentTarget)}
          onCanPlayThrough={(e) => attemptVideoPlay(e.currentTarget)}
          onEnded={advanceSlide}
          onError={() => {
            setFailedIds((prev) => ({ ...prev, [currentSlide.id]: true }));
          }}
          className={`w-full h-full ${fitClass} pointer-events-none`}
        />
      )}

      {!isResolvingAll && playableSlides.length === 0 && (
        <div className="px-6 text-center max-w-md space-y-2 pointer-events-none">
          <div className="text-sm font-display font-bold text-white">
            Não foi possível reproduzir os slides neste dispositivo
          </div>
          <p className="text-xs text-slate-400">
            No Painel Admin do dispositivo original, clique em &quot;Salvar na Nuvem&quot; (vídeos até 20 MB) ou reenvie o vídeo MP4 diretamente deste dispositivo.
          </p>
        </div>
      )}

      {/* Bottom gradient overlay only when slide title/subtitle text exists */}
      {currentSlide && (currentSlide.title || currentSlide.subtitle) && (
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

      {/* Optional Slide Title & Subtitle (No Jogar button on slideshow; tap anywhere exits to home) */}
      {currentSlide && (currentSlide.title || currentSlide.subtitle) && (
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
