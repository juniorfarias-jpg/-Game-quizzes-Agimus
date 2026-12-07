import React, { useEffect, useRef, useState } from 'react';
import {
  IdleSlideItem,
  IdleSlideMediaType,
  IdleSlideshowConfig,
  IdleSlideTransitionType,
} from '../types/game';
import {
  compressImageToDataUrl,
  deleteLocalMediaBlob,
  estimateDataUrlKb,
  getLocalMediaBlob,
  saveLocalMediaBlob,
} from '../utils/localMediaStorage';
import {
  MAX_CLOUD_VIDEO_BYTES,
  normalizeVideoMimeType,
  resolveCloudSlideMediaUrl,
} from '../services/firestoreSync';
import {
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Link as LinkIcon,
  Clock,
  VolumeX,
  Volume2,
  Eye,
  FolderOpen,
  Sparkles,
} from 'lucide-react';

const TRANSITION_PRESETS: Array<{
  id: IdleSlideTransitionType;
  label: string;
  desc: string;
}> = [
  { id: 'fade', label: 'Fade Suave', desc: 'Dissolver elegante entre slides' },
  { id: 'slide_left', label: 'Deslizar Lado', desc: 'Entrada lateral contínua' },
  { id: 'slide_up', label: 'Deslizar Subir', desc: 'Sobe sobre o slide anterior' },
  { id: 'zoom_in', label: 'Zoom Entrada', desc: 'Aproximação suave cinemática' },
  { id: 'zoom_out', label: 'Zoom Abertura', desc: 'Recuo amplo ao encaixar' },
  { id: 'blur_dissolve', label: 'Desfoque Blur', desc: 'Foco ótico suave na troca' },
  { id: 'flip_3d', label: 'Rotação 3D', desc: 'Virada de ecrã em perspetiva' },
  { id: 'random', label: 'Variada (Aleatória)', desc: 'Alterna os efeitos a cada slide' },
  { id: 'none', label: 'Corte Direto', desc: 'Sem animação na transição' },
];

interface IdleSlideshowTabProps {
  config: IdleSlideshowConfig;
  mediaRevisions?: Record<string, string>;
  primaryColor?: string;
  onChange: (next: IdleSlideshowConfig) => void;
  onPreviewNow?: () => void;
  onNotify?: (msg: string) => void;
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|mov|ogg|ogv|m4v)$/i.test(file.name);
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(file.name);
}

const SlideThumbnail: React.FC<{
  slide: IdleSlideItem;
  expectedRevision?: string;
}> = ({ slide, expectedRevision }) => {
  const [thumbSrc, setThumbSrc] = useState<string>(
    slide.url?.startsWith('idb://') || slide.url?.startsWith('cloud://settings/')
      ? ''
      : slide.url || ''
  );

  useEffect(() => {
    let revokeFn: (() => void) | undefined;
    let cancelled = false;

    resolveCloudSlideMediaUrl(slide, expectedRevision)
      .then((res) => {
        if (cancelled) {
          res.revoke?.();
          return;
        }
        revokeFn = res.revoke;
        setThumbSrc(res.url || '');
      })
      .catch(() => {
        if (!cancelled) setThumbSrc('');
      });

    return () => {
      cancelled = true;
      revokeFn?.();
    };
  }, [slide.id, slide.type, slide.localMediaId, slide.url, expectedRevision]);

  if (slide.type === 'image' && thumbSrc) {
    return (
      <img
        src={thumbSrc}
        alt={slide.title || 'Slide'}
        className="w-24 h-16 rounded-lg object-cover border border-slate-700 bg-slate-950 shrink-0"
      />
    );
  }

  if (
    slide.type === 'video' &&
    thumbSrc &&
    !thumbSrc.includes('youtube.com') &&
    !thumbSrc.includes('youtu.be')
  ) {
    return (
      <video
        src={thumbSrc}
        muted
        playsInline
        preload="metadata"
        className="w-24 h-16 rounded-lg object-cover border border-slate-700 bg-slate-950 shrink-0"
      />
    );
  }

  return (
    <div className="w-24 h-16 rounded-lg border border-slate-700 bg-slate-950 flex flex-col items-center justify-center text-cyan-400 shrink-0">
      <Film className="w-5 h-5" />
      <span className="text-[9px] font-mono-code mt-0.5 uppercase">Vídeo</span>
    </div>
  );
};

export const IdleSlideshowTab: React.FC<IdleSlideshowTabProps> = ({
  config,
  mediaRevisions,
  primaryColor = '#00d2ff',
  onChange,
  onPreviewNow,
  onNotify,
}) => {
  const [urlType, setUrlType] = useState<IdleSlideMediaType>('image');
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDuration, setNewDuration] = useState<number>(config.defaultSlideDurationSec || 6);
  const [isUploading, setIsUploading] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const unifiedFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const [replacingSlideId, setReplacingSlideId] = useState<string | null>(null);
  const [localVideoExistsMap, setLocalVideoExistsMap] = useState<Record<string, boolean>>({});

  const slides = config.slides || [];
  const activeCount = slides.filter((s) => s.active && (s.url?.trim() || s.localMediaId)).length;
  const maxVideoMb = Math.round(MAX_CLOUD_VIDEO_BYTES / (1024 * 1024));

  useEffect(() => {
    let cancelled = false;
    const pendingIdbVideos = slides.filter(
      (s) => s.type === 'video' && !s.url?.startsWith('cloud://settings/') && (s.localMediaId || s.url?.startsWith('idb://'))
    );
    if (pendingIdbVideos.length === 0) {
      setLocalVideoExistsMap({});
      return;
    }
    Promise.all(
      pendingIdbVideos.map(async (s) => {
        const key = s.localMediaId || s.url.slice('idb://'.length);
        const blob = await getLocalMediaBlob(key);
        return [s.id, Boolean(blob && blob.size > 0)] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, boolean> = {};
      for (const [id, exists] of entries) {
        map[id] = exists;
      }
      setLocalVideoExistsMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [slides]);

  const updateField = <K extends keyof IdleSlideshowConfig>(
    key: K,
    value: IdleSlideshowConfig[K]
  ) => {
    onChange({
      ...config,
      [key]: value,
    });
  };

  const processComputerFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsUploading(true);
    try {
      const added: IdleSlideItem[] = [];
      let imageCount = 0;
      let videoCount = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        if (isVideoFile(file)) {
          const localMediaId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`;
          const mimeType = normalizeVideoMimeType(file.type, file.name);
          const videoBlob = file.type?.startsWith('video/')
            ? file
            : new Blob([file], { type: mimeType });
          await saveLocalMediaBlob(localMediaId, videoBlob);
          added.push({
            id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${i}`,
            type: 'video',
            url: `idb://${localMediaId}`,
            localMediaId,
            title: newTitle.trim() || '',
            subtitle: newSubtitle.trim() || '',
            active: true,
          });
          videoCount++;
        } else if (isImageFile(file)) {
          const localMediaId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`;
          await saveLocalMediaBlob(localMediaId, file);
          const dataUrl = await compressImageToDataUrl(file, 1920, 0.88, 320_000);
          added.push({
            id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${i}`,
            type: 'image',
            url: dataUrl,
            localMediaId,
            title: newTitle.trim() || '',
            subtitle: newSubtitle.trim() || '',
            durationSec: Math.max(2, newDuration || config.defaultSlideDurationSec || 6),
            active: true,
          });
          imageCount++;
        }
      }

      if (added.length > 0) {
        onChange({
          ...config,
          enabled: true,
          slides: [...slides, ...added],
        });
        setNewTitle('');
        setNewSubtitle('');
        const parts: string[] = [];
        if (imageCount > 0) {
          const addedImgKb = added
            .filter((s) => s.type === 'image')
            .reduce((sum, s) => sum + estimateDataUrlKb(s.url), 0);
          parts.push(`${imageCount} imagem(ns) em Alta Resolução (${addedImgKb} KB nuvem)`);
        }
        if (videoCount > 0) {
          const hasLargeVideo = files.some((f) => isVideoFile(f) && f.size > MAX_CLOUD_VIDEO_BYTES);
          parts.push(
            hasLargeVideo
              ? `${videoCount} vídeo(s) (>${maxVideoMb} MB: salvo localmente; use até ${maxVideoMb} MB ou URL para nuvem)`
              : `${videoCount} vídeo(s) pronto(s) — clique em "Salvar na Nuvem" para sincronizar`
          );
        }
        onNotify?.(`${parts.join(' e ')} carregado(s)!`);
      } else {
        onNotify?.('Formato não suportado. Selecione imagens (PNG, JPG, WebP) ou vídeos (MP4, WebM, MOV).');
      }
    } catch {
      onNotify?.('Erro ao processar ficheiro selecionado do computador.');
    } finally {
      setIsUploading(false);
      if (unifiedFileInputRef.current) unifiedFileInputRef.current.value = '';
    }
  };

  const handleReplaceSlideFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replacingSlideId;
    setReplacingSlideId(null);
    if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    if (!file || !targetId) return;

    const existingSlide = slides.find((s) => s.id === targetId);
    if (!existingSlide) return;

    setIsUploading(true);
    try {
      if (isVideoFile(file)) {
        if (existingSlide.localMediaId) {
          await deleteLocalMediaBlob(existingSlide.localMediaId);
        }
        const localMediaId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const mimeType = normalizeVideoMimeType(file.type, file.name);
        const videoBlob = file.type?.startsWith('video/')
          ? file
          : new Blob([file], { type: mimeType });
        await saveLocalMediaBlob(localMediaId, videoBlob);
        handleUpdateSlide(targetId, {
          type: 'video',
          url: `idb://${localMediaId}`,
          localMediaId,
          durationSec: undefined,
        });
        onNotify?.(
          file.size > MAX_CLOUD_VIDEO_BYTES
            ? `Vídeo "${file.name}" (>${maxVideoMb} MB) carregado só localmente. Para todos os dispositivos use até ${maxVideoMb} MB ou URL.`
            : `Vídeo "${file.name}" carregado! Clique em "Salvar na Nuvem" no topo para enviar.`
        );
      } else if (isImageFile(file)) {
        if (existingSlide.localMediaId) {
          await deleteLocalMediaBlob(existingSlide.localMediaId);
        }
        const localMediaId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await saveLocalMediaBlob(localMediaId, file);
        const dataUrl = await compressImageToDataUrl(file, 1920, 0.88, 320_000);
        handleUpdateSlide(targetId, {
          type: 'image',
          url: dataUrl,
          localMediaId,
          durationSec: existingSlide.durationSec || config.defaultSlideDurationSec || 6,
        });
        onNotify?.(`Imagem "${file.name}" carregada em Alta Resolução (${estimateDataUrlKb(dataUrl)} KB nuvem + original local)!`);
      } else {
        onNotify?.('Formato inválido. Escolha uma imagem ou vídeo.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleAddByUrl = () => {
    const trimmed = newUrl.trim();
    if (!trimmed) {
      onNotify?.('Cole a URL da imagem ou vídeo.');
      return;
    }
    try {
      new URL(trimmed);
    } catch {
      onNotify?.('URL inválida. Informe uma URL completa iniciando com https://');
      return;
    }

    const slide: IdleSlideItem = {
      id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: urlType,
      url: trimmed,
      title: newTitle.trim() || '',
      subtitle: newSubtitle.trim() || '',
      ...(urlType === 'image'
        ? { durationSec: Math.max(2, newDuration || config.defaultSlideDurationSec || 6) }
        : {}),
      active: true,
    };

    onChange({
      ...config,
      enabled: true,
      slides: [...slides, slide],
    });
    setNewUrl('');
    setNewTitle('');
    setNewSubtitle('');
    onNotify?.(
      `${urlType === 'image' ? 'Imagem' : 'Vídeo'} adicionado ao slide de espera!`
    );
  };

  const handleUpdateSlide = (id: string, patch: Partial<IdleSlideItem>) => {
    onChange({
      ...config,
      slides: slides.map((s) => {
        if (s.id !== id) return s;
        const merged: Record<string, unknown> = { ...s, ...patch };
        for (const key of Object.keys(merged)) {
          if (merged[key] === undefined) {
            delete merged[key];
          }
        }
        return merged as unknown as IdleSlideItem;
      }),
    });
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const copy = [...slides];
    const [item] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, item);
    onChange({
      ...config,
      slides: copy,
    });
  };

  const handleDeleteSlide = async (slide: IdleSlideItem) => {
    if (slide.localMediaId) {
      await deleteLocalMediaBlob(slide.localMediaId);
    }
    onChange({
      ...config,
      slides: slides.filter((s) => s.id !== slide.id),
    });
    onNotify?.('Slide removido.');
  };

  return (
    <div className="space-y-6">
      {/* Hidden input for replacing media on an existing slide */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/*,video/*,.mp4,.webm,.mov,.ogg,.m4v"
        onChange={handleReplaceSlideFile}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider flex items-center gap-2">
            <Film className="w-4 h-4 text-cyan-400" />
            <span>Slide Automático de Espera (Imagem ou Vídeo)</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Quando ninguém estiver jogando, o aplicativo entra automaticamente em tela cheia exibindo slides com imagens ou vídeos até alguém tocar no ecrã.
          </p>
        </div>

        {onPreviewNow && (
          <button
            type="button"
            disabled={activeCount === 0}
            onClick={onPreviewNow}
            className="px-3.5 py-2 text-xs font-bold text-slate-950 rounded-xl flex items-center gap-1.5 transition shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ backgroundColor: primaryColor }}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Testar Slide Agora</span>
          </button>
        )}
      </div>

      {/* Master Toggle */}
      <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-bold text-white flex items-center gap-2">
            <span>Entrar em Slide Automático Quando Ninguém Estiver Jogando</span>
            {config.enabled && activeCount > 0 ? (
              <span className="px-1.5 py-0.5 bg-emerald-400 text-slate-950 text-[9px] font-bold rounded">
                ATIVO ({activeCount})
              </span>
            ) : (
              <span className="px-1.5 py-0.5 bg-slate-700 text-slate-300 text-[9px] font-bold rounded">
                {config.enabled ? 'SEM SLIDES' : 'DESATIVADO'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Após o tempo de inatividade sem ninguém tocar ou jogar, os slides iniciam automaticamente e retornam à tela inicial ao toque.
          </div>
        </div>

        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => updateField('enabled', e.target.checked)}
          className="w-5 h-5 accent-cyan-400 cursor-pointer shrink-0"
        />
      </div>

      {/* Timing & Display Controls */}
      <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl space-y-4">
        <div className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span>Tempo de Espera &amp; Exibição</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Iniciar slide após (segundos sem uso):
            </label>
            <input
              type="number"
              min={5}
              max={600}
              value={config.idleTimeoutSec}
              onChange={(e) =>
                updateField('idleTimeoutSec', Math.max(5, Number(e.target.value) || 20))
              }
              className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
            />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {[10, 15, 20, 30, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => updateField('idleTimeoutSec', sec)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono-code border transition ${
                    config.idleTimeoutSec === sec
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 font-bold'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Duração padrão de cada imagem (seg):
            </label>
            <input
              type="number"
              min={2}
              max={120}
              value={config.defaultSlideDurationSec}
              onChange={(e) =>
                updateField('defaultSlideDurationSec', Math.max(2, Number(e.target.value) || 6))
              }
              className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white font-mono-code"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Enquadramento na Tela:
            </label>
            <select
              value={config.fitMode}
              onChange={(e) => updateField('fitMode', e.target.value as 'cover' | 'contain')}
              className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="cover">Preencher Ecrã Inteiro (Cover)</option>
              <option value="contain">Mostrar Inteiro Sem Cortar (Contain)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1 text-xs">
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
            <input
              type="checkbox"
              checked={config.muteVideo !== false}
              onChange={(e) => updateField('muteVideo', e.target.checked)}
              className="accent-cyan-400 shrink-0"
            />
            {config.muteVideo !== false ? (
              <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span>Reproduzir vídeos sem som (autoplay contínuo)</span>
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
            <input
              type="checkbox"
              checked={config.showLogo !== false}
              onChange={(e) => updateField('showLogo', e.target.checked)}
              className="accent-cyan-400 shrink-0"
            />
            <span>Exibir logotipo da empresa no slideshow</span>
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
            <input
              type="checkbox"
              checked={config.mobileFitContain !== false}
              onChange={(e) => updateField('mobileFitContain', e.target.checked)}
              className="accent-cyan-400 shrink-0"
            />
            <span>Ajustar inteiro no telemóvel (não cortar vídeo)</span>
          </label>
        </div>

        {/* Transition Model & Speed Controls */}
        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Modelo de Transição (Imagens e Vídeos)</span>
            </div>

            {(config.transitionEffect || 'fade') !== 'none' && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Velocidade:</span>
                {[
                  { ms: 400, label: 'Rápida' },
                  { ms: 700, label: 'Suave' },
                  { ms: 1100, label: 'Cinemática' },
                ].map((opt) => {
                  const activeMs = (config.transitionDurationMs ?? 700) === opt.ms;
                  return (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => updateField('transitionDurationMs', opt.ms)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition ${
                        activeMs
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TRANSITION_PRESETS.map((preset) => {
              const selected = (config.transitionEffect || 'fade') === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateField('transitionEffect', preset.id)}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    selected
                      ? 'bg-cyan-950/50 border-cyan-400 shadow-[0_0_12px_rgba(0,210,255,0.18)]'
                      : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-xs font-bold ${
                        selected ? 'text-cyan-300' : 'text-white'
                      }`}
                    >
                      {preset.label}
                    </span>
                    {selected && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: primaryColor }}
                      />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    {preset.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Add New Slide Builder: Direct File Upload + Optional URL */}
      <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
        <div className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
          <Plus className="w-4 h-4 text-emerald-400" />
          <span>Adicionar Imagem ou Vídeo ao Slide</span>
        </div>

        {/* Optional Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Título no Slide (opcional):</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ex: Campanha Frontline 2027"
              maxLength={80}
              className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Subtítulo (opcional):</label>
            <input
              type="text"
              value={newSubtitle}
              onChange={(e) => setNewSubtitle(e.target.value)}
              placeholder="Ex: Desafie os seus reflexos e ganhe prémios!"
              maxLength={120}
              className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Duração padrão imagem (seg):</label>
            <input
              type="number"
              min={2}
              max={120}
              value={newDuration}
              onChange={(e) => setNewDuration(Math.max(2, Number(e.target.value) || 6))}
              className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-mono-code"
            />
          </div>
        </div>

        {/* Direct Computer File Picker / Dropzone */}
        <input
          ref={unifiedFileInputRef}
          type="file"
          accept="image/*,video/*,.mp4,.webm,.mov,.ogg,.m4v"
          multiple
          onChange={(e) => {
            if (e.target.files) processComputerFiles(e.target.files);
          }}
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            if (e.dataTransfer.files) processComputerFiles(e.dataTransfer.files);
          }}
          onClick={() => !isUploading && unifiedFileInputRef.current?.click()}
          className={`p-5 rounded-2xl border-2 border-dashed cursor-pointer transition flex flex-col items-center justify-center text-center gap-2 ${
            isDraggingOver
              ? 'border-cyan-400 bg-cyan-950/40 scale-[1.01]'
              : 'border-cyan-500/40 bg-slate-950/75 hover:border-cyan-400 hover:bg-slate-950'
          }`}
        >
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-950 shadow-lg"
            style={{ backgroundColor: primaryColor }}
          >
            <FolderOpen className="w-5 h-5" />
          </div>
          <div className="text-xs sm:text-sm font-bold text-white">
            {isUploading
              ? 'A carregar ficheiro(s) do computador...'
              : 'Carregar Ficheiro(s) Diretamente do Computador'}
          </div>
          <p className="text-[11px] text-slate-400 max-w-md">
            Clique aqui ou arraste imagens (<span className="text-slate-200">PNG, JPG, WebP, GIF</span>) ou vídeos (<span className="text-slate-200">MP4, WebM, MOV</span>). Pode selecionar vários ficheiros de uma só vez.
          </p>
          <button
            type="button"
            disabled={isUploading}
            onClick={(e) => {
              e.stopPropagation();
              unifiedFileInputRef.current?.click();
            }}
            className="mt-1 px-4 py-2 text-xs font-bold text-slate-950 rounded-xl flex items-center gap-1.5 transition shadow active:scale-95 disabled:opacity-50"
            style={{ backgroundColor: primaryColor }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isUploading ? 'Processando...' : 'Escolher Imagem ou Vídeo do Computador'}</span>
          </button>
        </div>

        {/* Optional URL Addition */}
        <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <LinkIcon className="w-3.5 h-3.5 text-purple-400" />
              <span>Ou Adicionar por Link (URL da Web / YouTube)</span>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setUrlType('image')}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md flex items-center gap-1 transition ${
                  urlType === 'image'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                <span>Imagem</span>
              </button>
              <button
                type="button"
                onClick={() => setUrlType('video')}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md flex items-center gap-1 transition ${
                  urlType === 'video'
                    ? 'bg-purple-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Film className="w-3 h-3" />
                <span>Vídeo</span>
              </button>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder={
                urlType === 'image'
                  ? 'https://exemplo.com/banner.jpg'
                  : 'https://exemplo.com/video.mp4 ou link YouTube'
              }
              className="flex-1 px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
            <button
              type="button"
              onClick={handleAddByUrl}
              className="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition shrink-0"
            >
              Adicionar URL
            </button>
          </div>
        </div>
      </div>

      {/* Playlist Queue */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-white uppercase tracking-wider font-display">
            Sequência de Slides Configurados ({slides.length})
          </div>
          {slides.length > 0 && (
            <span className="text-[11px] text-slate-400">
              Lembre-se de clicar em &quot;Salvar na Nuvem&quot; no topo para gravar suas alterações.
            </span>
          )}
        </div>

        {slides.length === 0 ? (
          <div className="p-8 border-2 border-dashed border-slate-800 rounded-2xl text-center text-slate-500 space-y-1">
            <Film className="w-8 h-8 mx-auto text-slate-600 mb-2" />
            <div className="text-xs font-semibold text-slate-300">
              Nenhum slide de imagem ou vídeo adicionado ainda.
            </div>
            <div className="text-[11px]">
              Carregue imagens ou vídeos do seu computador acima para que entrem automaticamente quando o quiosque ficar ocioso.
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {slides.map((slide, idx) => (
              <div
                key={slide.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-3 transition ${
                  slide.active
                    ? 'bg-slate-900/90 border-slate-700/80'
                    : 'bg-slate-950/60 border-slate-800/60 opacity-60'
                }`}
              >
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono-code font-bold text-slate-400 w-5 text-center">
                    #{idx + 1}
                  </span>
                  <SlideThumbnail
                    slide={slide}
                    expectedRevision={
                      slide.url?.startsWith('cloud://settings/')
                        ? mediaRevisions?.[slide.url.slice('cloud://settings/'.length)]
                        : undefined
                    }
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono-code font-bold uppercase ${
                        slide.type === 'video'
                          ? 'bg-purple-950 text-purple-300 border border-purple-700'
                          : 'bg-cyan-950 text-cyan-300 border border-cyan-700'
                      }`}
                    >
                      {slide.type === 'video' ? 'VÍDEO' : 'IMAGEM'}
                    </span>
                    <span
                      className={`text-[10px] font-mono-code truncate max-w-[380px] ${
                        slide.type === 'video' &&
                        !slide.url?.startsWith('cloud://settings/') &&
                        (slide.localMediaId || slide.url?.startsWith('idb://')) &&
                        localVideoExistsMap[slide.id] === false
                          ? 'text-amber-400 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      {slide.type === 'video' && slide.url?.startsWith('cloud://settings/')
                        ? 'Vídeo Sincronizado na Nuvem (Todos os Dispositivos)'
                        : slide.type === 'video' && (slide.localMediaId || slide.url?.startsWith('idb://'))
                        ? localVideoExistsMap[slide.id] === false
                          ? 'Vídeo só no dispositivo de origem — reenvie aqui ou salve no PC original'
                          : `Pronto neste dispositivo — clique em "Salvar na Nuvem" (até ${maxVideoMb} MB)`
                        : slide.type === 'image' && slide.localMediaId
                        ? `Imagem HD Nuvem (${estimateDataUrlKb(slide.url)} KB)`
                        : slide.url.startsWith('data:')
                        ? `Imagem Nuvem (${estimateDataUrlKb(slide.url)} KB)`
                        : slide.url}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={slide.title || ''}
                      onChange={(e) => handleUpdateSlide(slide.id, { title: e.target.value })}
                      placeholder="Título (opcional)"
                      className="px-2.5 py-1 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                    <input
                      type="text"
                      value={slide.subtitle || ''}
                      onChange={(e) => handleUpdateSlide(slide.id, { subtitle: e.target.value })}
                      placeholder="Subtítulo (opcional)"
                      className="px-2.5 py-1 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {slide.type === 'image' ? 'Duração (s):' : 'Máx. (s):'}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={300}
                        value={
                          slide.durationSec ??
                          (slide.type === 'image' ? config.defaultSlideDurationSec : 0)
                        }
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          handleUpdateSlide(slide.id, { durationSec: val || undefined });
                        }}
                        title={
                          slide.type === 'video'
                            ? '0 = reproduz até o fim do vídeo'
                            : 'Segundos de exibição'
                        }
                        className="w-full px-2 py-1 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-mono-code"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setReplacingSlideId(slide.id);
                      replaceFileInputRef.current?.click();
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg flex items-center gap-1 transition"
                    title="Substituir este slide por um ficheiro do computador"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Trocar Ficheiro</span>
                  </button>

                  <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer mx-1">
                    <input
                      type="checkbox"
                      checked={slide.active}
                      onChange={(e) => handleUpdateSlide(slide.id, { active: e.target.checked })}
                      className="accent-cyan-400"
                    />
                    <span>Ativo</span>
                  </label>

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveSlide(idx, -1)}
                    className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-lg disabled:opacity-30"
                    title="Mover para cima"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === slides.length - 1}
                    onClick={() => handleMoveSlide(idx, 1)}
                    className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-lg disabled:opacity-30"
                    title="Mover para baixo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSlide(slide)}
                    className="p-1.5 text-rose-400 hover:text-rose-200 bg-rose-950/60 hover:bg-rose-900 rounded-lg transition"
                    title="Excluir slide"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
