import { jsPDF } from 'jspdf';
import type { CriticalForecast } from '../analytics/critical-forecast';

type MetricRow = {
  period_start?: string;
  value?: string | number;
  unit?: string;
  source?: string;
  verification_status?: string;
};
type ReportProblem = {
  id: number;
  title?: string;
  description?: string;
  impact_area?: string | null;
  urgency?: string | null;
  status?: string | null;
};
type ReportObjective = {
  id: number;
  title?: string;
  description?: string | null;
  priority?: string | null;
  status?: string | null;
};
type ReportProfile = {
  employee_count?: number | string | null;
  monthly_revenue?: number | string | null;
  monthly_expenses?: number | string | null;
  available_budget?: number | string | null;
  operating_capacity_notes?: string | null;
  constraints_notes?: string | null;
};

export type SideReportData = {
  companyName: string;
  industry?: string | null;
  country?: string | null;
  currency?: string;
  profile: ReportProfile;
  objectives: ReportObjective[];
  problems: ReportProblem[];
  metrics: Record<string, MetricRow[]>;
  readiness?: { readiness_percent?: number; checks?: Array<{ key: string; ready: boolean; reason: string }> } | null;
  forecasts: CriticalForecast[];
};

const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const LEFT = 16;
const RIGHT = 194;
const CONTENT_WIDTH = RIGHT - LEFT;
const NAVY: [number, number, number] = [8, 29, 57];
const BLUE: [number, number, number] = [13, 111, 151];
const CYAN: [number, number, number] = [18, 184, 206];
const GOLD: [number, number, number] = [233, 167, 46];
const TEXT: [number, number, number] = [31, 55, 78];
const MUTED: [number, number, number] = [105, 125, 144];
const PALE: [number, number, number] = [241, 247, 251];

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function money(value: unknown, currency: string): string {
  const parsed = numberOrNull(value);
  if (parsed === null) return 'No disponible';
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(parsed); }
  catch { return `${parsed.toLocaleString('es-MX')} ${currency}`; }
}

function safeFilePart(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
}

function loadLogo(): Promise<string | null> {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) return resolve(null);
        context.drawImage(image, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch { resolve(null); }
    };
    image.onerror = () => resolve(null);
    image.src = `${import.meta.env.BASE_URL}assets/side-logo.png`;
  });
}

function levelLabel(level: CriticalForecast['level']): string {
  return ({ critical: 'CRITICO', high: 'ALTO', medium: 'MODERADO', info: 'INFORMATIVO' } as const)[level];
}

function levelColor(level: CriticalForecast['level']): readonly [number, number, number] {
  return ({ critical: [166, 54, 54], high: [190, 103, 43], medium: [183, 135, 40], info: [13, 111, 151] } as const)[level];
}

export async function generateSidePdfReport(data: SideReportData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const logo = await loadLogo();
  const currency = data.currency || 'MXN';
  const issueDate = new Date();
  const datePart = issueDate.toISOString().slice(0, 10).replace(/-/g, '');
  const folio = `SIDE-${datePart}-${String(issueDate.getTime()).slice(-6)}`;
  let y = 34;
  let pageNumber = 1;

  const drawHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, PAGE_WIDTH, 25, 'F');
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(LEFT, 3.5, 22, 18, 2, 2, 'F');
    if (logo) doc.addImage(logo, 'PNG', LEFT + 1, 4.5, 20, 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text('SISTEMA INTELIGENTE DE DECISIONES EMPRESARIALES', 43, 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(185, 211, 229);
    doc.text('SIDE  |  INFORME INSTITUCIONAL', 43, 16);
  };

  const ensureSpace = (height: number) => {
    if (y + height <= 278) return;
    doc.addPage();
    pageNumber += 1;
    drawHeader();
    y = 34;
  };

  const addText = (text: string, options: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gap?: number } = {}) => {
    const size = options.size ?? 9;
    const indent = options.indent ?? 0;
    const gap = options.gap ?? 1.5;
    doc.setFont('helvetica', options.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...(options.color || TEXT));
    const lines = doc.splitTextToSize(String(text || '—'), CONTENT_WIDTH - indent) as string[];
    const lineHeight = size * 0.42 + 1.7;
    lines.forEach(line => {
      ensureSpace(lineHeight + gap);
      doc.text(line, LEFT + indent, y);
      y += lineHeight;
    });
    y += gap;
  };

  const addSection = (title: string, subtitle?: string) => {
    ensureSpace(subtitle ? 17 : 12);
    doc.setFillColor(232, 243, 248);
    doc.roundedRect(LEFT, y - 4.5, CONTENT_WIDTH, 9, 1.6, 1.6, 'F');
    doc.setFillColor(...CYAN);
    doc.rect(LEFT, y - 4.5, 1.5, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...NAVY);
    doc.text(title, LEFT + 5, y + 1.2);
    y += 9;
    if (subtitle) addText(subtitle, { size: 8, color: MUTED, gap: 1 });
  };

  const addCard = (title: string, body: string, level?: CriticalForecast['level']) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const titleLines = doc.splitTextToSize(title, CONTENT_WIDTH - 14) as string[];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrappedBody = doc.splitTextToSize(body, CONTENT_WIDTH - 14) as string[];
    const bodyLines = wrappedBody.length > 12 ? [...wrappedBody.slice(0, 11), 'Contenido adicional omitido por extensión. Consulte SIDE para el registro completo.'] : wrappedBody;
    const cardHeight = 9 + titleLines.length * 4 + bodyLines.length * 3.8 + 5;
    ensureSpace(cardHeight + 3);
    doc.setFillColor(250, 252, 253);
    doc.setDrawColor(222, 232, 239);
    doc.roundedRect(LEFT, y - 3, CONTENT_WIDTH, cardHeight, 2, 2, 'FD');
    if (level) {
      doc.setFillColor(...levelColor(level));
      doc.roundedRect(LEFT, y - 3, 2, cardHeight, 1, 1, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(titleLines, LEFT + 7, y + 2);
    y += titleLines.length * 4 + 3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEXT);
    doc.text(bodyLines, LEFT + 7, y + 2);
    y += bodyLines.length * 3.8 + 9;
  };

  drawHeader();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...NAVY);
  doc.text('INFORME EJECUTIVO', LEFT, y + 2);
  y += 9;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...BLUE);
  doc.text('Evaluación preventiva de situaciones críticas y desempeño empresarial', LEFT, y + 1);
  y += 11;

  doc.setFillColor(...PALE);
  doc.roundedRect(LEFT, y - 2, CONTENT_WIDTH, 29, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('EMPRESA', LEFT + 5, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...TEXT);
  doc.text(doc.splitTextToSize(data.companyName || 'Empresa sin nombre', 105), LEFT + 5, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('FOLIO', 145, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...TEXT);
  doc.text(folio, 145, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...MUTED);
  doc.text('FECHA DE EMISION', 145, y + 18);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...TEXT);
  doc.text(issueDate.toLocaleDateString('es-MX'), 145, y + 23);
  y += 34;
  addText(`Sector: ${data.industry || 'No especificado'}    |    País: ${data.country || 'No especificado'}    |    Moneda: ${currency}`, { size: 8, color: MUTED });
  addText('Clasificación: CONFIDENCIAL · Uso interno de la organización', { size: 8, bold: true, color: BLUE, gap: 4 });

  const openProblems = data.problems.filter(problem => (problem.status || 'open') === 'open');
  const highProblems = openProblems.filter(problem => ['critical', 'high'].includes(String(problem.urgency || '').toLowerCase()));
  const metricRows = Object.values(data.metrics || {}).flat();
  const verifiedRows = metricRows.filter(row => row.verification_status === 'verified').length;
  const activeObjectives = data.objectives.filter(objective => (objective.status || 'active') === 'active');
  const revenue = numberOrNull(data.profile.monthly_revenue);
  const expenses = numberOrNull(data.profile.monthly_expenses);
  const balance = revenue !== null && expenses !== null ? revenue - expenses : null;
  const readiness = Math.max(0, Math.min(100, Number(data.readiness?.readiness_percent ?? 0)));

  addSection('01 | RESUMEN EJECUTIVO', 'Indicadores calculados a partir de la información registrada en SIDE al momento de generar este documento.');
  const kpis = [
    ['OBJETIVOS ACTIVOS', String(activeObjectives.length)],
    ['PROBLEMAS ABIERTOS', String(openProblems.length)],
    ['ALTA / CRITICA', String(highProblems.length)],
    ['PREPARACION', `${readiness}%`],
  ];
  const cardWidth = (CONTENT_WIDTH - 9) / 4;
  kpis.forEach((item, index) => {
    const x = LEFT + index * (cardWidth + 3);
    doc.setFillColor(248, 251, 253);
    doc.setDrawColor(222, 232, 239);
    doc.roundedRect(x, y, cardWidth, 19, 1.6, 1.6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(item[0], x + 2, y + 6);
    doc.setFontSize(13);
    doc.setTextColor(...NAVY);
    doc.text(item[1], x + 2, y + 14);
  });
  y += 25;
  addText(`Observaciones métricas: ${metricRows.length} registradas; ${verifiedRows} verificadas.`, { size: 8 });

  addSection('02 | ESCENARIOS DE RIESGO Y SITUACIONES CRITICAS', 'Escenarios condicionales identificados mediante reglas explícitas. El nivel indica prioridad de revisión, no probabilidad de ocurrencia.');
  data.forecasts.forEach((forecast, index) => {
    addCard(`${index + 1}. ${levelLabel(forecast.level)} | ${forecast.title}`, `${forecast.scenario}\nEvidencia: ${forecast.evidence}\nMedida sugerida: ${forecast.recommendation}\nHorizonte: ${forecast.horizon}\nRegla aplicada: ${forecast.rule}`, forecast.level);
  });

  addSection('03 | SITUACION FINANCIERA DECLARADA', 'Los valores reflejan exclusivamente datos capturados por el usuario; SIDE no ha verificado estados financieros ni documentos externos.');
  addText(`Ingresos mensuales declarados: ${money(data.profile.monthly_revenue, currency)}`);
  addText(`Gastos mensuales declarados: ${money(data.profile.monthly_expenses, currency)}`);
  addText(`Diferencia mensual calculada: ${balance === null ? 'No disponible' : money(balance, currency)}`);
  addText(`Presupuesto disponible registrado: ${money(data.profile.available_budget, currency)}`);
  addText(`Colaboradores registrados: ${data.profile.employee_count ?? 'No disponible'}`);
  if (data.profile.operating_capacity_notes) addText(`Capacidad operativa: ${data.profile.operating_capacity_notes}`, { size: 8 });
  if (data.profile.constraints_notes) addText(`Restricciones registradas: ${data.profile.constraints_notes}`, { size: 8 });

  addSection('04 | PROBLEMAS EMPRESARIALES REGISTRADOS');
  if (!data.problems.length) addText('No hay problemas registrados para esta empresa.', { color: MUTED });
  data.problems.forEach((problem, index) => addCard(
    `${index + 1}. ${problem.title || `Problema #${problem.id}`} · ${String(problem.urgency || 'media').toUpperCase()}`,
    `Estado: ${problem.status || 'open'}\nÁrea de impacto: ${problem.impact_area || 'No especificada'}\nDescripción: ${problem.description || 'Sin descripción adicional.'}`,
    ['critical', 'high'].includes(String(problem.urgency || '').toLowerCase()) ? (String(problem.urgency).toLowerCase() === 'critical' ? 'critical' : 'high') : undefined,
  ));

  addSection('05 | OBJETIVOS EMPRESARIALES');
  if (!data.objectives.length) addText('No hay objetivos registrados para esta empresa.', { color: MUTED });
  data.objectives.forEach((objective, index) => addCard(
    `${index + 1}. ${objective.title || `Objetivo #${objective.id}`} · Prioridad ${objective.priority || 'media'}`,
    `Estado: ${objective.status || 'active'}\nDescripción: ${objective.description || 'Sin descripción adicional.'}`,
  ));

  addSection('06 | EVIDENCIA E INDICADORES');
  const series = Object.entries(data.metrics || {});
  const evidenceLines = series.flatMap(([metric, rows]) => rows.slice(-3).map(row => ({ metric, ...row }))).slice(-30);
  if (!evidenceLines.length) addText('No existen observaciones métricas registradas.', { color: MUTED });
  evidenceLines.forEach(row => addText(`${row.metric}: ${row.value ?? '—'} ${row.unit || ''} | Periodo: ${row.period_start || '—'} | Fuente: ${row.source || 'No especificada'} | Verificación: ${row.verification_status || 'Sin estado'}`, { size: 7.5, gap: 1 }));

  addSection('07 | CALIDAD Y ALCANCE DE LA INFORMACION');
  addText(`Preparación documental: ${readiness}% (índice de completitud de campos, no certifica veracidad).`);
  (data.readiness?.checks || []).forEach(check => addText(`${check.ready ? '[COMPLETO]' : '[PENDIENTE]'} ${check.key}: ${check.reason}`, { size: 8, indent: 2, gap: 1 }));

  addSection('08 | METODOLOGIA, LIMITACIONES Y USO');
  addText('Método: SIDE aplica reglas deterministas sobre problemas abiertos, niveles de urgencia, relaciones financieras declaradas, presupuesto capturado y estado de verificación de métricas. Cada escenario muestra la regla que lo activó y la evidencia disponible.');
  addText('Interpretación: las expresiones de riesgo describen condiciones que podrían mantenerse si los datos y circunstancias actuales persisten. No son pronósticos probabilísticos, no asignan porcentajes de ocurrencia y no garantizan acontecimientos futuros.');
  addText('Limitaciones: la calidad del análisis depende de la integridad, actualidad y exactitud de la información proporcionada por la empresa. Las tendencias de indicadores no se interpretan como favorables o desfavorables si no se conoce el significado operativo de cada métrica.');
  addText('Uso responsable: este informe es una herramienta de apoyo a la revisión directiva. Las recomendaciones deben validarse con responsables de la organización y, cuando corresponda, con profesionales financieros, contables o jurídicos.');
  addText(`Generado automáticamente por SIDE el ${issueDate.toLocaleString('es-MX')}. Folio: ${folio}.`, { size: 8, bold: true, color: BLUE, gap: 4 });

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(220, 230, 238);
    doc.line(LEFT, 284, RIGHT, 284);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(`SIDE · Documento institucional · ${folio}`, LEFT, 290);
    doc.text(`Página ${page} de ${totalPages}`, RIGHT, 290, { align: 'right' });
  }

  doc.save(`SIDE-informe-${safeFilePart(data.companyName)}-${issueDate.toISOString().slice(0, 10)}.pdf`);
}

export type SideImprovementPlanPdfData = {
  companyName: string;
  plan: {
    id: number;
    title: string;
    selected_option: string;
    recommendation: string;
    scenario?: string;
    evidence?: string;
    rule?: string;
    priority?: string;
    owner: string;
    start_date: string;
    due_date: string;
    success_measure: string;
    delivery_status: string;
    execution_status: string;
    delivered_at: string;
    tasks: Array<{ phase: string; title: string; description: string; evidence: string; completed: boolean }>;
  };
};

export async function generateSideImprovementPlanPdf(data: SideImprovementPlanPdfData): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const logo = await loadLogo();
  const plan = data.plan;
  const issued = new Date();
  const folio = `SIDE-PL-${String(plan.id).padStart(5, '0')}-${issued.toISOString().slice(0, 10).replace(/-/g, '')}`;
  const left = 16;
  const width = 178;
  let y = 34;
  const navy: [number, number, number] = [8, 29, 57];
  const blue: [number, number, number] = [13, 111, 151];
  const pale: [number, number, number] = [241, 247, 251];
  const text: [number, number, number] = [31, 55, 78];
  const muted: [number, number, number] = [105, 125, 144];

  const header = () => {
    doc.setFillColor(...navy); doc.rect(0, 0, 210, 25, 'F');
    doc.setFillColor(255, 255, 255); doc.roundedRect(left, 3.5, 22, 18, 2, 2, 'F');
    if (logo) doc.addImage(logo, 'PNG', left + 1, 4.5, 20, 16);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255, 255, 255);
    doc.text('SISTEMA INTELIGENTE DE DECISIONES EMPRESARIALES', 43, 10);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(185, 211, 229);
    doc.text('SIDE  |  PLAN INSTITUCIONAL DE MEJORA', 43, 16);
  };
  const ensure = (height: number) => {
    if (y + height <= 277) return;
    doc.addPage(); header(); y = 34;
  };
  const textBlock = (value: string, options: { bold?: boolean; size?: number; color?: [number, number, number]; gap?: number } = {}) => {
    const size = options.size ?? 9;
    doc.setFont('helvetica', options.bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...(options.color || text));
    const lines = doc.splitTextToSize(String(value || '—'), width) as string[];
    const lineHeight = size * 0.44 + 1.5;
    lines.forEach(line => { ensure(lineHeight + 1); doc.text(line, left, y); y += lineHeight; });
    y += options.gap ?? 2;
  };
  const section = (title: string) => {
    ensure(13); doc.setFillColor(...pale); doc.roundedRect(left, y - 4, width, 9, 1.5, 1.5, 'F');
    doc.setFillColor(18, 184, 206); doc.rect(left, y - 4, 1.5, 9, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...navy); doc.text(title, left + 5, y + 1.3); y += 10;
  };
  header();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...navy); doc.text('PLAN DE MEJORA', left, y + 2); y += 10;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...blue); doc.text('Documento de implementación y seguimiento de una solución seleccionada', left, y); y += 9;
  doc.setFillColor(...pale); doc.roundedRect(left, y - 2, width, 31, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text('EMPRESA', left + 5, y + 5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...text);
  doc.text(doc.splitTextToSize(data.companyName || 'Empresa', 105), left + 5, y + 12);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text('FOLIO', 145, y + 5);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...text); doc.text(folio, 145, y + 12);
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...muted); doc.text('EMITIDO', 145, y + 20);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...text); doc.text(issued.toLocaleDateString('es-MX'), 145, y + 25);
  y += 36;
  textBlock(`Estado: ${plan.delivery_status === 'delivered' ? 'ENTREGADO' : plan.delivery_status.toUpperCase()} · Ejecución: ${plan.execution_status === 'completed' ? 'CONCLUIDA' : plan.execution_status === 'in_progress' ? 'EN PROCESO' : 'PENDIENTE'}`, { bold: true, color: blue, gap: 4 });
  section('01 | OPCIÓN Y PROPÓSITO');
  textBlock(`Opción seleccionada: ${plan.selected_option}`, { bold: true });
  textBlock(`Recomendación: ${plan.recommendation}`);
  if (plan.scenario) textBlock(`Situación que atiende: ${plan.scenario}`);
  if (plan.evidence) textBlock(`Evidencia considerada: ${plan.evidence}`);
  if (plan.rule) textBlock(`Regla SIDE: ${plan.rule}`);
  section('02 | RESPONSABLE Y PLAZO');
  textBlock(`Responsable: ${plan.owner}`);
  textBlock(`Inicio: ${plan.start_date}   |   Fecha compromiso: ${plan.due_date}`);
  textBlock(`Criterio de éxito: ${plan.success_measure}`, { bold: true, gap: 4 });
  section('03 | ACTIVIDADES Y LISTA DE VERIFICACIÓN');
  textBlock('Marque cada actividad al completarla. La evidencia indicada debe conservarse en los registros de la organización.', { size: 8, color: muted, gap: 3 });
  plan.tasks.forEach((task, index) => {
    const heading = `${task.completed ? '[X]' : '[ ]'} ${index + 1}. ${task.phase} · ${task.title}`;
    const titleLines = doc.splitTextToSize(heading, width - 6) as string[];
    const bodyLines = doc.splitTextToSize(task.description, width - 6) as string[];
    const evidenceLines = doc.splitTextToSize(`Evidencia: ${task.evidence}`, width - 6) as string[];
    const height = titleLines.length * 4 + bodyLines.length * 3.7 + evidenceLines.length * 3.5 + 9;
    ensure(height + 3);
    doc.setFillColor(250, 252, 253); doc.setDrawColor(222, 232, 239); doc.roundedRect(left, y - 3, width, height, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...navy); doc.text(titleLines, left + 4, y + 2);
    y += titleLines.length * 4 + 2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...text); doc.text(bodyLines, left + 4, y + 1);
    y += bodyLines.length * 3.7 + 1;
    doc.setFont('helvetica', 'italic'); doc.setFontSize(7.4); doc.setTextColor(...muted); doc.text(evidenceLines, left + 4, y + 1);
    y += evidenceLines.length * 3.5 + 7;
  });
  section('04 | CONTROL Y VALIDACIÓN');
  textBlock(`Actividades terminadas: ${plan.tasks.filter(task => task.completed).length} de ${plan.tasks.length}.`);
  textBlock('La lista de verificación registra el avance informado por los responsables. La dirección debe revisar la evidencia y validar el cumplimiento del criterio de éxito antes del cierre formal.');
  textBlock(`Plan generado y entregado por SIDE el ${new Date(plan.delivered_at).toLocaleString('es-MX')}. Folio: ${folio}.`, { bold: true, color: blue, gap: 4 });
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page); doc.setDrawColor(220, 230, 238); doc.line(left, 284, 194, 284);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...muted);
    doc.text(`SIDE · Plan institucional de mejora · ${folio}`, left, 290);
    doc.text(`Página ${page} de ${totalPages}`, 194, 290, { align: 'right' });
  }
  doc.save(`SIDE-plan-mejora-${safeFilePart(data.companyName)}-${plan.id}.pdf`);
}

