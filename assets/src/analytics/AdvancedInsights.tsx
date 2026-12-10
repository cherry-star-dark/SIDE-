import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Download, TrendingUp, TrendingDown, Minus, ShieldCheck } from 'lucide-react';
import './advanced-insights.css';
import { buildCriticalForecasts } from './critical-forecast';
import { generateSidePdfReport, generateSideImprovementPlanPdf } from '../reports/side-pdf-report';
import { prototypeRequest } from '../lib/prototype-api';

type MetricPoint = {
  period_start?: string;
  value?: string | number;
  verification_status?: string;
  unit?: string;
  source?: string;
};
type ReadinessCheck = { key: string; ready: boolean; reason: string };
type Readiness = { readiness_percent?: number; checks?: ReadinessCheck[]; meaning?: string } | null;
type Profile = {
  monthly_revenue: number | string | null;
  monthly_expenses: number | string | null;
  available_budget: number | string | null;
};
type Objective = { id: number; title?: string; description?: string | null; priority?: string | null; status?: string | null };
type Problem = { id: number; title?: string; description?: string; impact_area?: string | null; urgency?: string | null; status?: string | null };
type Props = {
  objectives: Objective[];
  problems: Problem[];
  profile: Profile;
  analytics: { company?: { id?: number; name?: string; industry?: string | null; country?: string | null; currency?: string }; counts?: Record<string, number>; metrics_series?: Record<string, MetricPoint[]> } | null;
  readiness: Readiness;
  currency?: string;
};
type TrendGroup = { key: string; source: string; unit: string; points: { period: string; value: number }[] };

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function money(value: number, currency: string): string {
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${value.toLocaleString('es-MX')} ${currency}`; }
}
function csvCell(value: unknown): string {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
function makeTrendGroups(series: Record<string, MetricPoint[]> | undefined): TrendGroup[] {
  const groups = new Map<string, TrendGroup>();
  Object.entries(series || {}).forEach(([metricKey, rows]) => {
    rows.forEach(row => {
      const value = numberOrNull(row.value);
      if (value === null || !row.period_start) return;
      const source = row.source || 'Fuente no especificada';
      const unit = row.unit || 'Unidad no especificada';
      const key = `${metricKey} · ${source} · ${unit}`;
      const group = groups.get(key) || { key: metricKey, source, unit, points: [] };
      group.points.push({ period: row.period_start, value });
      groups.set(key, group);
    });
  });
  return [...groups.values()]
    .map(group => ({ ...group, points: group.points.sort((a, b) => a.period.localeCompare(b.period)).slice(-8) }))
    .filter(group => group.points.length >= 2)
    .sort((a, b) => b.points.length - a.points.length || a.key.localeCompare(b.key, 'es'))
    .slice(0, 5);
}
function MiniTrend({ points }: { points: { period: string; value: number }[] }) {
  const values = points.map(point => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = values.map((value, index) => {
    const x = points.length === 1 ? 50 : 4 + index * (92 / (points.length - 1));
    const y = 34 - ((value - min) / span) * 28;
    return `${x},${y}`;
  }).join(' ');
  return <svg className="side12-sparkline" viewBox="0 0 100 40" role="img" aria-label="Tendencia de las últimas observaciones"><polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx={coords.split(' ').at(-1)?.split(',')[0]} cy={coords.split(' ').at(-1)?.split(',')[1]} r="3.2" fill="currentColor"/></svg>;
}

const IMPROVEMENT_PLANS_EVENT = 'side:improvement-plans-updated';
function publishImprovementPlanChange(companyId: number) {
  window.dispatchEvent(new CustomEvent(IMPROVEMENT_PLANS_EVENT, { detail: { companyId } }));
}

export type PlanSource = {
  source_type: string;
  source_id: string;
  title: string;
  selected_option: string;
  recommendation: string;
  scenario: string;
  evidence: string;
  rule: string;
  priority: string;
  horizon: string;
};
type PlanTaskDraft = { id: string; phase: string; title: string; description: string; evidence: string };
type ImprovementPlan = {
  id: number; title: string; source_type: string; selected_option: string; recommendation: string;
  scenario: string; evidence: string; rule: string; priority: string; owner: string;
  start_date: string; due_date: string; success_measure: string;
  tasks: Array<PlanTaskDraft & { completed: boolean; completed_at?: string | null }>;
  delivery_status: string; execution_status: string; delivered_at: string; created_at: string;
};

function buildImprovementTasks(source: PlanSource): PlanTaskDraft[] {
  const rule = source.rule.toUpperCase();
  if (rule.includes('R-01') || rule.includes('R-02')) return [
    { id: 'step-01', phase: '01 · Preparación', title: 'Confirmar el alcance del problema', description: 'Revisar el registro de origen, precisar el área afectada y validar que la urgencia asignada siga vigente.', evidence: 'Registro revisado y alcance confirmado por el responsable.' },
    { id: 'step-02', phase: '02 · Contención', title: 'Definir una medida inmediata de contención', description: 'Acordar una acción temporal que reduzca la exposición mientras se prepara la solución de fondo.', evidence: 'Medida temporal, responsable y fecha de aplicación documentados.' },
    { id: 'step-03', phase: '03 · Responsables', title: 'Asignar responsables y recursos', description: 'Designar a la persona responsable y confirmar tiempo, personal y recursos disponibles antes de iniciar.', evidence: 'Responsable aceptante y recursos autorizados.' },
    { id: 'step-04', phase: '04 · Implementación', title: 'Poner en marcha la solución acordada', description: 'Ejecutar las actividades aprobadas, registrar incidencias y mantener informado al responsable del área.', evidence: 'Bitácora, fotografías, registros o documentos de ejecución.' },
    { id: 'step-05', phase: '05 · Verificación', title: 'Comprobar el resultado y cerrar el seguimiento', description: 'Comparar la situación posterior con la condición inicial y decidir si la solución funcionó o requiere ajustes.', evidence: 'Comparación antes/después y aprobación de cierre.' },
  ];
  if (rule.includes('R-03')) return [
    { id: 'step-01', phase: '01 · Inventario', title: 'Depurar el listado de problemas abiertos', description: 'Confirmar vigencia, alcance, duplicados y estado real de cada pendiente.', evidence: 'Listado actualizado y validado por el área.' },
    { id: 'step-02', phase: '02 · Priorización', title: 'Ordenar pendientes por impacto y urgencia', description: 'Definir el orden de atención con criterios consistentes y registrar la justificación.', evidence: 'Matriz de priorización aprobada.' },
    { id: 'step-03', phase: '03 · Capacidad', title: 'Asignar responsables y carga de trabajo', description: 'Distribuir los pendientes considerando personal, tiempo y restricciones reales.', evidence: 'Matriz de responsables y fechas compromiso.' },
    { id: 'step-04', phase: '04 · Resolución', title: 'Atender los pendientes de mayor prioridad', description: 'Ejecutar las acciones correctivas y actualizar el estado conforme avance cada caso.', evidence: 'Registros de atención y evidencia de solución.' },
    { id: 'step-05', phase: '05 · Control', title: 'Establecer una revisión periódica de pendientes', description: 'Definir frecuencia de seguimiento y criterio para cerrar casos sin perder trazabilidad.', evidence: 'Calendario de revisión y acta o bitácora de seguimiento.' },
  ];
  if (rule.includes('R-04') || rule.includes('R-05') || rule.includes('R-06')) return [
    { id: 'step-01', phase: '01 · Validación', title: 'Conciliar cifras, periodos y moneda', description: 'Verificar que ingresos, gastos y presupuesto correspondan al mismo periodo, moneda y alcance.', evidence: 'Cifras conciliadas y fuente de cada dato documentada.' },
    { id: 'step-02', phase: '02 · Diagnóstico', title: 'Identificar los principales componentes del gasto', description: 'Clasificar gastos fijos y variables, localizar variaciones y distinguir costos indispensables de los revisables.', evidence: 'Relación priorizada de conceptos y variaciones.' },
    { id: 'step-03', phase: '03 · Alternativas', title: 'Preparar opciones de ajuste y su impacto', description: 'Comparar alternativas viables sin comprometer obligaciones esenciales ni asumir ahorros no comprobados.', evidence: 'Escenarios con supuestos, costos y responsables.' },
    { id: 'step-04', phase: '04 · Autorización', title: 'Validar y autorizar las medidas', description: 'Revisar la propuesta con la dirección o responsable financiero antes de aplicarla.', evidence: 'Aprobación documentada y alcance autorizado.' },
    { id: 'step-05', phase: '05 · Seguimiento', title: 'Monitorear el resultado del siguiente periodo', description: 'Actualizar ingresos y gastos y comparar el resultado con la línea base validada.', evidence: 'Reporte comparativo del periodo y acuerdos de seguimiento.' },
  ];
  if (rule.includes('R-07')) return [
    { id: 'step-01', phase: '01 · Inventario', title: 'Identificar las observaciones pendientes de verificación', description: 'Listar métricas, periodos y fuentes que requieren revisión.', evidence: 'Relación de observaciones por verificar.' },
    { id: 'step-02', phase: '02 · Comprobación', title: 'Validar fuente, unidad y documento de respaldo', description: 'Comparar cada observación con su evidencia y corregir inconsistencias sin sobrescribir el origen.', evidence: 'Fuente y evidencia enlazadas a cada observación revisada.' },
    { id: 'step-03', phase: '03 · Actualización', title: 'Actualizar el estado de verificación en SIDE', description: 'Marcar únicamente los datos que hayan sido comprobados y registrar las observaciones necesarias.', evidence: 'Registros con estado de verificación actualizado.' },
    { id: 'step-04', phase: '04 · Revisión', title: 'Ejecutar nuevamente el análisis', description: 'Revisar si la información actualizada cambia las señales de atención y documentar diferencias.', evidence: 'Nuevo análisis y resumen de cambios.' },
  ];
  const tier = source.selected_option.toLowerCase();
  if (source.source_type === 'decision_alternative' && tier.includes('conservadora')) return [
    { id: 'step-01', phase: '01 · Alcance', title: 'Delimitar un piloto de alcance reducido', description: 'Definir el área, proceso y periodo donde se probará la alternativa sin extenderla todavía a toda la empresa.', evidence: 'Alcance y criterios del piloto aprobados.' },
    { id: 'step-02', phase: '02 · Preparación', title: 'Confirmar recursos y responsable', description: 'Verificar inversión estimada, horas disponibles, permisos y responsable del piloto.', evidence: 'Recursos y responsable confirmados.' },
    { id: 'step-03', phase: '03 · Prueba', title: 'Ejecutar la prueba controlada', description: 'Aplicar la solución en el alcance definido y registrar desviaciones.', evidence: 'Bitácora de prueba y evidencias de ejecución.' },
    { id: 'step-04', phase: '04 · Evaluación', title: 'Comparar el resultado con la línea base', description: 'Medir el indicador elegido y documentar si la solución alcanza el criterio de éxito.', evidence: 'Comparación de línea base y resultado.' },
    { id: 'step-05', phase: '05 · Decisión', title: 'Decidir si se ajusta, mantiene o amplía', description: 'Documentar la decisión de continuidad a partir de la evidencia del piloto.', evidence: 'Acta de decisión y siguientes pasos.' },
  ];
  if (source.source_type === 'decision_alternative' && tier.includes('transformadora')) return [
    { id: 'step-01', phase: '01 · Gobierno', title: 'Nombrar patrocinador y equipo responsable', description: 'Definir quién autoriza, coordina y participa en cada frente de trabajo.', evidence: 'Equipo, roles y mecanismo de decisión documentados.' },
    { id: 'step-02', phase: '02 · Diseño', title: 'Detallar alcance, dependencias y calendario', description: 'Desglosar entregables, dependencias, recursos, riesgos y etapas del despliegue.', evidence: 'Plan de trabajo y mapa de dependencias aprobados.' },
    { id: 'step-03', phase: '03 · Preparación', title: 'Asegurar recursos y preparar a las personas', description: 'Confirmar presupuesto y capacidad; comunicar cambios y preparar capacitación necesaria.', evidence: 'Recursos autorizados y registro de capacitación.' },
    { id: 'step-04', phase: '04 · Despliegue', title: 'Implementar por etapas con puntos de control', description: 'Ejecutar entregables por bloques y validar cada etapa antes de continuar.', evidence: 'Actas de revisión y entregables aceptados.' },
    { id: 'step-05', phase: '05 · Estabilización', title: 'Medir resultados y corregir desviaciones', description: 'Monitorear indicadores y resolver incidencias antes del cierre del proyecto.', evidence: 'Tablero de indicadores e incidencias resueltas o asignadas.' },
    { id: 'step-06', phase: '06 · Transferencia', title: 'Entregar operación y documentar aprendizajes', description: 'Formalizar responsables de operación, manuales y lecciones aprendidas.', evidence: 'Aceptación del área operativa y documentación final.' },
  ];
  if (source.source_type === 'decision_alternative') return [
    { id: 'step-01', phase: '01 · Planeación', title: 'Precisar el alcance y los entregables', description: 'Traducir la alternativa elegida en entregables verificables y límites de aplicación.', evidence: 'Alcance y entregables aprobados.' },
    { id: 'step-02', phase: '02 · Recursos', title: 'Confirmar responsables y recursos', description: 'Validar inversión, horas, personal y dependencias antes de iniciar.', evidence: 'Responsables y recursos autorizados.' },
    { id: 'step-03', phase: '03 · Ejecución', title: 'Implementar las actividades principales', description: 'Ejecutar las actividades acordadas y registrar avances o desviaciones.', evidence: 'Bitácora y entregables de implementación.' },
    { id: 'step-04', phase: '04 · Evaluación', title: 'Medir el indicador de resultado', description: 'Comparar el desempeño con la línea base y el objetivo definido.', evidence: 'Medición y comparación documentada.' },
    { id: 'step-05', phase: '05 · Cierre', title: 'Aprobar ajustes y formalizar el cierre', description: 'Validar pendientes, documentar aprendizajes y asignar seguimiento residual.', evidence: 'Aprobación de cierre y lista de pendientes.' },
  ];
  return [
    { id: 'step-01', phase: '01 · Validación', title: 'Confirmar el problema y la evidencia', description: 'Revisar que el escenario siga vigente y que los datos utilizados sean correctos.', evidence: 'Validación del escenario y de su evidencia.' },
    { id: 'step-02', phase: '02 · Organización', title: 'Asignar responsable y recursos', description: 'Confirmar la persona responsable, los apoyos necesarios y la fecha de ejecución.', evidence: 'Responsable y recursos confirmados.' },
    { id: 'step-03', phase: '03 · Implementación', title: 'Ejecutar la acción seleccionada', description: 'Aplicar la recomendación con control de cambios y registro de incidencias.', evidence: 'Bitácora y evidencia de ejecución.' },
    { id: 'step-04', phase: '04 · Seguimiento', title: 'Medir el avance y resultado', description: 'Comparar el estado actual con el criterio de éxito definido.', evidence: 'Medición de seguimiento documentada.' },
    { id: 'step-05', phase: '05 · Cierre', title: 'Validar resultados y acordar continuidad', description: 'Revisar la evidencia y registrar ajustes o acciones pendientes.', evidence: 'Validación final y acuerdos registrados.' },
  ];
}

function defaultSuccessMeasure(source: PlanSource): string {
  if (source.rule.includes('R-04') || source.rule.includes('R-05') || source.rule.includes('R-06')) return 'Cifras conciliadas y variación del indicador financiero explicada y revisada por el responsable.';
  if (source.rule.includes('R-07')) return 'Todas las observaciones incluidas en el alcance revisadas y con fuente, unidad y evidencia documentadas.';
  if (source.source_type === 'decision_alternative') return 'Entregables acordados completados y resultado comparado con la línea base o criterio aprobado.';
  return 'Acción implementada, evidencia registrada y resultado revisado por el responsable del área.';
}

function formatDatePlus(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function ImprovementPlanWorkspace({ companyId, companyName, source }: { companyId: number; companyName: string; source: PlanSource | null }) {
  const [plans, setPlans] = useState<ImprovementPlan[]>([]);
  const [activePlanId, setActivePlanId] = useState<number | null>(null);
  const [owner, setOwner] = useState('');
  const [dueDate, setDueDate] = useState(formatDatePlus(30));
  const [successMeasure, setSuccessMeasure] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [error, setError] = useState('');
  const activePlan = plans.find(plan => plan.id === activePlanId) || null;

  async function refreshPlans(selectId?: number) {
    if (!companyId) return;
    const rows = await prototypeRequest(`/api/v1/companies/${companyId}/improvement-plans`, { method: 'GET' });
    const safeRows = Array.isArray(rows) ? rows as ImprovementPlan[] : [];
    setPlans(safeRows);
    const requested = selectId ?? activePlanId;
    setActivePlanId(requested && safeRows.some(row => row.id === requested) ? requested : safeRows[0]?.id ?? null);
  }

  useEffect(() => {
    setPlans([]);
    setActivePlanId(null);
    if (companyId) refreshPlans().catch(reason => setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los planes.'));
  }, [companyId]);

  useEffect(() => {
    const handlePlanChange = (event: Event) => {
      const detail = (event as CustomEvent<{ companyId: number }>).detail;
      if (detail?.companyId !== companyId || !companyId) return;
      prototypeRequest(`/api/v1/companies/${companyId}/improvement-plans`, { method: 'GET' })
        .then(rows => setPlans(Array.isArray(rows) ? rows as ImprovementPlan[] : []))
        .catch(reason => setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el historial de planes.'));
    };
    window.addEventListener(IMPROVEMENT_PLANS_EVENT, handlePlanChange);
    return () => window.removeEventListener(IMPROVEMENT_PLANS_EVENT, handlePlanChange);
  }, [companyId]);

  useEffect(() => {
    if (!source) return;
    setOwner('');
    const suggestedDays = source.source_type === 'decision_alternative' ? 45 : 30;
    setDueDate(formatDatePlus(suggestedDays));
    setSuccessMeasure(defaultSuccessMeasure(source));
    setError('');
  }, [source?.source_type, source?.source_id]);

  async function deliverPlan() {
    if (!source || !companyId) return;
    setBusy(true); setError('');
    try {
      const tasks = buildImprovementTasks(source);
      const plan = await prototypeRequest(`/api/v1/companies/${companyId}/improvement-plans`, {
        method: 'POST',
        body: JSON.stringify({
          title: `Plan de mejora · ${source.title}`,
          source_type: source.source_type,
          source_id: source.source_id,
          selected_option: source.selected_option,
          recommendation: source.recommendation,
          scenario: source.scenario,
          evidence: source.evidence,
          rule: source.rule,
          priority: source.priority,
          owner: owner.trim() || 'Por asignar',
          start_date: new Date().toISOString().slice(0, 10),
          due_date: dueDate,
          success_measure: successMeasure,
          tasks,
        }),
      }) as ImprovementPlan;
      await refreshPlans(plan.id);
      publishImprovementPlanChange(companyId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo entregar el plan de mejora.');
    } finally { setBusy(false); }
  }

  async function toggleTask(plan: ImprovementPlan, taskId: string, completed: boolean) {
    setBusyTask(`${plan.id}:${taskId}`); setError('');
    try {
      const updated = await prototypeRequest(`/api/v1/companies/${companyId}/improvement-plans/${plan.id}`, {
        method: 'PUT', body: JSON.stringify({ task_id: taskId, completed }),
      }) as ImprovementPlan;
      setPlans(current => current.map(item => item.id === updated.id ? updated : item));
      publishImprovementPlanChange(companyId);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el checklist.'); }
    finally { setBusyTask(null); }
  }

  async function downloadPlan(plan: ImprovementPlan) {
    try { await generateSideImprovementPlanPdf({ companyName: companyName || 'Empresa', plan }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo generar el PDF del plan.'); }
  }


  const completedCount = activePlan?.tasks.filter(task => task.completed).length || 0;
  const totalCount = activePlan?.tasks.length || 0;
  const progress = totalCount ? Math.round(completedCount / totalCount * 100) : 0;

  return <article className="card side14-plan-workspace">
    <div className="side12-card-heading"><div><span className="side12-eyebrow">IMPLEMENTACIÓN Y CONTROL</span><h2>Planes de mejora y checklist</h2></div><ClipboardList size={20}/></div>
    {source && <div className="side14-plan-builder">
      <div className="side14-plan-selected"><span>OPCIÓN SELECCIONADA</span><b>{source.selected_option}</b><p>{source.recommendation}</p></div>
      <div className="side14-plan-form">
        <label>Responsable de implementación<input value={owner} maxLength={120} onChange={event => setOwner(event.target.value)} placeholder="Nombre del responsable o cargo"/></label>
        <label>Fecha compromiso<input type="date" min={new Date().toISOString().slice(0, 10)} value={dueDate} onChange={event => setDueDate(event.target.value)}/></label>
        <label className="side14-plan-wide">Criterio de éxito<input value={successMeasure} maxLength={500} onChange={event => setSuccessMeasure(event.target.value)} /></label>
      </div>
      <p className="side14-plan-note">SIDE prepara etapas, actividades y evidencias sugeridas a partir de la opción elegida. El responsable debe validar los recursos y fechas antes de ejecutar.</p>
      <div className="side14-plan-actions"><button type="button" onClick={() => void deliverPlan()} disabled={busy || !companyId || !owner.trim() || !dueDate || successMeasure.trim().length < 5}>{busy ? 'Generando plan…' : 'Generar y entregar plan'}</button></div>
    </div>}
    {plans.length > 0 ? <div className="side14-plan-layout">
      <div className="side14-plan-history"><b>Planes registrados</b>{plans.map(plan => <button type="button" key={plan.id} className={`side14-plan-history-item ${activePlanId === plan.id ? 'is-active' : ''}`} onClick={() => setActivePlanId(plan.id)}><span>{plan.execution_status === 'completed' ? 'CONCLUIDO' : plan.execution_status === 'in_progress' ? 'EN EJECUCIÓN' : 'ENTREGADO'}</span><b>{plan.title}</b><small>{plan.due_date} · {plan.owner}</small></button>)}</div>
      {activePlan && <div className="side14-plan-detail">
        <div className="side14-plan-detail-head"><div><span className="side14-plan-status">{activePlan.execution_status === 'completed' ? 'PLAN CONCLUIDO' : activePlan.execution_status === 'in_progress' ? 'PLAN EN EJECUCIÓN' : 'PLAN ENTREGADO · PENDIENTE'}</span><h3>{activePlan.title}</h3></div><button type="button" className="side14-plan-pdf" onClick={() => void downloadPlan(activePlan)}><Download size={15}/> PDF</button></div>
        <p className="side14-plan-source">Opción: {activePlan.selected_option}</p>
        <p className="side14-plan-owner">Responsable: <b>{activePlan.owner}</b> · Fecha compromiso: <b>{activePlan.due_date}</b></p>
        <div className="side14-plan-progress"><div><b>{progress}%</b><span>{completedCount} de {totalCount} actividades completadas</span></div><div className="side14-plan-progress-track"><span style={{ width: `${progress}%` }}/></div></div>
        <div className="side14-plan-checklist">{activePlan.tasks.map(task => <label className={`side14-plan-task ${task.completed ? 'is-completed' : ''}`} key={task.id}><input type="checkbox" checked={task.completed} disabled={busyTask === `${activePlan.id}:${task.id}`} onChange={event => void toggleTask(activePlan, task.id, event.target.checked)}/><span className="side14-plan-task-copy"><small>{task.phase}</small><b>{task.title}</b><span>{task.description}</span><em>Evidencia: {task.evidence}</em></span></label>)}</div>
        {activePlan.execution_status === 'completed' && <p className="side14-plan-complete">Checklist completo. SIDE registró todas las actividades como terminadas; valida el resultado final antes de cerrar formalmente el expediente.</p>}
      </div>}
    </div> : <div className="side14-plan-empty">Todavía no hay planes entregados. Elige una recomendación del radar o una alternativa del Centro de decisiones para iniciar un plan de implementación.</div>}
    {error && <p className="side14-plan-error" role="alert">{error}</p>}
    <p className="side14-plan-footnote">El checklist registra avances declarados por el usuario en este dispositivo. Marcar una actividad no verifica automáticamente su evidencia ni ejecuta tareas empresariales.</p>
  </article>;
}

export function AdvancedInsights({ objectives, problems, profile, analytics, readiness, currency = 'MXN' }: Props) {
  const metricSeries = analytics?.metrics_series || {};
  const metricRows = Object.values(metricSeries).flat();
  const verified = metricRows.filter(row => row.verification_status === 'verified').length;
  const openProblems = problems.filter(problem => (problem.status || 'open') === 'open');
  const criticalProblems = openProblems.filter(problem => ['critical', 'high'].includes(String(problem.urgency || '').toLowerCase()));
  const activeObjectives = objectives.filter(objective => (objective.status || 'active') === 'active');
  const revenue = numberOrNull(profile.monthly_revenue);
  const expenses = numberOrNull(profile.monthly_expenses);
  const balance = revenue !== null && expenses !== null ? revenue - expenses : null;
  const checks = readiness?.checks || [];
  const score = Math.min(100, Math.max(0, Number(readiness?.readiness_percent ?? 0)));
  const trendGroups = makeTrendGroups(metricSeries);
  const forecasts = buildCriticalForecasts({ problems, profile, metrics: metricRows }, currency);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [planSource, setPlanSource] = useState<PlanSource | null>(null);
  const signals: { level: 'high' | 'medium' | 'info'; title: string; detail: string; action: string }[] = [];

  if (criticalProblems.length) signals.push({ level: 'high', title: `${criticalProblems.length} problema(s) de prioridad alta o crítica`, detail: 'Se encontraron registros abiertos con urgencia alta o crítica.', action: 'Revisa su impacto, define responsables y acuerda una fecha de seguimiento.' });
  if (balance !== null && balance < 0) signals.push({ level: 'high', title: 'Gastos declarados superiores a ingresos', detail: `La diferencia mensual capturada es ${money(Math.abs(balance), currency)}.`, action: 'Confirma que ingresos y gastos correspondan al mismo periodo y moneda antes de decidir.' });
  if (!objectives.length) signals.push({ level: 'medium', title: 'No hay objetivos registrados', detail: 'SIDE aún no tiene objetivos asociados a esta empresa.', action: 'Registra objetivos medibles y una prioridad para organizar el seguimiento.' });
  if (metricRows.length && verified < metricRows.length) signals.push({ level: 'medium', title: `${metricRows.length - verified} observación(es) por verificar`, detail: 'Hay registros métricos que todavía no tienen estado de verificación.', action: 'Comprueba fuente, unidad, periodo y evidencia antes de utilizarlos en un diagnóstico.' });
  if (!metricRows.length) signals.push({ level: 'medium', title: 'Falta evidencia métrica', detail: 'No se han registrado observaciones de indicadores.', action: 'Importa o captura una serie de indicadores con su fuente, unidad y fecha.' });
  const missingChecks = checks.filter(check => !check.ready);
  if (missingChecks.length) signals.push({ level: 'info', title: `${missingChecks.length} requisito(s) pendientes para el diagnóstico`, detail: missingChecks.slice(0, 2).map(check => check.reason).join(' '), action: 'Completa la información pendiente y vuelve a revisar la preparación documental.' });
  if (!signals.length) signals.push({ level: 'info', title: 'No se detectan alertas con las reglas actuales', detail: 'Los registros disponibles no activaron las señales de atención de esta vista.', action: 'Continúa actualizando los indicadores y verificando periódicamente la información.' });

  async function downloadPdfReport() {
    setPdfBusy(true);
    setPdfError('');
    try {
      await generateSidePdfReport({
        companyName: analytics?.company?.name || 'Empresa',
        industry: analytics?.company?.industry,
        country: analytics?.company?.country,
        currency,
        profile,
        objectives,
        problems,
        metrics: metricSeries,
        readiness,
        forecasts,
      });
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : 'No fue posible generar el informe PDF.');
    } finally {
      setPdfBusy(false);
    }
  }

  function downloadSummary() {
    const companyName = analytics?.company?.name || 'Empresa';
    const rows: unknown[][] = [
      ['SIDE · Resumen ejecutivo'], ['Empresa', companyName], ['Fecha de generación', new Date().toLocaleString('es-MX')],
      ['Preparación documental (%)', score], ['Objetivos totales', objectives.length], ['Objetivos activos', activeObjectives.length],
      ['Problemas totales', problems.length], ['Problemas abiertos', openProblems.length], ['Problemas alta/crítica abiertos', criticalProblems.length],
      ['Observaciones métricas', metricRows.length], ['Observaciones verificadas', verified],
      ['Ingresos mensuales declarados', revenue ?? 'No disponible'], ['Gastos mensuales declarados', expenses ?? 'No disponible'],
      ['Balance mensual declarado', balance ?? 'No disponible'], ['Presupuesto disponible', numberOrNull(profile.available_budget) ?? 'No disponible'],
      [], ['Señales de atención'], ['Nivel', 'Señal', 'Detalle', 'Acción sugerida'],
      ...signals.map(signal => [signal.level, signal.title, signal.detail, signal.action]),
      [], ['Preparación documental'], ['Requisito', 'Estado', 'Detalle'],
      ...checks.map(check => [check.key, check.ready ? 'Completo' : 'Pendiente', check.reason]),
    ];
    const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeName = companyName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
    anchor.href = url;
    anchor.download = `SIDE-resumen-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="side12-insights-grid" aria-label="Inteligencia operativa y seguimiento">
      <article className="card side12-card side12-readiness">
        <div className="side12-card-heading"><div><span className="side12-eyebrow">PREPARACIÓN DE INFORMACIÓN</span><h2>Listo para analizar</h2></div><ShieldCheck size={20}/></div>
        <div className="side12-readiness-main">
          <div className="side12-donut" style={{ '--side12-progress': `${score * 3.6}deg` } as React.CSSProperties} aria-label={`${score}% de preparación`}><div><b>{score}%</b><span>preparación</span></div></div>
          <div className="side12-readiness-copy"><b>{checks.filter(check => check.ready).length} de {checks.length} requisitos completos</b><p>{readiness?.meaning || 'Indicador documental basado en los datos capturados.'}</p></div>
        </div>
        <div className="side12-checks">{checks.map(check => <div className="side12-check" key={check.key}><span className={check.ready ? 'is-ready' : 'is-pending'}>{check.ready ? <CheckCircle2 size={15}/> : <Minus size={15}/>}</span><span>{check.reason}</span></div>)}</div>
      </article>

      <article className="card side12-card side12-signals">
        <div className="side12-card-heading"><div><span className="side12-eyebrow">REGLAS TRANSPARENTES</span><h2>Señales de atención</h2></div><AlertTriangle size={20}/></div>
        <div className="side12-signal-list">{signals.slice(0, 6).map((signal, index) => <div className={`side12-signal level-${signal.level}`} key={`${signal.title}-${index}`}><div className="side12-signal-title"><span>{signal.level === 'high' ? 'Prioritaria' : signal.level === 'medium' ? 'Revisión' : 'Información'}</span><b>{signal.title}</b></div><p>{signal.detail}</p><small><b>Siguiente paso:</b> {signal.action}</small></div>)}</div>
        <p className="side12-disclaimer">Son reglas de apoyo basadas en los registros capturados; no constituyen un diagnóstico automático ni sustituyen la revisión responsable.</p>
      </article>

      <article className="card side12-card side13-forecasts">
        <div className="side12-card-heading"><div><span className="side12-eyebrow">ANTICIPACIÓN CON REGLAS TRAZABLES</span><h2>Radar de situaciones críticas</h2></div><AlertTriangle size={20}/></div>
        <div className="side13-forecast-list">{forecasts.map(forecast => <div className={`side13-forecast level-${forecast.level}`} key={forecast.id}>
          <div className="side13-forecast-head"><span>{forecast.level === 'critical' ? 'CRÍTICO' : forecast.level === 'high' ? 'ALTO' : forecast.level === 'medium' ? 'MODERADO' : 'INFORMATIVO'}</span><b>{forecast.title}</b></div>
          <p>{forecast.scenario}</p>
          <small><b>Evidencia:</b> {forecast.evidence}</small>
          <small><b>Acción preventiva:</b> {forecast.recommendation}</small>
          <small className="side13-rule">{forecast.rule} · {forecast.horizon}</small>
          <button type="button" className="side14-plan-select" onClick={() => setPlanSource({ source_type: 'critical_forecast', source_id: forecast.id, title: forecast.title, selected_option: forecast.recommendation, recommendation: forecast.recommendation, scenario: forecast.scenario, evidence: forecast.evidence, rule: forecast.rule, priority: forecast.level, horizon: forecast.horizon })}>Elegir esta recomendación y crear plan <ClipboardList size={14}/></button>
        </div>)}</div>
        <p className="side12-disclaimer">Son escenarios condicionales basados en reglas visibles, no probabilidades ni certezas sobre el futuro. La ausencia de alertas no descarta riesgos no registrados.</p>
      </article>

      <div className="side14-plan-host"><ImprovementPlanWorkspace companyId={Number(analytics?.company?.id || 0)} companyName={analytics?.company?.name || 'Empresa'} source={planSource} /></div>

      <article className="card side12-card side12-trends">
        <div className="side12-card-heading"><div><span className="side12-eyebrow">SEGUIMIENTO DE INDICADORES</span><h2>Variación reciente</h2></div><TrendingUp size={20}/></div>
        {trendGroups.length ? <div className="side12-trend-list">{trendGroups.map(group => {
          const latest = group.points[group.points.length - 1];
          const previous = group.points[group.points.length - 2];
          const delta = latest.value - previous.value;
          const pct = previous.value !== 0 ? (delta / Math.abs(previous.value)) * 100 : null;
          const DeltaIcon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
          return <div className="side12-trend-row" key={`${group.key}-${group.source}-${group.unit}`}>
            <div className="side12-trend-info"><b>{group.key}</b><span>{group.source} · {group.unit}</span><small>{previous.period} → {latest.period}</small></div>
            <MiniTrend points={group.points}/>
            <div className="side12-trend-value"><b>{latest.value.toLocaleString('es-MX')} {group.unit}</b><span><DeltaIcon size={13}/> {delta > 0 ? '+' : ''}{delta.toLocaleString('es-MX')}{pct === null ? '' : ` (${pct.toFixed(1)}%)`}</span></div>
          </div>;
        })}</div> : <div className="side12-insight-empty">Registra al menos dos observaciones numéricas de la misma métrica, fuente y unidad para consultar su variación reciente.</div>}
        <p className="side12-disclaimer">La variación compara las dos últimas observaciones de cada serie. Subir o bajar no significa necesariamente mejorar o empeorar.</p>
      </article>

      <article className="card side12-card side12-report">
        <div className="side12-card-heading"><div><span className="side12-eyebrow">REPORTE PORTÁTIL</span><h2>Resumen ejecutivo</h2></div><ClipboardList size={20}/></div>
        <div className="side12-report-kpis">
          <div><span>Objetivos activos</span><b>{activeObjectives.length}</b><small>de {objectives.length} registrados</small></div>
          <div><span>Problemas abiertos</span><b>{openProblems.length}</b><small>{criticalProblems.length} alta / crítica</small></div>
          <div><span>Evidencia verificada</span><b>{metricRows.length ? Math.round(verified / metricRows.length * 100) : 0}%</b><small>{verified} de {metricRows.length} observaciones</small></div>
          <div><span>Balance declarado</span><b>{balance === null ? '—' : money(balance, currency)}</b><small>Ingresos menos gastos</small></div>
        </div>
        <button type="button" className="side12-export-button" onClick={downloadSummary}><Download size={16}/> Exportar resumen ejecutivo CSV</button>
        <button type="button" className="side12-export-button side13-pdf-button" onClick={() => void downloadPdfReport()} disabled={pdfBusy}><ClipboardList size={16}/> {pdfBusy ? 'Preparando informe PDF…' : 'Generar informe institucional PDF SIDE'}</button>
        {pdfError && <p className="side13-pdf-error" role="alert">{pdfError}</p>}
        <p className="side12-disclaimer">El PDF incluye portada institucional, logotipo SIDE, folio, fecha, indicadores, escenarios críticos, evidencia, recomendaciones, metodología y limitaciones. No exporta contraseñas ni datos de autenticación.</p>
      </article>
    </section>
  );
}
