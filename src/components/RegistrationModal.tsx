import React, { useState, useEffect } from 'react';
import { 
  RegistrationFormConfig, 
  PlayerRegistration, 
  CompanyLogoConfig, 
  BrandingColorsConfig,
  CustomRegistrationField
} from '../types/game';
import { 
  Settings, 
  Download, 
  Trash2, 
  Check, 
  Play, 
  X, 
  Building, 
  Mail, 
  Phone, 
  Briefcase, 
  User, 
  FileText,
  Calendar,
  Hash,
  ListChecks,
  Tag
} from 'lucide-react';

interface RegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: RegistrationFormConfig;
  onSaveConfig: (newConfig: RegistrationFormConfig) => void;
  logo: CompanyLogoConfig;
  branding: BrandingColorsConfig;
  initialPlayerName: string;
  onCompleteRegistration: (reg: PlayerRegistration) => void;
  registrations: PlayerRegistration[];
  onDeleteRegistration?: (id: string) => void;
  onClearRegistrations?: () => void;
  isAdminLoggedIn?: boolean;
  onOpenAdminLogin?: () => void;
}

export const RegistrationModal: React.FC<RegistrationModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  logo,
  branding,
  initialPlayerName,
  onCompleteRegistration,
  registrations,
  onDeleteRegistration,
  onClearRegistrations,
  isAdminLoggedIn = false,
}) => {
  const [activeTab, setActiveTab] = useState<'form' | 'config' | 'leads'>('form');

  // Standard form inputs
  const [playerName, setPlayerName] = useState(initialPlayerName || '');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [cargo, setCargo] = useState('');
  const [consentGiven, setConsentGiven] = useState(true);
  const [customValues, setCustomValues] = useState<Record<string, string | boolean>>({});
  const [errorMsg, setErrorMsg] = useState('');

  // Draft config for the config tab
  const [draftConfig, setDraftConfig] = useState<RegistrationFormConfig>(config);
  const [savedNotification, setSavedNotification] = useState(false);

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  // Reset form values whenever the modal opens cleanly for a new capture
  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      const defaults: Record<string, string | boolean> = {};
      (config.customFields || []).forEach((f) => {
        if (f.type === 'checkbox') defaults[f.id] = false;
        else defaults[f.id] = '';
      });
      setCustomValues(defaults);
    }
  }, [isOpen, config.customFields]);

  // Non-admins must strictly only see the participant form
  useEffect(() => {
    if (!isAdminLoggedIn && activeTab !== 'form') {
      setActiveTab('form');
    }
  }, [isAdminLoggedIn, activeTab]);

  if (!isOpen) return null;

  const showNameField = config.showName !== false;
  const requireNameField = showNameField && config.requireName !== false;
  const activeCustomFields: CustomRegistrationField[] = (config.customFields || []).filter((f) => f.enabled);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (requireNameField && !playerName.trim()) {
      setErrorMsg(`Por favor preencha o campo "${config.nameLabel || 'Nome Completo / Apelido no Jogo'}".`);
      return;
    }

    if (config.showEmail && config.requireEmail && !email.trim()) {
      setErrorMsg('Por favor insira o seu e-mail.');
      return;
    }

    if (config.showPhone && config.requirePhone && !phone.trim()) {
      setErrorMsg('Por favor insira o seu telefone de contato.');
      return;
    }

    if (config.showCompany && config.requireCompany && !company.trim()) {
      setErrorMsg('Por favor informe a sua empresa ou organização.');
      return;
    }

    if (config.showCargo && config.requireCargo && !cargo.trim()) {
      setErrorMsg('Por favor informe o seu cargo ou função.');
      return;
    }

    // Validate custom dynamic fields
    const collectedCustomFields: Record<string, string | number | boolean> = {};
    const collectedCustomLabels: Record<string, string> = {};

    for (const field of activeCustomFields) {
      const rawVal = customValues[field.id];
      if (field.type === 'checkbox') {
        const boolVal = Boolean(rawVal);
        if (field.required && !boolVal) {
          setErrorMsg(`O campo "${field.label}" é obrigatório.`);
          return;
        }
        collectedCustomFields[field.id] = boolVal;
        collectedCustomLabels[field.id] = field.label;
      } else if (field.type === 'number') {
        const strVal = String(rawVal ?? '').trim();
        if (field.required && !strVal) {
          setErrorMsg(`Por favor preencha o campo "${field.label}".`);
          return;
        }
        if (strVal !== '') {
          const numVal = Number(strVal);
          collectedCustomFields[field.id] = Number.isFinite(numVal) ? numVal : strVal;
          collectedCustomLabels[field.id] = field.label;
        }
      } else {
        const strVal = String(rawVal ?? '').trim();
        if (field.required && !strVal) {
          setErrorMsg(`Por favor preencha o campo "${field.label}".`);
          return;
        }
        if (strVal !== '') {
          collectedCustomFields[field.id] = strVal;
          collectedCustomLabels[field.id] = field.label;
        }
      }
    }

    if (config.showConsent && !consentGiven) {
      setErrorMsg('É necessário aceitar os termos de consentimento para prosseguir.');
      return;
    }

    // Guarantee non-empty playerName for Firestore rule invariance even if name field is hidden/optional
    const firstCustomText = Object.values(collectedCustomFields).find(
      (v) => typeof v === 'string' && v.trim().length > 0
    ) as string | undefined;

    const resolvedName =
      (showNameField ? playerName.trim() : '') ||
      email.trim().split('@')[0] ||
      phone.trim() ||
      firstCustomText ||
      `Visitante ${new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;

    const newReg: PlayerRegistration = {
      id: `reg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      playerName: resolvedName.slice(0, 80),
      email: config.showEmail ? email.trim() : '',
      phone: config.showPhone ? phone.trim() : '',
      company: config.showCompany ? company.trim() : '',
      cargo: config.showCargo ? cargo.trim() : '',
      consentGiven: config.showConsent ? consentGiven : true,
      createdAt: new Date().toISOString(),
      gamesPlayed: 0,
      bestScore: 0,
      bestReactionMs: 0,
      customFields: collectedCustomFields,
      customFieldLabels: collectedCustomLabels,
    };

    onCompleteRegistration(newReg);
  };

  const handleSaveConfig = () => {
    onSaveConfig(draftConfig);
    setSavedNotification(true);
    setTimeout(() => setSavedNotification(false), 2500);
  };

  // Export registrations as CSV file (including all custom field columns)
  const handleExportCSV = () => {
    if (registrations.length === 0) return;

    const customFieldIds: string[] = [];
    const customFieldTitles: Record<string, string> = {};
    (config.customFields || []).forEach((cf) => {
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
    link.setAttribute('download', `inscricoes_quiosque_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const renderCustomFieldInput = (field: CustomRegistrationField) => {
    const val = customValues[field.id];

    if (field.type === 'checkbox') {
      return (
        <div key={field.id} className="pt-1">
          <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer p-2.5 bg-slate-900/70 border border-slate-800 rounded-xl hover:border-slate-700">
            <input
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.checked }))}
              className="mt-0.5 w-4 h-4 accent-cyan-500 rounded cursor-pointer shrink-0"
            />
            <span>
              {field.label} {field.required && <span className="text-rose-400">*</span>}
            </span>
          </label>
        </div>
      );
    }

    if (field.type === 'select') {
      const options = field.options && field.options.length > 0 ? field.options : ['Sim', 'Não'];
      return (
        <div key={field.id}>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            {field.label} {field.required && <span className="text-rose-400">*</span>}
          </label>
          <div className="relative">
            <ListChecks className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <select
              required={field.required}
              value={String(val ?? '')}
              onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-cyan-400"
            >
              <option value="">{field.placeholder || 'Selecione uma opção...'}</option>
              {options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>
      );
    }

    const Icon =
      field.type === 'email'
        ? Mail
        : field.type === 'tel'
        ? Phone
        : field.type === 'number'
        ? Hash
        : field.type === 'date'
        ? Calendar
        : Tag;

    return (
      <div key={field.id}>
        <label className="block text-xs font-semibold text-slate-300 mb-1.5">
          {field.label} {field.required && <span className="text-rose-400">*</span>}
        </label>
        <div className="relative">
          <Icon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type={field.type}
            required={field.required}
            value={String(val ?? '')}
            onChange={(e) => setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))}
            placeholder={field.placeholder || `Digite ${field.label.toLowerCase()}...`}
            maxLength={200}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/90 backdrop-blur-md">
      <div 
        className="relative w-full max-w-xl bg-[#090d18] border-2 rounded-2xl shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden"
        style={{ borderColor: `${branding.primaryColor}88` }}
      >
        {/* Top Header with Company Branding */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {logo.enabled && logo.logoUrl ? (
              <img
                src={logo.logoUrl}
                alt={logo.companyName || 'Logo'}
                className="h-10 max-w-[120px] object-contain rounded"
              />
            ) : (
              <div 
                className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-black text-white shadow-md"
                style={{ backgroundColor: branding.primaryColor }}
              >
                {logo.companyName ? logo.companyName.charAt(0) : 'A'}
              </div>
            )}

            <div>
              <div className="flex items-center gap-2">
                <span className="font-display font-black text-white text-base tracking-wider">
                  {logo.companyName || 'AGIMUS'}
                </span>
                <span 
                  className="px-1.5 py-0.2 rounded text-[9px] font-mono-code font-bold uppercase"
                  style={{ backgroundColor: `${branding.primaryColor}33`, color: branding.primaryColor }}
                >
                  {logo.subTitle || 'QUIOSQUE OFICIAL'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {activeTab === 'form' && 'Ficha de Inscrição do Participante'}
                {activeTab === 'config' && 'Configurações dos Campos de Cadastro'}
                {activeTab === 'leads' && `Lista de Inscritos (${registrations.length})`}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-white bg-slate-900 border border-slate-800 rounded-lg transition shrink-0"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selection (Admin-only: normal users only see the registration form) */}
        {isAdminLoggedIn && (
          <div className="px-4 sm:px-5 pt-2.5 border-b border-slate-800/80 flex items-center justify-between bg-slate-950/40 overflow-x-auto">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <button
                onClick={() => setActiveTab('form')}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition ${
                  activeTab === 'form'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Inscrição</span>
              </button>

              <button
                onClick={() => setActiveTab('config')}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition ${
                  activeTab === 'config'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar Formulário</span>
              </button>

              <button
                onClick={() => setActiveTab('leads')}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition ${
                  activeTab === 'leads'
                    ? 'border-cyan-400 text-cyan-400'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Inscritos ({registrations.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          {/* TAB 1: FORMULÁRIO DE INSCRIÇÃO DO JOGADOR */}
          {activeTab === 'form' && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="mb-2">
                <h3 className="text-base font-display font-black text-white">
                  {config.title || 'Inscrição no Quiosque'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {config.description || 'Preencha seus dados para competir pelo placar do evento.'}
                </p>
              </div>

              {errorMsg && (
                <div className="p-2.5 bg-rose-950/80 border border-rose-800 rounded-xl text-xs text-rose-300">
                  {errorMsg}
                </div>
              )}

              {/* Player Name */}
              {showNameField && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {config.nameLabel || 'Nome Completo / Apelido no Jogo'}{' '}
                    {requireNameField && <span className="text-rose-400">*</span>}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      required={requireNameField}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ex: João Silva"
                      maxLength={60}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              )}

              {/* Email */}
              {config.showEmail && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    E-mail {config.requireEmail && <span className="text-rose-400">*</span>}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="email"
                      required={config.requireEmail}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="joao.silva@exemplo.com"
                      maxLength={150}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              )}

              {/* Phone / WhatsApp */}
              {config.showPhone && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Telefone / WhatsApp {config.requirePhone && <span className="text-rose-400">*</span>}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="tel"
                      required={config.requirePhone}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+351 912 345 678 ou (11) 98765-4321"
                      maxLength={36}
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              )}

              {/* Company & Cargo */}
              {(config.showCompany || config.showCargo) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {config.showCompany && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Empresa {config.requireCompany && <span className="text-rose-400">*</span>}
                      </label>
                      <div className="relative">
                        <Building className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          required={config.requireCompany}
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          placeholder="Nome da sua empresa"
                          maxLength={110}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>
                  )}

                  {config.showCargo && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Cargo / Função {config.requireCargo && <span className="text-rose-400">*</span>}
                      </label>
                      <div className="relative">
                        <Briefcase className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          required={config.requireCargo}
                          value={cargo}
                          onChange={(e) => setCargo(e.target.value)}
                          placeholder="Ex: Diretor de TI"
                          maxLength={110}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Custom Dynamic Fields */}
              {activeCustomFields.length > 0 && (
                <div className="space-y-3">
                  {activeCustomFields.map((field) => renderCustomFieldInput(field))}
                </div>
              )}

              {/* Consent checkbox */}
              {config.showConsent && (
                <div className="pt-2">
                  <label className="flex items-start gap-2.5 text-xs text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentGiven}
                      onChange={(e) => setConsentGiven(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                    />
                    <span className="leading-relaxed">
                      {config.consentText || 'Concordo com os termos do evento e autorizo o envio de resultados.'}
                    </span>
                  </label>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-3">
                <button
                  type="submit"
                  className="w-full py-3 px-5 flex items-center justify-center gap-2 text-sm font-bold text-slate-950 rounded-xl transition shadow-lg active:scale-95"
                  style={{
                    backgroundColor: branding.primaryColor,
                    boxShadow: `0 0 20px ${branding.primaryColor}55`,
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  Iniciar Partida & Desafiar Reflexos!
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: CONFIGURAÇÃO DO FORMULÁRIO (ADMIN ONLY) */}
          {isAdminLoggedIn && activeTab === 'config' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display">
                    Personalização dos Campos de Inscrição
                  </h3>
                  <p className="text-xs text-slate-400">
                    Defina quais informações o quiosque deve solicitar aos participantes. Para criar campos personalizados extras, utilize a aba &quot;Inscrições&quot; no Painel Admin.
                  </p>
                </div>

                <button
                  onClick={handleSaveConfig}
                  className="px-3.5 py-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-950 rounded-lg transition shadow active:scale-95 shrink-0"
                  style={{ backgroundColor: branding.primaryColor }}
                >
                  <Check className="w-3.5 h-3.5" />
                  Salvar
                </button>
              </div>

              {savedNotification && (
                <div className="p-2.5 bg-emerald-950 border border-emerald-500/60 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Configurações do formulário salvas na nuvem!</span>
                </div>
              )}

              {/* Enable / Disable registration gate */}
              <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white">
                    Exigir Inscrição Obrigatória Antes de Jogar
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Apresenta este formulário para os jogadores ao clicar em jogar.
                  </div>
                </div>

                <input
                  type="checkbox"
                  checked={draftConfig.enabled}
                  onChange={(e) => setDraftConfig({ ...draftConfig, enabled: e.target.checked })}
                  className="w-5 h-5 accent-cyan-500 cursor-pointer"
                />
              </div>

              {/* Titles configuration */}
              <div className="space-y-3 p-4 bg-slate-950/70 border border-slate-800 rounded-xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Título do Formulário:</label>
                  <input
                    type="text"
                    value={draftConfig.title}
                    onChange={(e) => setDraftConfig({ ...draftConfig, title: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Descrição / Instrução:</label>
                  <input
                    type="text"
                    value={draftConfig.description}
                    onChange={(e) => setDraftConfig({ ...draftConfig, description: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              </div>

              {/* Fields visibility and requirements */}
              <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
                <div className="text-xs font-bold text-white uppercase tracking-wider mb-2">
                  Campos Solicitados
                </div>

                {/* Name field */}
                <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80 text-xs">
                  <span className="text-slate-300">Campo Nome / Apelido</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.showName !== false}
                        onChange={(e) => setDraftConfig({ ...draftConfig, showName: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Exibir</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={draftConfig.showName === false}
                        checked={draftConfig.requireName !== false}
                        onChange={(e) => setDraftConfig({ ...draftConfig, requireName: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Obrigatório</span>
                    </label>
                  </div>
                </div>

                {/* Email field */}
                <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80 text-xs">
                  <span className="text-slate-300">Campo E-mail</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.showEmail}
                        onChange={(e) => setDraftConfig({ ...draftConfig, showEmail: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Exibir</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!draftConfig.showEmail}
                        checked={draftConfig.requireEmail}
                        onChange={(e) => setDraftConfig({ ...draftConfig, requireEmail: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Obrigatório</span>
                    </label>
                  </div>
                </div>

                {/* Phone field */}
                <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80 text-xs">
                  <span className="text-slate-300">Campo Telefone / WhatsApp</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.showPhone}
                        onChange={(e) => setDraftConfig({ ...draftConfig, showPhone: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Exibir</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!draftConfig.showPhone}
                        checked={draftConfig.requirePhone}
                        onChange={(e) => setDraftConfig({ ...draftConfig, requirePhone: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Obrigatório</span>
                    </label>
                  </div>
                </div>

                {/* Company field */}
                <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80 text-xs">
                  <span className="text-slate-300">Campo Empresa</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.showCompany}
                        onChange={(e) => setDraftConfig({ ...draftConfig, showCompany: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Exibir</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!draftConfig.showCompany}
                        checked={draftConfig.requireCompany}
                        onChange={(e) => setDraftConfig({ ...draftConfig, requireCompany: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Obrigatório</span>
                    </label>
                  </div>
                </div>

                {/* Cargo field */}
                <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80 text-xs">
                  <span className="text-slate-300">Campo Cargo / Função</span>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftConfig.showCargo}
                        onChange={(e) => setDraftConfig({ ...draftConfig, showCargo: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Exibir</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!draftConfig.showCargo}
                        checked={draftConfig.requireCargo}
                        onChange={(e) => setDraftConfig({ ...draftConfig, requireCargo: e.target.checked })}
                        className="accent-cyan-400"
                      />
                      <span>Obrigatório</span>
                    </label>
                  </div>
                </div>

                {/* Consent toggle */}
                <div className="flex items-center justify-between py-1.5 text-xs">
                  <span className="text-slate-300">Consentimento RGPD / LGPD</span>
                  <label className="flex items-center gap-1.5 text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftConfig.showConsent}
                      onChange={(e) => setDraftConfig({ ...draftConfig, showConsent: e.target.checked })}
                      className="accent-cyan-400"
                    />
                    <span>Exibir</span>
                  </label>
                </div>
              </div>

              {/* Consent text */}
              {draftConfig.showConsent && (
                <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Texto do Consentimento / RGPD / LGPD:
                  </label>
                  <textarea
                    rows={2}
                    value={draftConfig.consentText}
                    onChange={(e) => setDraftConfig({ ...draftConfig, consentText: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LEADS / INSCRIÇÕES COLETADAS (ADMIN ONLY) */}
          {isAdminLoggedIn && activeTab === 'leads' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider font-display">
                    Cadastros Coletados no Quiosque ({registrations.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Sincronizados com a base de dados Firestore em tempo real.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportCSV}
                    disabled={registrations.length === 0}
                    className="px-3.5 py-1.5 flex items-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed shadow"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>

                  {onClearRegistrations && (
                    <button
                      onClick={() => {
                        if (confirm('Deseja realmente limpar todos os cadastros coletados?')) {
                          onClearRegistrations();
                        }
                      }}
                      className="px-3 py-1.5 text-xs text-rose-300 bg-rose-950/80 border border-rose-800 rounded-lg hover:bg-rose-900"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>

              {/* Table of registrations */}
              <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/70">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 font-mono-code uppercase text-[10px]">
                    <tr>
                      <th className="py-2 px-3">Nome</th>
                      <th className="py-2 px-3">Contato &amp; Extras</th>
                      <th className="py-2 px-3">Desempenho</th>
                      <th className="py-2 px-3 text-right">Data</th>
                      {onDeleteRegistration && <th className="py-2 px-3 text-center">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {registrations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          Nenhum participante inscrito ainda.
                        </td>
                      </tr>
                    ) : (
                      registrations.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-900/50 align-top">
                          <td className="py-2 px-3 font-semibold text-white">
                            {r.playerName}
                            {r.company && <div className="text-[11px] font-normal text-slate-400">{r.company}{r.cargo ? ` · ${r.cargo}` : ''}</div>}
                          </td>
                          <td className="py-2 px-3 text-slate-300 font-mono-code text-[11px] space-y-1">
                            {r.email && <div>{r.email}</div>}
                            {r.phone && <div className="text-slate-400">{r.phone}</div>}
                            {r.customFields && Object.keys(r.customFields).length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {Object.entries(r.customFields).map(([k, v]) => {
                                  const label =
                                    r.customFieldLabels?.[k] ||
                                    config.customFields?.find((f) => f.id === k)?.label ||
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
                          <td className="py-2 px-3 text-[11px] font-mono-code text-slate-300">
                            {r.gamesPlayed > 0 ? (
                              <div>
                                <div className="text-emerald-400 font-bold">{r.bestScore.toLocaleString()} pts</div>
                                <div className="text-slate-400">{r.bestReactionMs}ms · {r.gamesPlayed}x</div>
                              </div>
                            ) : (
                              <span className="text-slate-500">Inscrito</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-400 font-mono-code text-[11px] whitespace-nowrap">
                            {new Date(r.createdAt).toLocaleDateString('pt-PT')}
                          </td>
                          {onDeleteRegistration && (
                            <td className="py-2 px-3 text-center">
                              <button
                                onClick={() => onDeleteRegistration(r.id)}
                                className="p-1 text-rose-400 hover:text-rose-200"
                                title="Excluir"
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
          )}
        </div>
      </div>
    </div>
  );
};
