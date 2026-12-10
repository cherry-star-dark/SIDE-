/**
 * SIDE 1.7 cloud workspace adapter.
 * Supabase Auth supplies identity. Supabase PostgreSQL stores one versioned workspace
 * snapshot per organization, protected by the SIDE RLS policies. localStorage is a
 * cache and legacy-migration source, not the authoritative datastore after sign-in.
 */
import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

type AnyRecord = Record<string, any>;

type PrototypeState = {
  version: 1;
  counters: Record<string, number>;
  users: AnyRecord[];
  companies: AnyRecord[];
  profiles: Record<string, AnyRecord>;
  objectives: AnyRecord[];
  problems: AnyRecord[];
  metrics: AnyRecord[];
  decisions: AnyRecord[];
  alternatives: AnyRecord[];
  simulations: AnyRecord[];
  pilots: AnyRecord[];
  improvement_plans: AnyRecord[];
  budgets: AnyRecord[];
  budgetExpenses: AnyRecord[];
  audit: AnyRecord[];
};

const STORAGE_KEY = 'side.prototype.data.v1';
const CLOUD_MAP_KEY = 'side.supabase.organization-map.v1';
const CLOUD_MIGRATION_PREFIX = 'side.supabase.legacy-migrated.v1.';
const CLOUD_COLLECTIONS = ['objectives','problems','metrics','decisions','alternatives','simulations','pilots','improvement_plans','budgets','budgetExpenses','audit'] as const;
let activeSupabaseUser: User | null = null;
let hydrationPromise: Promise<void> | null = null;
let lastHydratedAt = 0;
let lastHydratedUserId = '';

const emptyState = (): PrototypeState => ({
  version: 1,
  counters: { user: 1, company: 1, objective: 1, problem: 1, metric: 1, decision: 1, alternative: 1, simulation: 1, pilot: 1, improvement_plan: 1, budget: 1, budgetExpense: 1, audit: 1 },
  users: [], companies: [], profiles: {}, objectives: [], problems: [], metrics: [], decisions: [], alternatives: [], simulations: [], pilots: [], improvement_plans: [], budgets: [], budgetExpenses: [], audit: [],
});

function readState(): PrototypeState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<PrototypeState> & { superAdminUid?: string | null };
    const { superAdminUid: _legacySuperAdminUid, ...stored } = parsed;
    const base = emptyState();
    return {
      ...base,
      ...stored,
      counters: { ...base.counters, ...(stored.counters || {}) },
      users: Array.isArray(stored.users) ? stored.users.map(row => ({ ...row, role: 'user' })) : [],
      companies: Array.isArray(stored.companies) ? stored.companies : [],
      profiles: stored.profiles && typeof stored.profiles === 'object' ? stored.profiles : {},
      objectives: Array.isArray(stored.objectives) ? stored.objectives : [],
      problems: Array.isArray(stored.problems) ? stored.problems : [],
      metrics: Array.isArray(stored.metrics) ? stored.metrics : [],
      decisions: Array.isArray(stored.decisions) ? stored.decisions : [],
      alternatives: Array.isArray(stored.alternatives) ? stored.alternatives : [],
      simulations: Array.isArray(stored.simulations) ? stored.simulations : [],
      pilots: Array.isArray(stored.pilots) ? stored.pilots : [],
      improvement_plans: Array.isArray((stored as any).improvement_plans) ? (stored as any).improvement_plans : [],
      budgets: Array.isArray((stored as any).budgets) ? (stored as any).budgets : [],
      budgetExpenses: Array.isArray((stored as any).budgetExpenses) ? (stored as any).budgetExpenses : [],
      audit: Array.isArray(stored.audit) ? stored.audit : [],
    };
  } catch {
    throw new Error('No se pudieron leer los datos locales del prototipo SIDE. Comprueba el almacenamiento de la aplicación.');
  }
}

function saveState(state: PrototypeState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    const name = (error as { name?: string })?.name;
    if (name === 'QuotaExceededError') throw new Error('El almacenamiento local está lleno. Exporta tus datos o elimina información de demostración.');
    throw new Error('No se pudieron guardar los cambios localmente en este dispositivo.');
  }
}

function currentIdentity(state: PrototypeState): AnyRecord {
  const authUser = activeSupabaseUser;
  if (!authUser || !authUser.email) throw new Error('Inicia sesión en SIDE para continuar.');
  const now = new Date().toISOString();
  let user = state.users.find(item => item.uid === authUser.id);
  if (!user) {
    user = {
      id: nextId(state, 'user'), uid: authUser.id,
      email: authUser.email.toLowerCase(), role: 'user',
      created_at: now, last_seen_at: now,
    };
    state.users.push(user);
    audit(state, user, null, 'account.first_seen', 'user', String(user.id), { scope: 'supabase_cloud' });
  } else {
    user.email = authUser.email.toLowerCase();
    user.last_seen_at = now;
  }
  return user;
}

function nextId(state: PrototypeState, kind: string): number {
  const value = state.counters[kind] || 1;
  state.counters[kind] = value + 1;
  return value;
}

function audit(state: PrototypeState, user: AnyRecord, companyId: number | null, action: string, entityType: string, entityId: string | null = null, details: AnyRecord = {}): void {
  const company = companyId === null ? null : state.companies.find(row => row.id === companyId);
  state.audit.unshift({
    id: nextId(state, 'audit'), actor_user_id: user.id, actor_uid: user.uid,
    actor_email: user.email, company_id: companyId, company_name: company?.name || null,
    action, entity_type: entityType, entity_id: entityId, details,
    created_at: new Date().toISOString(),
  });
  if (state.audit.length > 1500) state.audit.length = 1500;
}

function getCompany(state: PrototypeState, user: AnyRecord, id: number): AnyRecord {
  const company = state.companies.find(item => item.id === id);
  if (!company) throw new Error('La empresa solicitada no existe en este prototipo.');
  if (company.owner_uid !== user.uid) throw new Error('No tienes permiso para consultar esta empresa.');
  return company;
}

function companyRows(state: PrototypeState, companyId: number, key: keyof Pick<PrototypeState, 'objectives' | 'problems' | 'metrics' | 'decisions' | 'alternatives' | 'simulations' | 'pilots' | 'improvement_plans' | 'budgets' | 'budgetExpenses'>): AnyRecord[] {
  return state[key].filter((row: AnyRecord) => row.company_id === companyId);
}

function qualityFor(state: PrototypeState, company: AnyRecord): AnyRecord {
  const profile = state.profiles[String(company.id)];
  const checks: Array<[string, boolean, string]> = [
    ['industry', !!company.industry, 'Completa el sector o industria.'],
    ['country', !!company.country, 'Completa el país de operación.'],
    ['employee_count', profile?.employee_count !== null && profile?.employee_count !== undefined, 'Registra el número de colaboradores.'],
    ['monthly_revenue', profile?.monthly_revenue !== null && profile?.monthly_revenue !== undefined, 'Registra ingresos mensuales.'],
    ['monthly_expenses', profile?.monthly_expenses !== null && profile?.monthly_expenses !== undefined, 'Registra gastos mensuales.'],
    ['available_budget', profile?.available_budget !== null && profile?.available_budget !== undefined, 'Registra el presupuesto disponible.'],
    ['operating_capacity_notes', !!profile?.operating_capacity_notes, 'Describe la capacidad operativa.'],
    ['constraints_notes', !!profile?.constraints_notes, 'Documenta restricciones y limitaciones.'],
  ];
  const issues = checks.filter(([, ok]) => !ok).map(([code, , message]) => ({ code, severity: 'warning', message }));
  if (profile?.monthly_revenue != null && profile?.monthly_expenses != null && Number(profile.monthly_expenses) > Number(profile.monthly_revenue)) {
    issues.push({ code: 'expenses_exceed_revenue', severity: 'info', message: 'Los gastos declarados superan los ingresos; confirma periodo, moneda y cifras.' });
  }
  const objectives = companyRows(state, company.id, 'objectives').length;
  const problems = companyRows(state, company.id, 'problems').length;
  const metrics = companyRows(state, company.id, 'metrics').length;
  return {
    company_id: company.id,
    completeness_percent: Math.round(100 * checks.filter(([, ok]) => ok).length / checks.length),
    evaluated_fields: checks.length,
    missing_fields: checks.filter(([, ok]) => !ok).length,
    issues,
    record_counts: { objectives, problems, metric_observations: metrics },
    method: 'Porcentaje de campos descriptivos presentes; no mide veracidad ni calidad externa.',
    evaluated_at: new Date().toISOString(),
  };
}

function metricsOverview(state: PrototypeState, company: AnyRecord): AnyRecord {
  const objectives = companyRows(state, company.id, 'objectives');
  const problems = companyRows(state, company.id, 'problems');
  const metrics = companyRows(state, company.id, 'metrics').sort((a, b) => String(a.period_start).localeCompare(String(b.period_start)));
  const series: Record<string, AnyRecord[]> = {};
  for (const row of metrics) (series[row.metric_key] ||= []).push({
    period_start: row.period_start, value: String(row.value), unit: row.unit,
    source: row.source, verification_status: row.verification_status,
  });
  const profile = state.profiles[String(company.id)];
  return {
    company: { id: company.id, name: company.name, industry: company.industry, country: company.country, currency: company.currency },
    snapshot: {
      employee_count: profile?.employee_count ?? null,
      monthly_revenue: profile?.monthly_revenue == null ? null : String(profile.monthly_revenue),
      monthly_expenses: profile?.monthly_expenses == null ? null : String(profile.monthly_expenses),
      available_budget: profile?.available_budget == null ? null : String(profile.available_budget),
    },
    counts: {
      objectives_total: objectives.length, objectives_active: objectives.filter(row => row.status === 'active').length,
      problems_total: problems.length, problems_open: problems.filter(row => row.status === 'open').length,
      metric_observations: metrics.length,
    },
    metrics_series: series,
    data_notice: 'Analítica descriptiva local. Los escenarios preventivos se calculan por reglas transparentes y no representan pronósticos probabilísticos ni causalidad.',
    generated_at: new Date().toISOString(),
  };
}

function indicatorRows(state: PrototypeState, companyId: number): AnyRecord[] {
  const groups = new Map<string, AnyRecord[]>();
  for (const row of companyRows(state, companyId, 'metrics')) {
    const key = `${row.metric_key}\u0000${row.unit}\u0000${row.source}`;
    const group = groups.get(key) || [];
    group.push(row); groups.set(key, group);
  }
  return [...groups.values()].map(rows => {
    rows.sort((a, b) => String(a.period_start).localeCompare(String(b.period_start)));
    const first = rows[0]; const latest = rows[rows.length - 1]; const previous = rows.length > 1 ? rows[rows.length - 2] : null;
    const change = previous ? Number(latest.value) - Number(previous.value) : null;
    const percent = previous && Number(previous.value) !== 0 ? change! / Math.abs(Number(previous.value)) * 100 : null;
    return {
      metric_key: latest.metric_key, unit: latest.unit, source: latest.source,
      observations: rows.length, first_period: first.period_start, latest_period: latest.period_start,
      latest_value: String(latest.value), previous_value: previous ? String(previous.value) : null,
      absolute_change: change === null ? null : String(change),
      change_percent: percent === null ? null : percent.toFixed(2),
      latest_verification_status: latest.verification_status,
      comparison_note: 'Variación entre las dos observaciones más recientes del mismo indicador, unidad y fuente; no es una predicción.',
    };
  });
}

function readinessFor(state: PrototypeState, company: AnyRecord): AnyRecord {
  const profile = state.profiles[String(company.id)];
  const objectives = companyRows(state, company.id, 'objectives').filter(row => row.status === 'active');
  const problems = companyRows(state, company.id, 'problems').filter(row => row.status === 'open');
  const metrics = companyRows(state, company.id, 'metrics');
  const verified = metrics.filter(row => row.verification_status === 'verified');
  const checks = [
    { key: 'company_context', ready: !!(company.industry && company.country), reason: company.industry && company.country ? 'Sector y país registrados.' : 'Falta sector o país.' },
    { key: 'resource_profile', ready: !!(profile && profile.employee_count != null && profile.available_budget != null), reason: profile && profile.employee_count != null && profile.available_budget != null ? 'Personal y presupuesto registrados.' : 'Falta registrar personal o presupuesto.' },
    { key: 'objectives', ready: objectives.length > 0, reason: `Objetivos activos: ${objectives.length}.` },
    { key: 'problems', ready: problems.length > 0, reason: `Problemas abiertos: ${problems.length}.` },
    { key: 'evidence', ready: metrics.length > 0, reason: `Observaciones métricas: ${metrics.length}.` },
    { key: 'verified_evidence', ready: verified.length > 0, reason: `Observaciones verificadas: ${verified.length} de ${metrics.length}.` },
  ];
  const readyCount = checks.filter(item => item.ready).length;
  return {
    company_id: company.id, readiness_percent: Math.round(100 * readyCount / checks.length),
    ready_checks: readyCount, total_checks: checks.length, checks,
    status: readyCount === checks.length ? 'ready_for_preliminary_analysis' : 'information_incomplete',
    meaning: 'Indicador de preparación documental; no mide la salud de la empresa ni garantiza que una recomendación sea correcta.',
    next_step: 'Completar los elementos pendientes y validar la procedencia de los datos antes de un diagnóstico.',
  };
}

function decisionDiagnosis(state: PrototypeState, companyId: number, problem: AnyRecord): AnyRecord {
  const profile = state.profiles[String(companyId)];
  const metrics = companyRows(state, companyId, 'metrics').sort((a, b) => String(b.period_start).localeCompare(String(a.period_start))).slice(0, 100);
  const verified = metrics.filter(row => row.verification_status === 'verified');
  const evidence = verified.slice(0, 20).map(row => ({ metric_key: row.metric_key, period: row.period_start, value: String(row.value), unit: row.unit, source: row.source, verification_status: row.verification_status }));
  const missing: string[] = [];
  if (profile?.available_budget == null) missing.push('presupuesto disponible');
  if (profile?.employee_count == null) missing.push('número de colaboradores');
  if (!verified.length) missing.push('al menos una observación verificada');
  return {
    problem: { id: problem.id, title: problem.title, description: problem.description, impact_area: problem.impact_area, urgency: problem.urgency },
    resources: {
      employee_count: profile?.employee_count ?? null,
      monthly_revenue: profile?.monthly_revenue == null ? null : String(profile.monthly_revenue),
      monthly_expenses: profile?.monthly_expenses == null ? null : String(profile.monthly_expenses),
      available_budget: profile?.available_budget == null ? null : String(profile.available_budget),
    },
    metric_count: metrics.length, verified_metric_count: verified.length, evidence_refs: evidence,
    problem_statement: problem.description, symptoms: [problem.title], causes_hypotheses: [], confirmed_causes: [],
    evidence, missing_information: missing,
    notice: 'Se registró el problema y su contexto. No se atribuyen causas sin evidencia; las hipótesis requieren validación humana.',
  };
}

function assertCompanyAndUser(state: PrototypeState, user: AnyRecord, companyId: number): AnyRecord {
  return getCompany(state, user, companyId);
}

function parseBody(options: RequestInit): any {
  if (!options.body) return {};
  if (typeof options.body === 'string') {
    try { return JSON.parse(options.body); } catch { return {}; }
  }
  return options.body;
}

async function prototypeRequestLocal(path: string, options: RequestInit = {}): Promise<any> {
  const state = readState();
  const user = currentIdentity(state);
  const url = new URL(path, 'https://side.prototype.local');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = (options.method || 'GET').toUpperCase();
  const body = parseBody(options);
  const companyMatch = pathname.match(/^\/api\/v1\/companies\/(\d+)(?:\/(.*))?$/);
  const companyId = companyMatch ? Number(companyMatch[1]) : 0;
  const companyTail = companyMatch?.[2] || '';
  const now = () => new Date().toISOString();

  if (pathname === '/api/v1/auth/session' && method === 'POST') {
    audit(state, user, null, 'auth.login', 'session', null, { provider: 'supabase', mode: 'cloud_workspace' });
    saveState(state); return { status: 'recorded', scope: 'local_prototype' };
  }
  if (pathname === '/api/v1/auth/logout' && method === 'POST') {
    audit(state, user, null, 'auth.logout', 'session', null, { scope: 'local_prototype' });
    saveState(state); return { status: 'recorded' };
  }

  if (pathname === '/api/v1/companies' && method === 'GET') {
    const rows = state.companies.filter(row => row.owner_uid === user.uid).sort((a, b) => a.name.localeCompare(b.name));
    saveState(state); return rows;
  }
  if (pathname === '/api/v1/companies' && method === 'POST') {
    const name = String(body.name || '').trim();
    if (name.length < 2) throw new Error('El nombre de la empresa debe contener al menos 2 caracteres.');
    const duplicate = state.companies.some(row => row.owner_uid === user.uid && row.name.toLowerCase() === name.toLowerCase());
    if (duplicate) throw new Error('Ya existe una empresa con ese nombre en esta cuenta.');
    const company = {
      id: nextId(state, 'company'), name, industry: body.industry || null,
      country: body.country || null, currency: String(body.currency || 'MXN').toUpperCase(),
      owner_id: user.id, owner_uid: user.uid, owner_email: user.email,
      created_at: now(), updated_at: now(),
    };
    state.companies.push(company);
    audit(state, user, company.id, 'company.create', 'company', String(company.id));
    saveState(state); return company;
  }

  if (!companyMatch) {
    if (pathname.startsWith('/api/v1/admin/')) {
      throw new Error('La administración del sistema está deshabilitada en esta versión de SIDE.');
    }
    throw new Error('Función de prototipo no reconocida.');
  }

  const company = assertCompanyAndUser(state, user, companyId);
  if (companyTail === 'profile' && method === 'GET') { saveState(state); return state.profiles[String(companyId)] || null; }
  if (companyTail === 'profile' && method === 'PUT') {
    const profile = { ...body, id: companyId, company_id: companyId, updated_at: now() };
    state.profiles[String(companyId)] = profile;
    audit(state, user, companyId, 'profile.update', 'company_profile', String(companyId));
    saveState(state); return profile;
  }

  const budgetMatch = companyTail.match(/^budgets(?:\/(\d+))?$/);
  if (budgetMatch) {
    const budgetId = budgetMatch[1] ? Number(budgetMatch[1]) : 0;
    if (method === 'GET' && !budgetId) {
      const requestedPeriod = url.searchParams.get('period');
      const rows = companyRows(state, companyId, 'budgets').filter(row => !requestedPeriod || row.period === requestedPeriod).sort((a, b) => String(a.category).localeCompare(String(b.category), 'es-MX'));
      saveState(state); return rows;
    }
    if (method === 'POST' && !budgetId) {
      const category = String(body.category || '').trim(); const period = String(body.period || ''); const amount = Number(body.amount);
      if (category.length < 2 || category.length > 80) throw new Error('La categoría debe tener entre 2 y 80 caracteres.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('El periodo debe tener formato AAAA-MM.');
      if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999) throw new Error('El presupuesto debe ser un importe positivo válido.');
      const duplicate = companyRows(state, companyId, 'budgets').some(row => row.period === period && String(row.category).trim().toLowerCase() === category.toLowerCase());
      if (duplicate) throw new Error('Ya existe un presupuesto para esa categoría y periodo. Edita el registro existente.');
      const row = { id: nextId(state, 'budget'), company_id: companyId, category, period, amount: amount.toFixed(2), notes: String(body.notes || '').trim().slice(0, 500) || null, created_at: now(), updated_at: now() };
      state.budgets.push(row); audit(state, user, companyId, 'budget.create', 'budget', String(row.id), { category, period, amount: row.amount }); saveState(state); return row;
    }
    if (method === 'PUT' && budgetId) {
      const row = state.budgets.find(item => item.id === budgetId && item.company_id === companyId);
      if (!row) throw new Error('Presupuesto no encontrado.');
      const category = String(body.category || '').trim(); const period = String(body.period || ''); const amount = Number(body.amount);
      if (category.length < 2 || category.length > 80) throw new Error('La categoría debe tener entre 2 y 80 caracteres.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('El periodo debe tener formato AAAA-MM.');
      if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999) throw new Error('El presupuesto debe ser un importe positivo válido.');
      const duplicate = companyRows(state, companyId, 'budgets').some(item => item.id !== budgetId && item.period === period && String(item.category).trim().toLowerCase() === category.toLowerCase());
      if (duplicate) throw new Error('Ya existe otro presupuesto para esa categoría y periodo.');
      Object.assign(row, { category, period, amount: amount.toFixed(2), notes: String(body.notes || '').trim().slice(0, 500) || null, updated_at: now() });
      audit(state, user, companyId, 'budget.update', 'budget', String(row.id), { category, period, amount: row.amount }); saveState(state); return row;
    }
    if (method === 'DELETE' && budgetId) {
      const index = state.budgets.findIndex(item => item.id === budgetId && item.company_id === companyId);
      if (index < 0) throw new Error('Presupuesto no encontrado.');
      const row = state.budgets[index]; state.budgets.splice(index, 1);
      audit(state, user, companyId, 'budget.delete', 'budget', String(budgetId), { category: row.category, period: row.period }); saveState(state); return null;
    }
  }

  const budgetExpenseMatch = companyTail.match(/^budget-expenses(?:\/(\d+))?$/);
  if (budgetExpenseMatch) {
    const expenseId = budgetExpenseMatch[1] ? Number(budgetExpenseMatch[1]) : 0;
    if (method === 'GET' && !expenseId) {
      const requestedPeriod = url.searchParams.get('period');
      const rows = companyRows(state, companyId, 'budgetExpenses').filter(row => !requestedPeriod || row.period === requestedPeriod).sort((a, b) => String(b.expense_date).localeCompare(String(a.expense_date)) || b.id - a.id);
      saveState(state); return rows;
    }
    if (method === 'POST' && !expenseId) {
      const category = String(body.category || '').trim(); const period = String(body.period || ''); const expenseDate = String(body.expense_date || ''); const amount = Number(body.amount);
      if (category.length < 2 || category.length > 80) throw new Error('La categoría debe tener entre 2 y 80 caracteres.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('El periodo debe tener formato AAAA-MM.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate) || expenseDate.slice(0, 7) !== period || Number.isNaN(Date.parse(`${expenseDate}T12:00:00`))) throw new Error('La fecha del gasto debe ser válida y pertenecer al periodo seleccionado.');
      if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999) throw new Error('El gasto debe ser un importe positivo válido.');
      const row = { id: nextId(state, 'budgetExpense'), company_id: companyId, category, period, expense_date: expenseDate, amount: amount.toFixed(2), description: String(body.description || '').trim().slice(0, 500) || null, created_at: now() };
      state.budgetExpenses.push(row); audit(state, user, companyId, 'budget_expense.create', 'budget_expense', String(row.id), { category, period, amount: row.amount }); saveState(state); return row;
    }
    if (method === 'DELETE' && expenseId) {
      const index = state.budgetExpenses.findIndex(item => item.id === expenseId && item.company_id === companyId);
      if (index < 0) throw new Error('Movimiento de gasto no encontrado.');
      const row = state.budgetExpenses[index]; state.budgetExpenses.splice(index, 1);
      audit(state, user, companyId, 'budget_expense.delete', 'budget_expense', String(expenseId), { category: row.category, period: row.period, amount: row.amount }); saveState(state); return null;
    }
  }

  const objectiveMatch = companyTail.match(/^objectives(?:\/(\d+))?$/);
  if (objectiveMatch) {
    const objectiveId = objectiveMatch[1] ? Number(objectiveMatch[1]) : 0;
    if (method === 'GET') { const rows = companyRows(state, companyId, 'objectives').sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))); saveState(state); return rows; }
    if (method === 'POST') {
      const title = String(body.title || '').trim();
      if (title.length < 2) throw new Error('El objetivo debe contener al menos 2 caracteres.');
      const row = { id: nextId(state,'objective'), company_id: companyId, title, description: body.description || null, priority: body.priority || 'medium', status: 'active', created_at: now(), updated_at: now() };
      state.objectives.push(row); audit(state,user,companyId,'objective.create','objective',String(row.id)); saveState(state); return row;
    }
    if (method === 'PUT') {
      const row = state.objectives.find(item => item.id === objectiveId && item.company_id === companyId);
      if (!row) throw new Error('Objetivo no encontrado.');
      Object.assign(row,{ title: String(body.title || '').trim(), description: body.description || null, priority: body.priority || 'medium', updated_at: now() });
      audit(state,user,companyId,'objective.update','objective',String(row.id)); saveState(state); return row;
    }
    if (method === 'DELETE') {
      const index = state.objectives.findIndex(item => item.id === objectiveId && item.company_id === companyId);
      if (index < 0) throw new Error('Objetivo no encontrado.');
      state.objectives.splice(index,1); audit(state,user,companyId,'objective.delete','objective',String(objectiveId)); saveState(state); return null;
    }
  }

  const problemMatch = companyTail.match(/^problems(?:\/(\d+))?$/);
  if (problemMatch) {
    const problemId = problemMatch[1] ? Number(problemMatch[1]) : 0;
    if (method === 'GET') { const rows = companyRows(state, companyId, 'problems').sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))); saveState(state); return rows; }
    if (method === 'POST') {
      const title = String(body.title || '').trim(); const description = String(body.description || '').trim();
      if (title.length < 2 || description.length < 5) throw new Error('El problema necesita un título y una descripción de al menos 5 caracteres.');
      const row = { id: nextId(state,'problem'), company_id: companyId, title, description, impact_area: body.impact_area || null, urgency: body.urgency || 'medium', status: 'open', created_at: now(), updated_at: now() };
      state.problems.push(row); audit(state,user,companyId,'problem.create','problem',String(row.id)); saveState(state); return row;
    }
    if (method === 'PUT') {
      const row = state.problems.find(item => item.id === problemId && item.company_id === companyId);
      if (!row) throw new Error('Problema no encontrado.');
      Object.assign(row,{ title: String(body.title || '').trim(), description: String(body.description || '').trim(), impact_area: body.impact_area || null, urgency: body.urgency || 'medium', updated_at: now() });
      audit(state,user,companyId,'problem.update','problem',String(row.id)); saveState(state); return row;
    }
    if (method === 'DELETE') {
      const index = state.problems.findIndex(item => item.id === problemId && item.company_id === companyId);
      if (index < 0) throw new Error('Problema no encontrado.');
      const hasDecision = state.decisions.some(item => item.company_id === companyId && item.problem_id === problemId);
      if (hasDecision) throw new Error('No se puede eliminar un problema vinculado a un expediente de decisión.');
      state.problems.splice(index,1); audit(state,user,companyId,'problem.delete','problem',String(problemId)); saveState(state); return null;
    }
  }

  if (companyTail === 'governance/quality' && method === 'GET') { const result = qualityFor(state,company); saveState(state); return result; }
  if (companyTail.startsWith('governance/audit') && method === 'GET') {
    const limit = Math.max(1,Math.min(500,Number(url.searchParams.get('limit') || 100)));
    const rows = state.audit.filter(row => row.company_id === companyId).slice(0,limit); saveState(state); return rows;
  }
  if (companyTail === 'analytics/overview' && method === 'GET') { const result = metricsOverview(state,company); saveState(state); return result; }
  if (companyTail === 'analytics/indicators' && method === 'GET') {
    const metricKey = url.searchParams.get('metric_key');
    const indicators = indicatorRows(state,companyId).filter(row => !metricKey || row.metric_key === metricKey);
    saveState(state); return { company_id: companyId, indicators, limitations: ['No se mezclan unidades ni fuentes.','No se infieren periodos faltantes.','Una variación descriptiva no demuestra causalidad ni predice el futuro.'] };
  }
  if (companyTail === 'readiness' && method === 'GET') { const result = readinessFor(state,company); saveState(state); return result; }
  if (companyTail === 'metrics' && method === 'GET') {
    const metricKey = url.searchParams.get('metric_key');
    const rows = companyRows(state,companyId,'metrics').filter(row => !metricKey || row.metric_key === metricKey).sort((a,b)=>String(b.period_start).localeCompare(String(a.period_start)));
    saveState(state); return rows.slice(0,Number(url.searchParams.get('limit')||500));
  }

  const improvementPlanMatch = companyTail.match(/^improvement-plans(?:\/(\d+))?$/);
  if (improvementPlanMatch) {
    const planId = improvementPlanMatch[1] ? Number(improvementPlanMatch[1]) : 0;
    if (method === 'GET') {
      const rows = companyRows(state, companyId, 'improvement_plans')
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      saveState(state);
      return rows;
    }
    if (method === 'POST') {
      const title = String(body.title || '').trim();
      const selectedOption = String(body.selected_option || '').trim();
      const recommendation = String(body.recommendation || '').trim();
      const owner = String(body.owner || 'Por asignar').trim() || 'Por asignar';
      const dueDate = String(body.due_date || '').trim();
      const successMeasure = String(body.success_measure || '').trim();
      const tasksInput = Array.isArray(body.tasks) ? body.tasks : [];
      if (title.length < 3 || title.length > 200) throw new Error('El título del plan debe tener entre 3 y 200 caracteres.');
      if (selectedOption.length < 3 || recommendation.length < 5) throw new Error('El plan necesita una opción seleccionada y una recomendación válida.');
      if (owner.length > 120) throw new Error('El responsable no puede superar 120 caracteres.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T00:00:00Z`))) throw new Error('La fecha compromiso no tiene un formato válido.');
      if (successMeasure.length < 5 || successMeasure.length > 500) throw new Error('Define un criterio de éxito de entre 5 y 500 caracteres.');
      if (tasksInput.length < 3 || tasksInput.length > 15) throw new Error('El plan debe contener entre 3 y 15 actividades de seguimiento.');
      const taskIds = new Set<string>();
      const tasks = tasksInput.map((task: AnyRecord, index: number) => {
        const id = String(task.id || `step-${index + 1}`);
        const taskTitle = String(task.title || '').trim();
        const description = String(task.description || '').trim();
        const evidence = String(task.evidence || '').trim();
        if (!taskTitle || taskTitle.length > 160 || !description || description.length > 1000 || evidence.length > 500) {
          throw new Error(`La actividad ${index + 1} tiene información incompleta o demasiado extensa.`);
        }
        if (taskIds.has(id)) throw new Error('El checklist contiene identificadores de actividad duplicados.');
        taskIds.add(id);
        return {
          id, phase: String(task.phase || 'Implementación').slice(0, 80), title: taskTitle,
          description, evidence, completed: false, completed_at: null,
        };
      });
      const plan = {
        id: nextId(state, 'improvement_plan'), company_id: companyId,
        title, source_type: String(body.source_type || 'recommendation').slice(0, 40),
        source_id: String(body.source_id || '').slice(0, 120),
        selected_option: selectedOption.slice(0, 300), recommendation: recommendation.slice(0, 1000),
        scenario: String(body.scenario || '').slice(0, 1000), evidence: String(body.evidence || '').slice(0, 1000),
        rule: String(body.rule || '').slice(0, 180), priority: String(body.priority || 'medium').slice(0, 20),
        owner, start_date: String(body.start_date || now().slice(0, 10)), due_date: dueDate,
        success_measure: successMeasure, tasks,
        delivery_status: 'delivered', execution_status: 'pending',
        created_by: user.email, created_at: now(), delivered_at: now(), updated_at: now(),
      };
      state.improvement_plans.push(plan);
      audit(state, user, companyId, 'improvement_plan.delivered', 'improvement_plan', String(plan.id), {
        source_type: plan.source_type, source_id: plan.source_id, task_count: tasks.length,
      });
      saveState(state);
      return plan;
    }
    if (method === 'PUT') {
      const plan = state.improvement_plans.find(row => row.id === planId && row.company_id === companyId);
      if (!plan) throw new Error('El plan de mejora no existe para esta empresa.');
      if (body.task_id !== undefined) {
        const task = (plan.tasks || []).find((row: AnyRecord) => row.id === String(body.task_id));
        if (!task) throw new Error('La actividad del checklist no existe.');
        task.completed = Boolean(body.completed);
        task.completed_at = task.completed ? now() : null;
        const completed = plan.tasks.filter((row: AnyRecord) => row.completed).length;
        plan.execution_status = completed === plan.tasks.length ? 'completed' : completed > 0 ? 'in_progress' : 'pending';
        audit(state, user, companyId, 'improvement_plan.checklist_update', 'improvement_plan', String(plan.id), {
          task_id: task.id, completed: task.completed, progress: `${completed}/${plan.tasks.length}`,
        });
      }
      if (body.owner !== undefined) {
        const owner = String(body.owner || '').trim();
        if (!owner || owner.length > 120) throw new Error('Indica un responsable válido (máximo 120 caracteres).');
        plan.owner = owner;
      }
      if (body.due_date !== undefined) {
        const dueDate = String(body.due_date || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(Date.parse(`${dueDate}T00:00:00Z`))) throw new Error('La fecha compromiso no tiene un formato válido.');
        plan.due_date = dueDate;
      }
      plan.updated_at = now();
      saveState(state);
      return plan;
    }
  }

  const decisionListMatch = companyTail.match(/^decisions(?:\/(\d+))?(?:\/(.*))?$/);
  if (decisionListMatch) {
    const caseId = decisionListMatch[1] ? Number(decisionListMatch[1]) : 0;
    const suffix = decisionListMatch[2] || '';
    if (!caseId && method === 'GET') {
      const rows = companyRows(state,companyId,'decisions').sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).map(row=>({id:row.id,title:row.title,status:row.status,problem_id:row.problem_id,created_at:row.created_at}));
      saveState(state); return rows;
    }
    if (!caseId && method === 'POST') {
      const problem = state.problems.find(row => row.id === Number(body.problem_id) && row.company_id === companyId);
      if (!problem) throw new Error('El problema seleccionado no existe en esta empresa.');
      if (body.objective_id && !state.objectives.some(row => row.id === Number(body.objective_id) && row.company_id === companyId)) throw new Error('El objetivo seleccionado no existe en esta empresa.');
      const diagnosis = decisionDiagnosis(state,companyId,problem);
      const row = { id: nextId(state,'decision'), company_id: companyId, problem_id: problem.id, objective_id: body.objective_id ? Number(body.objective_id) : null, title: String(body.title || '').trim(), desired_outcome: body.desired_outcome, scope: body.scope, status: 'draft', diagnosis, alternatives: [], created_at: now() };
      state.decisions.push(row); audit(state,user,companyId,'decision_case.create','decision_case',String(row.id),{verified_evidence:diagnosis.verified_metric_count}); saveState(state);
      return { id: row.id, status: row.status, diagnosis };
    }
    const decision = state.decisions.find(row => row.id === caseId && row.company_id === companyId);
    if (!decision) throw new Error('Expediente de decisión no encontrado.');
    if (!suffix && method === 'GET') { saveState(state); return decision; }
    if (suffix === 'alternatives' && method === 'POST') {
      if (decision.alternatives.length) throw new Error('El expediente ya tiene alternativas; crea otro expediente para una nueva comparación.');
      if (!Array.isArray(body) || body.length !== 3 || new Set(body.map((row:any)=>row.tier)).size !== 3) throw new Error('Debes proporcionar exactamente tres alternativas.');
      const profile = state.profiles[String(companyId)];
      const created = body.map((item:AnyRecord) => {
        const reasons: string[] = []; let feasibility = 'unassessed';
        if (item.investment_estimate == null) reasons.push('Inversión no estimada');
        else if (profile?.available_budget != null && Number(item.investment_estimate) > Number(profile.available_budget)) { feasibility = 'infeasible'; reasons.push('La inversión supera el presupuesto disponible declarado'); }
        if (item.staff_hours == null) reasons.push('Horas de personal no estimadas');
        if (feasibility !== 'infeasible' && !reasons.length) feasibility = 'provisionally_feasible';
        return { id: nextId(state,'alternative'), case_id: caseId, company_id: companyId, tier:item.tier, title:item.title, description:item.description, investment_estimate:item.investment_estimate == null ? null : String(item.investment_estimate), staff_hours:item.staff_hours == null ? null : String(item.staff_hours), duration_days:item.duration_days ?? null, feasibility, reasons, dependencies:item.dependencies || [], risks:item.risks || [] };
      });
      decision.alternatives = created; decision.status = 'alternatives_defined';
      audit(state,user,companyId,'decision.alternatives.create','decision_case',String(caseId)); saveState(state);
      return { case_id: caseId, alternatives: created.map(({id,tier,feasibility,reasons})=>({id,tier,feasibility,reasons})), notice:'Las estimaciones fueron aportadas por el usuario. La viabilidad no sustituye la aprobación empresarial.' };
    }
    const altAction = suffix.match(/^alternatives\/(\d+)\/(simulate|pilots)$/);
    if (altAction) {
      const alternativeId = Number(altAction[1]);
      const alt = decision.alternatives.find((row:any)=>row.id===alternativeId);
      if (!alt) throw new Error('Alternativa no encontrada.');
      if (altAction[2] === 'simulate' && method === 'POST') {
        if (alt.feasibility === 'infeasible') throw new Error('No se simula una alternativa que incumple el presupuesto declarado.');
        if (alt.investment_estimate == null || Number(body.cost_estimate) !== Number(alt.investment_estimate)) throw new Error('El costo de simulación debe coincidir con la inversión estimada.');
        const cost = Number(body.cost_estimate); const benefit = Number(body.benefit_estimate); const uncertainty = Number(body.uncertainty_percent || 0) / 100;
        const net = benefit - cost; const roi = cost ? net / cost * 100 : null;
        const results = { scenario:'user_parameterized_range', benefit_low:String(benefit*(1-uncertainty)), benefit_base:String(benefit), benefit_high:String(benefit*(1+uncertainty)), net_base:String(net), roi_percent_base:roi === null ? null : roi.toFixed(2), horizon_months:body.horizon_months, assumptions:body.assumptions || [], warning:'Resultado SIMULADO con parámetros aportados por el usuario. No es pronóstico, garantía ni resultado real.' };
        const sim = { id: nextId(state,'simulation'), company_id:companyId, case_id:caseId, alternative_id:alternativeId, results, created_at:now() };
        state.simulations.push(sim); audit(state,user,companyId,'simulation.create','simulation_run',String(sim.id),{alternative_id:alternativeId}); saveState(state);
        return { id:sim.id, result_type:'simulated', model_version:'side-prototype-0.1', results };
      }
      if (altAction[2] === 'pilots' && method === 'POST') {
        if (new Date(body.end_date).getTime() <= new Date(body.start_date).getTime()) throw new Error('La fecha final debe ser posterior a la inicial.');
        const pilot = { id: nextId(state,'pilot'), company_id:companyId, case_id:caseId, alternative_id:alternativeId, metric_key:body.metric_key, unit:body.unit, baseline_value:String(body.baseline_value), target_value:String(body.target_value), actual_value:null, start_date:body.start_date, end_date:body.end_date, status:'planned', notes:body.notes || null, created_at:now() };
        state.pilots.push(pilot); audit(state,user,companyId,'pilot.create','pilot',String(pilot.id)); saveState(state);
        return { id:pilot.id, status:pilot.status, result_type:'planned', notice:'El piloto quedó planificado. Los resultados deberán ser capturados y validados por la empresa.' };
      }
    }
    if (suffix === 'approve' && method === 'POST') {
      if (decision.alternatives.length !== 3 || decision.alternatives.some((row:any)=>row.feasibility !== 'provisionally_feasible')) throw new Error('Se requieren tres alternativas con costos y horas estimados y viabilidad provisional antes de aprobar.');
      decision.status = 'approved_by_owner'; audit(state,user,companyId,'decision.approve','decision_case',String(caseId)); saveState(state);
      return { id:caseId, status:decision.status, notice:'Aprobación registrada. SIDE no ejecuta acciones operativas.' };
    }
  }

  if (companyTail === 'adaptive/evaluate' && method === 'GET') {
    const metricKey = url.searchParams.get('metric_key') || ''; const source = url.searchParams.get('source') || ''; const unit = url.searchParams.get('unit') || '';
    const rows = companyRows(state,companyId,'metrics').filter(row=>row.metric_key===metricKey && row.source===source && row.unit===unit && row.verification_status==='verified').sort((a,b)=>String(a.period_start).localeCompare(String(b.period_start)));
    if (rows.length < 12) { saveState(state); return { status:'insufficient_evidence', eligible:false, verified_observations:rows.length, required:12, reason:'Se requieren al menos 12 observaciones verificadas de la misma métrica, fuente y unidad. No se generó predicción.' }; }
    const values=rows.map(row=>Number(row.value)); const split=Math.min(values.length-3,Math.max(8,Math.floor(values.length*.8))); const train=values.slice(0,split); const test=values.slice(split);
    const xs=train.map((_,i)=>i); const xm=xs.reduce((a,b)=>a+b,0)/xs.length; const ym=train.reduce((a,b)=>a+b,0)/train.length; const denom=xs.reduce((sum,x)=>sum+(x-xm)**2,0);
    const slope=denom?xs.reduce((sum,x,i)=>sum+(x-xm)*(train[i]-ym),0)/denom:0; const intercept=ym-slope*xm;
    const predictions=test.map((_,i)=>intercept+slope*(split+i)); const naive=test.map(()=>train[train.length-1]);
    const mae=(arr:number[])=>arr.reduce((sum,v,i)=>sum+Math.abs(v-test[i]),0)/test.length;
    const modelMae=mae(predictions), naiveMae=mae(naive), eligible=modelMae<naiveMae;
    const estimate=eligible?intercept+slope*values.length:null;
    audit(state,user,companyId,'adaptive.evaluate','metric_model',null,{metric_key:metricKey,observations:rows.length}); saveState(state);
    return { status:'experimental_model_evaluated', eligible, model:'ordinary_least_squares_time_index', model_version:'side-prototype-0.1', metric_key:metricKey, source, unit, verified_observations:rows.length, train_observations:train.length, test_observations:test.length, test_mae:Number(modelMae.toFixed(6)), naive_baseline_mae:Number(naiveMae.toFixed(6)), next_period_estimate:estimate===null?null:Number(estimate.toFixed(6)), decision:eligible?'experimental_estimate_only':'model_rejected_against_naive_baseline', limitations:['Modelo univariado y lineal; no implica causalidad.','No considera estacionalidad, inflación ni variables externas.','La estimación no es resultado real ni debe automatizar decisiones.'] };
  }

  throw new Error(`Función de prototipo no reconocida: ${method} ${pathname}`);
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); if (row.some(value => value.trim())) rows.push(row); row = []; field = ''; }
    else field += char;
  }
  row.push(field.replace(/\r$/, ''));
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

export async function prototypeImportMetrics(companyId: number, file: File, commit: boolean): Promise<AnyRecord> {
  await hydrateCloudState();
  const state = readState(); const user = currentIdentity(state); const company = getCompany(state,user,companyId);
  if (!file.name.toLowerCase().endsWith('.csv')) throw new Error('Solo se admite CSV.');
  if (file.size > 5 * 1024 * 1024) throw new Error('El archivo supera el límite de 5 MB.');
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('El CSV está vacío.');
  const headers = rows[0].map(value => value.trim());
  const required = ['period_start','metric_key','value','unit','source'];
  if (!required.every(name => headers.includes(name))) throw new Error('Faltan columnas requeridas: period_start, metric_key, value, unit, source.');
  const accepted: AnyRecord[] = []; const errors: AnyRecord[] = []; const seen = new Set<string>();
  for (let index = 1; index < rows.length && index <= 5000; index += 1) {
    const values = rows[index]; const raw: AnyRecord = {};
    headers.forEach((header, pos) => { raw[header] = values[pos] ?? ''; });
    try {
      const period = String(raw.period_start || '').trim(); const key = String(raw.metric_key || '').trim();
      const unit = String(raw.unit || '').trim(); const source = String(raw.source || '').trim();
      const value = Number(String(raw.value || '').trim());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period) || Number.isNaN(Date.parse(`${period}T00:00:00Z`))) throw new Error('period_start debe tener formato YYYY-MM-DD.');
      if (!key || key.length > 100 || !unit || unit.length > 40 || !source || source.length > 160) throw new Error('metric_key, unit o source vacío o demasiado largo.');
      if (!Number.isFinite(value) || Math.abs(value) >= 1e18) throw new Error('value debe ser un decimal finito dentro del límite.');
      const signature = `${key}|${period}|${source}`;
      if (seen.has(signature)) throw new Error('Registro duplicado dentro del archivo.');
      if (companyRows(state,companyId,'metrics').some(row=>row.metric_key===key&&row.period_start===period&&row.source===source)) throw new Error('Ya existe una observación con la misma métrica, periodo y fuente.');
      seen.add(signature); accepted.push({ period_start:period, metric_key:key, value:value.toFixed(2), unit, source, notes:String(raw.notes||'').trim().slice(0,2000)||null });
    } catch (error) { errors.push({ line:index+1, error:(error as Error).message }); }
  }
  if (rows.length > 5001) errors.push({ line:5002, error:'Máximo 5000 filas por archivo.' });
  if (errors.length) return { status:'rejected', committed:false, valid_rows:accepted.length, errors, message:'No se importó ningún registro. Corrige los errores y vuelve a validar.' };
  if (!commit) return { status:'preview', committed:false, valid_rows:accepted.length, errors:[], sample:accepted.slice(0,10), message:'Vista previa local. Confirma la importación para guardar en este dispositivo.' };
  for (const item of accepted) state.metrics.push({ id:nextId(state,'metric'), company_id:companyId, ...item, source_type:'user_import', verification_status:'unverified', created_at:new Date().toISOString() });
  audit(state,user,companyId,'metrics.import','metric_record',null,{rows:accepted.length,filename:file.name,mode:'supabase_cloud'});
  saveState(state);
  await persistRemoteCompany(state, companyId, readOrganizationMap());
  return { status:'imported', committed:true, imported_rows:accepted.length, verification_status:'unverified', message:`Se sincronizaron ${accepted.length} observaciones con la nube.` };
}

export async function prototypeExportMetrics(companyId: number): Promise<string> {
  await hydrateCloudState();
  const state = readState(); const user = currentIdentity(state); getCompany(state,user,companyId);
  const rows = companyRows(state,companyId,'metrics').sort((a,b)=>String(a.period_start).localeCompare(String(b.period_start))||String(a.metric_key).localeCompare(String(b.metric_key)));
  const headers = ['period_start','metric_key','value','unit','source','source_type','verification_status','notes'];
  const quote = (value: any) => `"${String(value ?? '').replace(/"/g,'""')}"`;
  const content = [headers.map(quote).join(','), ...rows.map(row=>[row.period_start,row.metric_key,row.value,row.unit,row.source,row.source_type,row.verification_status,row.notes].map(quote).join(','))].join('\r\n');
  audit(state,user,companyId,'metrics.export','metric_record',null,{rows:rows.length,mode:'supabase_cloud'}); saveState(state);
  await persistRemoteCompany(state, companyId, readOrganizationMap());
  return `\uFEFF${content}`;
}


// -----------------------------------------------------------------------------
// Supabase cloud persistence. A JSONB snapshot per organization keeps the current
// module API compatible during 1.7; later releases can normalize collections.
// -----------------------------------------------------------------------------

type OrganizationMap = Record<string, number>;

function readOrganizationMap(): OrganizationMap {
  try {
    const raw = window.localStorage.getItem(CLOUD_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed as OrganizationMap : {};
  } catch {
    return {};
  }
}

function writeOrganizationMap(map: OrganizationMap): void {
  window.localStorage.setItem(CLOUD_MAP_KEY, JSON.stringify(map));
}

function getOrAssignLocalCompanyId(organizationId: string, state: PrototypeState, map: OrganizationMap): number {
  const existing = Number(map[organizationId]);
  if (Number.isSafeInteger(existing) && existing > 0) return existing;
  const localId = nextId(state, 'company');
  map[organizationId] = localId;
  return localId;
}

function organizationIdForLocalCompany(localCompanyId: number, map: OrganizationMap): string | null {
  const found = Object.entries(map).find(([, localId]) => Number(localId) === Number(localCompanyId));
  return found?.[0] || null;
}

function makeSlug(name: string, localId: number): string {
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42) || 'empresa';
  const suffix = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    : `${Date.now().toString(36)}${localId}`.slice(-8);
  return `${base}-${suffix}`;
}

function workspacePayloadForCompany(state: PrototypeState, companyId: number): AnyRecord {
  const payload: AnyRecord = {
    schema_version: 1,
    profile: state.profiles[String(companyId)] || null,
  };
  for (const key of CLOUD_COLLECTIONS) {
    payload[key] = (state as any)[key].filter((row: AnyRecord) => Number(row.company_id) === Number(companyId));
  }
  return payload;
}

function applyWorkspacePayload(state: PrototypeState, companyId: number, payload: AnyRecord): void {
  state.profiles[String(companyId)] = payload?.profile && typeof payload.profile === 'object'
    ? { ...payload.profile, id: companyId, company_id: companyId }
    : null as any;
  for (const key of CLOUD_COLLECTIONS) {
    const rows = Array.isArray(payload?.[key]) ? payload[key] : [];
    (state as any)[key].push(...rows.map((row: AnyRecord) => ({ ...row, company_id: companyId })));
  }
}

function updateCountersFromCloud(state: PrototypeState): void {
  const idKinds: Array<[keyof PrototypeState, string]> = [
    ['objectives','objective'], ['problems','problem'], ['metrics','metric'],
    ['decisions','decision'], ['alternatives','alternative'], ['simulations','simulation'],
    ['pilots','pilot'], ['improvement_plans','improvement_plan'],
    ['budgets','budget'], ['budgetExpenses','budgetExpense'], ['audit','audit'],
  ];
  for (const [collection, counter] of idKinds) {
    const rows = state[collection] as AnyRecord[];
    const max = rows.reduce((value, row) => Math.max(value, Number(row.id) || 0), 0);
    state.counters[counter] = Math.max(Number(state.counters[counter]) || 1, max + 1);
  }
}

async function getInternalAppUserId(): Promise<string> {
  const { data, error } = await supabase.rpc('side_current_user_id');
  if (error) throw new Error(`No se pudo resolver el usuario interno SIDE: ${error.message}`);
  if (!data) throw new Error('El usuario de Supabase todavía no tiene perfil en app_users. Comprueba el trigger de registro.');
  return String(data);
}

async function createRemoteOrganization(company: AnyRecord, state: PrototypeState, map: OrganizationMap): Promise<string> {
  const { data, error } = await supabase.rpc('side_create_organization', {
    p_name: String(company.name || 'Nueva empresa'),
    p_slug: makeSlug(String(company.name || 'empresa'), Number(company.id) || 1),
    p_industry: company.industry || null,
    p_currency: String(company.currency || 'MXN').toUpperCase(),
    p_timezone: 'America/Merida',
  });
  if (error) throw new Error(`No se pudo crear la empresa en Supabase: ${error.message}`);
  const organizationId = String(data || '');
  if (!/^[0-9a-f-]{36}$/i.test(organizationId)) throw new Error('Supabase no devolvió el identificador de la nueva empresa.');
  map[organizationId] = Number(company.id);
  company.cloud_id = organizationId;
  writeOrganizationMap(map);
  return organizationId;
}

async function upsertWorkspaceSnapshot(
  organizationId: string,
  payload: AnyRecord,
  internalUserId: string,
): Promise<void> {
  const { data: current, error: readError } = await supabase
    .from('side_workspace_state')
    .select('revision')
    .eq('organization_id', organizationId)
    .maybeSingle();
  if (readError) throw new Error(`No se pudo consultar el espacio de trabajo en Supabase: ${readError.message}. Ejecuta primero SUPABASE_SIDE_WORKSPACE_MIGRATION_1_7.sql.`);

  if (!current) {
    const { error: insertError } = await supabase.from('side_workspace_state').insert({
      organization_id: organizationId,
      payload,
      revision: 1,
      updated_by: internalUserId,
    });
    if (insertError) {
      if (insertError.code === '23505') throw new Error('El espacio de trabajo se creó desde otro dispositivo. Actualiza SIDE y vuelve a intentar.');
      throw new Error(`No se pudo guardar el primer estado de la empresa: ${insertError.message}`);
    }
    return;
  }

  const expectedRevision = Number(current.revision);
  const { data: updated, error: updateError } = await supabase
    .from('side_workspace_state')
    .update({ payload, revision: expectedRevision + 1, updated_by: internalUserId })
    .eq('organization_id', organizationId)
    .eq('revision', expectedRevision)
    .select('revision')
    .maybeSingle();
  if (updateError) throw new Error(`No se pudo actualizar el espacio de trabajo: ${updateError.message}`);
  if (!updated) throw new Error('Los datos de esta empresa cambiaron desde otro dispositivo. Actualiza SIDE y vuelve a intentar para evitar sobrescribir cambios.');
}

async function persistRemoteCompany(state: PrototypeState, companyId: number, map: OrganizationMap): Promise<void> {
  const company = state.companies.find(row => Number(row.id) === Number(companyId));
  if (!company) throw new Error('No se encontró la empresa local que se debe sincronizar.');
  let organizationId = organizationIdForLocalCompany(companyId, map);
  if (!organizationId) organizationId = await createRemoteOrganization(company, state, map);
  company.cloud_id = organizationId;
  const internalUserId = await getInternalAppUserId();
  const payload = workspacePayloadForCompany(state, companyId);
  await upsertWorkspaceSnapshot(organizationId, payload, internalUserId);
  writeOrganizationMap(map);
}

async function migrateLegacyLocalData(user: User, state: PrototypeState, remoteOrganizations: AnyRecord[], map: OrganizationMap): Promise<void> {
  const marker = `${CLOUD_MIGRATION_PREFIX}${user.id}`;
  if (window.localStorage.getItem(marker) === 'complete') return;

  // Firebase passwords are not transferable to Supabase. This migrates only
  // local business data for a legacy account that matches the same email.
  const legacyUser = state.users.find(row =>
    String(row.uid || '') !== user.id &&
    String(row.email || '').trim().toLowerCase() === String(user.email || '').trim().toLowerCase()
  );
  if (!legacyUser) {
    window.localStorage.setItem(marker, 'complete');
    return;
  }

  const legacyCompanies = state.companies.filter(row => row.owner_uid === legacyUser.uid);
  if (!legacyCompanies.length) {
    window.localStorage.setItem(marker, 'complete');
    return;
  }

  const internalUserId = await getInternalAppUserId();
  const { data: snapshots, error: snapshotsError } = await supabase
    .from('side_workspace_state')
    .select('organization_id')
    .limit(1000);
  if (snapshotsError) throw new Error(`No se pudo revisar la migración de datos locales: ${snapshotsError.message}. Ejecuta la migración SQL de SIDE 1.7.`);
  const snapshotIds = new Set((snapshots || []).map((row: AnyRecord) => String(row.organization_id)));

  for (const legacyCompany of legacyCompanies) {
    const previouslyMappedId = organizationIdForLocalCompany(Number(legacyCompany.id), map);
    // Reuse only an organization explicitly mapped on this installation. Matching
    // by display name alone could merge legacy data into another organization's
    // workspace when names coincide.
    let remote = previouslyMappedId
      ? remoteOrganizations.find(row => String(row.id) === previouslyMappedId)
      : undefined;
    if (!remote) {
      const organizationId = await createRemoteOrganization(legacyCompany, state, map);
      const { data: created, error: fetchError } = await supabase
        .from('organizations')
        .select('id,name,industry,country_code,default_currency,status,created_at')
        .eq('id', organizationId)
        .single();
      if (fetchError) throw new Error(`La empresa migrada no se pudo recuperar: ${fetchError.message}`);
      if (!created) throw new Error(`La empresa migrada ${legacyCompany.name} no devolvió un registro válido.`);
      remote = created;
      remoteOrganizations.push(remote);
    }
    if (!remote) throw new Error(`No se pudo resolver la organización remota de ${legacyCompany.name}.`);

    map[String(remote.id)] = Number(legacyCompany.id);
    legacyCompany.cloud_id = String(remote.id);
    legacyCompany.owner_uid = user.id;
    legacyCompany.owner_email = user.email || '';

    if (!snapshotIds.has(String(remote.id))) {
      const payload = workspacePayloadForCompany(state, Number(legacyCompany.id));
      const { error: insertError } = await supabase.from('side_workspace_state').insert({
        organization_id: String(remote.id), payload, revision: 1, updated_by: internalUserId,
      });
      if (insertError) throw new Error(`No se pudieron migrar los datos de ${legacyCompany.name}: ${insertError.message}`);
      snapshotIds.add(String(remote.id));
    }
  }
  writeOrganizationMap(map);
  window.localStorage.setItem(marker, 'complete');
}

async function performCloudHydration(): Promise<void> {
  const { data: userResult, error: userError } = await supabase.auth.getUser();
  if (userError) throw new Error(`No se pudo validar la sesión de Supabase: ${userError.message}`);
  const user = userResult.user;
  if (!user || !user.email) throw new Error('Inicia sesión en SIDE para consultar los datos de la nube.');
  activeSupabaseUser = user;

  const state = readState();
  const map = readOrganizationMap();
  const { data: initialOrganizations, error: organizationError } = await supabase
    .from('organizations')
    .select('id,name,industry,country_code,default_currency,status,created_at')
    .order('name');
  if (organizationError) throw new Error(`No se pudieron consultar las empresas de Supabase: ${organizationError.message}`);
  const remoteOrganizations = [...(initialOrganizations || [])] as AnyRecord[];

  await migrateLegacyLocalData(user, state, remoteOrganizations, map);

  // Re-read organizations after a possible legacy data migration.
  const { data: organizations, error: refreshedOrganizationError } = await supabase
    .from('organizations')
    .select('id,name,industry,country_code,default_currency,status,created_at')
    .order('name');
  if (refreshedOrganizationError) throw new Error(`No se pudieron actualizar las empresas de Supabase: ${refreshedOrganizationError.message}`);
  const orgRows = (organizations || []) as AnyRecord[];
  const orgIds = orgRows.map(row => String(row.id));

  let snapshots: AnyRecord[] = [];
  if (orgIds.length) {
    const { data, error } = await supabase
      .from('side_workspace_state')
      .select('organization_id,payload,revision,updated_at')
      .in('organization_id', orgIds);
    if (error) throw new Error(`No se pudieron descargar los datos de SIDE: ${error.message}. Comprueba que ejecutaste SUPABASE_SIDE_WORKSPACE_MIGRATION_1_7.sql.`);
    snapshots = (data || []) as AnyRecord[];
  }
  const snapshotsByOrg = new Map(snapshots.map(row => [String(row.organization_id), row]));

  state.companies = [];
  state.profiles = {};
  for (const key of CLOUD_COLLECTIONS) (state as any)[key] = [];

  for (const remote of orgRows) {
    const organizationId = String(remote.id);
    const localId = getOrAssignLocalCompanyId(organizationId, state, map);
    const company = {
      id: localId,
      cloud_id: organizationId,
      name: String(remote.name || 'Empresa'),
      industry: remote.industry || null,
      country: remote.country_code || null,
      currency: String(remote.default_currency || 'MXN'),
      owner_id: null,
      owner_uid: user.id,
      owner_email: user.email.toLowerCase(),
      created_at: remote.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.companies.push(company);
    const snapshot = snapshotsByOrg.get(organizationId);
    applyWorkspacePayload(state, localId, snapshot?.payload || {});
  }

  // Keep only the currently authenticated cloud identity in the active cache.
  state.users = state.users.filter(row => row.uid === user.id);
  updateCountersFromCloud(state);
  writeOrganizationMap(map);
  saveState(state);
  lastHydratedAt = Date.now();
  lastHydratedUserId = user.id;
}

async function hydrateCloudState(force = false): Promise<void> {
  if (hydrationPromise) return hydrationPromise;
  const { data } = await supabase.auth.getUser();
  const currentUserId = data.user?.id || '';
  if (!force && currentUserId && currentUserId === lastHydratedUserId && Date.now() - lastHydratedAt < 1200) return;
  hydrationPromise = performCloudHydration();
  try {
    await hydrationPromise;
  } finally {
    hydrationPromise = null;
  }
}

export async function prototypeRequest(path: string, options: RequestInit = {}): Promise<any> {
  await hydrateCloudState();
  const result = await prototypeRequestLocal(path, options);
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && !path.startsWith('/api/v1/auth/')) {
    const state = readState();
    const companyMatch = path.match(/^\/api\/v1\/companies\/(\d+)/);
    const companyId = companyMatch ? Number(companyMatch[1]) : Number(result?.id || 0);
    if (companyId) await persistRemoteCompany(state, companyId, readOrganizationMap());
  }
  return result;
}


/** Resuelve el UUID remoto de Supabase para una empresa local de SIDE.
 * La lectura pasa por la hidratación autenticada; RLS sigue aplicándose en Supabase.
 */
export async function getSupabaseOrganizationId(companyId: number): Promise<string> {
  await hydrateCloudState();
  const state = readState();
  const user = currentIdentity(state);
  assertCompanyAndUser(state, user, companyId);
  const organizationId = organizationIdForLocalCompany(companyId, readOrganizationMap());
  if (!organizationId) {
    throw new Error('La empresa no está vinculada a Supabase. Actualiza el espacio de trabajo y vuelve a intentarlo.');
  }
  return organizationId;
}

export type MasterImportSubmission = {
  fileName: string;
  fileSize: number;
  fileSha256: string;
  sector: string;
  currency: string;
  periodStart: string;
  periodEnd: string;
  recordCount: number;
  summary: AnyRecord;
  analysis: AnyRecord;
  rows: AnyRecord[];
  validationIssues: AnyRecord[];
};

export type BootstrapCompanyInput = {
  requestKey: string;
  name: string;
  industry: string;
  countryCode: string;
  currency: string;
  workspacePayload: AnyRecord;
  submission: MasterImportSubmission;
};

/**
 * Crea la primera organización de una cuenta nueva y guarda su presupuesto maestro
 * en una sola transacción de Supabase. El RPC valida que la cuenta no tenga empresas.
 */
export async function bootstrapCompanyFromMasterImport(input: BootstrapCompanyInput): Promise<AnyRecord> {
  await hydrateCloudState(true);
  if (!/^[0-9a-f-]{36}$/i.test(input.requestKey)) throw new Error('La clave de operación de inicio no es válida.');
  const name = String(input.name || '').trim();
  const industry = String(input.industry || '').trim();
  const countryCode = String(input.countryCode || '').trim().toUpperCase();
  const currency = String(input.currency || '').trim().toUpperCase();
  if (name.length < 2 || name.length > 180) throw new Error('El nombre de la empresa debe tener entre 2 y 180 caracteres.');
  if (industry.length < 1 || industry.length > 100) throw new Error('Indica el sector o industria de la empresa.');
  if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error('El país debe usar un código ISO de dos letras, por ejemplo MX.');
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('La moneda debe tener un código de tres letras, por ejemplo MXN.');
  if (!/^[a-f0-9]{64}$/i.test(input.submission.fileSha256)) throw new Error('No se pudo validar la huella SHA-256 del archivo.');
  if (input.submission.rows.length < 1 || input.submission.rows.length > 2500) throw new Error('El libro debe contener entre 1 y 2,500 filas normalizadas.');
  const payloadBytes = new TextEncoder().encode(JSON.stringify({
    workspace: input.workspacePayload, rows: input.submission.rows, analysis: input.submission.analysis, issues: input.submission.validationIssues,
  })).length;
  if (payloadBytes > 4_000_000) throw new Error('Los datos normalizados superan el límite de 4 MB. Divide el libro por periodos.');

  const slugBase = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 42) || 'empresa';
  const slugSuffix = input.requestKey.replace(/-/g, '').slice(0, 8);
  const periodEndDate = (() => {
    const [year, month] = input.submission.periodEnd.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${input.submission.periodEnd}-${String(lastDay).padStart(2, '0')}`;
  })();
  const importData = {
    file_name: input.submission.fileName.slice(0, 240),
    file_size: input.submission.fileSize,
    file_sha256: input.submission.fileSha256.toLowerCase(),
    sector: industry,
    currency,
    period_start: `${input.submission.periodStart}-01`,
    period_end: periodEndDate,
    record_count: input.submission.recordCount,
    summary: input.submission.summary,
    analysis: input.submission.analysis,
    normalized_rows: input.submission.rows,
    validation_issues: input.submission.validationIssues,
  };

  const { data: organizationId, error } = await supabase.rpc('side_bootstrap_organization_with_import', {
    p_request_key: input.requestKey,
    p_name: name,
    p_slug: `${slugBase}-${slugSuffix}`,
    p_industry: industry,
    p_country_code: countryCode,
    p_currency: currency,
    p_timezone: 'America/Merida',
    p_workspace_payload: input.workspacePayload,
    p_import_data: importData,
  });
  if (error) throw new Error(`No se pudo crear y configurar la empresa: ${error.message}`);
  const cloudId = String(organizationId || '');
  if (!/^[0-9a-f-]{36}$/i.test(cloudId)) throw new Error('Supabase no devolvió el identificador de la empresa creada.');

  lastHydratedAt = 0;
  lastHydratedUserId = '';
  await hydrateCloudState(true);
  const companies = await prototypeRequest('/api/v1/companies');
  const created = (companies as AnyRecord[]).find(row => String(row.cloud_id || '') === cloudId);
  if (!created) throw new Error('La empresa se creó en Supabase, pero no apareció en la recarga del espacio de trabajo. Cierra sesión y vuelve a entrar para actualizar.');
  return created;
}

/** Lista importaciones del presupuesto maestro guardadas en Supabase para una empresa. */
export async function listMasterImports(companyId: number): Promise<AnyRecord[]> {
  await hydrateCloudState();
  const state = readState();
  const user = currentIdentity(state);
  assertCompanyAndUser(state, user, companyId);
  const organizationId = organizationIdForLocalCompany(companyId, readOrganizationMap());
  if (!organizationId) throw new Error('La empresa todavía no tiene una organización asociada en Supabase. Actualiza la empresa y vuelve a intentar.');
  const { data, error } = await supabase
    .from('side_master_imports')
    .select('id,source_file_name,source_sha256,company_sector,currency,period_start,period_end,record_count,import_status,summary,analysis,created_at')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(`No se pudo consultar el historial de presupuestos maestros: ${error.message}. Ejecuta SUPABASE_SIDE_MASTER_IMPORTS_MIGRATION_1_9.sql.`);
  return (data || []) as AnyRecord[];
}

/** Guarda una importación normalizada con RLS por empresa y trazabilidad del archivo. */
export async function saveMasterImport(companyId: number, submission: MasterImportSubmission): Promise<AnyRecord> {
  await hydrateCloudState();
  const state = readState();
  const user = currentIdentity(state);
  const company = assertCompanyAndUser(state, user, companyId);
  const organizationId = organizationIdForLocalCompany(companyId, readOrganizationMap());
  if (!organizationId) throw new Error('La empresa todavía no está sincronizada con Supabase. Actualiza la empresa y vuelve a intentar.');
  if (!/^[a-f0-9]{64}$/i.test(submission.fileSha256)) throw new Error('No se pudo validar la huella SHA-256 del archivo.');
  if (submission.rows.length < 1 || submission.rows.length > 2500) throw new Error('El libro debe contener entre 1 y 2,500 filas de datos.');
  const serialized = JSON.stringify({ rows: submission.rows, analysis: submission.analysis, issues: submission.validationIssues });
  if (new TextEncoder().encode(serialized).length > 4_000_000) throw new Error('Los datos normalizados superan el límite de 4 MB para una importación. Divide el libro por periodos.');

  const internalUserId = await getInternalAppUserId();
  const periodEndDate = (() => {
    const [year, month] = submission.periodEnd.split('-').map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    return `${submission.periodEnd}-${String(lastDay).padStart(2, '0')}`;
  })();
  const { data, error } = await supabase
    .from('side_master_imports')
    .insert({
      organization_id: organizationId,
      source_file_name: submission.fileName.slice(0, 240),
      source_file_size: submission.fileSize,
      source_sha256: submission.fileSha256,
      company_sector: submission.sector.slice(0, 100),
      currency: submission.currency.toUpperCase(),
      period_start: `${submission.periodStart}-01`,
      period_end: periodEndDate,
      record_count: submission.recordCount,
      import_status: submission.validationIssues.some(issue => issue.severity === 'critical') ? 'review_required' : 'confirmed',
      summary: submission.summary,
      analysis: submission.analysis,
      normalized_rows: submission.rows,
      validation_issues: submission.validationIssues,
      created_by: internalUserId,
    })
    .select('id,source_file_name,source_sha256,company_sector,currency,period_start,period_end,record_count,import_status,summary,analysis,created_at')
    .single();
  if (error) {
    if (error.code === '23505') throw new Error('Este mismo archivo ya fue importado para esta empresa. No se duplicó el registro.');
    throw new Error(`No se pudo guardar el presupuesto maestro en Supabase: ${error.message}`);
  }
  audit(state, user, companyId, 'master_budget.import', 'master_budget_import', String(data.id), {
    file_name: submission.fileName,
    sha256: submission.fileSha256,
    record_count: submission.recordCount,
    import_status: data.import_status,
    period_start: submission.periodStart,
    period_end: submission.periodEnd,
  });
  saveState(state);
  await persistRemoteCompany(state, companyId, readOrganizationMap());
  return data as AnyRecord;
}


/** Agrega una importación del presupuesto maestro al registro de actividad de la empresa. */
export async function recordMasterImportAudit(companyId: number, importId: string, details: AnyRecord): Promise<void> {
  await hydrateCloudState();
  const state = readState();
  const user = currentIdentity(state);
  const company = assertCompanyAndUser(state, user, companyId);
  audit(state, user, companyId, 'master_budget.import', 'master_budget_import', importId, details);
  saveState(state);
  await persistRemoteCompany(state, company.id, readOrganizationMap());
}
