import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { jsPDF } from 'jspdf';
import {
  BrainCircuit, CalendarClock, CheckCircle2, CircleAlert, Download, FileSpreadsheet,
  FolderKanban, Link2, Plus, RefreshCw, Rocket, Send, ShieldCheck, Sparkles, Workflow,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './strategic-290.css';

type Props = { companyId: number; companyName: string; currency: string };
type Tab = 'projects' | 'copilot' | 'reports' | 'integrations';
type Project = { id: string; name: string; description: string; status: string; priority: string; start_date: string | null; due_date: string | null; updated_at: string };
type Task = { id: string; project_id: string; title: string; status: string; priority: string; due_at: string | null; updated_at: string };
type Template = { id: string; name: string; description: string; category: string; tasks: Array<{ title: string; description?: string; priority?: string; day_offset?: number }> };
type Integration = { id: string; integration_name: string; endpoint_url: string; event_types: string[]; is_active: boolean; created_at: string };
type ReportData = { projects: Project[]; tasks: Task[]; approvals: Array<{ id: string; title: string; request_type: string; status: string; amount: number | null; currency: string; created_at: string }>; documents: Array<{ id: string; title: string; category: string; file_name: string; created_at: string }> };

const emptyReport: ReportData = { projects: [], tasks: [], approvals: [], documents: [] };
const eventOptions = [
  { value: 'project.created', label: 'Proyecto creado' },
  { value: 'project.updated', label: 'Proyecto actualizado' },
  { value: 'task.created', label: 'Tarea creada' },
  { value: 'task.updated', label: 'Tarea actualizada' },
  { value: 'approval.reviewed', label: 'Solicitud resuelta' },
];
const htmlEscapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character => htmlEscapes[character] || character);
const statusLabels: Record<string, string> = { planning: 'Planeación', active: 'Activo', on_hold: 'En pausa', completed: 'Completado', cancelled: 'Cancelado', todo: 'Pendiente', in_progress: 'En progreso', blocked: 'Bloqueado', approved: 'Aprobada', rejected: 'Rechazada', pending: 'Pendiente' };
const prettyStatus = (value: string) => statusLabels[value] || value;

export default function StrategicCenter290({ companyId, companyName, currency }: Props) {
  const [tab, setTab] = useState<Tab>('projects');
  const [organizationId, setOrganizationId] = useState('');
  const [userId, setUserId] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [outboxCount, setOutboxCount] = useState(0);
  const [canEditWorkspace, setCanEditWorkspace] = useState(false);
  const [canManageIntegrations, setCanManageIntegrations] = useState(false);
  const [reportData, setReportData] = useState<ReportData>(emptyReport);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [templateProjectName, setTemplateProjectName] = useState('');
  const [blankProjectName, setBlankProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [question, setQuestion] = useState('');
  const [model, setModel] = useState('qwen3.5:0.8b');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [integrationName, setIntegrationName] = useState('');
  const [integrationUrl, setIntegrationUrl] = useState('');
  const [integrationEvents, setIntegrationEvents] = useState<string[]>(['project.created', 'task.updated']);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const org = await getSupabaseOrganizationId(companyId);
      const [userResult, editorResult, managerResult] = await Promise.all([
        supabase.rpc('side_current_user_id'),
        supabase.rpc('side_28_is_workspace_editor', { p_organization_id: org }),
        supabase.rpc('side_28_is_workspace_manager', { p_organization_id: org }),
      ]);
      if (userResult.error) throw userResult.error;
      if (editorResult.error) throw editorResult.error;
      if (managerResult.error) throw managerResult.error;
      const user = userResult.data;
      const [projectResult, taskResult, templateResult, integrationResult, outboxResult, approvalResult, documentResult] = await Promise.all([
        supabase.from('side_28_projects').select('id,name,description,status,priority,start_date,due_date,updated_at').eq('organization_id', org).order('updated_at', { ascending: false }),
        supabase.from('side_28_tasks').select('id,project_id,title,status,priority,due_at,updated_at').eq('organization_id', org).order('updated_at', { ascending: false }).limit(300),
        supabase.from('side_290_project_templates').select('id,name,description,category,tasks').or(`organization_id.is.null,organization_id.eq.${org}`).eq('is_active', true).order('name'),
        supabase.from('side_290_integrations').select('id,integration_name,endpoint_url,event_types,is_active,created_at').eq('organization_id', org).order('created_at', { ascending: false }),
        supabase.from('side_290_integration_events').select('id,status').eq('organization_id', org).eq('status', 'queued'),
        supabase.from('side_284_approval_requests').select('id,title,request_type,status,amount,currency,created_at').eq('organization_id', org).order('created_at', { ascending: false }).limit(500),
        supabase.from('side_284_documents').select('id,title,category,file_name,created_at').eq('organization_id', org).order('created_at', { ascending: false }).limit(500),
      ]);
      for (const result of [projectResult, taskResult, templateResult, integrationResult, outboxResult, approvalResult, documentResult]) if (result.error) throw result.error;
      setOrganizationId(org); setUserId(String(user || ''));
      setCanEditWorkspace(Boolean(editorResult.data)); setCanManageIntegrations(Boolean(managerResult.data));
      setProjects((projectResult.data || []) as Project[]); setTasks((taskResult.data || []) as Task[]);
      setTemplates((templateResult.data || []) as Template[]); setIntegrations((integrationResult.data || []) as Integration[]);
      setOutboxCount((outboxResult.data || []).length);
      setReportData({ projects: (projectResult.data || []) as Project[], tasks: (taskResult.data || []) as Task[], approvals: (approvalResult.data || []) as ReportData['approvals'], documents: (documentResult.data || []) as ReportData['documents'] });
      if (!templateId && templateResult.data?.[0]) setTemplateId(String(templateResult.data[0].id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el centro estratégico. Comprueba el acceso a la organización y la migración 2.9.0.');
    } finally { setLoading(false); }
  }, [companyId, templateId]);

  useEffect(() => { void load(); }, [load]);

  const tasksByProject = useMemo(() => {
    const result = new Map<string, Task[]>();
    for (const task of tasks) result.set(task.project_id, [...(result.get(task.project_id) || []), task]);
    return result;
  }, [tasks]);

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !userId || blankProjectName.trim().length < 2) return;
    if (startDate && dueDate && dueDate < startDate) { setError('La fecha final no puede ser anterior a la fecha de inicio.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: createError } = await supabase.rpc('side_290_create_blank_project', {
        p_organization_id: organizationId,
        p_project_name: blankProjectName.trim(),
        p_description: projectDescription.trim(),
        p_start_date: startDate || null,
        p_due_date: dueDate || null,
      });
      if (createError) throw createError;
      setBlankProjectName(''); setProjectDescription(''); setDueDate(''); await load(); setNotice('Proyecto creado. Ya puedes organizar sus actividades desde el Centro de Trabajo Colaborativo.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear el proyecto. Comprueba tus permisos de edición.'); }
    finally { setBusy(false); }
  }

  async function createFromTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!templateId || templateProjectName.trim().length < 2) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_290_create_project_from_template', { p_organization_id: organizationId, p_template_id: templateId, p_project_name: templateProjectName.trim(), p_start_date: startDate || null });
      if (rpcError) throw rpcError;
      const created = data as { project_id?: string; task_count?: number };
      setTemplateProjectName(''); await load(); setNotice(`Proyecto creado desde plantilla con ${created?.task_count ?? 0} tareas iniciales.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear el proyecto desde la plantilla.'); }
    finally { setBusy(false); }
  }

  async function askCopilot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt) return;
    setQuestion(''); setMessages(current => [...current, { role: 'user', content: prompt }]); setBusy(true); setError('');
    const context = {
      company: companyName,
      currency,
      projects: projects.map(project => ({ name: project.name, status: project.status, due_date: project.due_date })),
      tasks: tasks.slice(0, 80).map(task => ({ title: task.title, status: task.status, priority: task.priority, due_at: task.due_at })),
      approvals_pending: reportData.approvals.filter(row => row.status === 'pending').length,
      instructions: 'Analiza únicamente los datos proporcionados. No inventes métricas. Distingue hechos, inferencias y recomendaciones. No ejecutes cambios ni decisiones.'
    };
    try {
      const response = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.trim() || 'qwen3.5:0.8b', stream: false, messages: [
          { role: 'system', content: 'Eres el copiloto analítico local de SIDE. Trabajas solo con el contexto autorizado de la organización y entregas análisis claros en español. No inventes resultados ni ejecutes acciones.' },
          { role: 'user', content: `Contexto de la organización:\n${JSON.stringify(context)}\n\nSolicitud: ${prompt}` },
        ] }),
      });
      if (!response.ok) throw new Error(`Ollama respondió con HTTP ${response.status}.`);
      const result = await response.json() as { message?: { content?: string } };
      const answer = result.message?.content?.trim();
      if (!answer) throw new Error('El modelo local no devolvió una respuesta.');
      setMessages(current => [...current, { role: 'assistant', content: answer }]);
    } catch (reason) {
      const explanation = reason instanceof Error && reason.message.includes('Failed to fetch')
        ? 'No se pudo conectar con Ollama. Inicia Ollama en este equipo y permite el origen de SIDE en OLLAMA_ORIGINS; verifica también el nombre del modelo.'
        : reason instanceof Error ? reason.message : 'No se pudo consultar el copiloto local.';
      setError(explanation);
    } finally { setBusy(false); }
  }

  function exportExcel() {
    const headers = ['Tipo', 'Nombre', 'Estado', 'Prioridad / categoría', 'Fecha'];
    const rows = [
      ...reportData.projects.map(row => ['Proyecto', row.name, prettyStatus(row.status), row.priority, row.due_date || '']),
      ...reportData.tasks.map(row => ['Tarea', row.title, prettyStatus(row.status), row.priority, row.due_at || '']),
      ...reportData.approvals.map(row => ['Solicitud', row.title, prettyStatus(row.status), row.request_type, row.created_at]),
      ...reportData.documents.map(row => ['Documento', row.title, row.category, row.file_name, row.created_at]),
    ];
    const table = `<html><head><meta charset="utf-8"></head><body><table border="1"><thead><tr>${headers.map(value => `<th>${escapeHtml(value)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
    const blob = new Blob(['\ufeff', table], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `SIDE-Reporte-${new Date().toISOString().slice(0, 10)}.xls`; anchor.click(); URL.revokeObjectURL(url);
  }

  function exportPdf() {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const date = new Date().toLocaleString('es-MX');
    pdf.setFillColor(13, 35, 57); pdf.rect(0, 0, 210, 34, 'F');
    pdf.setTextColor(255, 255, 255); pdf.setFontSize(18); pdf.text('SIDE | Reporte empresarial', 14, 16);
    pdf.setFontSize(10); pdf.text(companyName, 14, 24); pdf.text(date, 14, 30);
    pdf.setTextColor(25, 45, 65); pdf.setFontSize(11);
    let y = 45;
    const lines = [
      `Proyectos: ${reportData.projects.length} · Tareas: ${reportData.tasks.length} · Solicitudes: ${reportData.approvals.length} · Documentos: ${reportData.documents.length}`,
      '', 'PROYECTOS', ...reportData.projects.map(row => `• ${row.name} — ${prettyStatus(row.status)} — ${row.priority}`),
      '', 'TAREAS', ...reportData.tasks.map(row => `• ${row.title} — ${prettyStatus(row.status)} — ${row.priority}`),
      '', 'SOLICITUDES', ...reportData.approvals.map(row => `• ${row.title} — ${prettyStatus(row.status)} — ${row.request_type}`),
      '', 'DOCUMENTOS', ...reportData.documents.map(row => `• ${row.title} — ${row.category} — ${row.file_name}`),
    ];
    for (const line of lines) {
      if (y > 282) { pdf.addPage(); y = 18; }
      if (['PROYECTOS', 'TAREAS', 'SOLICITUDES', 'DOCUMENTOS'].includes(line)) { pdf.setFont('helvetica', 'bold'); pdf.text(line, 14, y); pdf.setFont('helvetica', 'normal'); }
      else pdf.text(pdf.splitTextToSize(line, 180), 14, y);
      y += line.length > 100 ? 9 : 6;
    }
    pdf.save(`SIDE-Reporte-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  async function saveIntegration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !userId || !integrationName.trim() || !integrationUrl.trim() || !integrationEvents.length) return;
    let parsed: URL;
    try { parsed = new URL(integrationUrl.trim()); } catch { setError('Escribe una URL válida.'); return; }
    if (parsed.protocol !== 'https:') { setError('Por seguridad, registra únicamente endpoints HTTPS.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_290_integrations').insert({ organization_id: organizationId, integration_name: integrationName.trim(), endpoint_url: parsed.toString(), event_types: integrationEvents, is_active: true, created_by: userId });
      if (insertError) throw insertError;
      setIntegrationName(''); setIntegrationUrl(''); await load(); setNotice('Conector registrado. Los eventos quedarán en la cola segura; la entrega externa se habilita con un worker/Edge Function del administrador.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo registrar el conector.'); }
    finally { setBusy(false); }
  }

  async function toggleIntegration(item: Integration) {
    setBusy(true); setError(''); setNotice('');
    try { const { error: updateError } = await supabase.from('side_290_integrations').update({ is_active: !item.is_active }).eq('id', item.id).eq('organization_id', organizationId); if (updateError) throw updateError; await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cambiar el conector.'); }
    finally { setBusy(false); }
  }

  const completed = tasks.filter(task => task.status === 'completed').length;
  const pendingApprovals = reportData.approvals.filter(row => row.status === 'pending').length;

  return <section className="side290-page">
    <header className="side290-hero"><div><span className="side290-eyebrow">INTELIGENCIA Y AUTOMATIZACIÓN</span><h1>Centro estratégico</h1><p>Planifica proyectos, analiza la operación, prepara reportes y registra integraciones para {companyName}.</p></div><button type="button" className="side290-button secondary" onClick={() => void load()} disabled={loading || busy}><RefreshCw size={15}/> Actualizar datos</button></header>
    <nav className="side290-tabs" aria-label="Centro estratégico">
      <button type="button" className={tab === 'projects' ? 'active' : ''} onClick={() => setTab('projects')}><Rocket size={16}/> Proyectos</button>
      <button type="button" className={tab === 'copilot' ? 'active' : ''} onClick={() => setTab('copilot')}><BrainCircuit size={16}/> Copiloto IA</button>
      <button type="button" className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}><FileSpreadsheet size={16}/> Reportes</button>
      <button type="button" className={tab === 'integrations' ? 'active' : ''} onClick={() => setTab('integrations')}><Workflow size={16}/> Integraciones</button>
    </nav>
    {error && <div className="side290-alert is-error" role="alert"><CircleAlert size={17}/><span>{error}</span></div>}
    {notice && <div className="side290-alert is-success" role="status"><CheckCircle2 size={17}/><span>{notice}</span></div>}
    {loading ? <div className="side290-panel side290-empty"><RefreshCw className="side290-spin"/> Consultando información autorizada de la organización…</div> : <>
      {tab === 'projects' && <>
        <div className="side290-kpis"><article><span>Proyectos registrados</span><b>{projects.length}</b></article><article><span>Tareas registradas</span><b>{tasks.length}</b></article><article><span>Tareas completadas</span><b>{completed}</b></article><article><span>Aprobaciones pendientes</span><b>{pendingApprovals}</b></article></div>
        <div className="side290-grid"><section className="side290-panel"><div className="side290-panel-title"><FolderKanban/><div><h2>Crear desde plantilla</h2><p>Inicia con una estructura reutilizable de actividades.</p></div></div><form className="side290-form" onSubmit={createFromTemplate}><label>Plantilla<select value={templateId} onChange={event => setTemplateId(event.target.value)} required><option value="">Selecciona una plantilla</option>{templates.map(template => <option key={template.id} value={template.id}>{template.name} · {template.category}</option>)}</select></label><label>Nombre del proyecto<input value={templateProjectName} onChange={event => setTemplateProjectName(event.target.value)} minLength={2} maxLength={180} required placeholder="Ej. Apertura de nueva sucursal"/></label><label>Fecha de inicio<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)}/></label><button className="side290-button" disabled={busy || !templateId || !canEditWorkspace}><Plus size={15}/> Crear proyecto y tareas</button></form>{!canEditWorkspace && <p className="side290-helper">Tu rol tiene acceso de consulta. Solicita al propietario o administrador permiso de edición del espacio colaborativo.</p>}{templates.find(item => item.id === templateId)?.description && <p className="side290-helper">{templates.find(item => item.id === templateId)?.description}</p>}</section>
          <section className="side290-panel"><div className="side290-panel-title"><Plus/><div><h2>Proyecto en blanco</h2><p>Para proyectos que necesitan una estructura propia.</p></div></div><form className="side290-form" onSubmit={createProject}><label>Nombre<input value={blankProjectName} onChange={event => setBlankProjectName(event.target.value)} minLength={2} maxLength={180} required placeholder="Nombre del proyecto"/></label><label>Descripción<textarea value={projectDescription} onChange={event => setProjectDescription(event.target.value)} maxLength={5000} placeholder="Objetivo, alcance y resultado esperado"/></label><div className="side290-form-row"><label>Fecha de inicio<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)}/></label><label>Fecha objetivo<input type="date" min={startDate || undefined} value={dueDate} onChange={event => setDueDate(event.target.value)}/></label></div><button className="side290-button" disabled={busy || !canEditWorkspace}><Plus size={15}/> Crear proyecto</button></form></section></div>
        <section className="side290-panel"><div className="side290-panel-title"><FolderKanban/><div><h2>Portafolio de proyectos</h2><p>Estado general y tareas asociadas.</p></div></div><div className="side290-project-list">{projects.map(project => { const projectTasks = tasksByProject.get(project.id) || []; return <article key={project.id}><div className="side290-project-head"><div><b>{project.name}</b><small>{project.description || 'Sin descripción'}</small></div><span className={`side290-status ${project.status}`}>{prettyStatus(project.status)}</span></div><div className="side290-project-meta"><span>{project.priority === 'critical' ? 'Crítica' : project.priority === 'high' ? 'Alta' : project.priority === 'low' ? 'Baja' : 'Media'}</span><span>{projectTasks.length} tareas · {projectTasks.filter(task => task.status === 'completed').length} completadas</span><span>{project.due_date ? `Vence ${new Date(`${project.due_date}T12:00:00`).toLocaleDateString('es-MX')}` : 'Sin fecha final'}</span></div></article>; })}{!projects.length && <div className="side290-empty">Todavía no hay proyectos para esta organización.</div>}</div></section>
      </>}
      {tab === 'copilot' && <section className="side290-panel side290-copilot"><div className="side290-panel-title"><BrainCircuit/><div><h2>Copiloto de inteligencia empresarial</h2><p>Consulta y analiza el resumen de tu organización usando un modelo local.</p></div></div><div className="side290-local-notice"><ShieldCheck size={16}/> El análisis se envía a Ollama en este equipo (127.0.0.1), no a un servicio de IA en la nube. El copiloto no modifica datos ni aprueba operaciones.</div><label className="side290-model">Modelo local<input value={model} onChange={event => setModel(event.target.value)} placeholder="qwen3.5:0.8b"/></label><div className="side290-chat" aria-live="polite">{messages.map((message, index) => <article key={`${message.role}-${index}`} className={`side290-chat-message ${message.role}`}><b>{message.role === 'user' ? 'Tú' : 'Copiloto SIDE'}</b><p>{message.content}</p></article>)}{!messages.length && <div className="side290-empty"><Sparkles size={24}/> Pregunta por retrasos, prioridades, carga de trabajo o riesgos visibles en los registros actuales.</div>}{busy && <p className="side290-helper">El modelo local está preparando el análisis…</p>}</div><form className="side290-chat-form" onSubmit={askCopilot}><textarea value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ej. Resume los riesgos operativos de los proyectos activos…" rows={3}/><button className="side290-button" disabled={busy || !question.trim()}><Send size={15}/> Consultar copiloto</button></form></section>}
      {tab === 'reports' && <section className="side290-panel"><div className="side290-panel-title"><FileSpreadsheet/><div><h2>Centro de reportes</h2><p>Exporta información que tu cuenta ya puede consultar en esta organización.</p></div></div><div className="side290-report-summary"><article><b>{reportData.projects.length}</b><span>Proyectos</span></article><article><b>{reportData.tasks.length}</b><span>Tareas</span></article><article><b>{reportData.approvals.length}</b><span>Solicitudes</span></article><article><b>{reportData.documents.length}</b><span>Documentos</span></article></div><div className="side290-export-actions"><button className="side290-button" type="button" onClick={exportPdf}><Download size={16}/> Descargar PDF</button><button className="side290-button secondary" type="button" onClick={exportExcel}><FileSpreadsheet size={16}/> Exportar Excel (.xls)</button></div><p className="side290-helper">El archivo .xls es una hoja HTML compatible con Excel. No es un archivo .xlsx nativo. El reporte incluye registros visibles para tu organización.</p></section>}
      {tab === 'integrations' && <div className="side290-grid"><section className="side290-panel"><div className="side290-panel-title"><Link2/><div><h2>Registrar integración</h2><p>Registra un endpoint HTTPS y los eventos que desea recibir.</p></div></div>{canManageIntegrations ? <form className="side290-form" onSubmit={saveIntegration}><label>Nombre del conector<input value={integrationName} onChange={event => setIntegrationName(event.target.value)} required maxLength={100} placeholder="Ej. ERP externo"/></label><label>Endpoint HTTPS<input type="url" value={integrationUrl} onChange={event => setIntegrationUrl(event.target.value)} required placeholder="https://api.empresa.com/side/events"/></label><fieldset className="side290-checks"><legend>Eventos de interés</legend>{eventOptions.map(option => <label key={option.value}><input type="checkbox" checked={integrationEvents.includes(option.value)} onChange={event => setIntegrationEvents(current => event.target.checked ? [...current, option.value] : current.filter(value => value !== option.value))}/>{option.label}</label>)}</fieldset><button className="side290-button" disabled={busy || !integrationEvents.length}><Plus size={15}/> Guardar integración</button></form> : <p className="side290-readonly">Solo el propietario, administrador o responsable autorizado puede registrar y administrar integraciones.</p>}</section><section className="side290-panel"><div className="side290-panel-title"><Workflow/><div><h2>Conectores registrados</h2><p>{outboxCount} eventos en cola pendientes de entrega.</p></div></div><div className="side290-project-list">{integrations.map(item => <article key={item.id}><div className="side290-project-head"><div><b>{item.integration_name}</b><small>{item.endpoint_url}</small></div><span className={`side290-status ${item.is_active ? 'active' : 'cancelled'}`}>{item.is_active ? 'Activo' : 'Pausado'}</span></div><div className="side290-project-meta"><span>{item.event_types.length} tipos de evento</span><button className="side290-button small secondary" type="button" disabled={busy} onClick={() => void toggleIntegration(item)}>{item.is_active ? 'Pausar' : 'Activar'}</button></div></article>)}{!integrations.length && <div className="side290-empty">Todavía no hay conectores registrados.</div>}</div><p className="side290-helper">Por seguridad, las credenciales no se guardan en el cliente. La entrega de webhooks requiere un Edge Function/worker y secretos del lado servidor; este módulo registra endpoints y genera la cola de eventos.</p></section></div>}
    </>}
  </section>;
}
