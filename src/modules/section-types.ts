export type WorkspaceSection =
  | 'home'
  | 'companies'
  | 'management'
  | 'analytics'
  | 'budget'
  | 'accounting'
  | 'planning'
  | 'master'
  | 'data'
  | 'decisions'
  | 'licenses'
  | 'superadmin'
  | 'policies'
  | 'account'
  | 'departments'
  | 'collaboration'
  | 'calendar'
  | 'notifications'
  | 'documents'
  | 'tasks'
  | 'businessDashboard'
  | 'approvals'
  | 'tracking'
  | 'strategic'
  | 'enterprise300'
  | 'growth';

export const SECTION_LABELS: Record<WorkspaceSection, string> = {
  home: 'Inicio',
  companies: 'Empresas y recursos',
  departments: 'Departamentos, usuarios y permisos',
  management: 'Objetivos y problemas',
  analytics: 'Indicadores y análisis',
  budget: 'Control presupuestario',
  accounting: 'Contabilidad y finanzas',
  planning: 'Planes de negocio y administración',
  master: 'Presupuesto maestro',
  data: 'Datos y control',
  decisions: 'Centro de decisiones',
  licenses: 'Licencias, pagos y activación',
  superadmin: 'Centro de control Super Admin',
  policies: 'Políticas, términos y condiciones',
  account: 'Mi cuenta y seguridad',
  collaboration: 'Centro de trabajo colaborativo',
  calendar: 'Calendario empresarial',
  notifications: 'Centro de notificaciones',
  documents: 'Gestión documental',
  tasks: 'Gestión avanzada de tareas',
  businessDashboard: 'Dashboard empresarial',
  approvals: 'Flujos de aprobación',
  tracking: 'Seguimiento y cumplimiento',
  strategic: 'Centro estratégico',
  enterprise300: 'Centro empresarial 3.0',
  growth: 'Centro de crecimiento e inteligencia',
};
