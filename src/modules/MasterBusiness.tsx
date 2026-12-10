import React, { useEffect, useState } from 'react';
import { Activity, AlertOctagon, ArrowUpRight, BadgeCheck, BarChart3, Building2, CheckCircle2, CircleAlert, Cloud, FileDown, FileSpreadsheet, Gauge, RefreshCw, ShieldCheck, Upload, Wallet } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { listMasterImports, prototypeRequest, saveMasterImport } from '../lib/prototype-api';
import { parseMasterWorkbook, type MasterAnalysis, type MasterWorkbookPreview } from '../lib/master-workbook';
import './master-business.css';

type Props = { companyId: number; companyName: string; currency: string };
type ImportHistory = {
  id: string;
  source_file_name: string;
  source_sha256: string;
  company_sector: string;
  currency: string;
  period_start: string;
  period_end: string;
  record_count: number;
  import_status: 'confirmed' | 'review_required' | 'archived';
  summary: Record<string, number>;
  analysis: MasterAnalysis;
  created_at: string;
};

function money(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${currency} ${value.toLocaleString('es-MX')}`; }
}

function pct(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${(value * 100).toFixed(1)}%`;
}

function normalizeCompanyLabel(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, ' ').trim();
}

function monthLabel(value: string): string {
  const date = new Date(`${value}-01T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' });
}

function TrendChart({ analysis, currency, mode }: { analysis: MasterAnalysis; currency: string; mode: 'finance' | 'operations' }) {
  const points = analysis.months;
  if (!points.length) return <div className="master-empty-chart">Las gráficas aparecerán cuando se importe un presupuesto maestro.</div>;
  const series = mode === 'finance'
    ? [
        { key: 'revenueActual', label: 'Ingresos reales', color: '#13b8d2' },
        { key: 'expenseActual', label: 'Costos y gastos reales', color: '#e8a32b' },
      ] as const
    : [
        { key: 'productionBudget', label: 'Producción presupuestada', color: '#13b8d2' },
        { key: 'productionActual', label: 'Producción real', color: '#e8a32b' },
      ] as const;
  const values = points.flatMap(point => series.map(item => point[item.key]));
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const range = max - min || 1;
  const x = (index: number) => 42 + (index * 486 / Math.max(1, points.length - 1));
  const y = (value: number) => 158 - ((value - min) / range) * 112;
  return <div className="master-chart-wrap">
    <svg className="master-trend-chart" viewBox="0 0 570 205" role="img" aria-label={mode === 'finance' ? 'Evolución de ingresos y gastos' : 'Evolución de producción'}>
      {[46, 102, 158].map(line => <line key={line} x1="28" x2="548" y1={line} y2={line} stroke="#d9e5ef" strokeDasharray="4 6" />)}
      {series.map(item => {
        const coords = points.map((point, index) => `${x(index)},${y(point[item.key])}`).join(' ');
        return <g key={item.key}>
          <polyline points={coords} fill="none" stroke={item.color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          {points.map((point, index) => <circle key={`${item.key}-${point.period}`} cx={x(index)} cy={y(point[item.key])} r="4.5" fill={item.color} stroke="#fff" strokeWidth="2" />)}
        </g>;
      })}
      {points.map((point, index) => <text key={point.period} x={x(index)} y="184" textAnchor="middle" fontSize="10" fill="#71849a">{monthLabel(point.period)}</text>)}
    </svg>
    <div className="master-chart-legend">{series.map(item => <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>)}</div>
    {mode === 'finance' && <small className="master-chart-note">Valores {currency}. Los costos y gastos se calculan a partir de materiales, mano de obra, costos indirectos, gastos operativos e intereses informados.</small>}
  </div>;
}

function Kpi({ label, value, detail, tone = 'blue', icon: Icon }: { label: string; value: string; detail: string; tone?: 'blue' | 'cyan' | 'amber' | 'red'; icon: React.ElementType }) {
  return <article className={`master-kpi master-kpi-${tone}`}>
    <div className="master-kpi-head"><span>{label}</span><i><Icon size={17} /></i></div>
    <strong>{value}</strong>
    <small>{detail}</small>
  </article>;
}

function analysisTitle(classification: MasterAnalysis['classification']): string {
  const map: Record<MasterAnalysis['classification'], string> = {
    stable: 'Operación dentro de los umbrales configurados',
    financial: 'Señales de presión financiera',
    operational: 'Señales de ineficiencia operativa',
    mixed: 'Señales combinadas: finanzas y operaciones',
    data_quality: 'Revisión de consistencia necesaria',
    insufficient: 'Información insuficiente',
  };
  return map[classification];
}

export default function MasterBusiness({ companyId, companyName, currency }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MasterWorkbookPreview | null>(null);
  const [history, setHistory] = useState<ImportHistory[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savedId, setSavedId] = useState<string | null>(null);

  async function refreshHistory() {
    setLoading(true); setError('');
    try {
      const rows = await listMasterImports(companyId) as ImportHistory[];
      setHistory(rows);
      setActiveHistoryId(current => rows.some(row => row.id === current) ? current : (rows[0]?.id || null));
    } catch (reason) {
      setError((reason as Error).message || 'No se pudo consultar el historial de presupuestos maestros.');
    } finally { setLoading(false); }
  }

  useEffect(() => {
    setPreview(null); setFile(null); setSavedId(null); setActiveHistoryId(null);
    void refreshHistory();
    // companyId identifies a separate cloud workspace.
  }, [companyId]);

  const selectedHistory = history.find(row => row.id === activeHistoryId) || null;
  const analysis = preview?.analysis || selectedHistory?.analysis || null;
  const hasBlockingIssues = Boolean(preview?.analysis.criticalIssues.length);
  const storageBlockedReason = !preview
    ? ''
    : !preview.rows.length
      ? 'No hay filas de datos para guardar.'
      : !preview.metadata.periodStart || !preview.metadata.periodEnd || preview.metadata.periodEnd < preview.metadata.periodStart
        ? 'Completa un intervalo de periodos válido antes de guardar la importación.'
        : !/^[A-Z]{3}$/.test(preview.metadata.currency)
          ? 'Corrige la moneda: utiliza un código de tres letras, por ejemplo MXN, USD o EUR.'
          : '';
  const periodLabel = preview
    ? `${preview.metadata.periodStart} a ${preview.metadata.periodEnd}`
    : selectedHistory
      ? `${selectedHistory.period_start.slice(0, 7)} a ${selectedHistory.period_end.slice(0, 7)}`
      : 'Sin importaciones';

  async function validateFile() {
    if (!file) return;
    setBusy(true); setError(''); setNotice(''); setPreview(null); setSavedId(null); setActiveHistoryId(null);
    try {
      const result = await parseMasterWorkbook(file);
      const workbookCompany = normalizeCompanyLabel(result.metadata.company);
      const activeCompany = normalizeCompanyLabel(companyName);
      const companyMismatch = Boolean(workbookCompany && activeCompany && workbookCompany !== activeCompany);
      if (companyMismatch) {
        const issue = {
          severity: 'warning' as const,
          code: 'COMPANY_NAME_MISMATCH',
          sheet: '00_Resumen',
          row: null,
          message: `El libro identifica a "${result.metadata.company}", mientras que el espacio activo es "${companyName}". Verifica que el archivo corresponda a esta empresa antes de confirmar.`,
        };
        result.issues.push(issue);
        result.analysis.warnings.push(issue);
      }
      setPreview(result);
      setNotice(companyMismatch
        ? `Libro leído: ${result.rows.length} filas normalizadas. Revisa la advertencia sobre el nombre de la empresa antes de confirmar.`
        : `Libro leído: ${result.rows.length} filas normalizadas en ${result.sheetNames.length} hojas.`);
    } catch (reason) {
      setError((reason as Error).message || 'No se pudo leer el libro de Excel.');
    } finally { setBusy(false); }
  }

  async function confirmImport() {
    if (!preview) return;
    if (storageBlockedReason) { setError(storageBlockedReason); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await saveMasterImport(companyId, {
        fileName: preview.fileName,
        fileSize: preview.fileSize,
        fileSha256: preview.fileSha256,
        sector: preview.metadata.sector || 'Sin especificar',
        currency: preview.metadata.currency,
        periodStart: preview.metadata.periodStart,
        periodEnd: preview.metadata.periodEnd,
        recordCount: preview.rows.length,
        summary: preview.analysis.totals as any,
        analysis: preview.analysis as any,
        rows: preview.rows as any,
        validationIssues: preview.issues as any,
      });
      setSavedId(String(saved.id));
      setNotice(saved.import_status === 'review_required'
        ? 'Importación guardada para revisión. SIDE no emitirá un diagnóstico concluyente mientras existan inconsistencias críticas.'
        : 'Presupuesto maestro guardado en Supabase. La importación quedó vinculada a la empresa activa.');
      await refreshHistory();
      setActiveHistoryId(String(saved.id));
    } catch (reason) {
      setError((reason as Error).message || 'No se pudo confirmar la importación.');
    } finally { setBusy(false); }
  }

  async function createDecisionCase() {
    if (!analysis || !savedId || (!preview && !selectedHistory)) return;
    const sourceMeta = preview?.metadata || {
      company: companyName,
      sector: selectedHistory?.company_sector || '',
      currency: selectedHistory?.currency || currency,
      periodStart: selectedHistory?.period_start.slice(0, 7) || '',
      periodEnd: selectedHistory?.period_end.slice(0, 7) || '',
      description: '',
    };
    const sourceFileName = preview?.fileName || selectedHistory?.source_file_name || 'importación registrada';
    if (analysis.classification === 'stable' || analysis.classification === 'insufficient') {
      setError('No se creará un problema: este análisis no detectó señales que justifiquen abrir un caso.'); return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const area = analysis.classification === 'financial' ? 'Finanzas' : analysis.classification === 'operational' ? 'Operaciones' : analysis.classification === 'mixed' ? 'Finanzas y operaciones' : 'Calidad de datos';
      const urgency = analysis.classification === 'data_quality' ? 'critical' : analysis.classification === 'mixed' ? 'high' : 'medium';
      const description = [
        `Origen: análisis de presupuesto maestro ${sourceFileName}.`,
        `Periodo: ${sourceMeta.periodStart} a ${sourceMeta.periodEnd}.`,
        `Clasificación preliminar: ${analysis.label}.`,
        `Ingresos reales: ${money(analysis.totals.revenueActual, sourceMeta.currency)}; ingresos presupuestados: ${money(analysis.totals.revenueBudget, sourceMeta.currency)}.`,
        `Costos y gastos reales: ${money(analysis.totals.expenseActual, sourceMeta.currency)}; presupuesto analizado: ${money(analysis.totals.expenseBudget, sourceMeta.currency)}.`,
        `Producción real: ${analysis.totals.productionActual}; producción presupuestada: ${analysis.totals.productionBudget}.`,
        `Evidencias: ${[...analysis.financialFlags, ...analysis.operationalFlags, ...analysis.criticalIssues.map(issue => issue.message)].join(' | ') || 'Sin desviaciones relevantes detectadas.'}`,
        `Método: ${analysis.method}`,
      ].join('\n');
      await prototypeRequest(`/api/v1/companies/${companyId}/problems`, {
        method: 'POST',
        body: JSON.stringify({ title: `Diagnóstico de presupuesto maestro: ${area}`, description, impact_area: area, urgency }),
      });
      setNotice('El caso fue enviado a Objetivos y problemas. Desde el Centro de decisiones podrás convertirlo en un plan de mejora.');
    } catch (reason) { setError((reason as Error).message || 'No se pudo enviar el diagnóstico al Centro de decisiones.'); }
    finally { setBusy(false); }
  }

  function exportPdf() {
    if (!analysis || (!preview && !selectedHistory)) return;
    const reportMeta = preview?.metadata || {
      company: companyName,
      sector: selectedHistory?.company_sector || '',
      currency: selectedHistory?.currency || currency,
      periodStart: selectedHistory?.period_start.slice(0, 7) || '',
      periodEnd: selectedHistory?.period_end.slice(0, 7) || '',
      description: '',
    };
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const navy: [number, number, number] = [8, 29, 57];
    const cyan: [number, number, number] = [13, 166, 192];
    let y = 18;
    doc.setFillColor(...navy); doc.rect(0, 0, 210, 34, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('SIDE | DIAGNÓSTICO INTEGRAL', 15, 17);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Presupuesto maestro y desempeño empresarial', 15, 25);
    y = 44; doc.setTextColor(...navy); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(reportMeta.company, 15, y); y += 7;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(`Sector: ${reportMeta.sector} | Moneda: ${reportMeta.currency} | Periodo: ${reportMeta.periodStart} a ${reportMeta.periodEnd}`, 15, y); y += 10;
    doc.setFillColor(236, 248, 250); doc.roundedRect(15, y, 180, 22, 3, 3, 'F');
    doc.setTextColor(...cyan); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(analysis.label, 20, y + 8);
    doc.setTextColor(35, 55, 75); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(analysis.method, 20, y + 15, { maxWidth: 168 }); y += 31;
    const metricLines = [
      `Ingresos reales: ${money(analysis.totals.revenueActual, reportMeta.currency)}`,
      `Ingresos presupuestados: ${money(analysis.totals.revenueBudget, reportMeta.currency)}`,
      `Costos y gastos reales: ${money(analysis.totals.expenseActual, reportMeta.currency)}`,
      `Costos y gastos presupuestados: ${money(analysis.totals.expenseBudget, reportMeta.currency)}`,
      `Producción real / presupuestada: ${analysis.totals.productionActual} / ${analysis.totals.productionBudget}`,
    ];
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...navy); doc.text('INDICADORES CONSOLIDADOS', 15, y); y += 6;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(35, 55, 75);
    metricLines.forEach(line => { doc.text(line, 17, y); y += 5; }); y += 3;
    doc.setFont('helvetica', 'bold'); doc.text('HALLAZGOS FINANCIEROS', 15, y); y += 6;
    doc.setFont('helvetica', 'normal');
    (analysis.financialFlags.length ? analysis.financialFlags : ['No se detectaron banderas financieras según las reglas aplicadas.']).forEach(line => { const wrapped = doc.splitTextToSize(`• ${line}`, 178); doc.text(wrapped, 17, y); y += wrapped.length * 4.5; }); y += 3;
    doc.setFont('helvetica', 'bold'); doc.text('HALLAZGOS OPERATIVOS', 15, y); y += 6;
    doc.setFont('helvetica', 'normal');
    (analysis.operationalFlags.length ? analysis.operationalFlags : ['No se detectaron banderas operativas según las reglas aplicadas.']).forEach(line => { const wrapped = doc.splitTextToSize(`• ${line}`, 178); doc.text(wrapped, 17, y); y += wrapped.length * 4.5; }); y += 3;
    if (analysis.criticalIssues.length || analysis.warnings.length) {
      if (y > 250) { doc.addPage(); y = 18; }
      doc.setFont('helvetica', 'bold'); doc.text('CALIDAD Y CONSISTENCIA DE DATOS', 15, y); y += 6; doc.setFont('helvetica', 'normal');
      [...analysis.criticalIssues, ...analysis.warnings].slice(0, 18).forEach(issue => { const wrapped = doc.splitTextToSize(`• ${issue.severity.toUpperCase()}: ${issue.message}`, 178); doc.text(wrapped, 17, y); y += wrapped.length * 4.5; if (y > 270) { doc.addPage(); y = 18; } });
    }
    if (y > 245) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold'); doc.text('RECOMENDACIONES', 15, y); y += 6; doc.setFont('helvetica', 'normal');
    analysis.recommendations.forEach(item => { const wrapped = doc.splitTextToSize(`• ${item}`, 178); doc.text(wrapped, 17, y); y += wrapped.length * 4.5; });
    doc.setFontSize(7); doc.setTextColor(105, 115, 125); doc.text('Informe generado a partir de información proporcionada por la empresa. No sustituye auditoría ni asesoría profesional. Los hallazgos son reglas descriptivas, no causalidad demostrada ni pronósticos validados.', 15, 285, { maxWidth: 180 });
    doc.save(`SIDE_Diagnostico_${companyId}_${reportMeta.periodStart}_${reportMeta.periodEnd}.pdf`);
  }

  const totals = analysis?.totals;
  const operatingMargin = totals && totals.revenueActual > 0 ? totals.operatingActual / totals.revenueActual : null;
  const productionAttainment = totals && totals.productionBudget > 0 ? totals.productionActual / totals.productionBudget : null;

  return <section className="master-business" aria-label="Diagnóstico integral empresarial">
    <div className="master-hero">
      <div>
        <div className="master-eyebrow"><span /> INTELIGENCIA EMPRESARIAL · PRESUPUESTO MAESTRO</div>
        <h2>Diagnóstico integral</h2>
        <p>Importa el presupuesto maestro, organiza la información financiera y operativa y observa cómo evoluciona la empresa durante el tiempo.</p>
      </div>
      <div className="master-company-chip"><Building2 size={17}/><span><small>EMPRESA ACTIVA</small><strong>{companyName}</strong></span></div>
    </div>

    <div className="master-import-grid">
      <article className="master-panel master-upload-panel">
        <div className="master-panel-head"><div><span className="master-panel-kicker">IMPORTACIÓN CONTROLADA</span><h3>Presupuesto maestro Excel</h3></div><FileSpreadsheet size={22}/></div>
        <p>Selecciona un libro .xlsx con las hojas de la plantilla SIDE. Primero se valida y muestra una vista previa; nada se guarda hasta confirmar. Si contiene fórmulas, calcula y guarda el libro en Excel antes de importarlo: SIDE utiliza los valores calculados guardados en el archivo.</p>
        <label className="master-file-drop">
          <Upload size={24}/>
          <strong>{file?.name || 'Seleccionar archivo Excel'}</strong>
          <span>{file ? `${(file.size / 1024).toFixed(1)} KB · listo para validar` : 'Formato .xlsx · máximo 10 MB · hasta 2,500 filas'}</span>
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { setFile(event.target.files?.[0] || null); setPreview(null); setSavedId(null); setError(''); setNotice(''); }} />
        </label>
        <div className="master-upload-actions">
          <button type="button" onClick={() => void validateFile()} disabled={!file || busy}><FileSpreadsheet size={15}/>{busy ? 'Procesando…' : 'Validar y previsualizar'}</button>
          <button type="button" className="secondary" onClick={() => void refreshHistory()} disabled={busy || loading}><RefreshCw size={15}/>Actualizar historial</button>
        </div>
        {preview && <div className="master-preview-meta"><span><BadgeCheck size={14}/> {preview.rows.length} filas normalizadas</span><span>{preview.metadata.currency} · {preview.metadata.periodStart} a {preview.metadata.periodEnd}</span></div>}
        <small className="master-privacy-note"><ShieldCheck size={13}/> Se guardan datos normalizados y trazabilidad en Supabase. El archivo original no se sube ni se sobrescribe.</small>
      </article>

      <article className="master-panel master-history-panel">
        <div className="master-panel-head"><div><span className="master-panel-kicker">TRAZABILIDAD</span><h3>Historial de importaciones</h3></div><Cloud size={22}/></div>
        {loading ? <div className="master-empty">Consultando importaciones…</div> : history.length ? <div className="master-history-list">
          {history.map(item => <button type="button" key={item.id} className={`master-history-item ${activeHistoryId === item.id && !preview ? 'selected' : ''}`} onClick={() => { setPreview(null); setFile(null); setSavedId(item.id); setActiveHistoryId(item.id); }}>
            <span className="master-history-icon"><FileSpreadsheet size={17}/></span>
            <span className="master-history-copy"><strong>{item.source_file_name}</strong><small>{item.period_start.slice(0, 7)} – {item.period_end.slice(0, 7)} · {item.record_count} filas</small></span>
            <span className={`master-import-status ${item.import_status}`}>{item.import_status === 'confirmed' ? 'Confirmado' : item.import_status === 'review_required' ? 'Revisión' : 'Archivado'}</span>
          </button>)}
        </div> : <div className="master-empty"><Cloud size={25}/><strong>Sin importaciones todavía</strong><span>Los libros confirmados aparecerán aquí y podrán consultarse desde otras sesiones autorizadas.</span></div>}
      </article>
    </div>

    {error && <div className="master-message master-message-error" role="alert"><AlertOctagon size={16}/>{error}</div>}
    {notice && <div className="master-message master-message-success" role="status"><CheckCircle2 size={16}/>{notice}</div>}

    {preview && <article className="master-panel master-preview-panel">
      <div className="master-panel-head"><div><span className="master-panel-kicker">VISTA PREVIA · SIN GUARDAR</span><h3>{preview.metadata.company || preview.fileName}</h3></div><span className={`master-classification master-classification-${analysis?.classification}`}>{analysis?.label}</span></div>
      <div className="master-preview-details"><span>Sector: <b>{preview.metadata.sector || 'No especificado'}</b></span><span>Moneda: <b>{preview.metadata.currency}</b></span><span>Periodo: <b>{periodLabel}</b></span><span>Hojas: <b>{preview.sheetNames.length}</b></span></div>
      <div className="master-validation-grid">
        <div><strong>{preview.issues.filter(issue => issue.severity === 'critical').length}</strong><span>Inconsistencias críticas</span></div>
        <div><strong>{preview.issues.filter(issue => issue.severity === 'warning').length}</strong><span>Advertencias</span></div>
        <div><strong>{preview.rows.length}</strong><span>Filas normalizadas</span></div>
      </div>
      {preview.issues.length > 0 && <div className="master-issue-list">{preview.issues.slice(0, 16).map((issue, index) => <div className={`master-issue master-issue-${issue.severity}`} key={`${issue.code}-${issue.sheet}-${issue.row}-${index}`}><CircleAlert size={14}/><span><b>{issue.sheet}{issue.row ? ` · fila ${issue.row}` : ''}</b>{issue.message}</span></div>)}{preview.issues.length > 16 && <small>Se muestran 16 de {preview.issues.length} observaciones.</small>}</div>}
      <div className="master-import-actions">
        <button type="button" onClick={() => void confirmImport()} disabled={busy || Boolean(savedId) || Boolean(storageBlockedReason)}><Cloud size={15}/>{busy ? 'Guardando…' : hasBlockingIssues ? 'Guardar para revisión' : 'Confirmar importación'}</button>
        {savedId && <span className="master-saved"><CheckCircle2 size={14}/> Importación guardada</span>}
        <small>{storageBlockedReason || (hasBlockingIssues ? 'Se conservará el archivo normalizado como revisión pendiente; no se emitirá un diagnóstico concluyente.' : 'Al confirmar, la información se guarda en el historial de la empresa.')}</small>
      </div>
    </article>}

    {analysis && <>
      <section className="master-kpis">
        <Kpi icon={Wallet} label="Ingresos reales" value={money(analysis.totals.revenueActual, preview?.metadata.currency || selectedHistory?.currency || currency)} detail={`Presupuesto: ${money(analysis.totals.revenueBudget, preview?.metadata.currency || selectedHistory?.currency || currency)}`} tone="cyan" />
        <Kpi icon={Activity} label="Costos y gastos reales" value={money(analysis.totals.expenseActual, preview?.metadata.currency || selectedHistory?.currency || currency)} detail={`Presupuesto: ${money(analysis.totals.expenseBudget, preview?.metadata.currency || selectedHistory?.currency || currency)}`} tone="amber" />
        <Kpi icon={BarChart3} label="Resultado operativo" value={money(analysis.totals.operatingActual, preview?.metadata.currency || selectedHistory?.currency || currency)} detail={`Margen: ${pct(operatingMargin)}`} tone={analysis.totals.operatingActual < 0 ? 'red' : 'blue'} />
        <Kpi icon={Gauge} label="Cumplimiento de producción" value={pct(productionAttainment)} detail={`${analysis.totals.productionActual.toLocaleString('es-MX')} de ${analysis.totals.productionBudget.toLocaleString('es-MX')} unidades`} tone={productionAttainment !== null && productionAttainment < 0.9 ? 'red' : 'cyan'} />
      </section>

      <section className="master-chart-grid">
        <article className="master-panel"><div className="master-panel-head"><div><span className="master-panel-kicker">EVOLUCIÓN TEMPORAL</span><h3>Finanzas: ingresos y costos</h3></div><BarChart3 size={20}/></div><TrendChart analysis={analysis} currency={preview?.metadata.currency || selectedHistory?.currency || currency} mode="finance"/></article>
        <article className="master-panel"><div className="master-panel-head"><div><span className="master-panel-kicker">DESEMPEÑO OPERATIVO</span><h3>Producción: plan frente a real</h3></div><Gauge size={20}/></div><TrendChart analysis={analysis} currency={preview?.metadata.currency || selectedHistory?.currency || currency} mode="operations"/></article>
      </section>

      <section className="master-results-grid">
        <article className="master-panel">
          <div className="master-panel-head"><div><span className="master-panel-kicker">DIAGNÓSTICO BASADO EN REGLAS</span><h3>{analysisTitle(analysis.classification)}</h3></div><ShieldCheck size={21}/></div>
          {analysis.classification === 'data_quality' && <div className="master-diagnosis-note danger">Hay datos que se contradicen o incumplen validaciones. Corrígelos antes de concluir qué área causa el problema.</div>}
          {analysis.classification === 'insufficient' && <div className="master-diagnosis-note">No hay suficientes observaciones para clasificar la situación de la empresa.</div>}
          <div className="master-findings">
            <div><strong>Señales financieras</strong>{analysis.financialFlags.length ? analysis.financialFlags.map((flag, i) => <p key={i}><i className="master-dot amber"/>{flag}</p>) : <p className="master-muted">No se activaron reglas financieras.</p>}</div>
            <div><strong>Señales operativas</strong>{analysis.operationalFlags.length ? analysis.operationalFlags.map((flag, i) => <p key={i}><i className="master-dot cyan"/>{flag}</p>) : <p className="master-muted">No se activaron reglas operativas.</p>}</div>
          </div>
          <small className="master-method-note">{analysis.method}</small>
        </article>
        <article className="master-panel">
          <div className="master-panel-head"><div><span className="master-panel-kicker">RUTA DE ACTUACIÓN</span><h3>Recomendaciones iniciales</h3></div><ArrowUpRight size={20}/></div>
          <ol className="master-recommendations">{analysis.recommendations.map((item, index) => <li key={index}><span>{index + 1}</span>{item}</li>)}</ol>
          <div className="master-next-actions">
            <button type="button" onClick={exportPdf} disabled={!analysis || (!preview && !selectedHistory)}><FileDown size={15}/> Exportar informe PDF</button>
            <button type="button" className="secondary" onClick={() => void createDecisionCase()} disabled={(!preview && !selectedHistory) || !savedId || busy || analysis.classification === 'stable' || analysis.classification === 'insufficient'}><ArrowUpRight size={15}/> Enviar al Centro de decisiones</button>
          </div>
          {!savedId && <small className="master-method-note">Confirma la importación para crear un caso de seguimiento.</small>}
        </article>
      </section>

      <article className="master-panel master-monthly-panel">
        <div className="master-panel-head"><div><span className="master-panel-kicker">SEGUIMIENTO EN EL TIEMPO</span><h3>Resumen mensual</h3></div><Activity size={20}/></div>
        <div className="master-table-wrap"><table className="master-monthly-table"><thead><tr><th>Periodo</th><th>Ingresos reales</th><th>Costos y gastos</th><th>Resultado</th><th>Producción</th><th>Capacidad</th><th>Paros</th><th>Efectivo final</th></tr></thead><tbody>
          {analysis.months.map(month => <tr key={month.period}><td><strong>{monthLabel(month.period)}</strong></td><td>{money(month.revenueActual, preview?.metadata.currency || selectedHistory?.currency || currency)}</td><td>{money(month.expenseActual, preview?.metadata.currency || selectedHistory?.currency || currency)}</td><td className={month.operatingActual < 0 ? 'negative' : 'positive'}>{money(month.operatingActual, preview?.metadata.currency || selectedHistory?.currency || currency)}</td><td>{month.productionActual.toLocaleString('es-MX')}</td><td>{month.productionCapacity.toLocaleString('es-MX')}</td><td>{month.downtimeHours.toLocaleString('es-MX')} h</td><td>{month.cashEnd === null ? '—' : money(month.cashEnd, preview?.metadata.currency || selectedHistory?.currency || currency)}</td></tr>)}
        </tbody></table></div>
      </article>
    </>}

    {!analysis && <article className="master-panel master-empty-state"><FileSpreadsheet size={38}/><h3>Importa el presupuesto maestro para comenzar</h3><p>El panel mostrará el estado financiero y operativo, las variaciones por periodo y las señales que requieren revisión. No se mostrarán cifras de ejemplo como si fueran datos reales.</p></article>}
    <p className="master-footer-note">El archivo original se conserva en tu equipo. SIDE guarda una representación normalizada, su huella SHA-256, el diagnóstico, las observaciones y el historial de importación en la nube. El análisis es descriptivo y no sustituye auditoría, contabilidad ni asesoría profesional.</p>
  </section>;
}
