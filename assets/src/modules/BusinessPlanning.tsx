import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, BriefcaseBusiness, CalendarDays, CheckCircle2, ClipboardList, Plus, RefreshCw, Target, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './business-planning.css';

type PlanType = 'business' | 'administrative';
type PlanStatus = 'draft' | 'active' | 'completed' | 'archived';
type ActionStatus = 'todo' | 'in_progress' | 'done';
type PlanAction = { id: string; action_title: string; resource_area: string; responsible: string | null; start_date: string | null; end_date: string | null; estimated_budget: number | string; expected_result: string | null; status: ActionStatus };
type Plan = { id: string; organization_id: string; plan_type: PlanType; title: string; context: string | null; objective: string; target: string | null; period_start: string; period_end: string; estimated_budget: number | string; resource_snapshot: Record<string, string>; status: PlanStatus; created_at: string; business_plan_actions?: PlanAction[] };
type Props = { companyId: number; companyName: string; currency: string };

const BUSINESS_STEPS = [
  'Validar el mercado objetivo, clientes y necesidades',
  'Definir propuesta de valor y diferenciadores',
  'Diseñar modelo operativo, canales y recursos',
  'Estimar ventas, costos, inversión y rentabilidad',
  'Preparar lanzamiento, indicadores y seguimiento',
];
const ADMIN_STEPS = [
  'Levantar diagnóstico de recursos humanos, materiales y tecnológicos',
  'Identificar duplicidades, desperdicios y cuellos de botella',
  'Priorizar medidas de ahorro y reasignación de recursos',
  'Asignar responsables, presupuesto y calendario',
  'Medir resultados y aplicar ajustes administrativos',
];
const today = () => new Date().toISOString().slice(0, 10);

function money(value: number, currency: string): string {
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency} ${value.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`; }
}

function statusLabel(status: PlanStatus): string {
  return ({ draft: 'Borrador', active: 'En ejecución', completed: 'Completado', archived: 'Archivado' })[status];
}

export default function BusinessPlanning({ companyId, companyName, currency }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [planType, setPlanType] = useState<PlanType>('business');
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [objective, setObjective] = useState('');
  const [target, setTarget] = useState('');
  const [periodStart, setPeriodStart] = useState(today);
  const [periodEnd, setPeriodEnd] = useState(() => `${new Date().getFullYear()}-12-31`);
  const [budget, setBudget] = useState('');
  const [human, setHuman] = useState('');
  const [material, setMaterial] = useState('');
  const [financial, setFinancial] = useState('');
  const [technology, setTechnology] = useState('');
  const [actionsText, setActionsText] = useState(BUSINESS_STEPS.join('\n'));

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const [createPermission, editPermission] = await Promise.all([
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'administration', p_action: 'create' }),
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'administration', p_action: 'edit' }),
      ]);
      if (createPermission.error || editPermission.error) throw new Error(`No se pudieron consultar los permisos de Administración: ${createPermission.error?.message || editPermission.error?.message}. Verifica la migración integral SIDE 2.7.`);
      setCanWrite(createPermission.data === true);
      setCanEdit(createPermission.data === true || editPermission.data === true);
      const { data, error: planError } = await supabase.from('business_plans')
        .select('id,organization_id,plan_type,title,context,objective,target,period_start,period_end,estimated_budget,resource_snapshot,status,created_at,business_plan_actions(id,action_title,resource_area,responsible,start_date,end_date,estimated_budget,expected_result,status)')
        .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100);
      if (planError) throw new Error(`No se pudieron consultar los planes: ${planError.message}. Ejecuta la migración SIDE 2.7.`);
      setPlans((data || []) as Plan[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el módulo de planificación.'); }
    finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setActionsText((planType === 'business' ? BUSINESS_STEPS : ADMIN_STEPS).join('\n'));
  }, [planType]);

  const activePlans = useMemo(() => plans.filter(plan => plan.status === 'active').length, [plans]);
  const totalBudget = useMemo(() => plans.reduce((sum, plan) => sum + Number(plan.estimated_budget || 0), 0), [plans]);

  async function createPlan(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!canWrite || !organizationId) { setError('Tu usuario no tiene permiso de creación en el departamento de Administración.'); return; }
    if (title.trim().length < 4 || objective.trim().length < 5) { setError('Completa un título y un objetivo claros.'); return; }
    if (!periodStart || !periodEnd || periodStart > periodEnd) { setError('El periodo del plan no es válido.'); return; }
    const estimatedBudget = Number(budget || 0);
    if (!Number.isFinite(estimatedBudget) || estimatedBudget < 0) { setError('El presupuesto estimado debe ser un valor válido y no negativo.'); return; }
    const actionTitles = actionsText.split('\n').map(value => value.trim()).filter(Boolean).slice(0, 20);
    if (!actionTitles.length) { setError('Agrega al menos una acción al plan.'); return; }
    setBusy(true);
    try {
      const { data: planId, error: createError } = await supabase.rpc('side_business_plan_create', {
        p_organization_id: organizationId,
        p_plan_type: planType,
        p_title: title.trim(),
        p_context: context.trim() || null,
        p_objective: objective.trim(),
        p_target: target.trim() || null,
        p_period_start: periodStart,
        p_period_end: periodEnd,
        p_estimated_budget: estimatedBudget,
        p_currency: currency,
        p_resource_snapshot: { human, material, financial, technology },
        p_actions: actionTitles.map((actionTitle, index) => ({
          action_title: actionTitle,
          resource_area: ['human', 'process', 'financial', 'technology', 'commercial'][index % 5],
          estimated_budget: 0,
          expected_result: null,
          status: 'todo',
        })),
      });
      if (createError) throw new Error(createError.message);
      setTitle(''); setContext(''); setObjective(''); setTarget(''); setBudget(''); setHuman(''); setMaterial(''); setFinancial(''); setTechnology('');
      await load(); setNotice(`Plan creado correctamente (${String(planId).slice(0, 8)}…). Puedes dar seguimiento a sus acciones desde el listado.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear el plan.'); }
    finally { setBusy(false); }
  }

  async function updateAction(action: PlanAction, status: ActionStatus) {
    if (!canEdit || !organizationId || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('business_plan_actions')
        .update({ status }).eq('organization_id', organizationId).eq('id', action.id);
      if (updateError) throw new Error(updateError.message);
      await load(); setNotice('Seguimiento de la acción actualizado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la acción.'); }
    finally { setBusy(false); }
  }

  async function updatePlanStatus(plan: Plan, status: PlanStatus) {
    if (!canEdit || !organizationId || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('business_plans').update({ status }).eq('organization_id', organizationId).eq('id', plan.id);
      if (updateError) throw new Error(updateError.message);
      await load(); setNotice('Estado del plan actualizado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el plan.'); }
    finally { setBusy(false); }
  }

  return <section className="business-planning">
    <header className="business-planning-head"><div><div className="accounting-eyebrow"><BriefcaseBusiness size={15}/> ADMINISTRACIÓN</div><h2>Planes de negocio y optimización administrativa</h2><p>{companyName} · Convierte objetivos en planes, recursos, acciones y seguimiento.</p></div><button type="button" className="secondary" onClick={() => void load()} disabled={loading || busy}><RefreshCw size={15}/> Actualizar</button></header>
    {error && <div className="business-plan-message is-error">{error}</div>}
    {notice && <div className="business-plan-message is-ok"><CheckCircle2 size={16}/>{notice}</div>}
    {!canWrite && !loading && <div className="business-plan-message"><BookOpen size={16}/> Tu acceso a Administración es de consulta. Solicita permisos de creación o edición al propietario.</div>}
    <div className="business-plan-kpis"><article><span>Planes registrados</span><b>{plans.length}</b></article><article><span>Planes en ejecución</span><b>{activePlans}</b></article><article><span>Presupuesto estimado conjunto</span><b>{money(totalBudget, currency)}</b></article></div>
    <div className="business-plan-grid">
      <article className="accounting-panel">
        <div className="accounting-panel-title"><Plus size={18}/><div><h3>Crear un plan</h3><p>Elige el tipo; SIDE propone etapas iniciales que puedes editar.</p></div></div>
        {canWrite && <form className="business-plan-form" onSubmit={createPlan}>
          <label>Tipo de plan<select value={planType} onChange={event => setPlanType(event.target.value as PlanType)}><option value="business">Plan de negocio</option><option value="administrative">Plan administrativo y optimización de recursos</option></select></label>
          <label>Título del plan<input required minLength={4} maxLength={180} value={title} onChange={event => setTitle(event.target.value)} placeholder="Ej. Expansión comercial 2027"/></label>
          <label className="wide">Situación actual / contexto<textarea rows={3} value={context} onChange={event => setContext(event.target.value)} placeholder="Describe la empresa, el problema u oportunidad que origina el plan…"/></label>
          <label className="wide">Objetivo principal<textarea required minLength={5} rows={2} value={objective} onChange={event => setObjective(event.target.value)} placeholder="Qué se busca conseguir y por qué…"/></label>
          <label className="wide">Meta medible<input value={target} onChange={event => setTarget(event.target.value)} placeholder="Ej. Reducir 10% los costos de operación"/></label>
          <div className="business-plan-dates"><label>Inicio<input type="date" value={periodStart} onChange={event => setPeriodStart(event.target.value)}/></label><label>Fin<input type="date" value={periodEnd} onChange={event => setPeriodEnd(event.target.value)}/></label></div>
          <label>Presupuesto estimado ({currency})<input type="number" min="0" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} placeholder="0.00"/></label>
          <div className="business-plan-resource-grid wide"><b>Recursos disponibles / restricciones</b><label>Personal<textarea rows={2} value={human} onChange={event => setHuman(event.target.value)} placeholder="Equipo, perfiles y disponibilidad…"/></label><label>Materiales<textarea rows={2} value={material} onChange={event => setMaterial(event.target.value)} placeholder="Inventario, equipos e instalaciones…"/></label><label>Financieros<textarea rows={2} value={financial} onChange={event => setFinancial(event.target.value)} placeholder="Capital, presupuesto y límites…"/></label><label>Tecnología / sistemas<textarea rows={2} value={technology} onChange={event => setTechnology(event.target.value)} placeholder="Software, maquinaria y herramientas…"/></label></div>
          <label className="wide">Etapas y acciones iniciales <small>Una acción por línea. Puedes modificar las sugerencias.</small><textarea rows={6} value={actionsText} onChange={event => setActionsText(event.target.value)} /></label>
          <div className="wide"><button type="submit" disabled={busy}><Plus size={15}/> {busy ? 'Guardando…' : 'Crear plan y sus acciones'}</button></div>
        </form>}
      </article>
      <article className="accounting-panel">
        <div className="accounting-panel-title"><ClipboardList size={18}/><div><h3>Planes y seguimiento</h3><p>Consulta las metas y actualiza el avance de cada acción.</p></div></div>
        {loading ? <div className="accounting-empty">Cargando planes…</div> : plans.length ? <div className="business-plan-list">{plans.map(plan => <section key={plan.id} className="business-plan-card">
          <div className="business-plan-card-head"><div><span className="business-plan-type">{plan.plan_type === 'business' ? 'PLAN DE NEGOCIO' : 'PLAN ADMINISTRATIVO'}</span><h4>{plan.title}</h4></div><select aria-label={`Estado de ${plan.title}`} disabled={!canEdit || busy} value={plan.status} onChange={event => void updatePlanStatus(plan, event.target.value as PlanStatus)}><option value="draft">Borrador</option><option value="active">En ejecución</option><option value="completed">Completado</option><option value="archived">Archivado</option></select></div>
          <p>{plan.objective}</p>{plan.target && <div className="business-plan-target"><Target size={14}/>{plan.target}</div>}
          <div className="business-plan-meta"><span><CalendarDays size={13}/>{plan.period_start} → {plan.period_end}</span><span><Wallet size={13}/>{money(Number(plan.estimated_budget), currency)}</span></div>
          <div className="business-plan-actions"><b>Acciones de seguimiento</b>{(plan.business_plan_actions || []).map(action => <div key={action.id}><span><ArrowRight size={13}/>{action.action_title}</span><select aria-label={`Estado de ${action.action_title}`} disabled={!canEdit || busy} value={action.status} onChange={event => void updateAction(action, event.target.value as ActionStatus)}><option value="todo">Pendiente</option><option value="in_progress">En proceso</option><option value="done">Realizada</option></select></div>)}</div>
        </section>)}</div> : <div className="accounting-empty">Todavía no hay planes para esta empresa. Crea el primero desde el formulario.</div>}
      </article>
    </div>
    <p className="business-planning-disclaimer">Los planes son herramientas de organización y análisis basadas en la información proporcionada por la empresa. Las metas, presupuestos y recomendaciones deben revisarse antes de comprometer recursos. SIDE no ejecuta compras ni reasigna recursos automáticamente.</p>
  </section>;
}
