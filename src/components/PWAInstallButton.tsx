import React, { useState } from 'react';
import { Download, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  primaryColor?: string;
  showFallbackGuide?: boolean;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  primaryColor = '#00d2ff',
  showFallbackGuide = false,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    if (!showFallbackGuide) return null;
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        <span>App Instalado (Sem Barra do Browser)</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-lg font-semibold transition active:scale-95 whitespace-nowrap ${
          compact ? 'px-2.5 py-1.5 text-[11px] min-h-[36px]' : 'px-3.5 py-2 text-xs min-h-[38px]'
        } text-slate-950 shadow-md`}
        style={{ backgroundColor: primaryColor }}
        title="Instalar aplicativo no dispositivo (abre sem barra do navegador)"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS || showFallbackGuide) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuideModal(true)}
          className={`flex items-center gap-1.5 rounded-lg border font-semibold transition whitespace-nowrap ${
            compact ? 'px-2.5 py-1.5 text-[11px] min-h-[36px]' : 'px-3.5 py-2 text-xs min-h-[38px]'
          } bg-slate-900/90 hover:bg-slate-800`}
          style={{ borderColor: `${primaryColor}55`, color: primaryColor }}
          title="Como instalar no dispositivo sem barra do navegador"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{isIOS ? 'Instalar no iOS' : 'Instalar App'}</span>
        </button>

        {showGuideModal && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white font-display uppercase tracking-wider">
                  {isIOS ? 'Instalar no iPhone / iPad' : 'Instalar Aplicativo (Sem Barra do Browser)'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="p-1 text-slate-400 hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="space-y-2 text-xs text-slate-300 list-decimal pl-4 leading-relaxed">
                  <li>
                    Abra este endereço diretamente no <strong>Safari</strong> (fora da janela de pré-visualização).
                  </li>
                  <li>
                    Toque no botão <strong>Compartilhar</strong> (ícone com seta para cima) na barra do Safari.
                  </li>
                  <li>
                    Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>
                    Ao abrir pelo ícone instalado, o app abrirá em <strong>tela inteira sem a barra do navegador</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-xs text-slate-300 list-decimal pl-4 leading-relaxed">
                  <li>
                    Abra o link público do aplicativo no <strong>Chrome / Edge</strong> (Android, Tablet ou PC).
                  </li>
                  <li>
                    Toque no botão <strong>Instalar App</strong> (ou no menu <strong>⋮</strong> do navegador → <strong>Instalar aplicativo / Adicionar à tela inicial</strong>).
                  </li>
                  <li>
                    Ao abrir pelo ícone na tela inicial ou área de trabalho, o aplicativo iniciará sem barra de endereço nem menus do browser.
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full py-2.5 rounded-xl text-xs font-bold text-slate-950 transition"
                style={{ backgroundColor: primaryColor }}
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
