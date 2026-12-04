import React, { useEffect, useRef, useState } from 'react';
import { IdleSlideItem, IdleSlideMediaType, IdleSlideshowConfig } from '../types/game';
import {
  compressImageToDataUrl,
  deleteLocalMediaBlob,
  getLocalMediaBlob,
  saveLocalMediaBlob,
} from '../utils/localMediaStorage';
import {
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Link as LinkIcon,
  Play,
  Clock,
  VolumeX,
  Volume2,
  Eye,
} from 'lucide-react';

interface IdleSlideshowTabProps {
  config: IdleSlideshowConfig;
  primaryColor?: string;
  onChange: (next: IdleSlideshowConfig) => void;
  onPreviewNow?: () => void;
  onNotify?: (msg: string) => void;
}

const SlideThumbnail: React.FC<{ slide: IdleSlideItem }> = ({ slide }) => {
  const [thumbSrc, setThumbSrc] = useState<string>(
    slide.url?.startsWith('idb://') ? '' : slide.url || ''
  );

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;

    if (slide.localMediaId) {
      getLocalMediaBlob(slide.localMediaId).then((blob) => {
        if (blob && !cancelled) {
          objectUrl = URL.createObjectURL(blob);
          setThumbSrc(objectUrl);
        }
      });
    } else {
      setThumbSrc(slide.url?.startsWith('idb://') ? '' : slide.url || '');
    }

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [slide.localMediaId, slide.url]);

  if (slide.type === 'image' && thumbSrc) {
    return (
      <img
        src={thumbSrc}
        alt={slide.title || 'Slide'}
        className="w-24 h-16 rounded-lg object-cover border border-slate-700 bg-slate-950 shrink-0"
      />
    );
  }

  if (slide.type === 'video' && thumbSrc && !thumbSrc.includes('youtube.com') && !thumbSrc.includes('youtu.be')) {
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
  primaryColor = '#00d2ff',
  onChange,
  onPreviewNow,
  onNotify,
}) => {
  const [newType, setNewType] = useState<IdleSlideMediaType>('image');
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDuration, setNewDuration] = useState<number>(config.defaultSlideDurationSec || 6);
  const [isUploading, setIsUploading] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const slides = config.slides || [];
  const activeCount = slides.filter((s) => s.active && (s.url?.trim() || s.localMediaId)).length;

  const updateField = <K extends keyof IdleSlideshowConfig>(
    key: K,
    value: IdleSlideshowConfig[K]
  ) => {
    onChange({
      ...config,
      [key]: value,
    });
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      const added: IdleSlideItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressImageToDataUrl(file);
        added.push({
          id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${i}`,
          type: 'image',
          url: dataUrl,
          title: newTitle.trim() || '',
          subtitle: newSubtitle.trim() || '',
          durationSec: Math.max(2, newDuration || config.defaultSlideDurationSec || 6),
          active: true,
        });
      }
      if (added.length > 0) {
        onChange({
          ...config,
          enabled: true,
          slides: [...slides, ...added],
        });
        setNewTitle('');
        setNewSubtitle('');
        onNotify?.(`${added.length} imagem(ns) adicionada(s) ao slide de espera!`);
      } else {
        onNotify?.('Selecione arquivos de imagem válidos (PNG, JPG, WebP).');
      }
    } finally {
      setIsUploading(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      onNotify?.('Selecione um arquivo de vídeo válido (MP4, WebM, MOV).');
      return;
    }

    setIsUploading(true);
    try {
      const localMediaId = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveLocalMediaBlob(localMediaId, file);
      const slide: IdleSlideItem = {
        id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'video',
        url: `idb://${localMediaId}`,
        localMediaId,
        title: newTitle.trim() || '',
        subtitle: newSubtitle.trim() || '',
        active: true,
      };
      onChange({
        ...config,
        enabled: true,
        slides: [...slides, slide],
      });
      setNewTitle('');
      setNewSubtitle('');
      onNotify?.(`Vídeo "${file.name}" salvo localmente e adicionado ao slide!`);
    } catch {
      onNotify?.('Não foi possível salvar o vídeo localmente neste navegador.');
    } finally {
      setIsUploading(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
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
      type: newType,
      url: trimmed,
      title: newTitle.trim() || '',
      subtitle: newSubtitle.trim() || '',
      durationSec:
        newType === 'image'
          ? Math.max(2, newDuration || config.defaultSlideDurationSec || 6)
          : undefined,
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
      `${newType === 'image' ? 'Imagem' : 'Vídeo'} adicionado ao slide de espera!`
    );
  };

  const handleUpdateSlide = (id: string, patch: Partial<IdleSlideItem>) => {
    onChange({
      ...config,
      slides: slides.map((s) => (s.id === id ? { ...s, ...patch } : s)),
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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

          <div>
            <label className="block text-[11px] font-semibold text-slate-300 mb-1">
              Texto do Botão de Retorno no Slide:
            </label>
            <input
              type="text"
              value={config.touchPromptText}
              onChange={(e) => updateField('touchPromptText', e.target.value)}
              placeholder="TOQUE NO ECRÃ PARA JOGAR"
              maxLength={60}
              className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showTouchPrompt !== false}
              onChange={(e) => updateField('showTouchPrompt', e.target.checked)}
              className="accent-cyan-400"
            />
            <Play className="w-3.5 h-3.5 text-cyan-400" />
            <span>Mostrar botão pulsante &quot;Toque no ecrã para jogar&quot;</span>
          </label>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.muteVideo !== false}
              onChange={(e) => updateField('muteVideo', e.target.checked)}
              className="accent-cyan-400"
            />
            {config.muteVideo !== false ? (
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>Reproduzir vídeos sem som (recomendado para autoplay contínuo)</span>
          </label>
        </div>
      </div>

      {/* Add New Slide Builder */}
      <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>Adicionar Imagem ou Vídeo ao Slide</span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setNewType('image')}
              className={`px-3 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition ${
                newType === 'image'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Imagem</span>
            </button>
            <button
              type="button"
              onClick={() => setNewType('video')}
              className={`px-3 py-1 text-xs font-bold rounded-lg flex items-center gap-1.5 transition ${
                newType === 'video'
                  ? 'bg-purple-500 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Vídeo</span>
            </button>
          </div>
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

          {newType === 'image' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tempo deste slide (seg):</label>
              <input
                type="number"
                min={2}
                max={120}
                value={newDuration}
                onChange={(e) => setNewDuration(Math.max(2, Number(e.target.value) || 6))}
                className="w-full px-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-white font-mono-code"
              />
            </div>
          )}
        </div>

        {/* Upload or URL */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-cyan-400" />
              <span>
                {newType === 'image'
                  ? 'Carregar Imagem(ns) do Computador'
                  : 'Carregar Vídeo do Computador (MP4 / WebM)'}
              </span>
            </div>

            {newType === 'image' ? (
              <>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => imageInputRef.current?.click()}
                  className="w-full py-2 px-4 text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-500 rounded-xl transition disabled:opacity-50"
                >
                  {isUploading ? 'Processando...' : 'Selecionar Imagem(ns)'}
                </button>
              </>
            ) : (
              <>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/*"
                  onChange={handleUploadVideo}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => videoInputRef.current?.click()}
                  className="w-full py-2 px-4 text-xs font-bold text-white bg-purple-600 hover:bg-purple-500 rounded-xl transition disabled:opacity-50"
                >
                  {isUploading ? 'Salvando vídeo...' : 'Selecionar Arquivo de Vídeo'}
                </button>
                <p className="text-[10px] text-slate-400">
                  Vídeos enviados do computador ficam salvos localmente neste quiosque. Para sincronizar em vários ecrãs, use uma URL direta abaixo.
                </p>
              </>
            )}
          </div>

          <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <LinkIcon className="w-3.5 h-3.5 text-purple-400" />
              <span>
                {newType === 'image'
                  ? 'Ou Adicionar Imagem por Link (URL)'
                  : 'Ou Adicionar Vídeo por URL (MP4 / WebM / YouTube)'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder={
                  newType === 'image'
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
                Adicionar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Playlist Queue */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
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
              Adicione imagens ou vídeos acima para que entrem automaticamente quando o quiosque ficar ocioso.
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
                  <SlideThumbnail slide={slide} />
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
                    <span className="text-[10px] font-mono-code text-slate-400 truncate max-w-[260px]">
                      {slide.localMediaId ? 'Vídeo Local (Dispositivo)' : slide.url}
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
                        value={slide.durationSec ?? (slide.type === 'image' ? config.defaultSlideDurationSec : 0)}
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

                <div className="flex items-center justify-end gap-1.5 shrink-0">
                  <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer mr-1">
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
