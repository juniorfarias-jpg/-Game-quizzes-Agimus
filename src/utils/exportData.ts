import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  PlayerRegistration,
  LeaderboardEntry,
  CustomRegistrationField,
  PdfReportConfig,
} from '../types/game';

interface ExportReportParams {
  registrations: PlayerRegistration[];
  leaderboard: LeaderboardEntry[];
  configuredCustomFields?: CustomRegistrationField[];
  companyName?: string;
  logoUrl?: string;
  primaryColor?: string;
  pdfConfig?: PdfReportConfig;
  scope?: 'all' | 'registrations' | 'leaderboard';
}

function resolveCustomColumns(
  registrations: PlayerRegistration[],
  configuredCustomFields?: CustomRegistrationField[]
): { ids: string[]; labels: Record<string, string> } {
  const ids: string[] = [];
  const labels: Record<string, string> = {};

  (configuredCustomFields || []).forEach((cf) => {
    ids.push(cf.id);
    labels[cf.id] = cf.label;
  });

  registrations.forEach((r) => {
    if (r.customFields) {
      Object.keys(r.customFields).forEach((fid) => {
        if (!ids.includes(fid)) {
          ids.push(fid);
        }
        if (!labels[fid]) {
          labels[fid] = r.customFieldLabels?.[fid] || fid;
        }
      });
    }
  });

  return { ids, labels };
}

function formatCustomFieldValue(val: string | number | boolean | undefined): string {
  if (val === undefined || val === null || val === '') return '-';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  return String(val);
}

function makeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'agimus'
  );
}

function hexToRgb(hex?: string): [number, number, number] {
  const clean = (hex || '#0284c7').replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [2, 132, 199];
}

function autoFitColumns(rows: (string | number)[][]): { wch: number }[] {
  if (rows.length === 0) return [];
  const colCount = rows[0].length;
  const widths: { wch: number }[] = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = 10;
    for (let r = 0; r < rows.length; r++) {
      const len = String(rows[r]?.[c] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    widths.push({ wch: Math.min(42, maxLen + 3) });
  }
  return widths;
}

async function loadLogoAsPngDataUrl(
  url: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!url || !url.trim()) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timeout = setTimeout(() => {
      resolve(null);
    }, 5000);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const naturalW = img.naturalWidth || img.width || 240;
        const naturalH = img.naturalHeight || img.height || 80;
        const maxCanvasDim = 640;
        const scale = Math.min(1, maxCanvasDim / Math.max(naturalW, naturalH));
        // Upscale tiny icons/SVGs so they look sharp in PDF
        const minTarget = 240;
        const upScale =
          Math.max(naturalW, naturalH) < minTarget
            ? minTarget / Math.max(naturalW, naturalH)
            : scale;

        const targetW = Math.max(1, Math.round(naturalW * upScale));
        const targetH = Math.max(1, Math.round(naturalH * upScale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const pngDataUrl = canvas.toDataURL('image/png');
        resolve({
          dataUrl: pngDataUrl,
          width: naturalW,
          height: naturalH,
        });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };

    img.src = url;
  });
}

export function exportDataToExcel({
  registrations,
  leaderboard,
  configuredCustomFields,
  companyName = 'AGIMUS',
  scope = 'all',
}: ExportReportParams): void {
  const wb = XLSX.utils.book_new();
  const { ids: customIds, labels: customLabels } = resolveCustomColumns(
    registrations,
    configuredCustomFields
  );

  if (scope === 'all' || scope === 'registrations') {
    const regHeaders = [
      'Nº',
      'Nome / Apelido',
      'E-mail',
      'Telefone / WhatsApp',
      'Empresa',
      'Cargo',
      ...customIds.map((id) => customLabels[id] || id),
      'Consentimento',
      'Data de Inscrição',
      'Partidas Jogadas',
      'Melhor Pontuação',
      'Melhor Reflexo (ms)',
      'Última Precisão (%)',
    ];

    const regRows = registrations.map((r, idx) => [
      idx + 1,
      r.playerName || '-',
      r.email || '-',
      r.phone || '-',
      r.company || '-',
      r.cargo || '-',
      ...customIds.map((fid) => formatCustomFieldValue(r.customFields?.[fid])),
      r.consentGiven ? 'Sim' : 'Não',
      r.createdAt ? new Date(r.createdAt).toLocaleString('pt-PT') : '-',
      r.gamesPlayed || 0,
      r.bestScore || 0,
      r.bestReactionMs || 0,
      r.lastAccuracy ?? 0,
    ]);

    const regSheetData = [regHeaders, ...regRows];
    const wsReg = XLSX.utils.aoa_to_sheet(regSheetData);
    wsReg['!cols'] = autoFitColumns(regSheetData);
    XLSX.utils.book_append_sheet(wb, wsReg, 'Inscrições');
  }

  if (scope === 'all' || scope === 'leaderboard') {
    const rankHeaders = [
      'Posição',
      'Jogador',
      'País',
      'Pontuação',
      'Tempo Médio (ms)',
      'Melhor Tempo (ms)',
      'Precisão (%)',
      'Fase',
      'Classificação',
      'Data',
    ];

    const sortedLeaderboard = [...leaderboard].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.averageReactionMs - b.averageReactionMs;
    });

    const rankRows = sortedLeaderboard.map((e, idx) => [
      idx + 1,
      e.playerName,
      e.country || '-',
      e.score,
      e.averageReactionMs,
      e.bestReactionMs,
      e.accuracy,
      e.levelId === 'all' ? 'Geral' : `Fase ${e.levelId}`,
      e.tier,
      e.date || '-',
    ]);

    const rankSheetData = [rankHeaders, ...rankRows];
    const wsRank = XLSX.utils.aoa_to_sheet(rankSheetData);
    wsRank['!cols'] = autoFitColumns(rankSheetData);
    XLSX.utils.book_append_sheet(wb, wsRank, 'Ranking');
  }

  const dateTag = new Date().toISOString().split('T')[0];
  const suffix =
    scope === 'registrations'
      ? 'inscricoes'
      : scope === 'leaderboard'
      ? 'ranking'
      : 'dados_e_ranking';
  XLSX.writeFile(wb, `${makeSlug(companyName)}_${suffix}_${dateTag}.xlsx`);
}

export async function exportDataToPDF({
  registrations,
  leaderboard,
  configuredCustomFields,
  companyName = 'AGIMUS',
  logoUrl = '',
  primaryColor = '#0284c7',
  pdfConfig,
  scope = 'all',
}: ExportReportParams): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const [pr, pg, pb] = hexToRgb(primaryColor);
  const pageWidth = doc.internal.pageSize.getWidth();
  const generatedAt = new Date().toLocaleString('pt-PT');

  const shouldShowLogo = pdfConfig?.showLogo !== false && Boolean(logoUrl?.trim());
  const logoInfo = shouldShowLogo ? await loadLogoAsPngDataUrl(logoUrl.trim()) : null;

  const bannerHeight = 28;

  // Top Header Banner
  doc.setFillColor(11, 18, 34);
  doc.rect(0, 0, pageWidth, bannerHeight, 'F');
  doc.setFillColor(pr, pg, pb);
  doc.rect(0, bannerHeight, pageWidth, 1.5, 'F');

  let textStartX = 14;

  if (logoInfo) {
    const maxLogoW = 46;
    const maxLogoH = 18;
    const ratio = Math.min(maxLogoW / logoInfo.width, maxLogoH / logoInfo.height);
    const drawW = logoInfo.width * ratio;
    const drawH = logoInfo.height * ratio;
    const logoY = (bannerHeight - drawH) / 2;

    doc.addImage(logoInfo.dataUrl, 'PNG', 14, logoY, drawW, drawH, undefined, 'FAST');
    textStartX = 14 + drawW + 6;
  }

  const headerTitle =
    pdfConfig?.customTitle?.trim() ||
    `${companyName.toUpperCase()} — Dados Recolhidos & Ranking`;
  const headerSubtitle = pdfConfig?.customSubtitle?.trim() || '';
  const showDate = pdfConfig?.showGeneratedDate !== false;

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');

  const maxTitleWidth = Math.max(80, pageWidth - textStartX - 90);
  const wrappedTitle = doc.splitTextToSize(headerTitle, maxTitleWidth);
  const titleLines = Array.isArray(wrappedTitle) ? wrappedTitle.slice(0, 2) : [String(wrappedTitle)];

  if (titleLines.length === 1) {
    doc.text(titleLines[0], textStartX, headerSubtitle && showDate ? 10.5 : 12.5);
  } else {
    doc.setFontSize(13);
    doc.text(titleLines[0], textStartX, 9.5);
    doc.text(titleLines[1], textStartX, 15);
  }

  doc.setTextColor(180, 198, 220);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');

  if (headerSubtitle && showDate) {
    doc.text(headerSubtitle, textStartX, titleLines.length > 1 ? 20.5 : 17.5);
    doc.text(`Gerado em: ${generatedAt}`, textStartX, titleLines.length > 1 ? 25 : 22.8);
  } else if (headerSubtitle) {
    doc.text(headerSubtitle, textStartX, titleLines.length > 1 ? 21.5 : 19.5);
  } else if (showDate) {
    doc.text(`Gerado em: ${generatedAt}`, textStartX, titleLines.length > 1 ? 21.5 : 19.5);
  }

  const sortedLeaderboard = [...leaderboard].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.averageReactionMs - b.averageReactionMs;
  });

  const bestScore =
    sortedLeaderboard.length > 0
      ? sortedLeaderboard[0].score
      : registrations.reduce((max, r) => Math.max(max, r.bestScore || 0), 0);

  const summaryRight = `Inscritos: ${registrations.length}  |  Ranking: ${sortedLeaderboard.length}  |  Recorde: ${bestScore.toLocaleString('pt-PT')} pts`;
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(summaryRight, pageWidth - 14, 15.5, { align: 'right' });

  let currentY = 36;

  // Section 1: Registrations
  if (scope === 'all' || scope === 'registrations') {
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`1. Dados Recolhidos de Inscrição (${registrations.length})`, 14, currentY);
    currentY += 3;

    const { ids: customIds, labels: customLabels } = resolveCustomColumns(
      registrations,
      configuredCustomFields
    );

    const includeSeparateCustomCols = customIds.length > 0 && customIds.length <= 4;

    const regHead = [
      '#',
      'Nome',
      'E-mail',
      'Telefone',
      'Empresa / Cargo',
      ...(includeSeparateCustomCols
        ? customIds.map((id) => customLabels[id] || id)
        : customIds.length > 0
        ? ['Campos Extras']
        : []),
      'Pts / Reflexo',
      'Consent.',
      'Data',
    ];

    const regBody =
      registrations.length === 0
        ? [
            [
              '-',
              'Nenhum participante inscrito até o momento.',
              '-',
              '-',
              '-',
              ...(includeSeparateCustomCols
                ? customIds.map(() => '-')
                : customIds.length > 0
                ? ['-']
                : []),
              '-',
              '-',
              '-',
            ],
          ]
        : registrations.map((r, idx) => {
            const empresaCargo = [r.company, r.cargo].filter(Boolean).join(' · ') || '-';
            const perf =
              r.gamesPlayed > 0
                ? `${(r.bestScore || 0).toLocaleString('pt-PT')} pts (${r.bestReactionMs || 0}ms)`
                : 'Aguardando';
            const extrasCol = includeSeparateCustomCols
              ? customIds.map((fid) => formatCustomFieldValue(r.customFields?.[fid]))
              : customIds.length > 0
              ? [
                  customIds
                    .map((fid) => {
                      const val = r.customFields?.[fid];
                      if (val === undefined || val === null || val === '') return null;
                      return `${customLabels[fid] || fid}: ${formatCustomFieldValue(val)}`;
                    })
                    .filter(Boolean)
                    .join(' | ') || '-',
                ]
              : [];

            return [
              String(idx + 1),
              r.playerName || '-',
              r.email || '-',
              r.phone || '-',
              empresaCargo,
              ...extrasCol,
              perf,
              r.consentGiven ? 'Sim' : 'Não',
              r.createdAt ? new Date(r.createdAt).toLocaleDateString('pt-PT') : '-',
            ];
          });

    autoTable(doc, {
      startY: currentY,
      head: [regHead],
      body: regBody,
      theme: 'striped',
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [pr, pg, pb],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [241, 245, 249],
      },
      margin: { left: 14, right: 14 },
    });

    const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
    currentY = (docWithTable.lastAutoTable?.finalY ?? currentY + 20) + 10;
  }

  // Section 2: Leaderboard / Ranking
  if (scope === 'all' || scope === 'leaderboard') {
    const pageHeight = doc.internal.pageSize.getHeight();
    if (currentY > pageHeight - 40) {
      doc.addPage();
      currentY = 18;
    }

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `${scope === 'all' ? '2. ' : ''}Ranking & Classificação (${sortedLeaderboard.length})`,
      14,
      currentY
    );
    currentY += 3;

    const rankHead = [
      'Rank',
      'Jogador',
      'Fase',
      'Pontuação',
      'Média (ms)',
      'Melhor (ms)',
      'Precisão',
      'Tier',
      'Data',
    ];

    const rankBody =
      sortedLeaderboard.length === 0
        ? [['-', 'Nenhum recorde registrado no ranking.', '-', '-', '-', '-', '-', '-', '-']]
        : sortedLeaderboard.map((e, idx) => [
            `#${idx + 1}`,
            e.playerName,
            e.levelId === 'all' ? 'Geral' : `Fase ${e.levelId}`,
            e.score.toLocaleString('pt-PT'),
            `${e.averageReactionMs}ms`,
            `${e.bestReactionMs}ms`,
            `${e.accuracy}%`,
            e.tier,
            e.date || '-',
          ]);

    autoTable(doc, {
      startY: currentY,
      head: [rankHead],
      body: rankBody,
      theme: 'striped',
      styles: {
        fontSize: 8.5,
        cellPadding: 2.4,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [241, 245, 249],
      },
      margin: { left: 14, right: 14 },
    });
  }

  // Page footer numbering
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  const footerPrefix =
    pdfConfig?.customFooterText?.trim() || `${companyName} · Relatório Oficial`;
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${footerPrefix} · Página ${p} de ${totalPages}`,
      pageWidth / 2,
      pageHeight - 7,
      { align: 'center' }
    );
  }

  const dateTag = new Date().toISOString().split('T')[0];
  const suffix =
    scope === 'registrations'
      ? 'inscricoes'
      : scope === 'leaderboard'
      ? 'ranking'
      : 'dados_e_ranking';
  doc.save(`${makeSlug(companyName)}_${suffix}_${dateTag}.pdf`);
}
