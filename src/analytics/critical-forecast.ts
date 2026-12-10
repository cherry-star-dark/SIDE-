export type CriticalLevel = 'critical' | 'high' | 'medium' | 'info';

export type CriticalForecast = {
  id: string;
  level: CriticalLevel;
  title: string;
  scenario: string;
  evidence: string;
  recommendation: string;
  horizon: string;
  rule: string;
};

type ProblemInput = {
  id: number;
  title?: string;
  description?: string;
  impact_area?: string | null;
  urgency?: string | null;
  status?: string | null;
};

type MetricInput = {
  value?: string | number;
  verification_status?: string;
};

type ForecastInput = {
  problems: ProblemInput[];
  profile: {
    monthly_revenue?: number | string | null;
    monthly_expenses?: number | string | null;
    available_budget?: number | string | null;
  };
  metrics: MetricInput[];
};

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${value.toLocaleString('es-MX')} ${currency}`;
  }
}

/**
 * Reglas de anticipación transparentes. No calcula probabilidades ni usa un
 * modelo estadístico: identifica escenarios condicionados a los datos vigentes.
 */
export function buildCriticalForecasts(input: ForecastInput, currency = 'MXN'): CriticalForecast[] {
  const forecasts: CriticalForecast[] = [];
  const openProblems = input.problems.filter(problem => (problem.status || 'open') === 'open');
  const ranked = [...openProblems].filter(problem => ['critical', 'high'].includes(String(problem.urgency || '').toLowerCase()));

  ranked.forEach(problem => {
    const critical = String(problem.urgency || '').toLowerCase() === 'critical';
    const area = problem.impact_area?.trim() || 'Área no especificada';
    forecasts.push({
      id: `problem-${problem.id}`,
      level: critical ? 'critical' : 'high',
      title: `Seguimiento prioritario: ${problem.title || `problema #${problem.id}`}`,
      scenario: 'Si permanece abierto durante el siguiente ciclo de operación, la afectación registrada podría mantenerse o ampliarse.',
      evidence: `Registro abierto con urgencia ${critical ? 'crítica' : 'alta'} en ${area}. ${problem.description || 'No se agregó una descripción adicional.'}`,
      recommendation: 'Asignar responsable, confirmar alcance e impacto, establecer una fecha de revisión y documentar la medida de contención.',
      horizon: 'Corto plazo · siguiente ciclo de seguimiento',
      rule: critical ? 'R-01 · Problema abierto con urgencia crítica' : 'R-02 · Problema abierto con urgencia alta',
    });
  });

  if (openProblems.length >= 3) {
    forecasts.push({
      id: 'open-problem-concentration',
      level: openProblems.length >= 5 ? 'high' : 'medium',
      title: 'Acumulación de problemas sin cierre',
      scenario: 'Si continúan entrando asuntos sin resolver los existentes, la capacidad de seguimiento puede dispersarse y aumentar los pendientes operativos.',
      evidence: `${openProblems.length} problemas aparecen con estado abierto en los registros actuales.`,
      recommendation: 'Priorizar por impacto y urgencia, revisar la carga de trabajo y cerrar cada expediente con evidencia de resolución.',
      horizon: 'Próximo ciclo de gestión',
      rule: 'R-03 · Tres o más problemas abiertos',
    });
  }

  const revenue = numeric(input.profile.monthly_revenue);
  const expenses = numeric(input.profile.monthly_expenses);
  const budget = numeric(input.profile.available_budget);
  if (revenue !== null && expenses !== null && revenue > 0) {
    const ratio = expenses / revenue;
    if (expenses > revenue) {
      forecasts.push({
        id: 'financial-deficit',
        level: 'high',
        title: 'Riesgo de persistencia de déficit mensual',
        scenario: 'Si la relación declarada entre ingresos y gastos se mantiene, la operación podría continuar registrando un resultado mensual negativo.',
        evidence: `Ingresos: ${money(revenue, currency)}. Gastos: ${money(expenses, currency)}. Diferencia declarada: ${money(revenue - expenses, currency)}.`,
        recommendation: 'Validar periodos y moneda, revisar los principales componentes del gasto y preparar un escenario de ajuste antes de comprometer nuevos recursos.',
        horizon: 'Próximo ciclo financiero mensual',
        rule: 'R-04 · Gastos declarados superiores a ingresos',
      });
    } else if (ratio >= 0.9) {
      forecasts.push({
        id: 'financial-margin',
        level: 'medium',
        title: 'Margen mensual de operación reducido',
        scenario: 'Si los gastos continúan cerca del nivel de ingresos, una variación desfavorable podría reducir el margen disponible para operar.',
        evidence: `Los gastos equivalen al ${(ratio * 100).toFixed(1)}% de los ingresos mensuales declarados.`,
        recommendation: 'Monitorear ingresos y gastos en el mismo periodo, identificar costos variables y definir un umbral interno de revisión.',
        horizon: 'Próximo ciclo financiero mensual',
        rule: 'R-05 · Gastos equivalentes al 90% o más de ingresos',
      });
    }
  }

  if (budget !== null && expenses !== null && expenses > 0 && budget < expenses) {
    forecasts.push({
      id: 'budget-review',
      level: 'medium',
      title: 'Presupuesto registrado inferior a un mes de gastos',
      scenario: 'Si el presupuesto capturado representa los recursos disponibles para operación, podría no cubrir el nivel de gastos de un mes.',
      evidence: `Presupuesto registrado: ${money(budget, currency)}. Gastos mensuales declarados: ${money(expenses, currency)}. Confirma que ambos campos tengan el mismo alcance.`,
      recommendation: 'Verificar qué representa el presupuesto disponible y elaborar un calendario de obligaciones antes de tomar decisiones financieras.',
      horizon: 'Revisión de presupuesto vigente',
      rule: 'R-06 · Presupuesto menor que gastos mensuales declarados',
    });
  }

  if (input.metrics.length > 0) {
    const verified = input.metrics.filter(row => row.verification_status === 'verified').length;
    if (verified / input.metrics.length < 0.5) {
      forecasts.push({
        id: 'evidence-quality',
        level: 'medium',
        title: 'Evidencia insuficiente para anticipación confiable',
        scenario: 'Si se toman decisiones con observaciones aún no verificadas, las señales de riesgo podrían estar incompletas o reflejar datos incorrectos.',
        evidence: `${verified} de ${input.metrics.length} observaciones métricas están marcadas como verificadas.`,
        recommendation: 'Revisar documentos de respaldo, periodo, fuente y unidad; volver a ejecutar el análisis después de validar la información.',
        horizon: 'Antes del siguiente diagnóstico',
        rule: 'R-07 · Menos del 50% de observaciones verificadas',
      });
    }
  }

  const order: Record<CriticalLevel, number> = { critical: 0, high: 1, medium: 2, info: 3 };
  forecasts.sort((a, b) => order[a.level] - order[b.level] || a.title.localeCompare(b.title, 'es'));
  if (!forecasts.length) {
    forecasts.push({
      id: 'no-triggered-rules',
      level: 'info',
      title: 'Sin escenarios prioritarios identificados por las reglas actuales',
      scenario: 'Los datos disponibles no activaron las reglas de anticipación de esta versión. Esto no descarta riesgos que todavía no estén registrados.',
      evidence: `${openProblems.length} problemas abiertos y ${input.metrics.length} observaciones métricas consideradas.`,
      recommendation: 'Mantener actualizados los problemas, el perfil financiero y las métricas; revisar el análisis cuando cambien los datos.',
      horizon: 'Seguimiento periódico',
      rule: 'R-00 · Sin reglas de riesgo activadas',
    });
  }
  return forecasts.slice(0, 8);
}
