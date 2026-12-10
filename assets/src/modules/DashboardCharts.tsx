import { Activity, BarChart3, TrendingUp } from 'lucide-react';

type MetricPoint = {
  period_start?: string;
  value?: number | string | null;
  unit?: string | null;
  source?: string | null;
};

type Problem = {
  urgency?: string | null;
  status?: string | null;
};

type Props = {
  metricsSeries?: Record<string, MetricPoint[]> | null;
  problems: Problem[];
};

const urgencyLevels = [
  { key: 'critical', label: 'Crítica', color: '#fb7185' },
  { key: 'high', label: 'Alta', color: '#f59e0b' },
  { key: 'medium', label: 'Media', color: '#38bdf8' },
  { key: 'low', label: 'Baja', color: '#34d399' },
];

function formatPeriod(value?: string): string {
  if (!value) return '—';
  const raw = String(value);
  if (/^\d{4}-\d{2}/.test(raw)) return raw.slice(0, 7);
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString('es-MX', { month: 'short', year: '2-digit' });
}

function MetricTrendPanel({ metricsSeries }: { metricsSeries?: Props['metricsSeries'] }) {
  const entries = Object.entries(metricsSeries || {})
    .map(([name, rows]) => ({
      name,
      rows: (Array.isArray(rows) ? rows : [])
        .filter((row) => row?.value !== null && row?.value !== undefined && Number.isFinite(Number(row.value)))
        .sort((a, b) => String(a.period_start || '').localeCompare(String(b.period_start || '')))
        .slice(-10),
    }))
    .filter((entry) => entry.rows.length > 0)
    .sort((a, b) => b.rows.length - a.rows.length);

  const series = entries[0];
  const values = series?.rows.map((row) => Number(row.value)) || [];
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const range = max - min || 1;
  const points = values.map((value, index) => {
    const x = values.length === 1 ? 280 : 28 + (index * 504) / (values.length - 1);
    const y = 142 - ((value - min) / range) * 108;
    return { x, y, value };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = points.length ? `28,150 ${polyline} ${points[points.length - 1].x},150` : '';
  const latest = series?.rows[series.rows.length - 1];

  return (
    <article className="dashboard-panel dashboard-trend-panel">
      <div className="dashboard-panel-head">
        <div>
          <div className="dashboard-panel-kicker"><TrendingUp size={14} /> TENDENCIA</div>
          <h2>Rendimiento de indicadores</h2>
        </div>
        <span className="dashboard-panel-meta">Datos registrados</span>
      </div>
      {series ? (
        <>
          <div className="trend-summary">
            <strong>{String(latest?.value ?? '—')}</strong>
            <span>{latest?.unit || 'Valor'} · {series.name}</span>
          </div>
          <div className="trend-chart-wrap">
            <svg className="dashboard-trend-chart" viewBox="0 0 560 180" role="img" aria-label={`Tendencia de ${series.name}`}>
              <defs>
                <linearGradient id="sideTrendFill16" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#16c7d9" stopOpacity=".31" />
                  <stop offset="100%" stopColor="#16c7d9" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[42, 96, 150].map((y) => <line key={y} x1="20" y1={y} x2="540" y2={y} className="dashboard-chart-gridline" />)}
              <polygon points={area} fill="url(#sideTrendFill16)" />
              <polyline points={polyline} fill="none" stroke="#18c4d7" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              {points.map((point, index) => (
                <circle key={`${point.x}-${index}`} cx={point.x} cy={point.y} r="4.5" fill="#f4b74d" stroke="#10243a" strokeWidth="2" />
              ))}
            </svg>
            <div className="dashboard-chart-labels">
              <span>{formatPeriod(series.rows[0]?.period_start)}</span>
              <span>{formatPeriod(latest?.period_start)}</span>
            </div>
          </div>
          {latest?.source && <p className="dashboard-source">Fuente registrada: {latest.source}</p>}
        </>
      ) : (
        <div className="dashboard-empty-chart">
          <Activity size={27} />
          <strong>Tu gráfica está lista</strong>
          <span>Importa observaciones con periodo, valor, unidad y fuente para visualizar una tendencia real.</span>
        </div>
      )}
    </article>
  );
}

function UrgencyPanel({ problems }: { problems: Problem[] }) {
  const openProblems = problems.filter((problem) => !['resolved', 'closed', 'completed', 'done'].includes(String(problem.status || '').toLowerCase()));
  const counts = urgencyLevels.map((level) => ({ ...level, count: openProblems.filter((problem) => String(problem.urgency || '').toLowerCase() === level.key).length }));
  const max = Math.max(1, ...counts.map((item) => item.count));
  const total = counts.reduce((sum, item) => sum + item.count, 0);

  return (
    <article className="dashboard-panel dashboard-urgency-panel">
      <div className="dashboard-panel-head">
        <div>
          <div className="dashboard-panel-kicker"><BarChart3 size={14} /> MAPA DE RIESGO</div>
          <h2>Situaciones por urgencia</h2>
        </div>
        <span className="dashboard-count-pill">{total} abiertas</span>
      </div>
      {total ? (
        <div className="urgency-chart-list">
          {counts.map((item) => (
            <div className="urgency-chart-row" key={item.key}>
              <div className="urgency-chart-label"><span><i style={{ background: item.color }} />{item.label}</span><strong>{item.count}</strong></div>
              <div className="urgency-chart-track"><i style={{ width: `${(item.count / max) * 100}%`, background: item.color }} /></div>
            </div>
          ))}
        </div>
      ) : (
        <div className="dashboard-empty-compact">
          <span className="dashboard-empty-mark"><Activity size={22} /></span>
          <strong>Sin situaciones abiertas</strong>
          <span>Al registrar un problema, SIDE mostrará aquí su nivel de urgencia.</span>
        </div>
      )}
      <p className="dashboard-source">Distribución calculada a partir de los problemas registrados en la empresa activa.</p>
    </article>
  );
}

export default function DashboardCharts({ metricsSeries, problems }: Props) {
  return (
    <section className="dashboard-charts-grid" aria-label="Gráficas ejecutivas">
      <MetricTrendPanel metricsSeries={metricsSeries} />
      <UrgencyPanel problems={problems} />
    </section>
  );
}
