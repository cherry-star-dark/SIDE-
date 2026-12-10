import React, { useMemo, useState } from 'react';
import { Activity, ArrowRight, BadgeCheck, Building2, CheckCircle2, Download, FileSpreadsheet, ShieldCheck, UploadCloud, Workflow } from 'lucide-react';
import { bootstrapCompanyFromMasterImport, type MasterImportSubmission } from '../lib/prototype-api';
import { parseMasterWorkbook, type MasterAnalysis, type MasterIssue, type MasterWorkbookPreview } from '../lib/master-workbook';
import './company-onboarding.css';

type Company = { id: number; cloud_id?: string; name: string; industry?: string | null; country?: string | null; currency: string };
type Props = { onComplete: (company: Company) => void };

function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(String(value).replace(/[,$\s]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function lastDay(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${period}-${String(day).padStart(2, '0')}`;
}

function issueIsMetadataFixable(issue: MasterIssue, values: { name: string; industry: string; currency: string; periodStart: string; periodEnd: string }): boolean {
  if (issue.code === 'MISSING_COMPANY') return values.name.length >= 2;
  if (issue.code === 'MISSING_SECTOR') return values.industry.length >= 1;
  if (issue.code === 'INVALID_CURRENCY') return /^[A-Z]{3}$/.test(values.currency);
  if (issue.code === 'INVALID_RANGE') return /^\d{4}-(0[1-9]|1[0-2])$/.test(values.periodStart) && /^\d{4}-(0[1-9]|1[0-2])$/.test(values.periodEnd) && values.periodEnd >= values.periodStart;
  return false;
}

function effectivePreview(
  preview: MasterWorkbookPreview,
  values: { name: string; industry: string; currency: string; periodStart: string; periodEnd: string },
): MasterWorkbookPreview {
  const issues = preview.issues.filter(issue => !issueIsMetadataFixable(issue, values));
  const criticalIssues = issues.filter(issue => issue.severity === 'critical');
  const warnings = issues.filter(issue => issue.severity !== 'critical');
  const hasMonths = preview.analysis.months.length > 0;
  const classification: MasterAnalysis['classification'] = criticalIssues.length
    ? 'data_quality'
    : !preview.rows.length || !hasMonths
      ? 'insufficient'
      : preview.analysis.financialFlags.length && preview.analysis.operationalFlags.length
        ? 'mixed'
        : preview.analysis.financialFlags.length
          ? 'financial'
          : preview.analysis.operationalFlags.length
            ? 'operational'
            : 'stable';
  const labels: Record<MasterAnalysis['classification'], string> = {
    stable: 'Sin desviaciones críticas detectadas',
    financial: 'Señales de presión financiera',
    operational: 'Señales de ineficiencia operativa',
    mixed: 'Señales combinadas: finanzas y operaciones',
    data_quality: 'Inconsistencias que requieren validación',
    insufficient: 'Información insuficiente para clasificar',
  };
  const recommendations: Record<MasterAnalysis['classification'], string[]> = {
    stable: ['Mantener el seguimiento mensual y comparar resultados reales contra presupuesto.', 'Documentar cambios relevantes en costos, capacidad y demanda.'],
    financial: ['Revisar cobranza, calendario de pagos y compromisos de corto plazo.', 'Identificar categorías que explican las desviaciones de gasto.', 'Preparar una proyección de caja basada en cobros y pagos documentados.'],
    operational: ['Analizar causas de paro y capacidad efectiva por periodo.', 'Revisar consumo de materiales y tasa de defectos por producto.', 'Contrastar horas reales, estándar de producción y entregas.'],
    mixed: ['Priorizar la liquidez y proteger las operaciones esenciales.', 'Separar costos incrementales de ineficiencias operativas.', 'Evaluar alternativas antes de reducir recursos críticos.'],
    data_quality: ['Corregir y confirmar los registros marcados antes de emitir un diagnóstico empresarial.', 'Conservar el archivo original y documentar los ajustes realizados.'],
    insufficient: ['Completar los periodos y áreas necesarios antes de emitir una clasificación.'],
  };
  return {
    ...preview,
    metadata: {
      ...preview.metadata,
      company: values.name,
      sector: values.industry,
      currency: values.currency,
      periodStart: values.periodStart,
      periodEnd: values.periodEnd,
    },
    issues,
    analysis: { ...preview.analysis, classification, label: labels[classification], criticalIssues, warnings, recommendations: recommendations[classification] },
  };
}

function buildWorkspacePayload(preview: MasterWorkbookPreview): Record<string, any> {
  const { analysis, metadata } = preview;
  const timestamp = new Date().toISOString();
  const source = `Presupuesto maestro · ${preview.fileName}`.slice(0, 160);
  const months = analysis.months;
  const lastPeriod = months[months.length - 1]?.period;
  const latest = months[months.length - 1];
  const hasRevenueRows = preview.rows.some(row => row.sheet === '01_Ventas');
  const hasExpenseRows = preview.rows.some(row => ['03_Materia_Prima', '04_Mano_Obra', '05_Costos_Indirectos', '07_Gastos_Operativos', '08_Financiamiento'].includes(row.sheet));
  const laborRows = preview.rows.filter(row => row.sheet === '04_Mano_Obra' && (!lastPeriod || row.period === lastPeriod));
  const employeeValues = laborRows.map(row => numeric(row.values.personal_real)).filter((value): value is number => value !== null);
  const employeeCount = employeeValues.length ? employeeValues.reduce((sum, value) => sum + value, 0) : null;

  const metricDefinitions: Array<{ key: keyof typeof analysis.totals | 'defectRate'; label: string; unit: string }> = [
    { key: 'revenueBudget', label: 'Ingresos presupuestados', unit: metadata.currency },
    { key: 'revenueActual', label: 'Ingresos reales', unit: metadata.currency },
    { key: 'expenseBudget', label: 'Costos y gastos presupuestados', unit: metadata.currency },
    { key: 'expenseActual', label: 'Costos y gastos reales', unit: metadata.currency },
    { key: 'operatingBudget', label: 'Resultado operativo presupuestado', unit: metadata.currency },
    { key: 'operatingActual', label: 'Resultado operativo real', unit: metadata.currency },
    { key: 'productionBudget', label: 'Producción presupuestada', unit: 'unidades' },
    { key: 'productionActual', label: 'Producción real', unit: 'unidades' },
    { key: 'productionCapacity', label: 'Capacidad de producción', unit: 'unidades' },
    { key: 'downtimeHours', label: 'Horas de paro', unit: 'horas' },
    { key: 'plannedHours', label: 'Horas disponibles o planificadas', unit: 'horas' },
    { key: 'defects', label: 'Unidades defectuosas', unit: 'unidades' },
    { key: 'defectRate', label: 'Tasa de defectos', unit: '%' },
    { key: 'cashEnd', label: 'Saldo final de efectivo', unit: metadata.currency },
    { key: 'debtEnd', label: 'Saldo final de deuda', unit: metadata.currency },
  ];
  let metricId = 1;
  const metrics = months.flatMap(month => metricDefinitions.flatMap(definition => {
    const raw = month[definition.key as keyof typeof month];
    if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) return [];
    const value = definition.key === 'defectRate' ? Number(raw) * 100 : Number(raw);
    return [{
      id: metricId++, period_start: `${month.period}-01`, metric_key: definition.label,
      value: value.toFixed(4), unit: definition.unit, source, source_type: 'user_import',
      verification_status: 'unverified', notes: `Importación inicial SIDE 2.0. Huella SHA-256: ${preview.fileSha256}. Verificar contra documentos de origen.`,
      created_at: timestamp,
    }];
  }));

  const grouped = new Map<string, { period: string; category: string; budget: number; actual: number; notes: string }>();
  for (const row of preview.rows) {
    if (row.sheet !== '10_Presupuesto_Maestro' || String(row.values.naturaleza ?? '').trim().toLowerCase() !== 'gasto' || !row.period) continue;
    const category = normalizeText(row.concept || row.values.concepto || row.values.area || 'Gastos generales').slice(0, 80);
    const key = `${row.period}\u0000${category.toLowerCase()}`;
    const item = grouped.get(key) || { period: row.period, category, budget: 0, actual: 0, notes: `Importado desde ${preview.fileName}; agregado mensual, no representa comprobantes individuales.` };
    item.budget += numeric(row.values.presupuesto) ?? 0;
    item.actual += numeric(row.values.real) ?? 0;
    grouped.set(key, item);
  }
  let budgetId = 1;
  let expenseId = 1;
  const budgets: Record<string, any>[] = [];
  const budgetExpenses: Record<string, any>[] = [];
  for (const item of grouped.values()) {
    if (item.budget > 0) budgets.push({ id: budgetId++, category: item.category, period: item.period, amount: item.budget.toFixed(2), notes: item.notes, created_at: timestamp, updated_at: timestamp });
    if (item.actual > 0) budgetExpenses.push({
      id: expenseId++, category: item.category, period: item.period, expense_date: lastDay(item.period),
      amount: item.actual.toFixed(2), description: `Importe real mensual agregado desde ${preview.fileName}; no es un comprobante individual.`, created_at: timestamp,
    });
  }

  const latestCapacity = latest?.productionCapacity;
  const profile = {
    employee_count: employeeCount,
    monthly_revenue: hasRevenueRows && latest ? String(latest.revenueActual.toFixed(2)) : null,
    monthly_expenses: hasExpenseRows && latest ? String(latest.expenseActual.toFixed(2)) : null,
    available_budget: null,
    operating_capacity_notes: latestCapacity !== null && latestCapacity !== undefined
      ? `Capacidad declarada del último periodo (${lastPeriod}): ${latestCapacity} unidades. Horas planificadas: ${latest?.plannedHours ?? 'sin dato'}; horas de paro: ${latest?.downtimeHours ?? 'sin dato'}. Fuente: ${preview.fileName}.`
      : `Información operativa importada desde ${preview.fileName}. Revisa el detalle de las hojas normalizadas antes de utilizarla como dato definitivo.`,
    constraints_notes: metadata.description || `Datos iniciales importados desde ${preview.fileName}. Los registros permanecen sin verificar hasta su revisión documental.`,
  };

  const problems = analysis.classification === 'stable' || analysis.classification === 'insufficient' ? [] : [{
    id: 1,
    title: `Diagnóstico inicial: ${analysis.label}`.slice(0, 180),
    description: [
      `Origen: ${preview.fileName}.`,
      `Periodo: ${metadata.periodStart} a ${metadata.periodEnd}.`,
      `Clasificación preliminar: ${analysis.label}.`,
      `Hallazgos financieros: ${analysis.financialFlags.join(' | ') || 'Sin señales financieras por reglas.'}`,
      `Hallazgos operativos: ${analysis.operationalFlags.join(' | ') || 'Sin señales operativas por reglas.'}`,
      `Validaciones críticas: ${analysis.criticalIssues.map(issue => issue.message).join(' | ') || 'Ninguna.'}`,
      `Recomendaciones para revisión: ${analysis.recommendations.join(' | ')}`,
      'Este caso es un hallazgo descriptivo inicial; requiere revisión humana y evidencia documental.',
    ].join('\n'),
    impact_area: analysis.classification === 'financial' ? 'Finanzas' : analysis.classification === 'operational' ? 'Operaciones' : analysis.classification === 'mixed' ? 'Finanzas y operaciones' : 'Calidad de datos',
    urgency: analysis.classification === 'data_quality' ? 'critical' : analysis.classification === 'mixed' ? 'high' : 'medium',
    status: 'open', created_at: timestamp, updated_at: timestamp,
  }];

  return {
    schema_version: 1,
    profile,
    objectives: [], problems, metrics, decisions: [], alternatives: [], simulations: [], pilots: [], improvement_plans: [],
    budgets, budgetExpenses, audit: [{
      id: 1, actor_email: '', company_id: null, action: 'company.bootstrap_from_master_excel',
      entity_type: 'master_budget_import', entity_id: preview.fileSha256,
      details: { file_name: preview.fileName, records: preview.rows.length, period_start: metadata.periodStart, period_end: metadata.periodEnd, classification: analysis.classification },
      created_at: timestamp,
    }],
  };
}

export default function CompanyOnboarding({ onComplete }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MasterWorkbookPreview | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [countryCode, setCountryCode] = useState('MX');
  const [currency, setCurrency] = useState('MXN');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());

  const currentPreview = useMemo(() => preview ? effectivePreview(preview, { name: companyName.trim(), industry: industry.trim(), currency: currency.trim().toUpperCase(), periodStart, periodEnd }) : null, [preview, companyName, industry, currency, periodStart, periodEnd]);
  const metadataReady = companyName.trim().length >= 2 && industry.trim().length > 0 && /^[A-Z]{2}$/.test(countryCode.trim().toUpperCase()) && /^[A-Z]{3}$/.test(currency.trim().toUpperCase()) && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodStart) && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodEnd) && periodEnd >= periodStart;

  async function reviewFile() {
    if (!file) { setError('Selecciona primero el archivo Excel de tu empresa.'); return; }
    setBusy(true); setError(''); setNotice('Leyendo las hojas, validando los periodos y preparando el diagnóstico…'); setPreview(null);
    try {
      const result = await parseMasterWorkbook(file);
      const periods = result.rows.map(row => row.period).filter((period): period is string => Boolean(period)).sort();
      setCompanyName(result.metadata.company || '');
      setIndustry(result.metadata.sector || '');
      setCurrency(/^[A-Z]{3}$/.test(result.metadata.currency) ? result.metadata.currency : 'MXN');
      setPeriodStart(result.metadata.periodStart || periods[0] || '');
      setPeriodEnd(result.metadata.periodEnd || periods[periods.length - 1] || '');
      setPreview(result);
      setNotice(`Archivo leído: ${result.rows.length.toLocaleString('es-MX')} filas en ${result.sheetNames.length} hojas. Revisa los datos detectados antes de crear la empresa.`);
    } catch (reason) {
      setError((reason as Error).message || 'No se pudo leer el libro Excel.');
      setNotice('');
    } finally { setBusy(false); }
  }

  async function createWorkspace() {
    if (!currentPreview || !file) return;
    if (!metadataReady) { setError('Completa nombre, sector, país, moneda y un intervalo de periodos válido.'); return; }
    setBusy(true); setError(''); setNotice('Creando la empresa, asignando el rol de propietario y guardando el libro en Supabase…');
    try {
      const finalPreview = currentPreview;
      const submission: MasterImportSubmission = {
        fileName: finalPreview.fileName,
        fileSize: finalPreview.fileSize,
        fileSha256: finalPreview.fileSha256,
        sector: industry.trim(),
        currency: currency.trim().toUpperCase(),
        periodStart,
        periodEnd,
        recordCount: finalPreview.rows.length,
        summary: finalPreview.analysis.totals as any,
        analysis: finalPreview.analysis as any,
        rows: finalPreview.rows as any,
        validationIssues: finalPreview.issues as any,
      };
      const company = await bootstrapCompanyFromMasterImport({
        requestKey,
        name: companyName.trim(),
        industry: industry.trim(),
        countryCode: countryCode.trim().toUpperCase(),
        currency: currency.trim().toUpperCase(),
        workspacePayload: buildWorkspacePayload(finalPreview),
        submission,
      });
      setNotice('Empresa creada y configurada. El presupuesto maestro quedó guardado con su diagnóstico inicial.');
      onComplete(company as Company);
    } catch (reason) {
      setError((reason as Error).message || 'No se pudo completar el inicio empresarial.');
      setNotice('');
    } finally { setBusy(false); }
  }

  return <section className="company-onboarding" aria-labelledby="onboarding-title">
    <div className="onboarding-hero">
      <div className="onboarding-eyebrow"><Workflow size={15}/> INICIO EMPRESARIAL 2.0</div>
      <h1 id="onboarding-title">Tu empresa empieza aquí.</h1>
      <p>Sube un solo presupuesto maestro. SIDE identificará los datos, preparará el diagnóstico y creará automáticamente el espacio de trabajo de tu empresa.</p>
      <div className="onboarding-flow">
        <span><i>1</i> Subir Excel</span><ArrowRight size={15}/><span><i>2</i> Revisar datos</span><ArrowRight size={15}/><span><i>3</i> Crear espacio</span>
      </div>
    </div>

    <div className="onboarding-grid">
      <article className="card onboarding-upload-card">
        <div className="section-title"><FileSpreadsheet/><h2>Presupuesto maestro</h2></div>
        <p className="muted">Selecciona el archivo .xlsx de tu empresa. Se aceptan hasta 10 MB, 14 hojas y 2,500 filas normalizadas.</p>
        <a className="onboarding-template-link" href="./plantilla-presupuesto-maestro-2-0.xlsx" download>
          <Download size={15}/> Descargar plantilla maestra para completar
        </a>
        <label className="onboarding-drop">
          <UploadCloud size={30}/>
          <strong>{file?.name || 'Seleccionar archivo Excel'}</strong>
          <span>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : 'Arrastra el archivo aquí o búscalo en tu equipo'}</span>
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { const nextFile = event.target.files?.[0] || null; const sameFile = Boolean(file && nextFile && file.name === nextFile.name && file.size === nextFile.size && file.lastModified === nextFile.lastModified); setFile(nextFile); if (!sameFile) setRequestKey(crypto.randomUUID()); setPreview(null); setError(''); setNotice(''); }}/>
        </label>
        <button type="button" onClick={() => void reviewFile()} disabled={!file || busy}><FileSpreadsheet size={16}/>{busy && !preview ? 'Revisando…' : 'Leer y revisar Excel'}</button>
        <div className="onboarding-assurance"><ShieldCheck size={17}/><span>El archivo original permanece en tu equipo. SIDE guarda en Supabase los datos normalizados y su huella de integridad.</span></div>
      </article>

      <article className="card onboarding-review-card">
        <div className="section-title"><Building2/><h2>Datos detectados de la empresa</h2></div>
        {!preview ? <div className="onboarding-empty"><Activity size={27}/><strong>Esperando el archivo</strong><span>Al leer el Excel aparecerán aquí los datos que SIDE haya identificado.</span></div> : <>
          <div className="onboarding-fields">
            <label>Nombre de la empresa<input value={companyName} maxLength={180} onChange={event => setCompanyName(event.target.value)} placeholder="Nombre registrado en el libro"/></label>
            <label>Sector o industria<input value={industry} maxLength={100} onChange={event => setIndustry(event.target.value)} placeholder="Sector de actividad"/></label>
            <div className="onboarding-field-row">
              <label>País (ISO)<input value={countryCode} maxLength={2} onChange={event => setCountryCode(event.target.value.toUpperCase())} placeholder="MX"/></label>
              <label>Moneda<select value={currency} onChange={event => setCurrency(event.target.value)}><option value="MXN">MXN · Peso mexicano</option><option value="USD">USD · Dólar estadounidense</option><option value="EUR">EUR · Euro</option><option value="CAD">CAD · Dólar canadiense</option><option value="GBP">GBP · Libra esterlina</option><option value="COP">COP · Peso colombiano</option><option value="PEN">PEN · Sol peruano</option><option value="CLP">CLP · Peso chileno</option><option value="ARS">ARS · Peso argentino</option></select></label>
            </div>
            <div className="onboarding-field-row">
              <label>Periodo inicial<input type="month" value={periodStart} onChange={event => setPeriodStart(event.target.value)}/></label>
              <label>Periodo final<input type="month" value={periodEnd} onChange={event => setPeriodEnd(event.target.value)}/></label>
            </div>
          </div>
          <div className="onboarding-detected-stats">
            <div><span>Hojas leídas</span><strong>{preview.sheetNames.length}</strong></div>
            <div><span>Filas normalizadas</span><strong>{preview.rows.length.toLocaleString('es-MX')}</strong></div>
            <div><span>Periodo detectado</span><strong>{preview.metadata.periodStart || '—'} · {preview.metadata.periodEnd || '—'}</strong></div>
          </div>
          <div className={`onboarding-classification onboarding-${currentPreview?.analysis.classification || 'insufficient'}`}>
            <div><small>DIAGNÓSTICO PRELIMINAR</small><strong>{currentPreview?.analysis.label}</strong></div>
            <span>{currentPreview?.analysis.criticalIssues.length ? `${currentPreview.analysis.criticalIssues.length} observaciones críticas` : 'Sin errores críticos de validación'}</span>
          </div>
          {currentPreview && currentPreview.issues.length > 0 && <div className="onboarding-issues">
            {currentPreview.issues.slice(0, 6).map((issue, index) => <p key={`${issue.code}-${index}`} className={`onboarding-issue onboarding-issue-${issue.severity}`}><b>{issue.severity === 'critical' ? 'Revisar' : 'Aviso'}:</b> {issue.message}</p>)}
            {currentPreview.issues.length > 6 && <p className="muted">Hay {currentPreview.issues.length - 6} observaciones adicionales; todas quedarán en el historial de validación.</p>}
          </div>}
          <div className="onboarding-ready-note"><CheckCircle2 size={17}/><span>La importación inicial conservará las hojas y filas normalizadas. Las métricas se marcarán como no verificadas hasta revisar sus documentos de origen.</span></div>
          <button className="onboarding-create-button" type="button" onClick={() => void createWorkspace()} disabled={busy || !metadataReady || !currentPreview || !file}><Building2 size={16}/>{busy ? 'Configurando empresa…' : 'Crear empresa y cargar información'}<ArrowRight size={16}/></button>
        </>}
      </article>
    </div>
    {notice && <div className="onboarding-message onboarding-success" role="status"><BadgeCheck size={17}/>{notice}</div>}
    {error && <div className="onboarding-message onboarding-error" role="alert">{error}</div>}
    <div className="onboarding-footnote">La creación del espacio y el registro de la primera importación se confirman en una sola operación de base de datos. Si falla, no queda una empresa vacía creada parcialmente.</div>
  </section>;
}
