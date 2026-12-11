import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity, ArrowRight, BarChart3, BrainCircuit, Boxes, Building2, CheckCircle2,
  CircleAlert, Download, FlaskConical, GraduationCap, Lightbulb, Megaphone,
  Plus, RefreshCw, Save, Target, Trash2, Users, Workflow, X, FileText,
  CalendarClock, Gauge, GitBranch, PlugZap, Award, Check, ChevronRight,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './business-growth-410.css';

type FeatureKey = 'simulations' | 'marketing' | 'crm' | 'resources' | 'automation' | 'diagnostics' | 'training' | 'intelligence';
type CapabilityKey = 'marketing_roi' | 'crm_quotes' | 'crm_pipeline' | 'resource_optimization' | 'automation_execution' | 'training_assessments' | 'scenario_comparison' | 'audit_export' | 'integration_catalog';
type TabKey = 'overview' | 'performance' | 'audit' | 'integrations' | FeatureKey;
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
type AuditRow = { id: string; action: string; record_type: string; record_title: string; actor_user_id: string | null; created_at: string; change_summary: string | null };
type IntegrationRow = { id: string; provider: string; display_name: string; status: string; updated_at: string };
type TrainingResult = { id: string; training_record_id: string; score: number; passed: boolean; certificate_code: string | null; completed_at: string };
type Props = { companyId: number; companyName: string; currency: string; tierCode?: string | null; featureMatrix?: { features?: Partial<Record<FeatureKey, string>>; limits?: Partial<Record<FeatureKey, number>>; capabilities?: Partial<Record<CapabilityKey, boolean>> } | null };

type TierConfig = {
  name: string; description: string; collaborators: number; environments: number;
  levels: Record<FeatureKey, string>;
  limits: Record<FeatureKey, number>;
  capabilities: Record<CapabilityKey, boolean>;
};

const TIER_CONFIG: Record<string, TierConfig> = {
  small: {
    name: 'Pequeña', description: 'Control esencial para organizar una empresa pequeña y comenzar a tomar decisiones con información propia.',
    collaborators: 5, environments: 1,
    levels: { simulations: 'Básico', marketing: 'Esencial', crm: 'Esencial', resources: 'Básico', automation: '3 reglas', diagnostics: 'Básico', training: 'Individual', intelligence: 'Resumen ejecutivo' },
    limits: { simulations: 1, marketing: 2, crm: 100, resources: 5, automation: 3, diagnostics: 1, training: 5, intelligence: 5 },
    capabilities: { marketing_roi: false, crm_quotes: false, crm_pipeline: false, resource_optimization: false, automation_execution: false, training_assessments: false, scenario_comparison: false, audit_export: false, integration_catalog: true },
  },
  medium: {
    name: 'Mediana', description: 'Coordinación de varias áreas, seguimiento comercial y planeación de recursos para empresas en expansión.',
    collaborators: 20, environments: 3,
    levels: { simulations: 'Comparativo', marketing: 'Avanzado', crm: 'Seguimiento comercial', resources: 'Planificación', automation: '10 reglas', diagnostics: 'Por áreas', training: 'Por equipos', intelligence: 'Análisis ampliado' },
    limits: { simulations: 3, marketing: 10, crm: 1000, resources: 25, automation: 10, diagnostics: 5, training: 20, intelligence: 25 },
    capabilities: { marketing_roi: true, crm_quotes: true, crm_pipeline: true, resource_optimization: false, automation_execution: true, training_assessments: true, scenario_comparison: true, audit_export: true, integration_catalog: true },
  },
  large: {
    name: 'Grande', description: 'Control ejecutivo de operaciones, análisis de rendimiento y procesos de trabajo para organizaciones complejas.',
    collaborators: 75, environments: 10,
    levels: { simulations: 'Multiescenario', marketing: 'Multicanal', crm: 'Pipeline avanzado', resources: 'Optimización', automation: '50 reglas', diagnostics: 'Integral', training: 'Corporativa', intelligence: 'Ejecutiva' },
    limits: { simulations: 10, marketing: 50, crm: 10000, resources: 100, automation: 50, diagnostics: 20, training: 75, intelligence: 100 },
    capabilities: { marketing_roi: true, crm_quotes: true, crm_pipeline: true, resource_optimization: true, automation_execution: true, training_assessments: true, scenario_comparison: true, audit_export: true, integration_catalog: true },
  },
  multinational: {
    name: 'Multinacional', description: 'Gestión coordinada de múltiples entidades y mercados, con capacidades y condiciones corporativas personalizables.',
    collaborators: 250, environments: 25,
    levels: { simulations: 'Corporativo', marketing: 'Multimercado', crm: 'Multientidad', resources: 'Consolidado', automation: 'Personalizada', diagnostics: 'Multientidad', training: 'Global', intelligence: 'Corporativa' },
    limits: { simulations: 25, marketing: 250, crm: 100000, resources: 500, automation: 200, diagnostics: 120, training: 250, intelligence: 500 },
    capabilities: { marketing_roi: true, crm_quotes: true, crm_pipeline: true, resource_optimization: true, automation_execution: true, training_assessments: true, scenario_comparison: true, audit_export: true, integration_catalog: true },
  },
};

const FEATURES: { key: FeatureKey; label: string; description: string; icon: typeof FlaskConical }[] = [
  { key: 'simulations', label: 'Entornos simulados', description: 'Crea escenarios separados para experimentar sin modificar los datos reales.', icon: FlaskConical },
  { key: 'marketing', label: 'Marketing', description: 'Registra campañas, canales, presupuesto y objetivos comerciales.', icon: Megaphone },
  { key: 'crm', label: 'CRM y clientes', description: 'Organiza prospectos, clientes, oportunidades y seguimientos.', icon: Users },
  { key: 'resources', label: 'Gestión de recursos', description: 'Planea recursos humanos, materiales, tecnológicos y financieros.', icon: Boxes },
  { key: 'automation', label: 'Automatización', description: 'Configura reglas, evalúa eventos y genera notificaciones programadas cuando pg_cron está activo.', icon: Workflow },
  { key: 'diagnostics', label: 'Diagnóstico empresarial', description: 'Evalúa áreas, registra resultados y establece prioridades de mejora.', icon: Target },
  { key: 'training', label: 'Capacitación', description: 'Organiza contenidos, públicos, duración y estado de formación.', icon: GraduationCap },
  { key: 'intelligence', label: 'SIDE Intelligence', description: 'Consulta indicadores, tendencias lineales sencillas, alertas y recomendaciones basadas en los registros de SIDE.', icon: BrainCircuit },
];

const recordTypeByFeature: Record<FeatureKey, string> = {
  simulations: 'simulation_environment', marketing: 'marketing_campaign', crm: 'crm_contact', resources: 'resource_plan',
  automation: 'automation_rule', diagnostics: 'business_diagnosis', training: 'training_item', intelligence: 'business_insight',
};
const statusLabel: Record<string, string> = { draft: 'Borrador', active: 'Activo', planned: 'Planeado', in_progress: 'En curso', completed: 'Completado', paused: 'Pausado', archived: 'Archivado' };
const money = (value: unknown, currency: string) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency || 'MXN', maximumFractionDigits: 0 }).format(Number(value) || 0);

// Las pestañas de resumen, rendimiento, auditoría e integraciones no representan
// módulos con cuotas de registros. Esta guarda estrecha el tipo antes de guardar.
function isFeatureTab(tab: TabKey): tab is FeatureKey {
  return FEATURES.some(feature => feature.key === tab);
}

export default function BusinessGrowthSuite410({ companyId, companyName, currency, tierCode, featureMatrix }: Props) {
  const [liveLicense, setLiveLicense] = useState<{ tier_code?: string; feature_matrix?: Props['featureMatrix'] } | null>(null);
  const effectiveTierCode = liveLicense?.tier_code || tierCode || 'small';
  const effectiveFeatureMatrix = liveLicense?.feature_matrix || featureMatrix;
  const tier = TIER_CONFIG[effectiveTierCode] || TIER_CONFIG.small;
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
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [trainingResults, setTrainingResults] = useState<TrainingResult[]>([]);
  const [assessmentRecord, setAssessmentRecord] = useState<WorkspaceRecord | null>(null);
  const [assessmentAnswer, setAssessmentAnswer] = useState('');
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [runningRules, setRunningRules] = useState(false);

  const environments = useMemo(() => records.filter(r => r.record_type === 'simulation_environment' && r.status !== 'archived'), [records]);
  const realRecords = useMemo(() => records.filter(r => !r.is_simulation && r.record_type !== 'simulation_environment'), [records]);
  const simulatedRecords = useMemo(() => records.filter(r => r.is_simulation && r.record_type !== 'simulation_environment'), [records]);
  const currentFeatureRecords = useMemo(() => { const feature = FEATURES.find(f => f.key === activeTab); return feature ? records.filter(r => r.feature_key === feature.key && (feature.key !== 'simulations' || r.record_type === 'simulation_environment')) : []; }, [records, activeTab]);
  const counts = useMemo(() => Object.fromEntries(FEATURES.map(item => [item.key, records.filter(r => r.feature_key === item.key && r.status !== 'archived' && (item.key !== 'simulations' || r.record_type === 'simulation_environment')).length])) as Record<FeatureKey, number>, [records]);
  const featureInfo = FEATURES.find(f => f.key === activeTab);
  const hasCapability = (key: CapabilityKey) => Boolean(effectiveFeatureMatrix?.capabilities?.[key] ?? tier.capabilities[key]);
  const activeCampaigns = records.filter(r => r.record_type === 'marketing_campaign' && !r.is_simulation && r.status !== 'archived');
  const activeContacts = records.filter(r => r.record_type === 'crm_contact' && !r.is_simulation && r.status !== 'archived');
  const activeResources = records.filter(r => r.record_type === 'resource_plan' && !r.is_simulation && r.status !== 'archived');
  const marketingMetrics = useMemo(() => {
    const spend = activeCampaigns.reduce((sum, row) => sum + Number(row.payload?.actual_spend || 0), 0);
    const leads = activeCampaigns.reduce((sum, row) => sum + Number(row.payload?.leads_generated || 0), 0);
    const conversions = activeCampaigns.reduce((sum, row) => sum + Number(row.payload?.conversions || 0), 0);
    const revenue = activeCampaigns.reduce((sum, row) => sum + Number(row.payload?.attributed_revenue || 0), 0);
    return { spend, leads, conversions, revenue, roi: spend > 0 ? ((revenue - spend) / spend) * 100 : null, cpl: leads > 0 ? spend / leads : null, conversionRate: leads > 0 ? (conversions / leads) * 100 : null };
  }, [activeCampaigns]);
  const resourceMetrics = useMemo(() => {
    const utilization = activeResources.map(row => Number(row.payload?.utilization_pct)).filter(value => Number.isFinite(value));
    return { monthlyCost: activeResources.reduce((sum,row) => sum + Number(row.payload?.monthly_cost || 0),0), averageUtilization: utilization.length ? utilization.reduce((a,b)=>a+b,0)/utilization.length : null, underused: utilization.filter(value=>value<60).length };
  }, [activeResources]);
  const pipelineCounts = useMemo(() => ({
    lead: activeContacts.filter(r => (r.payload?.stage || 'lead') === 'lead').length,
    qualified: activeContacts.filter(r => r.payload?.stage === 'qualified').length,
    proposal: activeContacts.filter(r => r.payload?.stage === 'proposal').length,
    customer: activeContacts.filter(r => r.payload?.stage === 'customer').length,
    inactive: activeContacts.filter(r => r.payload?.stage === 'inactive').length,
  }), [activeContacts]);
  const departmentMetrics = useMemo(() => {
    const grouped = new Map<string, { department: string; resources: number; monthlyCost: number; utilizationTotal: number; utilizationCount: number; campaigns: number; crmContacts: number }>();
    const get = (name: string) => {
      const key = name.trim() || 'Sin departamento';
      if (!grouped.has(key)) grouped.set(key, { department: key, resources: 0, monthlyCost: 0, utilizationTotal: 0, utilizationCount: 0, campaigns: 0, crmContacts: 0 });
      return grouped.get(key)!;
    };
    activeResources.forEach(row => { const item = get(String(row.payload?.assigned_department || '')); item.resources += 1; item.monthlyCost += Number(row.payload?.monthly_cost || 0); const pct = Number(row.payload?.utilization_pct); if (Number.isFinite(pct)) { item.utilizationTotal += pct; item.utilizationCount += 1; } });
    activeCampaigns.forEach(row => get(String(row.payload?.department || 'Marketing')).campaigns += 1);
    activeContacts.forEach(row => get(String(row.payload?.department || 'Comercial')).crmContacts += 1);
    return [...grouped.values()].map(item => ({ ...item, averageUtilization: item.utilizationCount ? item.utilizationTotal / item.utilizationCount : null })).sort((a,b) => b.monthlyCost-a.monthlyCost);
  }, [activeResources, activeCampaigns, activeContacts]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const entitlementResult = await supabase.rpc('side_31_get_license_entitlements', { p_organization_id: orgId });
      if (!entitlementResult.error && entitlementResult.data) {
        const live = entitlementResult.data as { tier_code?: string; feature_matrix?: Props['featureMatrix'] };
        setLiveLicense(live);
      }
      const { data, error: queryError } = await supabase.from('side_400_workspace_records')
        .select('id,organization_id,record_type,feature_key,title,description,status,payload,is_simulation,simulation_environment_id,created_at')
        .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(2000);
      if (queryError) throw queryError;
      setRecords((data || []) as WorkspaceRecord[]);
      const [auditResult, integrationResult, trainingResult] = await Promise.all([
        supabase.from('side_410_audit_log').select('id,action,record_type,record_title,actor_user_id,created_at,change_summary').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
        supabase.from('side_410_integrations').select('id,provider,display_name,status,updated_at').eq('organization_id', orgId).order('display_name'),
        supabase.from('side_410_training_results').select('id,training_record_id,score,passed,certificate_code,completed_at').eq('organization_id', orgId).order('completed_at', { ascending: false }).limit(100),
      ]);
      if (auditResult.error) throw new Error(`No se pudo cargar la auditoría. Ejecuta la migración SIDE 4.1.0: ${auditResult.error.message}`);
      if (integrationResult.error) throw integrationResult.error;
      if (trainingResult.error) throw trainingResult.error;
      setAuditRows((auditResult.data || []) as AuditRow[]);
      setIntegrations((integrationResult.data || []) as IntegrationRow[]);
      setTrainingResults((trainingResult.data || []) as TrainingResult[]);
      setNotice('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los nuevos módulos.');
    } finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId) return undefined;
    const channel = supabase.channel(`side-41-license-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'side_organization_subscriptions', filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);
  useEffect(() => { setForm({}); setError(''); setNotice(''); setUseSimulation(false); }, [activeTab]);

  function update(key: string, value: string) { setForm(current => ({ ...current, [key]: value })); }

  function currentLimit(key: FeatureKey) { return Number(effectiveFeatureMatrix?.limits?.[key] ?? tier.limits[key]); }
  function requireCapability(key: CapabilityKey, label: string) {
    if (!hasCapability(key)) {
      const requiredTier = key === 'resource_optimization' ? 'Grande' : 'Mediana';
      throw new Error(`${label} está disponible desde la licencia ${requiredTier}. Actualiza tu plan para utilizar esta herramienta.`);
    }
  }
  function currentLevel(key: FeatureKey) {
    const raw = effectiveFeatureMatrix?.features?.[key];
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
    // Solo las ocho pestañas funcionales admiten registros y cuotas.
    // overview/performance/audit/integrations son vistas, no FeatureKey.
    if (!isFeatureTab(activeTab)) return;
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
          payload = { channel: form.channel || 'digital', budget: Number(form.budget || 0), actual_spend: Number(form.actual_spend || 0), objective: form.objective || '', start_date: form.start_date || null, end_date: form.end_date || null, target_leads: Number(form.target_leads || 0), leads_generated: Number(form.leads_generated || 0), conversions: Number(form.conversions || 0), attributed_revenue: Number(form.attributed_revenue || 0), campaign_status: form.campaign_status || 'planned', currency };
          if (Number(form.actual_spend || 0) > 0 || Number(form.attributed_revenue || 0) > 0) requireCapability('marketing_roi', 'Medición avanzada de marketing');
          break;
        case 'crm':
          if (!title) throw new Error('Escribe el nombre del contacto o prospecto.');
          payload = { email: form.email || '', phone: form.phone || '', company: form.company || '', stage: form.stage || 'lead', source: form.source || '', estimated_value: Number(form.estimated_value || 0), probability_pct: Number(form.probability_pct || 0), next_followup: form.next_followup || null, quote_reference: form.quote_reference || '', quote_amount: Number(form.quote_amount || 0), quote_expiration: form.quote_expiration || null, notes: form.notes || '', currency };
          if (Number(form.quote_amount || 0) > 0 || form.quote_reference) requireCapability('crm_quotes', 'Cotizaciones CRM');
          break;
        case 'resources':
          if (!title) throw new Error('Escribe el nombre del recurso o iniciativa.');
          payload = { category: form.category || 'material', quantity: Number(form.quantity || 1), unit: form.unit || 'unidad', monthly_cost: Number(form.monthly_cost || 0), efficiency_target: form.efficiency_target || '', responsible: form.responsible || '', assigned_department: form.assigned_department || '', capacity: Number(form.capacity || 0), used_capacity: Number(form.used_capacity || 0), utilization_pct: Number(form.utilization_pct || 0), start_date: form.resource_start || null, end_date: form.resource_end || null, currency };
          if (Number(form.utilization_pct || 0) > 0) requireCapability('resource_optimization', 'Optimización avanzada de recursos');
          break;
        case 'automation':
          if (!title) throw new Error('Escribe el nombre de la regla.');
          payload = { trigger: form.trigger || '', trigger_code: form.trigger_code || 'overdue_followup', threshold_pct: Number(form.threshold_pct || 100), action: form.action || '', frequency: form.frequency || 'on_demand', enabled: form.enabled === 'true', execution_mode: 'manual_or_event_evaluation' };
          if (form.enabled === 'true') requireCapability('automation_execution', 'Ejecución de reglas de automatización');
          description = description || 'Regla operativa evaluada al solicitar la ejecución desde SIDE. No ejecuta acciones externas.';
          break;
        case 'diagnostics': {
          if (!title) throw new Error('Escribe el nombre del diagnóstico.');
          const scores = { finance: Number(form.finance || 0), operations: Number(form.operations || 0), marketing: Number(form.marketing_score || 0), people: Number(form.people || 0) };
          const average = Math.round((scores.finance + scores.operations + scores.marketing + scores.people) / 4);
          const dimensions = [{ key: 'finance', label: 'Finanzas', score: scores.finance }, { key: 'operations', label: 'Operaciones', score: scores.operations }, { key: 'marketing', label: 'Marketing', score: scores.marketing }, { key: 'people', label: 'Personal', score: scores.people }];
          const actionPlan = dimensions.filter(item => item.score < 75).sort((a,b)=>a.score-b.score).map((item,index)=>({ priority: item.score < 50 ? 'high' : 'medium', area: item.label, action: `Definir una acción correctiva para ${item.label.toLowerCase()} y revisar el indicador en 30 días.`, owner: form.action_owner || 'Responsable por asignar', due_date: form.action_due_date || null, order: index + 1 }));
          payload = { scores, average, evaluation_note: form.evaluation_note || '', method: 'self_assessment', action_plan: actionPlan, generated_recommendations: actionPlan.map(item=>item.action) };
          break;
        }
        case 'training':
          if (!title) throw new Error('Escribe el título de la capacitación.');
          const assessmentQuestion = form.assessment_question?.trim() || '';
          const assessment = assessmentQuestion ? { question: assessmentQuestion, options: [form.option_a || '', form.option_b || '', form.option_c || '', form.option_d || ''], passing_score: Number(form.passing_score || 80) } : null;
          if (assessment) { requireCapability('training_assessments', 'Evaluaciones y certificados de capacitación'); if (assessment.options.some(option => !option.trim())) throw new Error('Completa las cuatro opciones de la evaluación.'); }
          payload = { audience: form.audience || 'General', format: form.format || 'document', duration_hours: Number(form.duration_hours || 1), owner: form.owner || '', completion_status: form.completion_status || 'planned', assessment };
          break;
        case 'intelligence':
          if (!title) throw new Error('Escribe el título del análisis.');
          payload = { finding: form.finding || '', recommendation: form.recommendation || '', source_scope: 'organization_records', generated_by: 'rule_based_summary', currency };
          break;
        default: throw new Error('Apartado no reconocido.');
      }

      const { data: savedRecord, error: insertError } = await supabase.from('side_400_workspace_records').insert({
        organization_id: organizationId, record_type: recordTypeByFeature[activeTab], feature_key: activeTab,
        title, description, status: activeTab === 'automation' && form.enabled === 'true' ? 'active' : 'planned',
        payload, is_simulation: isSimulation, simulation_environment_id: environmentId,
      }).select('id').single();
      if (insertError) throw insertError;
      if (activeTab === 'training' && payload.assessment && savedRecord?.id) {
        const { error: keyError } = await supabase.rpc('side_41_set_training_assessment_key', { p_training_record_id: savedRecord.id, p_correct_option: form.correct_option || 'A' });
        if (keyError) {
          await supabase.from('side_400_workspace_records').update({ status: 'archived' }).eq('id', savedRecord.id).eq('organization_id', organizationId);
          throw new Error(`El curso se archivó porque no se pudo proteger la respuesta correcta. Revisa la migración 4.1.0: ${keyError.message}`);
        }
      }
      let reminderNotice = '';
      if (activeTab === 'crm' && form.next_followup && !isSimulation) {
        try {
          const { data: userId, error: userError } = await supabase.rpc('side_current_user_id');
          if (userError) throw userError;
          const { error: calendarError } = await supabase.from('side_28_calendar_events').insert({ organization_id: organizationId, title: `Seguimiento CRM: ${title}`, description: `Seguimiento comercial de ${title}.`, event_type: 'reminder', starts_at: new Date(`${form.next_followup}T09:00:00`).toISOString(), created_by: String(userId) });
          if (calendarError) throw calendarError;
        } catch { reminderNotice = ' El contacto quedó guardado, pero no se pudo crear el recordatorio del calendario.'; }
      }
      if (activeTab === 'marketing' && form.start_date && !isSimulation) {
        try {
          const { data: userId, error: userError } = await supabase.rpc('side_current_user_id');
          if (userError) throw userError;
          const startsAt = new Date(`${form.start_date}T09:00:00`).toISOString();
          const endsAt = form.end_date ? new Date(`${form.end_date}T17:00:00`).toISOString() : null;
          const { error: calendarError } = await supabase.from('side_28_calendar_events').insert({ organization_id: organizationId, title: `Campaña: ${title}`, description: `Inicio de campaña de marketing. ${description}`.trim(), event_type: 'milestone', starts_at: startsAt, ends_at: endsAt, created_by: String(userId) });
          if (calendarError) throw calendarError;
        } catch { reminderNotice += ' La campaña se guardó, pero no se pudo agregar al calendario.'; }
      }
      setForm({}); setUseSimulation(false); setNotice(`Registro guardado. La información simulada permanece separada de los datos reales.${reminderNotice}`);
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

  async function advanceCrmStage(record: WorkspaceRecord) {
    const stages = ['lead', 'qualified', 'proposal', 'customer'];
    const current = String(record.payload?.stage || 'lead');
    const next = stages[Math.min(stages.indexOf(current) + 1, stages.length - 1)];
    if (current === next) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('side_400_workspace_records')
        .update({ payload: { ...record.payload, stage: next, stage_updated_at: new Date().toISOString() } })
        .eq('id', record.id).eq('organization_id', organizationId);
      if (updateError) throw updateError;
      await load(); setNotice(`Oportunidad ${record.title} movida a ${next}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la etapa.'); }
    finally { setSaving(false); }
  }

  async function runAutomationRules() {
    if (!hasCapability('automation_execution')) { setError('La ejecución de reglas está disponible desde la licencia Mediana.'); return; }
    setRunningRules(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_41_execute_automation_rules', { p_organization_id: organizationId });
      if (rpcError) throw rpcError;
      const created = Number((data as any)?.notifications_created ?? data ?? 0);
      await load(); setNotice(`Evaluación terminada. Se generaron ${created} notificaciones internas.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron evaluar las reglas.'); }
    finally { setRunningRules(false); }
  }

  async function submitTrainingAssessment() {
    if (!assessmentRecord || !assessmentAnswer) return;
    setAssessmentBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_41_submit_training_assessment', {
        p_training_record_id: assessmentRecord.id, p_answer: assessmentAnswer,
      });
      if (rpcError) throw rpcError;
      const result = data as { score?: number; passed?: boolean; certificate_code?: string | null };
      setAssessmentRecord(null); setAssessmentAnswer('');
      setNotice(result.passed ? `Evaluación aprobada (${result.score}%). Certificado: ${result.certificate_code || 'registrado'}.` : `Evaluación registrada (${result.score}%). Puedes volver a intentarlo cuando hayas repasado el contenido.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo registrar la evaluación.'); }
    finally { setAssessmentBusy(false); }
  }

  async function requestIntegration(provider: string, displayName: string) {
    if (!hasCapability('integration_catalog')) { setError('El catálogo de integraciones no está disponible para esta licencia.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: saveError } = await supabase.from('side_410_integrations').upsert({ organization_id: organizationId, provider, display_name: displayName, status: 'requested', metadata: { requested_from: 'SIDE_4_1_0' } }, { onConflict: 'organization_id,provider' });
      if (saveError) throw saveError;
      await load(); setNotice(`Se registró la solicitud de configuración de ${displayName}. No se almacenaron credenciales.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo registrar la integración.'); }
    finally { setSaving(false); }
  }

  function exportTrainingCertificate(result: TrainingResult) {
    if (!result.passed || !result.certificate_code) return;
    const training = records.find(record => record.id === result.training_record_id);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    doc.setDrawColor(8, 127, 157); doc.setLineWidth(3); doc.roundedRect(28, 28, width - 56, height - 56, 12, 12);
    doc.setTextColor(11, 54, 90); doc.setFont('helvetica', 'bold'); doc.setFontSize(28); doc.text('SIDE · CERTIFICADO DE CAPACITACIÓN', width / 2, 120, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.text('Se hace constar que', width / 2, 175, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(22); doc.text('Participante de la organización', width / 2, 218, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.text(`ha aprobado la capacitación: ${training?.title || 'Capacitación SIDE'}`, width / 2, 260, { align: 'center' });
    doc.text(`Resultado: ${result.score}% · Fecha: ${new Date(result.completed_at).toLocaleDateString('es-MX')}`, width / 2, 294, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(`Folio de verificación: ${result.certificate_code}`, width / 2, 344, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(companyName, width / 2, 390, { align: 'center' });
    doc.save(`SIDE-Certificado-${result.certificate_code}.pdf`);
  }

  function exportExecutivePdf() {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 54;
    const line = (text: string, size = 10, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
      const wrapped = doc.splitTextToSize(text, pageWidth - 88);
      if (y + wrapped.length * (size + 5) > 780) { doc.addPage(); y = 54; }
      doc.text(wrapped, 44, y); y += wrapped.length * (size + 5) + 8;
    };
    doc.setFillColor(12, 42, 67); doc.rect(0, 0, pageWidth, 110, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text('SIDE · INFORME EJECUTIVO', 44, 52);
    doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(companyName, 44, 76); doc.text(new Date().toLocaleString('es-MX'), 44, 93);
    doc.setTextColor(30, 52, 72); y = 140;
    line(`Licencia: ${tier.name}`, 12, true);
    line(`Marketing: inversión ${money(marketingMetrics.spend, currency)}; ingresos atribuidos ${money(marketingMetrics.revenue, currency)}; ROI ${marketingMetrics.roi === null ? 'sin datos' : `${marketingMetrics.roi.toFixed(1)}%`}; conversiones ${marketingMetrics.conversions}.`);
    line(`CRM: ${activeContacts.length} contactos; prospectos ${pipelineCounts.lead}; calificados ${pipelineCounts.qualified}; propuestas ${pipelineCounts.proposal}; clientes ${pipelineCounts.customer}.`);
    line(`Recursos: ${activeResources.length} planes; costo mensual ${money(resourceMetrics.monthlyCost, currency)}; utilización promedio ${resourceMetrics.averageUtilization === null ? 'sin datos' : `${resourceMetrics.averageUtilization.toFixed(1)}%`}.`);
    line(`Simulaciones: ${environments.length}; registros reales ${realRecords.length}; registros simulados ${simulatedRecords.length}.`);
    line('Indicadores y recomendaciones', 12, true);
    ruleBasedInsights.forEach((insight) => line(`• ${insight}`));
    line('Este informe refleja los registros disponibles en SIDE al momento de su generación. Las proyecciones son estimaciones y no constituyen una garantía de resultados.', 8);
    doc.save(`SIDE-Informe-Ejecutivo-4.1.0-${companyName.replace(/[^a-z0-9]/gi, '-')}.pdf`);
  }

  function exportRecords() {
    const rows = records.map(record => ({ fecha: record.created_at, modulo: record.feature_key, tipo: record.record_type, titulo: record.title, descripcion: record.description, estado: record.status, simulacion: record.is_simulation ? 'Sí' : 'No', payload: JSON.stringify(record.payload) }));
    const columns = ['fecha','modulo','tipo','titulo','descripcion','estado','simulacion','payload'];
    const csv = [columns.join(','), ...rows.map(row => columns.map(key => `"${String((row as any)[key] ?? '').replace(/"/g, '""')}"`).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `SIDE-4.1.0-${companyName.replace(/[^a-z0-9]/gi, '-')}.csv`; link.click(); URL.revokeObjectURL(url);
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
    const overdue = contacts.filter(r => r.payload?.next_followup && String(r.payload.next_followup) < new Date().toISOString().slice(0,10) && !['customer','inactive'].includes(String(r.payload?.stage || 'lead'))).length;
    const overBudget = campaigns.filter(r => Number(r.payload?.actual_spend || 0) > Number(r.payload?.budget || 0) && Number(r.payload?.budget || 0) > 0).length;
    if (overdue) items.push(`Hay ${overdue} seguimientos CRM vencidos que requieren atención.`);
    if (overBudget) items.push(`${overBudget} campañas superaron el presupuesto registrado; revisa gasto y conversiones.`);
    const weightedPipeline = contacts.reduce((sum, row) => sum + Number(row.payload?.estimated_value || 0) * Math.max(0, Math.min(100, Number(row.payload?.probability_pct || 0))) / 100, 0);
    if (contacts.length) items.push(`El valor ponderado de oportunidades CRM es ${money(weightedPipeline, currency)}, usando las probabilidades capturadas en cada contacto.`);
    if (campaigns.length > 1) {
      const ranked = campaigns.filter(row => Number(row.payload?.actual_spend || 0) > 0).map(row => ({ title: row.title, roi: ((Number(row.payload?.attributed_revenue || 0) - Number(row.payload?.actual_spend || 0)) / Number(row.payload?.actual_spend || 0)) * 100 })).sort((a,b) => b.roi-a.roi);
      if (ranked.length) items.push(`La campaña con mayor ROI registrado es “${ranked[0].title}” (${ranked[0].roi.toFixed(1)}%). El cálculo depende de los ingresos atribuidos manualmente.`);
    }
    const resourceAlerts = resources.filter(row => Number(row.payload?.utilization_pct || 0) > 0 && Number(row.payload?.utilization_pct || 0) < 60);
    if (resourceAlerts.length) items.push(`${resourceAlerts.length} recursos muestran utilización menor al 60%; revisa si pueden reasignarse.`);
    const monthlySeries = new Map<string, number>();
    campaigns.forEach(row => { const month = String(row.created_at).slice(0,7); monthlySeries.set(month, (monthlySeries.get(month) || 0) + Number(row.payload?.attributed_revenue || 0)); });
    const series = [...monthlySeries.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
    if (series.length >= 3) {
      const values = series.map(item=>item[1]); const n=values.length; const xMean=(n-1)/2; const yMean=values.reduce((a,b)=>a+b,0)/n;
      const numerator=values.reduce((sum,y,i)=>sum+(i-xMean)*(y-yMean),0); const denominator=values.reduce((sum,_,i)=>sum+(i-xMean)**2,0);
      const projected=yMean+(denominator?numerator/denominator:0)*(n-xMean);
      items.push(`Tendencia simple: los ingresos atribuidos del siguiente periodo serían aproximadamente ${money(Math.max(0,projected), currency)} si se mantiene la tendencia lineal observada. No es una predicción garantizada.`);
    }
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
        <label>Gasto real ({currency})<input type="number" min="0" step="0.01" value={form.actual_spend || '0'} onChange={e => update('actual_spend', e.target.value)} disabled={!hasCapability('marketing_roi')}/></label>
        <label>Prospectos generados<input type="number" min="0" value={form.leads_generated || '0'} onChange={e => update('leads_generated', e.target.value)} disabled={!hasCapability('marketing_roi')}/></label>
        <label>Conversiones<input type="number" min="0" value={form.conversions || '0'} onChange={e => update('conversions', e.target.value)} disabled={!hasCapability('marketing_roi')}/></label>
        <label>Ingresos atribuidos ({currency})<input type="number" min="0" step="0.01" value={form.attributed_revenue || '0'} onChange={e => update('attributed_revenue', e.target.value)} disabled={!hasCapability('marketing_roi')}/></label>
        <label>Estado de campaña<select value={form.campaign_status || 'planned'} onChange={e => update('campaign_status', e.target.value)}><option value="planned">Planeada</option><option value="active">Activa</option><option value="paused">Pausada</option><option value="completed">Finalizada</option></select></label>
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
        <label>Probabilidad de cierre (%)<input type="number" min="0" max="100" value={form.probability_pct || '0'} onChange={e => update('probability_pct', e.target.value)} /></label>
        <label>Referencia de cotización<input value={form.quote_reference || ''} onChange={e => update('quote_reference', e.target.value)} disabled={!hasCapability('crm_quotes')} placeholder="COT-001"/></label>
        <label>Importe cotizado ({currency})<input type="number" min="0" step="0.01" value={form.quote_amount || '0'} onChange={e => update('quote_amount', e.target.value)} disabled={!hasCapability('crm_quotes')}/></label>
        <label>Vigencia de cotización<input type="date" value={form.quote_expiration || ''} onChange={e => update('quote_expiration', e.target.value)} disabled={!hasCapability('crm_quotes')}/></label>
        <label className="wide">Notas comerciales<textarea value={form.notes || ''} onChange={e => update('notes', e.target.value)} /></label>
        {!hasCapability('crm_quotes') && <p className="side-growth-note wide">Las cotizaciones se desbloquean desde la licencia Mediana.</p>}
      </>;
      case 'resources': return <>
        <label>Nombre del recurso<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Equipo de producción" /></label>
        <label>Categoría<select value={form.category || 'material'} onChange={e => update('category', e.target.value)}><option value="human">Humano</option><option value="financial">Financiero</option><option value="material">Material</option><option value="technology">Tecnología</option><option value="time">Tiempo / capacidad</option></select></label>
        <label>Cantidad<input type="number" min="0" step="0.01" value={form.quantity || '1'} onChange={e => update('quantity', e.target.value)} /></label>
        <label>Unidad<input value={form.unit || 'unidad'} onChange={e => update('unit', e.target.value)} /></label>
        <label>Costo mensual ({currency})<input type="number" min="0" step="0.01" value={form.monthly_cost || '0'} onChange={e => update('monthly_cost', e.target.value)} /></label>
        <label>Responsable<input value={form.responsible || ''} onChange={e => update('responsible', e.target.value)} /></label>
        <label>Departamento asignado<input value={form.assigned_department || ''} onChange={e => update('assigned_department', e.target.value)} /></label>
        <label>Capacidad disponible<input type="number" min="0" value={form.capacity || '0'} onChange={e => update('capacity', e.target.value)} /></label>
        <label>Capacidad utilizada<input type="number" min="0" value={form.used_capacity || '0'} onChange={e => update('used_capacity', e.target.value)} /></label>
        <label>Utilización (%)<input type="number" min="0" max="100" value={form.utilization_pct || '0'} onChange={e => update('utilization_pct', e.target.value)} disabled={!hasCapability('resource_optimization')}/></label>
        <label>Inicio de asignación<input type="date" value={form.resource_start || ''} onChange={e => update('resource_start', e.target.value)} /></label>
        <label>Fin de asignación<input type="date" value={form.resource_end || ''} onChange={e => update('resource_end', e.target.value)} /></label>
        {!hasCapability('resource_optimization') && <p className="side-growth-note wide">La medición avanzada de utilización se desbloquea con la licencia Grande.</p>}
        <label className="wide">Meta de eficiencia<textarea value={form.efficiency_target || ''} onChange={e => update('efficiency_target', e.target.value)} placeholder="Describe cómo se medirá el aprovechamiento del recurso." /></label>
      </>;
      case 'automation': return <>
        <label>Nombre de la regla<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Aviso de presupuesto al 80 %" /></label>
        <label>Tipo de disparador<select value={form.trigger_code || 'overdue_followup'} onChange={e => update('trigger_code', e.target.value)}><option value="overdue_followup">Seguimiento CRM vencido</option><option value="campaign_over_budget">Campaña excede presupuesto</option><option value="campaign_ending">Campaña próxima a finalizar</option><option value="resource_underutilized">Recurso subutilizado</option></select></label>
        <label>Umbral (%)<input type="number" min="0" max="500" value={form.threshold_pct || (form.trigger_code === 'resource_underutilized' ? '60' : '100')} onChange={e => update('threshold_pct', e.target.value)} /></label>
        <label className="wide">Descripción de condición<input value={form.trigger || ''} onChange={e => update('trigger', e.target.value)} placeholder="Ej. Notificar cuando un seguimiento venza" /></label>
        <label className="wide">Acción propuesta<textarea value={form.action || ''} onChange={e => update('action', e.target.value)} placeholder="Enviar aviso al responsable" /></label>
        <label>Frecuencia<select value={form.frequency || 'on_event'} onChange={e => update('frequency', e.target.value)}><option value="on_event">Evaluación periódica (cada 30 min)</option><option value="daily">Diaria</option><option value="weekly">Semanal</option><option value="monthly">Mensual</option></select></label>
        <label>Estado<select value={form.enabled || 'false'} onChange={e => update('enabled', e.target.value)}><option value="false">Borrador</option><option value="true">Configurada como activa</option></select></label>
      </>;
      case 'diagnostics': return <>
        <label>Nombre del diagnóstico<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Diagnóstico trimestral" /></label>
        {([['finance','Finanzas'],['operations','Operaciones'],['marketing_score','Marketing'],['people','Personal']] as [string,string][]).map(([key,label]) => <label key={key}>{label} (0–100)<input type="number" min="0" max="100" value={form[key] || '50'} onChange={e => update(key, e.target.value)} /></label>)}
        <label className="wide">Observaciones<textarea value={form.evaluation_note || ''} onChange={e => update('evaluation_note', e.target.value)} /></label>
        <label>Responsable del plan<input value={form.action_owner || ''} onChange={e => update('action_owner', e.target.value)} placeholder="Responsable por asignar"/></label>
        <label>Fecha objetivo<input type="date" value={form.action_due_date || ''} onChange={e => update('action_due_date', e.target.value)} /></label>
      </>;
      case 'training': return <>
        <label>Título del contenido<input required value={form.title || ''} onChange={e => update('title', e.target.value)} placeholder="Ej. Inducción al sistema de calidad" /></label>
        <label>Público objetivo<input value={form.audience || ''} onChange={e => update('audience', e.target.value)} placeholder="Administración, ventas…" /></label>
        <label>Formato<select value={form.format || 'document'} onChange={e => update('format', e.target.value)}><option value="document">Documento</option><option value="workshop">Taller</option><option value="video">Video</option><option value="course">Curso</option></select></label>
        <label>Duración (horas)<input type="number" min="0.5" step="0.5" value={form.duration_hours || '1'} onChange={e => update('duration_hours', e.target.value)} /></label>
        <label>Responsable<input value={form.owner || ''} onChange={e => update('owner', e.target.value)} /></label>
        <label>Estado<select value={form.completion_status || 'planned'} onChange={e => update('completion_status', e.target.value)}><option value="planned">Planeado</option><option value="in_progress">En curso</option><option value="completed">Completado</option></select></label>
        {hasCapability('training_assessments') && <>
          <label className="wide">Pregunta de evaluación<input value={form.assessment_question || ''} onChange={e => update('assessment_question', e.target.value)} placeholder="Pregunta del curso"/></label>
          <label>Opción A<input value={form.option_a || ''} onChange={e => update('option_a', e.target.value)}/></label>
          <label>Opción B<input value={form.option_b || ''} onChange={e => update('option_b', e.target.value)}/></label>
          <label>Opción C<input value={form.option_c || ''} onChange={e => update('option_c', e.target.value)}/></label>
          <label>Opción D<input value={form.option_d || ''} onChange={e => update('option_d', e.target.value)}/></label>
          <label>Respuesta correcta<select value={form.correct_option || 'A'} onChange={e => update('correct_option', e.target.value)}><option>A</option><option>B</option><option>C</option><option>D</option></select></label>
          <label>Aprobación mínima (%)<input type="number" min="1" max="100" value={form.passing_score || '80'} onChange={e => update('passing_score', e.target.value)}/></label>
        </>}
        {!hasCapability('training_assessments') && <p className="side-growth-note wide">Evaluaciones y certificados disponibles desde la licencia Mediana.</p>}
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
      <div className="side-growth-hero-copy"><span className="side-growth-kicker">SIDE 4.1.0 · GESTIÓN, CONTROL E INTELIGENCIA</span><h2>Centro de crecimiento empresarial</h2><p>Gestión comercial, operaciones, capacitación, automatización, simulación y análisis ejecutivo conectados al espacio de {companyName}.</p><div className="side-growth-tier"><Building2 size={15}/> Licencia {tier.name} <span>·</span> {tier.description}</div></div>
      <div className="side-growth-hero-mark"><BrainCircuit size={42}/><span>IDEAR · SIMULAR · MEJORAR</span></div>
    </section>
    <nav className="side-growth-tabs" aria-label="Módulos de crecimiento">
      <button type="button" className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}><BarChart3 size={16}/> Resumen</button>
      {FEATURES.map(item => { const Icon = item.icon; return <button type="button" key={item.key} className={activeTab === item.key ? 'active' : ''} onClick={() => setActiveTab(item.key)}><Icon size={16}/> {item.label}</button>; })}
      <button type="button" className={activeTab === 'performance' ? 'active' : ''} onClick={() => setActiveTab('performance')}><Gauge size={16}/> Rendimiento</button>
      <button type="button" className={activeTab === 'audit' ? 'active' : ''} onClick={() => setActiveTab('audit')}><FileText size={16}/> Auditoría</button>
      <button type="button" className={activeTab === 'integrations' ? 'active' : ''} onClick={() => setActiveTab('integrations')}><PlugZap size={16}/> Integraciones</button>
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
        <section className="side-growth-kpis side-growth-kpis-expanded">
          <article><span>ROI de campañas</span><strong>{marketingMetrics.roi === null ? '—' : `${marketingMetrics.roi.toFixed(1)}%`}</strong><small>Basado en ingresos atribuidos e inversión real</small></article>
          <article><span>Conversiones CRM / marketing</span><strong>{marketingMetrics.conversions}</strong><small>{marketingMetrics.leads} prospectos generados</small></article>
          <article><span>Utilización promedio</span><strong>{resourceMetrics.averageUtilization === null ? '—' : `${resourceMetrics.averageUtilization.toFixed(0)}%`}</strong><small>{resourceMetrics.underused} recursos bajo 60%</small></article>
          <article><span>Seguimientos vencidos</span><strong>{activeContacts.filter(r => r.payload?.next_followup && String(r.payload.next_followup) < new Date().toISOString().slice(0,10) && !['customer','inactive'].includes(String(r.payload?.stage || 'lead'))).length}</strong><small>Requieren seguimiento comercial</small></article>
        </section>
        <section className="side-growth-overview-grid">
          <article className="card"><div className="section-title"><Activity/><h3>Capacidad de tu licencia</h3></div><p className="muted">Los módulos se habilitan por nivel. Las cuotas y capacidades restringidas también se verifican en Supabase.</p>{FEATURES.map(item => <div className="side-growth-level-row" key={item.key}><span>{item.label}</span><strong>{currentLevel(item.key)}</strong><small>{counts[item.key]} / {currentLimit(item.key)}</small></div>)}</article>
          <article className="card"><div className="section-title"><Lightbulb/><h3>Recomendaciones basadas en tus registros</h3></div><div className="side-growth-insights">{ruleBasedInsights.map((item, index) => <p key={index}><ArrowRight size={15}/>{item}</p>)}</div><p className="side-growth-note">SIDE Intelligence 4.1.0 genera resúmenes y tendencias sencillas mediante reglas locales sobre los registros de esta organización. No utiliza un modelo de IA externo ni inventa métricas faltantes.</p><button type="button" className="secondary" onClick={() => setActiveTab('intelligence')}>Abrir SIDE Intelligence</button></article>
        </section>
        <section className="card"><div className="section-title"><FlaskConical/><h3>Datos reales y simulados permanecen separados</h3></div><div className="side-growth-split"><div><b>{realRecords.length}</b><span>Registros reales</span></div><div><b>{simulatedRecords.length}</b><span>Registros simulados</span></div></div><p className="muted">Los registros simulados siempre se asocian a un entorno de prueba. No actualizan los indicadores ni los datos de operación real de SIDE.</p><div className="side-growth-actions"><button type="button" onClick={() => setActiveTab('simulations')}>Administrar entornos</button><button type="button" className="secondary" onClick={exportRecords}><Download size={15}/> Exportar CSV (Excel)</button><button type="button" className="secondary" onClick={exportExecutivePdf}><FileText size={15}/> Informe PDF</button><button type="button" className="secondary" onClick={() => setActiveTab('audit')}><FileText size={15}/> Auditoría</button><button type="button" className="secondary" onClick={() => setActiveTab('performance')}><Gauge size={15}/> Rendimiento</button></div></section>
      </>}
      {activeTab === 'performance' && <section className="card side-growth-special-panel">
        <div className="section-title"><Gauge/><h3>Rendimiento por departamento</h3><span className="side-growth-count">{departmentMetrics.length}</span></div>
        <p className="muted">Consolida los recursos asignados, costo mensual, campañas y contactos CRM por departamento, utilizando las asignaciones capturadas por la empresa.</p>
        <div className="side-growth-performance-table">
          <div className="side-growth-performance-row head"><span>Departamento</span><span>Recursos</span><span>Costo mensual</span><span>Utilización</span><span>Campañas / CRM</span></div>
          {departmentMetrics.map(item=><div className="side-growth-performance-row" key={item.department}><strong>{item.department}</strong><span>{item.resources}</span><span>{money(item.monthlyCost,currency)}</span><span>{item.averageUtilization===null?'Sin dato':`${item.averageUtilization.toFixed(1)}%`}</span><span>{item.campaigns} / {item.crmContacts}</span></div>)}
          {!departmentMetrics.length && <p className="muted">Todavía no hay información departamental suficiente. Asigna recursos y registros CRM a un departamento para obtener indicadores.</p>}
        </div>
        <div className="side-growth-performance-summary"><article><span>Departamentos analizados</span><strong>{departmentMetrics.length}</strong></article><article><span>Costo mensual consolidado</span><strong>{money(resourceMetrics.monthlyCost,currency)}</strong></article><article><span>Recursos subutilizados</span><strong>{resourceMetrics.underused}</strong></article><article><span>Oportunidades ponderadas</span><strong>{money(activeContacts.reduce((sum,row)=>sum+Number(row.payload?.estimated_value||0)*Math.max(0,Math.min(100,Number(row.payload?.probability_pct||0)))/100,0),currency)}</strong></article></div>
        <p className="side-growth-note">Estos indicadores reflejan los registros capturados en SIDE; no sustituyen un sistema de nómina, asistencia ni medición individual de productividad.</p>
      </section>}
      {activeTab === 'audit' && <section className="card side-growth-special-panel">
        <div className="section-title"><FileText/><h3>Auditoría de actividad</h3><span className="side-growth-count">{auditRows.length}</span></div>
        <p className="muted">Registro de altas, cambios y archivados realizados en el Centro de Crecimiento. La auditoría conserva el tipo y el resumen del cambio.</p>
        {hasCapability('audit_export') && <button type="button" className="secondary" onClick={() => { const csv = ['fecha,accion,tipo,titulo,actor,resumen', ...auditRows.map(row => [row.created_at,row.action,row.record_type,row.record_title,row.actor_user_id || '',row.change_summary || ''].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(','))].join('\r\n'); const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})); const a=document.createElement('a');a.href=url;a.download='SIDE-auditoria.csv';a.click();URL.revokeObjectURL(url); }}><Download size={15}/> Exportar auditoría</button>}
        <div className="side-growth-record-list">{auditRows.map(row=><article className="side-growth-record" key={row.id}><div><b>{row.record_title || row.record_type}</b><span>{row.action} · {new Date(row.created_at).toLocaleString('es-MX')}</span><small>{row.change_summary || `Registro ${row.record_type}` } · Usuario: {row.actor_user_id || 'Sistema'}</small></div></article>)}{!auditRows.length&&<p className="muted">Aún no hay eventos de auditoría. Los cambios nuevos se registrarán después de aplicar la migración 4.1.0.</p>}</div>
      </section>}
      {activeTab === 'integrations' && <section className="card side-growth-special-panel">
        <div className="section-title"><PlugZap/><h3>Centro de integraciones</h3></div>
        <p className="muted">Administra las conexiones que la empresa desea habilitar. Este catálogo no almacena contraseñas, tokens ni claves privadas; cada integración externa requiere configuración segura en un servicio backend.</p>
        <div className="side-growth-integrations-grid">{[
          ['google_workspace','Google Workspace','Correo, calendario y documentos'],['microsoft_365','Microsoft 365','Correo, archivos y calendario'],['meta_ads','Meta Ads','Campañas y métricas publicitarias'],['google_ads','Google Ads','Campañas, inversión y conversiones'],['accounting_api','Sistema contable','Intercambio de información financiera'],['smtp','Correo SMTP','Notificaciones y seguimiento']
        ].map(([provider,name,description])=>{const existing=integrations.find(item=>item.provider===provider);return <article key={provider}><div><b>{name}</b><span>{description}</span><small>Estado: {existing?.status==='requested'?'Configuración solicitada':existing?.status==='connected'?'Conectado':'No configurado'}</small></div><button type="button" className="secondary small" disabled={saving||existing?.status==='requested'||existing?.status==='connected'} onClick={()=>void requestIntegration(provider,name)}>{existing?.status==='requested'?'Solicitado':'Solicitar configuración'}</button></article>})}</div>
        <p className="side-growth-note">Las conexiones reales requieren OAuth/API, credenciales administradas en Supabase Edge Functions y pruebas por proveedor. Este módulo registra las solicitudes y estados, no sincroniza datos externos todavía.</p>
      </section>}
      {activeTab !== 'overview' && activeTab !== 'performance' && activeTab !== 'audit' && activeTab !== 'integrations' && featureInfo && <>
        <section className="side-growth-feature-head"><div><span className="side-growth-kicker">{currentLevel(activeTab)}</span><h3>{featureInfo.label}</h3><p>{featureInfo.description}</p></div><div className="side-growth-usage"><strong>{counts[activeTab]} / {currentLimit(activeTab)}</strong><span>registros disponibles en tu licencia</span></div></section>
        {activeTab === 'simulations' && <section className="card side-growth-special-panel">
          <div className="section-title"><GitBranch/><h3>Comparador de escenarios</h3><span className="side-growth-count">{environments.length}</span></div>
          {hasCapability('scenario_comparison') ? <div className="side-growth-compare-table"><div className="side-growth-compare-row head"><span>Entorno</span><span>Resultado proyectado</span><span>Variación vs. base</span></div>{environments.map(env=><div className="side-growth-compare-row" key={env.id}><span>{env.title}</span><strong>{money(env.payload?.calculation?.projectedResult||0,currency)}</strong><span>{money(env.payload?.calculation?.change||0,currency)}</span></div>)}{!environments.length&&<p className="muted">Crea dos o más entornos para comparar sus resultados.</p>}</div> : <p className="side-growth-note">La comparación avanzada de escenarios está disponible desde la licencia Mediana. Puedes crear un entorno básico y evaluar sus supuestos en tu plan actual.</p>}
          <p className="side-growth-note">La comparación utiliza los ingresos y gastos capturados en cada escenario; no importa ni modifica datos financieros reales.</p>
        </section>}
        {activeTab !== 'simulations' && <div className="side-growth-simulation-switch"><label><input type="checkbox" checked={useSimulation} onChange={e => setUseSimulation(e.target.checked)}/> Guardar como dato simulado</label>{useSimulation && <select value={selectedEnvironment} onChange={e => setSelectedEnvironment(e.target.value)}><option value="">Selecciona entorno de prueba</option>{environments.map(env => <option key={env.id} value={env.id}>{env.title}</option>)}</select>}</div>}
        {activeTab === 'marketing' && <section className="side-growth-kpis"><article><span>Inversión registrada</span><strong>{money(marketingMetrics.spend,currency)}</strong></article><article><span>Ingresos atribuidos</span><strong>{money(marketingMetrics.revenue,currency)}</strong></article><article><span>ROI</span><strong>{marketingMetrics.roi===null?'—':`${marketingMetrics.roi.toFixed(1)}%`}</strong></article><article><span>Costo por prospecto</span><strong>{marketingMetrics.cpl===null?'—':money(marketingMetrics.cpl,currency)}</strong></article></section>}
        {activeTab === 'crm' && <section className="card"><div className="section-title"><GitBranch/><h3>Pipeline comercial</h3></div><div className="side-growth-pipeline">{[['lead','Prospectos'],['qualified','Calificados'],['proposal','Propuestas'],['customer','Clientes'],['inactive','Inactivos']].map(([stage,label])=><article key={stage}><b>{pipelineCounts[stage as keyof typeof pipelineCounts]}</b><span>{label}</span></article>)}</div><p className="side-growth-note">{hasCapability('crm_pipeline') ? 'Avanza cada oportunidad desde su tarjeta. Los recordatorios de seguimiento se agregan al calendario empresarial.' : 'La gestión de pipeline avanzado se desbloquea desde la licencia Mediana. Puedes seguir registrando contactos en tu plan actual.'}</p></section>}
        {activeTab === 'resources' && <section className="side-growth-kpis"><article><span>Costo mensual</span><strong>{money(resourceMetrics.monthlyCost,currency)}</strong></article><article><span>Utilización promedio</span><strong>{resourceMetrics.averageUtilization===null?'—':`${resourceMetrics.averageUtilization.toFixed(1)}%`}</strong></article><article><span>Recursos subutilizados</span><strong>{resourceMetrics.underused}</strong></article><article><span>Planes registrados</span><strong>{activeResources.length}</strong></article></section>}
        {activeTab === 'automation' && <section className="card side-growth-automation-panel"><div className="section-title"><Workflow/><h3>Motor de evaluación de reglas</h3></div><p className="muted">Al ejecutarlo, SIDE busca seguimientos vencidos, campañas excedidas, cierres próximos y recursos por debajo del umbral. Los avisos se envían al Centro de Notificaciones.</p><button type="button" onClick={() => void runAutomationRules()} disabled={runningRules||!hasCapability('automation_execution')}><Workflow size={15}/>{runningRules?'Evaluando…':'Evaluar reglas activas'}</button>{!hasCapability('automation_execution')&&<p className="side-growth-note">Disponible desde la licencia Mediana.</p>}</section>}
        {activeTab === 'training' && <section className="card"><div className="section-title"><Award/><h3>Resultados de capacitación</h3></div>{trainingResults.map(result=><p className="side-growth-training-result" key={result.id}><span>{new Date(result.completed_at).toLocaleDateString('es-MX')} · {result.passed?'Aprobada':'No aprobada'} · {result.score}%</span>{result.certificate_code&&<><strong>Certificado {result.certificate_code}</strong><button type="button" className="secondary small" onClick={()=>exportTrainingCertificate(result)}><Download size={13}/> Descargar PDF</button></>}</p>)}{!trainingResults.length&&<p className="muted">Los resultados y certificados emitidos aparecerán aquí.</p>}</section>}
        <section className="side-growth-work-grid">
          <article className="card"><div className="section-title"><Plus/><h3>{activeTab === 'simulations' ? 'Crear entorno' : `Nuevo registro · ${featureInfo.label}`}</h3></div><form className="side-growth-form" onSubmit={saveRecord}><div className="form-grid">{renderFields()}</div><div className="side-growth-form-actions"><button type="submit" disabled={saving}><Save size={16}/>{saving ? 'Guardando…' : 'Guardar registro'}</button><button type="button" className="secondary" onClick={() => setForm({})}><X size={15}/> Limpiar</button></div></form>{activeTab === 'automation' && <p className="side-growth-note">El motor evalúa reglas bajo demanda y genera notificaciones internas. Cuando pg_cron está habilitado en Supabase, las reglas se evalúan automáticamente cada 30 minutos; el botón también permite ejecutarlas manualmente. Las acciones externas requieren conectores configurados.</p>}</article>
          <article className="card"><div className="section-title"><Activity/><h3>{activeTab === 'simulations' ? 'Entornos disponibles' : 'Registros recientes'}</h3><span className="side-growth-count">{currentFeatureRecords.length}</span></div><div className="side-growth-record-list">{currentFeatureRecords.map(record => <article className="side-growth-record" key={record.id}><div><b>{record.title}</b><span>{statusLabel[record.status] || record.status} · {new Date(record.created_at).toLocaleDateString('es-MX')} {record.is_simulation && <em>SIMULACIÓN</em>}</span>{record.description && <p>{record.description}</p>}<small>{activeTab === 'simulations' ? `${record.payload?.industry || 'Sector no definido'} · ${record.payload?.horizon_months || 12} meses · Resultado: ${money(record.payload?.calculation?.projectedResult || 0, currency)}` : activeTab === 'marketing' ? `Presupuesto ${money(record.payload?.budget,currency)} · Gasto ${money(record.payload?.actual_spend,currency)} · Prospectos ${record.payload?.leads_generated||0} · Conversiones ${record.payload?.conversions||0} · ROI ${Number(record.payload?.actual_spend||0)>0?`${(((Number(record.payload?.attributed_revenue||0)-Number(record.payload?.actual_spend||0))/Number(record.payload?.actual_spend||0))*100).toFixed(1)}%`:'—'}` : activeTab === 'crm' ? `Etapa ${record.payload?.stage||'lead'} · Valor ${money(record.payload?.estimated_value,currency)} · Seguimiento ${record.payload?.next_followup||'sin fecha'} · Cotización ${record.payload?.quote_amount?money(record.payload.quote_amount,currency):'—'}` : activeTab === 'resources' ? `Costo ${money(record.payload?.monthly_cost,currency)} · Uso ${record.payload?.utilization_pct||0}% · Responsable ${record.payload?.responsible||'Sin asignar'}` : Object.entries(record.payload || {}).filter(([key]) => !['method','generated_by','source_scope','execution_mode','assessment'].includes(key)).slice(0, 3).map(([key, value]) => `${key}: ${String(value ?? '—')}`).join(' · ')}</small>{activeTab === 'diagnostics' && Array.isArray(record.payload?.action_plan) && record.payload.action_plan.length>0 && <small>Plan de mejora: {record.payload.action_plan.map((item:any)=>`${item.area} (${item.priority})`).join(' · ')}</small>}{activeTab === 'training' && record.payload?.assessment && <small>Incluye evaluación · Aprobación mínima {record.payload.assessment.passing_score}%</small>}<div className="side-growth-record-actions">{activeTab === 'crm' && hasCapability('crm_pipeline') && record.payload?.stage !== 'inactive' && record.payload?.stage !== 'customer' && <button type="button" className="secondary small" disabled={saving} onClick={() => void advanceCrmStage(record)}><ChevronRight size={13}/> Avanzar etapa</button>}{activeTab === 'training' && record.payload?.assessment && <button type="button" className="secondary small" onClick={() => {setAssessmentRecord(record);setAssessmentAnswer('');}}><Check size={13}/> Evaluar</button>}</div></div><button type="button" className="danger small" onClick={() => void archiveRecord(record)} disabled={saving || record.status === 'archived'} title="Archivar"><Trash2 size={14}/></button></article>)}{!currentFeatureRecords.length && <p className="muted">Todavía no hay registros en este apartado.</p>}</div></article>
        </section>
      </>}
    </>}
    {assessmentRecord?.payload?.assessment && <div className="side-growth-modal-backdrop" role="presentation"><section className="side-growth-modal card" role="dialog" aria-modal="true" aria-labelledby="side-training-assessment-title"><div className="section-title"><Award/><h3 id="side-training-assessment-title">Evaluación: {assessmentRecord.title}</h3><button type="button" className="secondary small" onClick={()=>setAssessmentRecord(null)}><X size={14}/></button></div><p>{assessmentRecord.payload.assessment.question}</p><div className="side-growth-assessment-options">{assessmentRecord.payload.assessment.options.map((option:string,index:number)=><label key={index}><input type="radio" name="training-answer" value={String.fromCharCode(65+index)} checked={assessmentAnswer===String.fromCharCode(65+index)} onChange={e=>setAssessmentAnswer(e.target.value)}/><span>{String.fromCharCode(65+index)}. {option}</span></label>)}</div><button type="button" disabled={!assessmentAnswer||assessmentBusy} onClick={()=>void submitTrainingAssessment()}><Check size={15}/>{assessmentBusy?'Calificando…':'Enviar respuesta'}</button></section></div>}
  </div>;
}
