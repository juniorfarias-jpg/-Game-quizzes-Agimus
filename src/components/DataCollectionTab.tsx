import React, { useMemo, useState } from 'react';
import {
  PlayerRegistration,
  LeaderboardEntry,
  CustomRegistrationField,
  PdfReportConfig,
} from '../types/game';
import { exportDataToExcel, exportDataToPDF } from '../utils/exportData';
import {
  FileSpreadsheet,
  FileText,
  Download,
  Search,
  Users,
  Trophy,
  Zap,
  Award,
  Trash2,
  CheckCircle2,
  XCircle,
  Sliders,
  Save,
  Image as ImageIcon,
} from 'lucide-react';

interface DataCollectionTabProps {
  registrations: PlayerRegistration[];
  leaderboardEntries: LeaderboardEntry[];
  configuredCustomFields?: CustomRegistrationField[];
  companyName?: string;
  logoUrl?: string;
  primaryColor?: string;
  pdfConfig?: PdfReportConfig;
  onUpdatePdfConfig?: (config: PdfReportConfig) => void;
  onSavePdfConfig?: (config: PdfReportConfig) => void;
  isFullAdmin: boolean;
  onDeleteRegistration?: (id: string) => void;
  onClearRegistrations?: () => void;
  onDeleteLeaderboardEntry?: (id: string) => void;
  onNotify?: (msg: string) => void;
}

const DEFAULT_PDF_CONFIG: PdfReportConfig = {
  showLogo: true,
  customTitle: '',
  customSubtitle: '',
  showGeneratedDate: true,
  customFooterText: '',
};

export const DataCollectionTab: React.FC<DataCollectionTabProps> = ({
  registrations,
  leaderboardEntries,
  configuredCustomFields = [],
  companyName = 'AGIMUS',
  logoUrl = '',
  primaryColor = '#00d2ff',
  pdfConfig,
  onUpdatePdfConfig,
  onSavePdfConfig,
  isFullAdmin,
  onDeleteRegistration,
  onClearRegistrations,
  onDeleteLeaderboardEntry,
  onNotify,
}) => {
  const [viewFilter, setViewFilter] = useState<'all' | 'registrations' | 'leaderboard'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [showPdfEditor, setShowPdfEditor] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const effectivePdfConfig: PdfReportConfig = {
    ...DEFAULT_PDF_CONFIG,
    ...(pdfConfig || {}),
  };

  const updatePdfField = <K extends keyof PdfReportConfig>(
    key: K,
    value: PdfReportConfig[K]
  ) => {
    const next: PdfReportConfig = {
      ...effectivePdfConfig,
      [key]: value,
    };
    onUpdatePdfConfig?.(next);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRegistrations = useMemo(() => {
    if (!normalizedQuery) return registrations;
    return registrations.filter((r) => {
      const customText = r.customFields
        ? Object.values(r.customFields).map(String).join(' ')
        : '';
      const haystack = [
        r.playerName,
        r.email,
        r.phone,
        r.company,
        r.cargo,
        customText,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [registrations, normalizedQuery]);

  const filteredLeaderboard = useMemo(() => {
    const sorted = [...leaderboardEntries].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.averageReactionMs - b.averageReactionMs;
    });
    return sorted.filter((e) => {
      if (stageFilter !== 'all' && String(e.levelId) !== stageFilter) {
        return false;
      }
      if (normalizedQuery && !e.playerName.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      return true;
    });
  }, [leaderboardEntries, stageFilter, normalizedQuery]);

  const bestScoreOverall = useMemo(() => {
    const leadMax = filteredLeaderboard.reduce((max, e) => Math.max(max, e.score || 0), 0);
    const regMax = filteredRegistrations.reduce((max, r) => Math.max(max, r.bestScore || 0), 0);
    return Math.max(leadMax, regMax);
  }, [filteredLeaderboard, filteredRegistrations]);

  const bestReactionOverall = useMemo(() => {
    const candidates: number[] = [];
    filteredLeaderboard.forEach((e) => {
      if (e.bestReactionMs > 0) candidates.push(e.bestReactionMs);
    });
    filteredRegistrations.forEach((r) => {
      if (r.bestReactionMs > 0) candidates.push(r.bestReactionMs);
    });
    return candidates.length > 0 ? Math.min(...candidates) : 0;
  }, [filteredLeaderboard, filteredRegistrations]);

  const handleExportExcel = () => {
    exportDataToExcel({
      registrations: filteredRegistrations,
      leaderboard: filteredLeaderboard,
      configuredCustomFields,
      companyName,
      primaryColor,
      scope: viewFilter,
    });
    onNotify?.('Arquivo Excel (.xlsx) exportado com sucesso!');
  };

  const handleExportPDF = async () => {
    setIsExportingPdf(true);
    try {
      await exportDataToPDF({
        registrations: filteredRegistrations,
        leaderboard: filteredLeaderboard,
        configuredCustomFields,
        companyName,
        logoUrl,
        primaryColor,
        pdfConfig: effectivePdfConfig,
        scope: viewFilter,
      });
      onNotify?.('Relatório PDF exportado com sucesso!');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportCSV = () => {
    if (filteredRegistrations.length === 0) return;

    const customFieldIds: string[] = [];
    const customFieldTitles: Record<string, string> = {};
    configuredCustomFields.forEach((cf) => {
      customFieldIds.push(cf.id);
      customFieldTitles[cf.id] = cf.label;
    });
    filteredRegistrations.forEach((r) => {
      if (r.customFields) {
        Object.keys(r.customFields).forEach((fid) => {
          if (!customFieldIds.includes(fid)) customFieldIds.push(fid);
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
    const rows = filteredRegistrations.map((r) => [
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

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `dados_recolhidos_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.('Arquivo CSV exportado com sucesso!');
  };

  const hasAnyData = filteredRegistrations.length > 0 || filteredLeaderboard.length > 0;
  const previewTitle =
    effectivePdfConfig.customTitle.trim() ||
    `${companyName.toUpperCase()} — Dados Recolhidos & Ranking`;

  return (
    <div className="space-y-5">
      {/* Header & Export Toolbar */}
      <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-white font-display uppercase tracking-wider flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            <span>Dados Recolhidos de Inscrição &amp; Ranking</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Consulte em tempo real os dados preenchidos pelos participantes, pontuações do ranking e exporte para PDF ou Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFullAdmin && (
            <button
              type="button"
              onClick={() => setShowPdfEditor((prev) => !prev)}
              className={`px-3 py-2 text-xs font-semibold rounded-xl border flex items-center gap-1.5 transition ${
                showPdfEditor
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Editar logo e textos do cabeçalho do PDF"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Editar Cabeçalho PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!hasAnyData}
            className="px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl flex items-center gap-1.5 transition shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            disabled={!hasAnyData || isExportingPdf}
            className="px-3.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl flex items-center gap-1.5 transition shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <FileText className="w-4 h-4" />
            <span>{isExportingPdf ? 'Gerando PDF...' : 'Exportar PDF (.pdf)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredRegistrations.length === 0}
            className="px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
            title="Exportar inscrições em formato CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* PDF Header & Logo Editor (Admin Only) */}
      {isFullAdmin && showPdfEditor && (
        <div className="p-4 sm:p-5 bg-slate-950/90 border border-cyan-500/40 rounded-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
                <FileText className="w-4 h-4 text-rose-400" />
                <span>Personalizar Logo &amp; Textos do Relatório PDF</span>
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                O PDF usa automaticamente o logotipo inserido no cabeçalho do jogo e os textos editáveis abaixo.
              </p>
            </div>

            {onSavePdfConfig && (
              <button
                type="button"
                onClick={() => onSavePdfConfig(effectivePdfConfig)}
                className="px-3.5 py-1.5 text-xs font-bold text-slate-950 rounded-lg flex items-center gap-1.5 transition shadow active:scale-95"
                style={{ backgroundColor: primaryColor }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Modelo PDF</span>
              </button>
            )}
          </div>

          {/* Live PDF Banner Preview */}
          <div className="rounded-xl overflow-hidden border border-slate-800 shadow-lg">
            <div className="bg-[#0b1222] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {effectivePdfConfig.showLogo && logoUrl && (
                  <img
                    src={logoUrl}
                    alt="Logo no PDF"
                    className="h-10 max-w-[140px] object-contain shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {previewTitle}
                  </div>
                  {effectivePdfConfig.customSubtitle.trim() && (
                    <div className="text-[11px] text-slate-300 truncate">
                      {effectivePdfConfig.customSubtitle.trim()}
                    </div>
                  )}
                  {effectivePdfConfig.showGeneratedDate && (
                    <div className="text-[10px] text-slate-400">
                      Gerado em: {new Date().toLocaleString('pt-PT')}
                    </div>
                  )}
                </div>
              </div>
              <div className="text-[11px] font-bold text-white whitespace-nowrap">
                Inscritos: {filteredRegistrations.length} | Ranking: {filteredLeaderboard.length} | Recorde:{' '}
                {bestScoreOverall.toLocaleString('pt-PT')} pts
              </div>
            </div>
            <div className="h-1 w-full" style={{ backgroundColor: primaryColor }} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Texto do Título no Cabeçalho do PDF:
              </label>
              <input
                type="text"
                value={effectivePdfConfig.customTitle}
                onChange={(e) => updatePdfField('customTitle', e.target.value)}
                placeholder={`${companyName.toUpperCase()} — Dados Recolhidos & Ranking`}
                maxLength={120}
                className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Subtítulo / Descrição (opcional):
              </label>
              <input
                type="text"
                value={effectivePdfConfig.customSubtitle}
                onChange={(e) => updatePdfField('customSubtitle', e.target.value)}
                placeholder="Ex: Evento Pet Festival · Estande Oficial"
                maxLength={140}
                className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Texto do Rodapé (opcional):
              </label>
              <input
                type="text"
                value={effectivePdfConfig.customFooterText}
                onChange={(e) => updatePdfField('customFooterText', e.target.value)}
                placeholder={`${companyName} · Relatório Oficial`}
                maxLength={100}
                className="w-full px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={effectivePdfConfig.showLogo}
                onChange={(e) => updatePdfField('showLogo', e.target.checked)}
                className="accent-cyan-400"
              />
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                <span>Incluir logotipo do cabeçalho do jogo no PDF</span>
              </span>
            </label>

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={effectivePdfConfig.showGeneratedDate}
                onChange={(e) => updatePdfField('showGeneratedDate', e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Exibir data e hora (&quot;Gerado em...&quot;)</span>
            </label>

            {effectivePdfConfig.showLogo && !logoUrl && (
              <span className="text-[11px] text-amber-400">
                Obs.: nenhum logotipo carregado na aba &quot;Cores &amp; Logotipo&quot;.
              </span>
            )}
          </div>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-code uppercase">
            <span>Inscritos</span>
            <Users className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-xl font-display font-black text-white mt-1">
            {filteredRegistrations.length}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-code uppercase">
            <span>Ranking</span>
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl font-display font-black text-white mt-1">
            {filteredLeaderboard.length}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-code uppercase">
            <span>Maior Pontuação</span>
            <Award className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-display font-black text-emerald-400 mt-1">
            {bestScoreOverall.toLocaleString('pt-PT')}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-code uppercase">
            <span>Melhor Reflexo</span>
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-xl font-display font-black text-cyan-400 mt-1">
            {bestReactionOverall > 0 ? `${bestReactionOverall}ms` : '--'}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-950/80 border border-slate-800 rounded-xl">
          {(
            [
              { id: 'all', label: 'Tudo (Inscrições + Ranking)' },
              { id: 'registrations', label: `Inscrições (${filteredRegistrations.length})` },
              { id: 'leaderboard', label: `Ranking (${filteredLeaderboard.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setViewFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                viewFilter === item.id
                  ? 'text-slate-950 font-bold shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
              style={viewFilter === item.id ? { backgroundColor: primaryColor } : undefined}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewFilter !== 'registrations' && (
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white"
            >
              <option value="all">Ranking: Todas as Fases</option>
              {[1, 2, 3, 4, 5, 6].map((id) => (
                <option key={id} value={String(id)}>
                  Fase {id}
                </option>
              ))}
            </select>
          )}

          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar participante, e-mail, empresa..."
              className="w-full sm:w-64 pl-8 pr-3 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
      </div>

      {/* SECTION 1: COLLECTED REGISTRATIONS */}
      {(viewFilter === 'all' || viewFilter === 'registrations') && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-cyan-400" />
              <span>Participantes Inscritos ({filteredRegistrations.length})</span>
            </h4>

            {isFullAdmin && onClearRegistrations && registrations.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (confirm('Deseja excluir todos os registos de inscrição da base de dados?')) {
                    onClearRegistrations();
                    onNotify?.('Lista de inscritos limpa na base de dados.');
                  }
                }}
                className="px-2.5 py-1 text-[11px] font-semibold text-rose-300 bg-rose-950/70 border border-rose-800 rounded-lg hover:bg-rose-900 transition"
              >
                Limpar Inscritos
              </button>
            )}
          </div>

          <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 font-mono-code uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Participante</th>
                  <th className="py-2.5 px-3">Dados &amp; Campos Recolhidos</th>
                  <th className="py-2.5 px-3 text-center">Consent.</th>
                  <th className="py-2.5 px-3">Desempenho</th>
                  <th className="py-2.5 px-3 text-right">Inscrição</th>
                  {isFullAdmin && onDeleteRegistration && (
                    <th className="py-2.5 px-3 text-center">Ação</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRegistrations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isFullAdmin && onDeleteRegistration ? 6 : 5}
                      className="py-6 text-center text-slate-500"
                    >
                      Nenhum participante inscrito encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredRegistrations.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-900/50 align-top">
                      <td className="py-2.5 px-3 font-semibold text-white">
                        <div>{r.playerName}</div>
                        {(r.company || r.cargo) && (
                          <div className="text-[11px] font-normal text-slate-400">
                            {[r.company, r.cargo].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300 font-mono-code text-[11px] space-y-1">
                        {r.email && <div>{r.email}</div>}
                        {r.phone && <div className="text-slate-400">{r.phone}</div>}
                        {r.customFields && Object.keys(r.customFields).length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {Object.entries(r.customFields).map(([k, v]) => {
                              const label =
                                r.customFieldLabels?.[k] ||
                                configuredCustomFields.find((f) => f.id === k)?.label ||
                                k;
                              const displayVal =
                                typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v);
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
                        {!r.email &&
                          !r.phone &&
                          (!r.customFields || Object.keys(r.customFields).length === 0) && (
                            <span className="text-slate-600">—</span>
                          )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {r.consentGiven ? (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400"
                            title="Consentimento autorizado"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Sim
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500"
                            title="Não autorizado"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Não
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] font-mono-code">
                        {r.gamesPlayed > 0 ? (
                          <div>
                            <div className="text-emerald-400 font-bold">
                              {r.bestScore.toLocaleString('pt-PT')} pts
                            </div>
                            <div className="text-slate-400">
                              {r.bestReactionMs}ms · {r.gamesPlayed} partida(s)
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Aguardando jogo</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-400 font-mono-code text-[11px] whitespace-nowrap">
                        <div>{new Date(r.createdAt).toLocaleDateString('pt-PT')}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(r.createdAt).toLocaleTimeString('pt-PT', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      {isFullAdmin && onDeleteRegistration && (
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteRegistration(r.id);
                              onNotify?.(`Participante ${r.playerName} removido.`);
                            }}
                            className="p-1 text-rose-400 hover:text-rose-200 rounded hover:bg-rose-950/60"
                            title="Remover inscrição"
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

      {/* SECTION 2: RANKING / LEADERBOARD */}
      {(viewFilter === 'all' || viewFilter === 'leaderboard') && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider font-display flex items-center gap-2">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Ranking de Pontuações ({filteredLeaderboard.length})</span>
          </h4>

          <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 font-mono-code uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3 w-12 text-center">Pos.</th>
                  <th className="py-2.5 px-3">Jogador</th>
                  <th className="py-2.5 px-3 text-center">Fase</th>
                  <th className="py-2.5 px-3 text-right">Média (ms)</th>
                  <th className="py-2.5 px-3 text-right">Melhor (ms)</th>
                  <th className="py-2.5 px-3 text-center">Precisão</th>
                  <th className="py-2.5 px-3 text-right">Pontuação</th>
                  <th className="py-2.5 px-3 text-center">Tier</th>
                  <th className="py-2.5 px-3 text-right">Data</th>
                  {isFullAdmin && onDeleteLeaderboardEntry && (
                    <th className="py-2.5 px-3 text-center">Ação</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredLeaderboard.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isFullAdmin && onDeleteLeaderboardEntry ? 10 : 9}
                      className="py-6 text-center text-slate-500"
                    >
                      Nenhum registo encontrado no ranking.
                    </td>
                  </tr>
                ) : (
                  filteredLeaderboard.map((entry, idx) => {
                    const rank = idx + 1;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-900/50">
                        <td className="py-2 px-3 text-center font-mono-code font-bold">
                          {rank === 1 ? (
                            <span title="1º Lugar">🥇</span>
                          ) : rank === 2 ? (
                            <span title="2º Lugar">🥈</span>
                          ) : rank === 3 ? (
                            <span title="3º Lugar">🥉</span>
                          ) : (
                            <span className="text-slate-400">#{rank}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-semibold text-white">
                          <div className="flex items-center gap-2">
                            <span>{entry.country}</span>
                            <span>{entry.playerName}</span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-mono-code text-slate-300">
                          {entry.levelId === 'all' ? 'Geral' : `Fase ${entry.levelId}`}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-code text-cyan-400 font-bold">
                          {entry.averageReactionMs}ms
                        </td>
                        <td className="py-2 px-3 text-right font-mono-code text-amber-400">
                          {entry.bestReactionMs}ms
                        </td>
                        <td className="py-2 px-3 text-center font-mono-code text-emerald-400">
                          {entry.accuracy}%
                        </td>
                        <td className="py-2 px-3 text-right font-display font-bold text-white">
                          {entry.score.toLocaleString('pt-PT')}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-display font-black text-[10px] text-cyan-300">
                            {entry.tier}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono-code text-slate-400 text-[11px] whitespace-nowrap">
                          {entry.date}
                        </td>
                        {isFullAdmin && onDeleteLeaderboardEntry && (
                          <td className="py-2 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteLeaderboardEntry(entry.id);
                                onNotify?.(`Registo de ${entry.playerName} removido do ranking.`);
                              }}
                              className="p-1 text-rose-400 hover:text-rose-200 rounded hover:bg-rose-950/60"
                              title="Excluir registo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
