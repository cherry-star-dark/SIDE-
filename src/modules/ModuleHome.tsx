import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  BriefcaseBusiness,
  CheckCircle2,
  ClipboardList,
  Database,
  FileText,
  FileSpreadsheet,
  Gauge,
  Rocket,
  ShieldCheck,
  Target,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { WorkspaceSection } from './section-types';
import DashboardCharts from './DashboardCharts';

type Problem = {
  id: number;
  title?: string;
  description?: string;
  urgency?: string;
  status?: string;
  impact_area?: string | null;
};

type AuditRow = {
  id: number | string;
  action?: string;
  entity_type?: string;
  entity_id?: number | string | null;
  created_at?: string;
};

type Profile = {
  monthly_revenue?: number | string | null;
  monthly_expenses?: number | string | null;
};

type Analytics = {
  metrics_series?: Record<string, Array<{ period_start?: string; value?: number | string | null; unit?: string | null; source?: string | null }>>;
};

type Props = {
  companiesCount: number;
  objectivesCount: number;
  problemsCount: number;
  urgentProblemsCount: number;
  qualityPercent: number | null;
  readinessPercent: number | null;
  hasCompany: boolean;
  activeCompanyName: string;
  analytics: Analytics | null;
  problems: Problem[];
  auditRows: AuditRow[];
  profile: Profile;
  currency: string;
  onNavigate: (section: WorkspaceSection) => void;
};

function formatCurrency(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString('es-MX')}`;
  }
}

function formatActivityDate(value?: string): string {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}

function KpiCard({ icon: Icon, label, value, detail, tone }: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  detail: string;
  tone: 'cyan' | 'blue' | 'amber' | 'rose';
}) {
  return (
    <article className={`dashboard-kpi dashboard-kpi-${tone}`}>
      <div className="dashboard-kpi-top"><span>{label}</span><i><Icon size={19} /></i></div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

export default function ModuleHome({
  companiesCount,
  objectivesCount,
  problemsCount,
  urgentProblemsCount,
  qualityPercent,
  readinessPercent,
  hasCompany,
  activeCompanyName,
  analytics,
  problems,
  auditRows,
  profile,
  currency,
  onNavigate,
}: Props) {
  const revenue = profile.monthly_revenue === null || profile.monthly_revenue === undefined || profile.monthly_revenue === '' ? null : Number(profile.monthly_revenue);
  const expenses = profile.monthly_expenses === null || profile.monthly_expenses === undefined || profile.monthly_expenses === '' ? null : Number(profile.monthly_expenses);
  const financialReady = revenue !== null && expenses !== null && Number.isFinite(revenue) && Number.isFinite(expenses);
  const balance = financialReady ? revenue! - expenses! : null;
  const maxFinancial = financialReady ? Math.max(revenue!, expenses!, 1) : 1;
  const recentActivity = [...auditRows].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, 5);
  const shortcuts: Array<{ section: WorkspaceSection; title: string; description: string; icon: LucideIcon; eyebrow: string }> = [
    { section: 'companies', title: 'Empresas y recursos', description: 'Administra el perfil, la capacidad y los recursos empresariales.', icon: Building2, eyebrow: 'ORGANIZACIÓN' },
    { section: 'management', title: 'Objetivos y problemas', description: 'Define prioridades y registra situaciones que requieren atención.', icon: Target, eyebrow: 'OPERACIÓN' },
    { section: 'analytics', title: 'Indicadores y análisis', description: 'Explora tendencias, gráficas y evaluación de situaciones críticas.', icon: BarChart3, eyebrow: 'INTELIGENCIA' },
    { section: 'budget', title: 'Control presupuestario', description: 'Compara presupuestos por categoría contra gastos registrados y analiza desviaciones.', icon: Wallet, eyebrow: 'FINANZAS' },
    { section: 'master', title: 'Diagnóstico integral', description: 'Importa el presupuesto maestro y relaciona los indicadores financieros y operativos en el tiempo.', icon: FileSpreadsheet, eyebrow: 'DIRECCIÓN' },
    { section: 'data', title: 'Datos y control', description: 'Importa información y revisa su calidad y trazabilidad.', icon: Database, eyebrow: 'INFORMACIÓN' },
    { section: 'decisions', title: 'Centro de decisiones', description: 'Compara alternativas y convierte decisiones en planes de mejora.', icon: BriefcaseBusiness, eyebrow: 'DIRECCIÓN' },
    { section: 'growth', title: 'Crecimiento e inteligencia', description: 'Simula escenarios, organiza campañas, clientes y recursos, y consulta recomendaciones.', icon: Rocket, eyebrow: 'CRECIMIENTO' },
  ];

  return (
    <div className="side-dashboard">
      <section className="dashboard-heading">
        <div>
          <div className="dashboard-eyebrow">CENTRO DE OPERACIONES <span /></div>
          <h1>Resumen ejecutivo</h1>
          <p>Una vista clara del estado de tu empresa para analizar, priorizar y decidir.</p>
        </div>
        <button type="button" className="dashboard-company-switch" onClick={() => onNavigate('companies')}>
          <span className="dashboard-company-icon"><Building2 size={18} /></span>
          <span><small>EMPRESA ACTIVA</small><strong>{activeCompanyName || 'Configura tu empresa'}</strong></span>
          <ArrowRight size={16} />
        </button>
      </section>

      <section className="dashboard-kpis" aria-label="Indicadores principales">
        <KpiCard icon={Building2} label="Empresas registradas" value={companiesCount} detail="En tu espacio de trabajo" tone="cyan" />
        <KpiCard icon={Target} label="Objetivos registrados" value={hasCompany ? objectivesCount : '—'} detail={hasCompany ? 'De la empresa activa' : 'Selecciona una empresa'} tone="blue" />
        <KpiCard icon={Activity} label="Problemas abiertos" value={hasCompany ? problemsCount : '—'} detail={hasCompany ? 'Pendientes de seguimiento' : 'Selecciona una empresa'} tone="amber" />
        <KpiCard icon={Gauge} label="Prioridad alta o crítica" value={hasCompany ? urgentProblemsCount : '—'} detail="Situaciones que requieren atención" tone="rose" />
      </section>

      {hasCompany ? (
        <>
          <DashboardCharts metricsSeries={analytics?.metrics_series} problems={problems} />

          <section className="dashboard-lower-grid">
            <article className="dashboard-panel dashboard-financial-panel">
              <div className="dashboard-panel-head">
                <div><div className="dashboard-panel-kicker"><Wallet size={14} /> RESUMEN FINANCIERO</div><h2>Ingresos y gastos declarados</h2></div>
                <span className="dashboard-panel-meta">Mensual</span>
              </div>
              {financialReady ? (
                <>
                  <div className="financial-balance"><strong>{formatCurrency(balance!, currency)}</strong><span>Balance calculado con los datos capturados</span></div>
                  <div className="financial-bars">
                    <div><span>Ingresos</span><div><i className="financial-income" style={{ width: `${Math.max(3, (revenue! / maxFinancial) * 100)}%` }} /></div><b>{formatCurrency(revenue!, currency)}</b></div>
                    <div><span>Gastos</span><div><i className="financial-expense" style={{ width: `${Math.max(3, (expenses! / maxFinancial) * 100)}%` }} /></div><b>{formatCurrency(expenses!, currency)}</b></div>
                  </div>
                </>
              ) : (
                <div className="dashboard-empty-compact"><span className="dashboard-empty-mark"><Wallet size={22} /></span><strong>Completa tu perfil financiero</strong><span>Al registrar ingresos y gastos mensuales, SIDE mostrará aquí su comparación.</span><button type="button" className="dashboard-link-button" onClick={() => onNavigate('companies')}>Abrir recursos empresariales <ArrowRight size={14} /></button></div>
              )}
            </article>

            <article className="dashboard-panel dashboard-quality-panel">
              <div className="dashboard-panel-head"><div><div className="dashboard-panel-kicker"><ShieldCheck size={14} /> GOBIERNO DE DATOS</div><h2>Preparación de información</h2></div></div>
              <div className="quality-metrics">
                <div><span>Completitud</span><strong>{qualityPercent === null ? '—' : `${qualityPercent}%`}</strong><div className="quality-track"><i style={{ width: `${qualityPercent === null ? 0 : Math.max(0, Math.min(100, qualityPercent))}%` }} /></div></div>
                <div><span>Preparación</span><strong>{readinessPercent === null ? '—' : `${readinessPercent}%`}</strong><div className="quality-track"><i className="quality-track-alt" style={{ width: `${readinessPercent === null ? 0 : Math.max(0, Math.min(100, readinessPercent))}%` }} /></div></div>
              </div>
              <p className="dashboard-source">Los porcentajes describen la información registrada; no certifican su veracidad.</p>
            </article>

            <article className="dashboard-panel dashboard-activity-panel">
              <div className="dashboard-panel-head"><div><div className="dashboard-panel-kicker"><ClipboardList size={14} /> TRAZABILIDAD</div><h2>Actividad reciente</h2></div><button type="button" className="dashboard-icon-link" onClick={() => onNavigate('data')} aria-label="Abrir datos y control"><ArrowRight size={16} /></button></div>
              {recentActivity.length ? (
                <div className="dashboard-activity-list">{recentActivity.map((row) => <div className="dashboard-activity-row" key={row.id}><span className="activity-dot"><CheckCircle2 size={14} /></span><div><strong>{row.action || 'Actividad registrada'}</strong><small>{row.entity_type || 'Registro'}{row.entity_id ? ` · ${row.entity_id}` : ''}</small></div><time>{formatActivityDate(row.created_at)}</time></div>)}</div>
              ) : (
                <div className="dashboard-empty-compact"><span className="dashboard-empty-mark"><FileText size={22} /></span><strong>Aún no hay actividad registrada</strong><span>Las acciones guardadas aparecerán aquí para facilitar el seguimiento.</span></div>
              )}
            </article>
          </section>
        </>
      ) : (
        <section className="dashboard-first-company"><div className="dashboard-first-icon"><Building2 size={28} /></div><div><strong>Comienza registrando una empresa</strong><p>Los indicadores, gráficas, riesgos y análisis aparecerán cuando selecciones una empresa con información registrada.</p></div><button type="button" onClick={() => onNavigate('companies')}>Registrar empresa <ArrowRight size={16} /></button></section>
      )}

      <section className="dashboard-shortcuts">
        <div className="dashboard-section-heading"><div><div className="dashboard-eyebrow">NAVEGACIÓN MODULAR</div><h2>Acceso a los apartados</h2></div><span>Abre únicamente las herramientas que necesitas</span></div>
        <div className="dashboard-shortcut-grid">
          {shortcuts.map(({ section, title, description, icon: Icon, eyebrow }) => (
            <button key={section} type="button" className="dashboard-shortcut" disabled={!hasCompany && section !== 'companies'} onClick={() => onNavigate(section)}>
              <span className="dashboard-shortcut-icon"><Icon size={20} /></span>
              <span className="dashboard-shortcut-copy"><small>{eyebrow}</small><strong>{title}</strong><em>{description}</em></span>
              <ArrowRight size={16} className="dashboard-shortcut-arrow" />
            </button>
          ))}
        </div>
      </section>

      <div className="dashboard-principle"><ShieldCheck size={17} /><span>Las gráficas y los análisis se construyen con datos registrados. SIDE no presenta cifras de ejemplo como resultados reales.</span></div>
    </div>
  );
}
