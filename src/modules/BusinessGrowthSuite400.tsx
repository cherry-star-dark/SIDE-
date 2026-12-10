import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity, ArrowRight, BarChart3, BrainCircuit, Boxes, Building2, CheckCircle2,
  CircleAlert, Download, FlaskConical, GraduationCap, Lightbulb, Megaphone,
  Plus, RefreshCw, Save, Target, Trash2, Users, Workflow, X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './business-growth-400.css';

type FeatureKey = 'simulations' | 'marketing' | 'crm' | 'resources' | 'automation' | 'diagnostics' | 'training' | 'intelligence';
type TabKey = 'overview' | FeatureKey;
type WorkspaceRecord = {
  id: string;
  organization_id: string;
  record_type: string;
  feature_key: FeatureKey;
  title: string;
  description: string | null;
  status: string;
  payload: Record<string, any>;
  is_simulation: boolean;
  simulation_environment_id: string | null;
  created_at: string;
};
type Props = { companyId: number; companyName: string; currency: string; tierCode?: string | null; featureMatrix?: { features?: Partial<Record<FeatureKey, string>>; limits?: Partial<Record<FeatureKey, number>> } | null };

type TierConfig = {
  name: string; description: string; collaborators: number; environments: number;
  levels: Record<FeatureKey, string>;
  limits: Record<FeatureKey, number>;
};

const TIER_CONFIG: Record<string, TierConfig> = {
  small: {
    name: 'Pequeña', description: 'Control esencial para organizar una empresa pequeña y comenzar a tomar decisiones con información propia.',
    collaborators: 5, environments: 1,
    levels: { simulations: 'Básico', marketing: 'Esencial', crm: 'Esencial', resources: 'Básico', automation: '3 reglas', diagnostics: 'Básico', training: 'Individual', intelligence: 'Resumen ejecutivo' },
    limits: { simulations: 1, marketing: 2, crm: 100, resources: 5, automation: 3, diagnostics: 1, training: 5, intelligence: 5 },
  },
  medium: {
    name: 'Mediana', description: 'Coordinación de varias áreas, seguimiento comercial y planeación de recursos para empresas en expansión.',
    collaborators: 20, environments: 3,
    levels: { simulations: 'Comparativo', marketing: 'Avanzado', crm: 'Seguimiento comercial', resources: 'Planificación', automation: '10 reglas', diagnostics: 'Por áreas', training: 'Por equipos', intelligence: 'Análisis ampliado' },
    limits: { simulations: 3, marketing: 10, crm: 1000, resources: 25, automation: 10, diagnostics: 5, training: 20, intelligence: 25 },
  },
  large: {
    name: 'Grande', description: 'Control ejecutivo de operaciones, análisis de rendimiento y procesos de trabajo para organizaciones complejas.',
    collaborators: 75, environments: 10,
    levels: { simulations: 'Multiescenario', marketing: 'Multicanal', crm: 'Pipeline avanzado', resources: 'Optimización', automation: '50 reglas', diagnostics: 'Integral', training: 'Corporativa', intelligence: 'Ejecutiva' },
    limits: { simulations: 10, marketing: 50, crm: 10000, resources: 100, automation: 50, diagnostics: 20, training: 75, intelligence: 100 },
  },
  multinational: {
    name: 'Multinacional', description: 'Gestión coordinada de múltiples entidades y mercados, con capacidades y condiciones corporativas personalizables.',
    collaborators: 250, environments: 25,
    levels: { simulations: 'Corporativo', marketing: 'Multimercado', crm: 'Multientidad', resources: 'Consolidado', automation: 'Personalizada', diagnostics: 'Multientidad', training: 'Global', intelligence: 'Corporativa' },
    limits: { simulations: 25, marketing: 250, crm: 100000, resources: 500, automation: 200, diagnostics: 120, training: 250, intelligence: 500 },
  },
};

const FEATURES: { key: FeatureKey; label: string; description: string; icon: typeof FlaskConical }[] = [
  { key: 'simulations', label: 'Entornos simulados', description: 'Crea escenarios separados para experimentar sin modificar los datos reales.', icon: FlaskConical },
  { key: 'marketing', label: 'Marketing', description: 'Registra campañas, canales, presupuesto y objetivos comerciales.', icon: Megaphone },
  { key: 'crm', label: 'CRM y clientes', description: 'Organiza prospectos, clientes, oportunidades y seguimientos.', icon: Users },
  { key: 'resources', label: 'Gestión de recursos', description: 'Planea recursos humanos, materiales, tecnológicos y financieros.', icon: Boxes },
  { key: 'automation', label: 'Automatización', description: 'Documenta reglas, condiciones y acciones propuestas para procesos.', icon: Workflow },
  { key: 'diagnostics', label: 'Diagnóstico empresarial', description: 'Evalúa áreas, registra resultados y establece prioridades de mejora.', icon: Target },
  { key: 'training', label: 'Capacitación', description: 'Organiza contenidos, públicos, duración y estado de formación.', icon: GraduationCap },
  { key: 'intelligence', label: 'SIDE Intelligence', description: 'Obtén indicadores y recomendaciones derivadas de los registros de SIDE.', icon: BrainCircuit },
];

const recordTypeByFeature: Record<FeatureKey, string> = {
  simulations: 'simulation_environment', marketing: 'marketing_campaign', crm: 'crm_contact', resources: 'resource_plan',
  automation: 'automation_rule', diagnostics: 'business_diagnosis', training: 'training_item', intelligence: 'business_insight',
};
const statusLabel: Record<string, string> = { draft: 'Borrador', active: 'Activo', planned: 'Planeado', in_progress: 'En curso', completed: 'Completado', paused: 'Pausado', archived: 'Archivado' };
const money = (value: unknown, currency: string) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency || 'MXN', maximumFractionDigits: 0 }).format(Number(value) || 0);

export default function BusinessGrowthSuite400({ companyId, companyName, currency, tierCode, featureMatrix }: Props) {
  const tier = TIER_CONFIG[tierCode || 'small'] || TIER_CONFIG.small;
  const [organizationId, setOrganizationId] = useState('');
  const [records, setRecords] = useState<WorkspaceRecord[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedEnvironment, setSelectedEnvironment] = useState('');
  const [useSimulation, setUseSimulation] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  const environments = useMemo(() => records.filter(r => r.record_type === 'simulation_environment' && r.status !== 'archived'), [records]);
  const realRecords = useMemo(() => records.filter(r => !r.is_simulation && r.record_type !== 'simulation_environment'), [records]);
  const simulatedRecords = useMemo(() => records.filter(r => r.is_simulation && r.record_type !== 'simulation_environment'), [records]);
  const currentFeatureRecords = useMemo(() => activeTab === 'overview' ? [] : records.filter(r => r.feature_key === activeTab && (activeTab !== 'simulations' || r.record_type === 'simulation_environment')), [records, activeTab]);
  const counts = useMemo(() => Object.fromEntries(FEATURES.map(item => [item.key, records.filter(r => r.feature_key === item.key && r.status !== 'archived' && (item.key !== 'simulations' || r.record_type === 'simulation_environment')).length])) as Record<FeatureKey, number>, [records]);
  const featureInfo = FEATURES.find(f => f.key === activeTab);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const { data, error: queryError } = await supabase.from('side_400_workspace_records')
        .select('id,organization_id,record_type,feature_key,title,description,status,payload,is_simulation,simulation_environment_id,created_at')
        .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(2000);
      if (queryError) throw queryError;
      setRecords((data || []) as WorkspaceRecord[]);
      setNotice('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los nuevos módulos.');
    } finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setForm({}); setError(''); setNotice(''); setUseSimulation(false); }, [activeTab]);

  function update(key: string, value: string) { setForm(current => ({ ...current, [key]: value })); }

  function currentLimit(key: FeatureKey) { return Number(featureMatrix?.limits?.[key] ?? tier.limits[key]); }
  function currentLevel(key: FeatureKey) {
    const raw = featureMatrix?.features?.[key];
    if (!raw) return tier.levels[key];
    const labels: Record<string, string> = {
      basic: 'Básico', essential: 'Esencial', comparative: 'Comparativo', advanced: 'Avanzado',
      follow_up: 'Seguimiento comercial', planning: 'Planificación', expanded: 'Ampliado',
      departmental: 'Por departamentos', teams: 'Por equipos', extended: 'Análisis ampliado',
      multi_scenario: 'Multiescenario', multichannel: 'Multicanal', advanced_pipeline: 'Pipeline avanzado',
      optimization: 'Optimización', integral: 'Integral', corporate: 'Corporativo', executive: 'Ejecutivo',
      custom: 'Personalizado', multi_entity: 'Multientidad', consolidated: 'Consolidado', global: 'Global',
      summary: 'Resumen ejecutivo', individual: 'Individual',
    };
    return labels[raw] || raw;
  }
  const scenarioMetrics = useMemo(() => {
    const baseRevenue = Math.max(0, Number(form.baseline_revenue || 0));
    const revenueChange = Number(form.revenue_change_pct || 0) / 100;
    const baseExpenses = Math.max(0, Number(form.baseline_expenses || 0));
    const expenseChange = Number(form.expense_change_pct || 0) / 100;
    const projectedRevenue = Math.max(0, baseRevenue * (1 + revenueChange));
    const projectedExpenses = Math.max(0, baseExpenses * (1 + expenseChange));
    return { baseRevenue, baseExpenses, projectedRevenue, projectedExpenses, baseResult: baseRevenue - baseExpenses, projectedResult: projectedRevenue - projectedExpenses, change: (projectedRevenue - projectedExpenses) - (baseRevenue - baseExpenses) };
  }, [form.baseline_revenue, form.revenue_change_pct, form.baseline_expenses, form.expense_change_pct]);
  function countFor(key: FeatureKey) {
    if (key === 'simulations') return environments.length;
    return records.filter(r => r.feature_key === key && r.status !== 'archived' && r.record_type !== 'simulation_environment').length;
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeTab === 'overview') return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (!organizationId) throw new Error('No se pudo identificar la organización activa.');
      if (activeTab === 'simulations' && environments.length >= currentLimit('simulations')) throw new Error(`Tu licencia ${tier.name} permite ${currentLimit('simulations')} entornos simulados.`);
      if (activeTab !== 'simulations') {
        const count = countFor(activeTab);
        if (count >= currentLimit(activeTab)) throw new Error(`Alcanzaste el límite de ${currentLimit(activeTab)} registros para ${tier.name}.`);
      }
      let payload: Record<string, any> = {};
      let title = form.title?.trim() || '';
      let description = form.description?.trim() || '';
      let isSimulation = activeTab === 'simulations' || useSimulation;
      let environmentId: string | null = activeTab === 'simulations' ? null : (useSimulation ? selectedEnvironment : null);
      if (useSimulation && !selectedEnvironment) throw new Error('Selecciona un entorno simulado antes de guardar.');

      switch (activeTab) {
        case 'simulations':
          if (!title) throw new Error('Escribe un nombre para el entorno simulado.');
          payload = { industry: form.industry || '', scenario_type: form.scenario_type || 'growth', horizon_months: Number(form.horizon_months || 12), assumptions: form.assumptions || '', isolation: 'separate_from_real_data', calculation: scenarioMetrics };
          description = description || 'Entorno aislado para evaluar escenarios hipotéticos.';
          break;
        case 'marketing':
          if (!title) throw new Error('Escribe el nombre de la campaña.');
          payload = { channel: form.channel || 'digital', budget: Number(form.budget || 0), objective: form.objective || '', start_date: form.start_date || null, end_date: form.end_date || null, target_leads: Number(form.target_leads || 0), currency };
          break;
        case 'crm':
          if (!title) throw new Error('Escribe el nombre del contacto o prospecto.');
          payload = { email: form.email || '', phone: form.phone || '', company: form.company || '', stage: form.stage || 'lead', source: form.source || '', estimated_value: Number(form.estimated_value || 0), next_followup: form.next_followup || null, currency };
          break;
        case 'resources':
          if (!title) throw new Error('Escribe el nombre del recurso o iniciativa.');
          payload = { category: form.category || 'material', quantity: Number(form.quantity || 1), unit: form.unit || 'unidad', monthly_cost: Number(form.monthly_cost || 0), efficiency_target: form.efficiency_target || '', responsible: form.responsible || '', currency };
          break;
        case 'automation':
          if (!title) throw new Error('Escribe el nombre de la regla.');
          payload = { trigger: form.trigger || '', action: form.action || '', frequency: form.frequency || 'on_event', enabled: form.enabled === 'true', execution_mode: 'configuration_only' };
          description = description || 'Regla documentada; requiere un servicio de ejecución para automatizar operaciones reales.';
          break;
        case 'diagnostics': {
          if (!title) throw new Error('Escribe el nombre del diagnóstico.');
          const scores = { finance: Number(form.finance || 0), operations: Number(form.operations || 0), marketing: Number(form.marketing_score || 0), people: Number(form.people || 0) };
          const average = Math.round((scores.finance + scores.operations + scores.marketing + scores.people) / 4);
          payload = { scores, average, evaluation_note: form.evaluation_note || '', method: 'self_assessment', generated_recommendations: average < 50 ? ['Priorizar las áreas con menor puntuación y definir responsables.'] : average < 75 ? ['Establecer objetivos medibles y revisar los avances mensualmente.'] : ['Mantener controles y documentar las buenas prácticas.'] };
          break;
        }
        case 'training':
          if (!title) throw new Error('Escribe el título de la capacitación.');
          payload = { audience: form.audience || 'General', format: form.format || 'document', duration_hours: Number(form.duration_hours || 1), owner: form.owner || '', completion_status: form.completion_status || 'planned' };
          break;
        case 'intelligence':
          if (!title) throw new Error('Escribe el título del análisis.');
          payload = { finding: form.finding || '', recommendation: form.recommendation || '', source_scope: 'organization_records', generated_by: 'rule_based_summary', currency };
          break;
        default: throw new Error('Apartado no reconocido.');
      }

      const { error: insertError } = await supabase.from('side_400_workspace_records').insert({
        organization_id: organizationId, record_type: recordTypeByFeature[activeTab], feature_key: activeTab,
        title, description, status: activeTab === 'automation' && form.enabled === 'true' ? 'active' : 'planned',
        payload, is_simulation: isSimulation, simulation_environment_id: environmentId,
      });
      if (insertError) throw insertError;
      setForm({}); setUseSimulation(false); setNotice('Registro guardado. La información simulada permanece separada de los datos reales.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el registro.'); }
    finally { setSaving(false); }
  }

  async function archiveRecord(record: WorkspaceRecord) {
    if (!window.confirm(`¿Archivar "${record.title}"? El registro se conservará en el historial.`)) return;
    setSaving(true); setError('');
    try {
      const { error: updateError } = await supabase.from('side_400_workspace_records').update({ status: 'archived' }).eq('id', record.id).eq('organization_id', organizationId);
      if (updateError) throw updateError;
      await load(); setNotice('Registro archivado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo archivar.'); }
    finally { setSaving(false); }
  }

  function exportRecords() {
    const rows = records.map(record => ({ fecha: record.created_at, modulo: record.feature_key, tipo: record.record_type, titulo: record.title, descripcion: record.description, estado: record.status, simulacion: record.is_simulation ? 'Sí' : 'No', payload: JSON.stringify(record.payload) }));
    const columns = ['fecha','modulo','tipo','titulo','descripcion','estado','simulacion','payload'];
    const csv = [columns.join(','), ...rows.map(row => columns.map(key => `"${String((row as any)[key] ?? '').replace(/"/g, '""')}"`).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `SIDE-4.0.0-${companyName.replace(/[^a-z0-9]/gi, '-')}.csv`; link.click(); URL.revokeObjectURL(url);
  }

  const ruleBasedInsights = useMemo(() => {
    const campaigns = records.filter(r => r.record_type === 'marketing_campaign' && !r.is_simulation && r.status !== 'archived');
    const contacts = records.filter(r => r.record_type === 'crm_contact' && !r.is_simulation && r.status !== 'archived');
    const resources = records.filter(r => r.record_type === 'resource_plan' && !r.is_simulation && r.status !== 'archived');
    const budget = campaigns.reduce((sum, row) => sum + Number(row.payload?.budget || 0), 0);
    const resourceSpend = resources.reduce((sum, row) => sum + Number(row.payload?.monthly_cost || 0), 0);
    const items = [
      campaigns.length ? `Hay ${campaigns.length} campañas registradas con un presupuesto agregado de ${money(budget, currency)}.` : 'Aún no hay campañas reales registradas; el módulo de Marketing está listo para capturar la primera.',
      contacts.length ? `El CRM contiene ${contacts.length} contactos y prospectos; registra una próxima actividad para mantener seguimiento.` : 'El CRM todavía no tiene contactos reales. Añade prospectos para construir el seguimiento comercial.',
      resources.length ? `Se registraron ${resources.length} planes de recursos con un costo mensual agregado de ${money(resourceSpend, currency)}.` : 'No hay planes de recursos registrados; captura personal, materiales o tecnología para revisar la asignación.',
    ];
    if (simulatedRecords.length) items.push(`Existen ${simulatedRecords.length} registros de simulación separados de la operación real.`);
    return items;
  }, [records, currency, simulatedRecords.length]);

  function renderFields() {
    switch (activeTab) {
      case 'simulations': return <>
        <label>Nombre del entorno<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Expansión 2027" /></label>
        <label>Sector o industria<input value={form.industry || ''} onChange={e => update('industry', e.target.value)} placeholder="Comercio, servicios, manufactura…" /></label>
        <label>Tipo de escenario<select value={form.scenario_type || 'growth'} onChange={e => update('scenario_type', e.target.value)}><option value="growth">Crecimiento</option><option value="cost_reduction">Reducción de costos</option><option value="new_market">Nuevo mercado</option><option value="staffing">Cambio de personal</option><option value="inventory">Inventario y capacidad</option></select></label>
        <label>Horizonte (meses)<input type="number" min="1" max="60" value={form.horizon_months || '12'} onChange={e => update('horizon_months', e.target.value)} /></label>
        <label>Ingresos base mensuales ({currency})<input type="number" min="0" step="0.01" value={form.baseline_revenue || '0'} onChange={e => update('baseline_revenue', e.target.value)} /></label>
        <label>Cambio estimado de ingresos (%)<input type="number" step="0.1" value={form.revenue_change_pct || '0'} onChange={e => update('revenue_change_pct', e.target.value)} /></label>
        <label>Gastos base mensuales ({currency})<input type="number" min="0" step="0.01" value={form.baseline_expenses || '0'} onChange={e => update('baseline_expenses', e.target.value)} /></label>
        <label>Cambio estimado de gastos (%)<input type="number" step="0.1" value={form.expense_change_pct || '0'} onChange={e => update('expense_change_pct', e.target.value)} /></label>
        <label className="wide">Supuestos del escenario<textarea value={form.assumptions || ''} onChange={e => update('assumptions', e.target.value)} placeholder="Describe los supuestos que se desean evaluar. No se modificarán datos reales." /></label>
        <div className="wide side-growth-scenario-preview"><b>Resultado estimado del escenario</b><div><span>Resultado base: <strong>{money(scenarioMetrics.baseResult, currency)}</strong></span><span>Resultado proyectado: <strong>{money(scenarioMetrics.projectedResult, currency)}</strong></span><span>Variación estimada: <strong>{money(scenarioMetrics.change, currency)}</strong></span></div><small>Cálculo simple: ingresos proyectados menos gastos proyectados. No es un pronóstico financiero certificado.</small></div>
      </>;
      case 'marketing': return <>
        <label>Nombre de la campaña<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Campaña de temporada" /></label>
        <label>Canal<select value={form.channel || 'digital'} onChange={e => update('channel', e.target.value)}><option value="digital">Digital</option><option value="social">Redes sociales</option><option value="email">Correo</option><option value="events">Eventos</option><option value="traditional">Tradicional</option><option value="mixed">Multicanal</option></select></label>
        <label>Presupuesto ({currency})<input type="number" min="0" step="0.01" value={form.budget || '0'} onChange={e => update('budget', e.target.value)} /></label>
        <label>Prospectos objetivo<input type="number" min="0" value={form.target_leads || '0'} onChange={e => update('target_leads', e.target.value)} /></label>
        <label>Inicio<input type="date" value={form.start_date || ''} onChange={e => update('start_date', e.target.value)} /></label>
        <label>Cierre<input type="date" value={form.end_date || ''} onChange={e => update('end_date', e.target.value)} /></label>
        <label className="wide">Objetivo<textarea value={form.objective || ''} onChange={e => update('objective', e.target.value)} placeholder="Resultado comercial esperado" /></label>
      </>;
      case 'crm': return <>
        <label>Nombre del contacto<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Nombre o razón social" /></label>
        <label>Empresa<input value={form.company || ''} onChange={e => update('company', e.target.value)} /></label>
        <label>Correo<input type="email" value={form.email || ''} onChange={e => update('email', e.target.value)} /></label>
        <label>Teléfono<input value={form.phone || ''} onChange={e => update('phone', e.target.value)} /></label>
        <label>Etapa<select value={form.stage || 'lead'} onChange={e => update('stage', e.target.value)}><option value="lead">Prospecto</option><option value="qualified">Calificado</option><option value="proposal">Propuesta</option><option value="customer">Cliente</option><option value="inactive">Inactivo</option></select></label>
        <label>Valor estimado ({currency})<input type="number" min="0" step="0.01" value={form.estimated_value || '0'} onChange={e => update('estimated_value', e.target.value)} /></label>
        <label>Próximo seguimiento<input type="date" value={form.next_followup || ''} onChange={e => update('next_followup', e.target.value)} /></label>
        <label>Origen<input value={form.source || ''} onChange={e => update('source', e.target.value)} placeholder="Campaña, recomendación…" /></label>
      </>;
      case 'resources': return <>
        <label>Nombre del recurso<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Equipo de producción" /></label>
        <label>Categoría<select value={form.category || 'material'} onChange={e => update('category', e.target.value)}><option value="human">Humano</option><option value="financial">Financiero</option><option value="material">Material</option><option value="technology">Tecnología</option><option value="time">Tiempo / capacidad</option></select></label>
        <label>Cantidad<input type="number" min="0" step="0.01" value={form.quantity || '1'} onChange={e => update('quantity', e.target.value)} /></label>
        <label>Unidad<input value={form.unit || 'unidad'} onChange={e => update('unit', e.target.value)} /></label>
        <label>Costo mensual ({currency})<input type="number" min="0" step="0.01" value={form.monthly_cost || '0'} onChange={e => update('monthly_cost', e.target.value)} /></label>
        <label>Responsable<input value={form.responsible || ''} onChange={e => update('responsible', e.target.value)} /></label>
        <label className="wide">Meta de eficiencia<textarea value={form.efficiency_target || ''} onChange={e => update('efficiency_target', e.target.value)} placeholder="Describe cómo se medirá el aprovechamiento del recurso." /></label>
      </>;
      case 'automation': return <>
        <label>Nombre de la regla<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Aviso de presupuesto al 80 %" /></label>
        <label>Condición o disparador<input value={form.trigger || ''} onChange={e => update('trigger', e.target.value)} placeholder="Cuando el gasto supere el 80 %" /></label>
        <label className="wide">Acción propuesta<textarea value={form.action || ''} onChange={e => update('action', e.target.value)} placeholder="Enviar aviso al responsable" /></label>
        <label>Frecuencia<select value={form.frequency || 'on_event'} onChange={e => update('frequency', e.target.value)}><option value="on_event">Al ocurrir el evento</option><option value="daily">Diaria</option><option value="weekly">Semanal</option><option value="monthly">Mensual</option></select></label>
        <label>Estado<select value={form.enabled || 'false'} onChange={e => update('enabled', e.target.value)}><option value="false">Borrador</option><option value="true">Configurada como activa</option></select></label>
      </>;
      case 'diagnostics': return <>
        <label>Nombre del diagnóstico<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Diagnóstico trimestral" /></label>
        {([['finance','Finanzas'],['operations','Operaciones'],['marketing_score','Marketing'],['people','Personal']] as [string,string][]).map(([key,label]) => <label key={key}>{label} (0–100)<input type="number" min="0" max="100" value={form[key] || '50'} onChange={e => update(key, e.target.value)} /></label>)}
        <label className="wide">Observaciones<textarea value={form.evaluation_note || ''} onChange={e => update('evaluation_note', e.target.value)} /></label>
      </>;
      case 'training': return <>
        <label>Título del contenido<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Inducción al sistema de calidad" /></label>
        <label>Público objetivo<input value={form.audience || ''} onChange={e => update('audience', e.target.value)} placeholder="Administración, ventas…" /></label>
        <label>Formato<select value={form.format || 'document'} onChange={e => update('format', e.target.value)}><option value="document">Documento</option><option value="workshop">Taller</option><option value="video">Video</option><option value="course">Curso</option></select></label>
        <label>Duración (horas)<input type="number" min="0.5" step="0.5" value={form.duration_hours || '1'} onChange={e => update('duration_hours', e.target.value)} /></label>
        <label>Responsable<input value={form.owner || ''} onChange={e => update('owner', e.target.value)} /></label>
        <label>Estado<select value={form.completion_status || 'planned'} onChange={e => update('completion_status', e.target.value)}><option value="planned">Planeado</option><option value="in_progress">En curso</option><option value="completed">Completado</option></select></label>
      </>;
      case 'intelligence': return <>
        <label>Título del análisis<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Revisión comercial del mes" /></label>
        <label className="wide">Hallazgo<textarea value={form.finding || ''} onChange={e => update('finding', e.target.value)} placeholder="Describe el hallazgo basado en los datos disponibles." /></label>
        <label className="wide">Recomendación<textarea value={form.recommendation || ''} onChange={e => update('recommendation', e.target.value)} placeholder="Acción sugerida y responsable." /></label>
      </>;
      default: return null;
    }
  }

  return <div className="side-growth-suite">
    <section className="side-growth-hero">
      <div className="side-growth-hero-copy"><span className="side-growth-kicker">SIDE 4.0.0 · CRECIMIENTO E INTELIGENCIA</span><h2>Centro de crecimiento empresarial</h2><p>Marketing, clientes, recursos, simulación y análisis conectados al espacio de {companyName}.</p><div className="side-growth-tier"><Building2 size={15}/> Licencia {tier.name} <span>·</span> {tier.description}</div></div>
      <div className="side-growth-hero-mark"><BrainCircuit size={42}/><span>IDEAR · SIMULAR · MEJORAR</span></div>
    </section>
    <nav className="side-growth-tabs" aria-label="Módulos de crecimiento">
      <button type="button" className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}><BarChart3 size={16}/> Resumen</button>
      {FEATURES.map(item => { const Icon = item.icon; return <button type="button" key={item.key} className={activeTab === item.key ? 'active' : ''} onClick={() => setActiveTab(item.key)}><Icon size={16}/> {item.label}</button>; })}
    </nav>
    {error && <div className="side-growth-alert error"><CircleAlert size={17}/><span>{error}</span></div>}
    {notice && <div className="side-growth-alert success"><CheckCircle2 size={17}/><span>{notice}</span></div>}
    {loading ? <section className="card side-growth-loading"><RefreshCw className="spin"/> Cargando módulos y registros de la empresa…</section> : <>
      {activeTab === 'overview' && <>
        <section className="side-growth-kpis">
          <article><span>Entornos simulados</span><strong>{environments.length} / {currentLimit('simulations')}</strong><small>Escenarios de prueba aislados</small></article>
          <article><span>Campañas</span><strong>{counts.marketing} / {currentLimit('marketing')}</strong><small>Marketing registrado</small></article>
          <article><span>Contactos CRM</span><strong>{counts.crm} / {currentLimit('crm')}</strong><small>Prospectos y clientes</small></article>
          <article><span>Planes de recursos</span><strong>{counts.resources} / {currentLimit('resources')}</strong><small>Asignación registrada</small></article>
        </section>
        <section className="side-growth-overview-grid">
          <article className="card"><div className="section-title"><Activity/><h3>Capacidad de tu licencia</h3></div><p className="muted">Los módulos se habilitan por nivel. Los límites se verifican también en Supabase al guardar registros.</p>{FEATURES.map(item => <div className="side-growth-level-row" key={item.key}><span>{item.label}</span><strong>{currentLevel(item.key)}</strong><small>{counts[item.key]} / {currentLimit(item.key)}</small></div>)}</article>
          <article className="card"><div className="section-title"><Lightbulb/><h3>Recomendaciones basadas en tus registros</h3></div><div className="side-growth-insights">{ruleBasedInsights.map((item, index) => <p key={index}><ArrowRight size={15}/>{item}</p>)}</div><p className="side-growth-note">SIDE Intelligence 4.0 genera resúmenes mediante reglas locales sobre los registros de esta organización. No utiliza un modelo de IA externo ni inventa métricas faltantes.</p><button type="button" className="secondary" onClick={() => setActiveTab('intelligence')}>Abrir SIDE Intelligence</button></article>
        </section>
        <section className="card"><div className="section-title"><FlaskConical/><h3>Datos reales y simulados permanecen separados</h3></div><div className="side-growth-split"><div><b>{realRecords.length}</b><span>Registros reales</span></div><div><b>{simulatedRecords.length}</b><span>Registros simulados</span></div></div><p className="muted">Los registros simulados siempre se asocian a un entorno de prueba. No actualizan los indicadores ni los datos de operación real de SIDE.</p><div className="side-growth-actions"><button type="button" onClick={() => setActiveTab('simulations')}>Administrar entornos</button><button type="button" className="secondary" onClick={exportRecords}><Download size={15}/> Exportar registros</button></div></section>
      </>}
      {activeTab !== 'overview' && featureInfo && <>
        <section className="side-growth-feature-head"><div><span className="side-growth-kicker">{currentLevel(activeTab)}</span><h3>{featureInfo.label}</h3><p>{featureInfo.description}</p></div><div className="side-growth-usage"><strong>{counts[activeTab]} / {currentLimit(activeTab)}</strong><span>registros disponibles en tu licencia</span></div></section>
        {activeTab !== 'simulations' && <div className="side-growth-simulation-switch"><label><input type="checkbox" checked={useSimulation} onChange={e => setUseSimulation(e.target.checked)}/> Guardar como dato simulado</label>{useSimulation && <select value={selectedEnvironment} onChange={e => setSelectedEnvironment(e.target.value)}><option value="">Selecciona entorno de prueba</option>{environments.map(env => <option key={env.id} value={env.id}>{env.title}</option>)}</select>}</div>}
        <section className="side-growth-work-grid">
          <article className="card"><div className="section-title"><Plus/><h3>{activeTab === 'simulations' ? 'Crear entorno' : `Nuevo registro · ${featureInfo.label}`}</h3></div><form className="side-growth-form" onSubmit={saveRecord}><div className="form-grid">{renderFields()}</div><div className="side-growth-form-actions"><button type="submit" disabled={saving}><Save size={16}/>{saving ? 'Guardando…' : 'Guardar registro'}</button><button type="button" className="secondary" onClick={() => setForm({})}><X size={15}/> Limpiar</button></div></form>{activeTab === 'automation' && <p className="side-growth-note">Las reglas se registran y administran en SIDE. La ejecución automática requiere integrar un servicio de tareas o eventos; este módulo no ejecuta acciones externas por sí solo.</p>}</article>
          <article className="card"><div className="section-title"><Activity/><h3>{activeTab === 'simulations' ? 'Entornos disponibles' : 'Registros recientes'}</h3><span className="side-growth-count">{currentFeatureRecords.length}</span></div><div className="side-growth-record-list">{currentFeatureRecords.map(record => <article className="side-growth-record" key={record.id}><div><b>{record.title}</b><span>{statusLabel[record.status] || record.status} · {new Date(record.created_at).toLocaleDateString('es-MX')} {record.is_simulation && <em>SIMULACIÓN</em>}</span>{record.description && <p>{record.description}</p>}<small>{activeTab === 'simulations' ? `${record.payload?.industry || 'Sector no definido'} · ${record.payload?.horizon_months || 12} meses · Resultado: ${money(record.payload?.calculation?.projectedResult || 0, currency)}` : Object.entries(record.payload || {}).filter(([key]) => !['method','generated_by','source_scope','execution_mode'].includes(key)).slice(0, 3).map(([key, value]) => `${key}: ${String(value ?? '—')}`).join(' · ')}</small></div><button type="button" className="danger small" onClick={() => void archiveRecord(record)} disabled={saving || record.status === 'archived'} title="Archivar"><Trash2 size={14}/></button></article>)}{!currentFeatureRecords.length && <p className="muted">Todavía no hay registros en este apartado.</p>}</div></article>
        </section>
      </>}
    </>}
  </div>;
}
