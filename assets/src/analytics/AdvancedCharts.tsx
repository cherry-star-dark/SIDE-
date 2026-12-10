import React from 'react';
import './advanced-charts.css';
import { BadgeCheck, BriefcaseBusiness, BarChart3, CircleDollarSign, Layers, ShieldCheck, Target } from 'lucide-react';

type Objective = { id: number; priority?: string | null };
type Problem = { id: number; impact_area?: string | null };
type Profile = {
  monthly_revenue: number | string | null;
  monthly_expenses: number | string | null;
  available_budget: number | string | null;
  employee_count: number | string | null;
};
type MetricPoint = { period_start?: string; value?: string | number; verification_status?: string; unit?: string; source?: string };

type BarItem = { label: string; value: number; detail?: string };

function safeNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function currencyText(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${value.toLocaleString('es-MX')} ${currency}`;
  }
}

function BarCard({
  title,
  subtitle,
  icon: Icon,
  items,
  emptyText,
  source,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<any>;
  items: BarItem[];
  emptyText: string;
  source: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <article className="card chart-card advanced-chart-card">
      <div className="section-title"><Icon size={20} /><h2>{title}</h2></div>
      <p className="advanced-chart-subtitle">{subtitle}</p>
      {items.length ? (
        <div className="advanced-bar-list">
          {items.map((item) => (
            <div className="advanced-bar-row" key={item.label}>
              <div className="advanced-bar-heading"><span>{item.label}</span><b>{item.value.toLocaleString('es-MX')}{item.detail ? ` · ${item.detail}` : ''}</b></div>
              <div className="advanced-bar-track"><i style={{ width: `${Math.max(item.value > 0 ? 2 : 0, item.value / max * 100)}%` }} /></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-chart advanced-empty"><span>{emptyText}</span></div>
      )}
      <p className="chart-source">{source}</p>
    </article>
  );
}

export function AdvancedCharts({
  objectives,
  problems,
  profile,
  analytics,
  currency = 'MXN',
}: {
  objectives: Objective[];
  problems: Problem[];
  profile: Profile;
  analytics: { metrics_series?: Record<string, MetricPoint[]> } | null;
  currency?: string;
}) {
  const priorities = [
    { key: 'critical', label: 'Crítica' },
    { key: 'high', label: 'Alta' },
    { key: 'medium', label: 'Media' },
    { key: 'low', label: 'Baja' },
  ];
  const objectivePriorityItems = objectives.length ? priorities.map((priority) => ({
    label: priority.label,
    value: objectives.filter((objective) => objective.priority === priority.key).length,
  })) : [];

  const areas = new Map<string, number>();
  problems.forEach((problem) => {
    const label = problem.impact_area?.trim() || 'Sin clasificar';
    areas.set(label, (areas.get(label) || 0) + 1);
  });
  const problemAreaItems = [...areas.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'es'))
    .slice(0, 7);

  const metricRows = Object.values(analytics?.metrics_series || {}).flat();
  const verifiedCount = metricRows.filter((row) => row.verification_status === 'verified').length;
  const unverifiedCount = metricRows.filter((row) => row.verification_status !== 'verified').length;
  const verificationItems = metricRows.length ? [
    { label: 'Verificadas', value: verifiedCount },
    { label: 'Sin verificar', value: unverifiedCount },
  ] : [];

  const periods = new Map<string, number>();
  metricRows.forEach((row) => {
    const period = String(row.period_start || '').slice(0, 7);
    if (period) periods.set(period, (periods.get(period) || 0) + 1);
  });
  const periodItems = [...periods.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([period, value]) => {
      const date = new Date(`${period}-01T12:00:00`);
      const label = Number.isNaN(date.getTime())
        ? period
        : new Intl.DateTimeFormat('es-MX', { month: 'short', year: '2-digit' }).format(date);
      return { label, value };
    });

  const finance = [
    { label: 'Ingresos mensuales', value: safeNumber(profile.monthly_revenue) },
    { label: 'Gastos mensuales', value: safeNumber(profile.monthly_expenses) },
    { label: 'Presupuesto disponible', value: safeNumber(profile.available_budget) },
  ];
  const financeItems = finance
    .filter((item): item is { label: string; value: number } => item.value !== null)
    .map((item) => ({ label: item.label, value: item.value, detail: currencyText(item.value, currency) }));
  const revenue = safeNumber(profile.monthly_revenue);
  const expenses = safeNumber(profile.monthly_expenses);
  const balance = revenue !== null && expenses !== null ? revenue - expenses : null;
  const employees = safeNumber(profile.employee_count);

  return (
    <section className="charts-grid advanced-charts-grid" aria-label="Analítica ejecutiva ampliada">
      <BarCard
        title="Prioridad de objetivos"
        subtitle="Distribución de objetivos por nivel de prioridad."
        icon={Target}
        items={objectivePriorityItems}
        emptyText="Registra objetivos para visualizar su distribución por prioridad."
        source="Conteo de objetivos registrados para la empresa seleccionada."
      />
      <BarCard
        title="Problemas por área de impacto"
        subtitle="Áreas que concentran los problemas reportados."
        icon={Layers}
        items={problemAreaItems}
        emptyText="Asigna un área de impacto a los problemas para comparar dónde se concentran."
        source="Se muestran hasta siete áreas, ordenadas por número de problemas."
      />
      <article className="card chart-card advanced-chart-card">
        <div className="section-title"><CircleDollarSign size={20} /><h2>Posición financiera declarada</h2></div>
        <p className="advanced-chart-subtitle">Comparativo de ingresos, gastos y presupuesto disponible.</p>
        {financeItems.length ? (
          <>
            <div className="advanced-bar-list">
              {financeItems.map((item) => {
                const max = Math.max(1, ...financeItems.map((entry) => entry.value));
                return <div className="advanced-bar-row" key={item.label}>
                  <div className="advanced-bar-heading"><span>{item.label}</span><b>{item.detail}</b></div>
                  <div className="advanced-bar-track"><i style={{ width: `${Math.max(item.value > 0 ? 2 : 0, item.value / max * 100)}%` }} /></div>
                </div>;
              })}
            </div>
            <div className={`advanced-balance ${balance !== null && balance < 0 ? 'is-negative' : ''}`}>
              <span>Balance mensual (ingresos − gastos)</span>
              <b>{balance === null ? 'No disponible' : currencyText(balance, currency)}</b>
            </div>
          </>
        ) : <div className="empty-chart advanced-empty"><span>Completa ingresos, gastos o presupuesto en el perfil de recursos para activar esta gráfica.</span></div>}
        <p className="chart-source">Cifras capturadas por el usuario; SIDE no las verifica externamente ni las interpreta como estados financieros auditados.</p>
      </article>
      <BarCard
        title="Estado de verificación de datos"
        subtitle="Nivel de verificación de las observaciones métricas importadas."
        icon={BadgeCheck}
        items={verificationItems}
        emptyText="Importa observaciones CSV para consultar cuántas están verificadas y cuántas siguen pendientes."
        source="Una importación CSV nueva se marca como no verificada hasta su validación."
      />
      <BarCard
        title="Volumen de observaciones por periodo"
        subtitle="Cantidad de registros métricos agrupados por mes."
        icon={BarChart3}
        items={periodItems}
        emptyText="Cuando importes métricas con fecha, aparecerá aquí el volumen mensual de observaciones."
        source="Cuenta observaciones; no suma valores de indicadores con unidades diferentes."
      />
      <article className="card chart-card advanced-chart-card advanced-resource-card">
        <div className="section-title"><BriefcaseBusiness size={20} /><h2>Capacidad de recursos</h2></div>
        <div className="resource-kpis">
          <div><span>Colaboradores registrados</span><b>{employees === null ? '—' : employees.toLocaleString('es-MX')}</b></div>
          <div><span>Objetivos capturados</span><b>{objectives.length.toLocaleString('es-MX')}</b></div>
          <div><span>Problemas capturados</span><b>{problems.length.toLocaleString('es-MX')}</b></div>
          <div><span>Observaciones métricas</span><b>{metricRows.length.toLocaleString('es-MX')}</b></div>
        </div>
        <p className="chart-source"><ShieldCheck size={13} /> Resumen descriptivo de los registros actuales. No representa productividad ni desempeño por sí solo.</p>
      </article>
    </section>
  );
}
