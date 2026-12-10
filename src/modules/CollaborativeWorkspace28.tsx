import React, { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Copy, FolderKanban, KeyRound, Plus, RefreshCw, ShieldCheck, Users, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import WorkspaceInviteAccept28 from './WorkspaceInviteAccept28';
import './collaborative-workspace-28.css';

type Props = { companyId: number; companyName: string; onInviteRedeemed: (organizationId: string) => void };
type Project = { id: string; name: string; description: string; status: string; priority: string; due_date: string | null; created_at: string };
type Task = { id: string; title: string; description: string; status: string; priority: string; due_at: string | null; assigned_to: string | null; created_by: string };
type Member = { user_id: string; email: string; role: string };
type Invite = { id: string; invited_email: string; invited_role: string; token_hint: string; status: string; expires_at: string; created_at: string };
type InviteResult = { invite_id: string; activation_code: string; invited_email: string; expires_at: string; seat_limit: number; seats_used: number };

const statusLabels: Record<string, string> = { planning: 'Planeación', active: 'Activo', on_hold: 'En pausa', completed: 'Completado', cancelled: 'Cancelado' };
const taskStatusLabels: Record<string, string> = { todo: 'Pendiente', in_progress: 'En progreso', blocked: 'Bloqueada', completed: 'Completada', cancelled: 'Cancelada' };
const priorityLabels: Record<string, string> = { low: 'Baja', medium: 'Media', high: 'Alta', critical: 'Crítica' };
const inviteStatusLabels: Record<string, string> = { created: 'Pendiente', redeemed: 'Aceptada', expired: 'Caducada', revoked: 'Revocada' };
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleDateString('es-MX') : 'Sin fecha límite';

export default function CollaborativeWorkspace28({ companyId, companyName, onInviteRedeemed }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [currentUserId, setCurrentUserId] = useState('');
  const [organizationRole, setOrganizationRole] = useState<string | null>(null);
  const [canWork, setCanWork] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectDueDate, setProjectDueDate] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'viewer'>('member');
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const canManage = organizationRole === 'owner' || organizationRole === 'admin';
  const selectedProject = useMemo(() => projects.find(project => project.id === selectedProjectId) || null, [projects, selectedProjectId]);

  const loadTasks = useCallback(async (orgId: string, projectId: string) => {
    if (!orgId || !projectId) { setTasks([]); return; }
    const { data, error: queryError } = await supabase.from('side_28_tasks')
      .select('id,title,description,status,priority,due_at,assigned_to,created_by')
      .eq('organization_id', orgId).eq('project_id', projectId)
      .order('due_at', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
    if (queryError) throw new Error(`No se pudieron cargar las actividades: ${queryError.message}`);
    setTasks((data || []) as Task[]);
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      const [userResult, roleResult, projectsResult, membersResult, workPermissionResult] = await Promise.all([
        supabase.rpc('side_current_user_id'),
        supabase.rpc('side_27_organization_role', { p_organization_id: orgId }),
        supabase.from('side_28_projects').select('id,name,description,status,priority,due_date,created_at').eq('organization_id', orgId).order('updated_at', { ascending: false }),
        supabase.rpc('side_28_list_workspace_members', { p_organization_id: orgId }),
        supabase.rpc('side_28_is_workspace_editor', { p_organization_id: orgId }),
      ]);
      if (userResult.error) throw userResult.error;
      if (roleResult.error) throw roleResult.error;
      if (projectsResult.error) throw new Error(`No se pudieron consultar los proyectos. Ejecuta la migración SIDE 2.8.3: ${projectsResult.error.message}`);
      if (membersResult.error) throw new Error(`No se pudieron consultar los integrantes. Ejecuta la migración SIDE 2.8.3: ${membersResult.error.message}`);
      const userId = String(userResult.data || '');
      const rows = (projectsResult.data || []) as Project[];
      setOrganizationId(orgId); setCurrentUserId(userId); setOrganizationRole((roleResult.data as string | null) || null); setCanWork(Boolean(workPermissionResult.data));
      setProjects(rows); setMembers(Array.isArray(membersResult.data) ? membersResult.data as Member[] : []);
      setSelectedProjectId(current => current && rows.some(row => row.id === current) ? current : rows[0]?.id || '');
      if (roleResult.data === 'owner' || roleResult.data === 'admin') {
        const { data, error: inviteError } = await supabase.rpc('side_28_list_workspace_invites', { p_organization_id: orgId });
        if (inviteError) throw new Error(`No se pudieron consultar las invitaciones: ${inviteError.message}`);
        setInvites(Array.isArray(data) ? data as Invite[] : []);
      } else setInvites([]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el espacio colaborativo.');
    } finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId || !selectedProjectId) { setTasks([]); return; }
    let cancelled = false;
    void loadTasks(organizationId, selectedProjectId).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las tareas.'); });
    const channel = supabase.channel(`side-28-tasks-${selectedProjectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'side_28_tasks', filter: `project_id=eq.${selectedProjectId}` }, () => {
        void loadTasks(organizationId, selectedProjectId).catch(() => undefined);
      }).subscribe();
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, [organizationId, selectedProjectId, loadTasks]);

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !currentUserId || projectName.trim().length < 2) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_28_projects').insert({
        organization_id: organizationId, name: projectName.trim(), description: projectDescription.trim(),
        due_date: projectDueDate || null, created_by: currentUserId,
      });
      if (insertError) throw insertError;
      setProjectName(''); setProjectDescription(''); setProjectDueDate('');
      await load(); setNotice('Proyecto creado. Los integrantes activos de la organización quedaron incluidos en su espacio.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear el proyecto.'); }
    finally { setBusy(false); }
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !selectedProjectId || !currentUserId || taskTitle.trim().length < 2) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_28_tasks').insert({
        organization_id: organizationId, project_id: selectedProjectId, title: taskTitle.trim(),
        description: taskDescription.trim(), due_at: taskDueDate ? new Date(taskDueDate).toISOString() : null,
        assigned_to: taskAssignee || null, created_by: currentUserId,
      });
      if (insertError) throw insertError;
      setTaskTitle(''); setTaskDescription(''); setTaskDueDate(''); setTaskAssignee('');
      await loadTasks(organizationId, selectedProjectId); setNotice('Actividad registrada en el proyecto.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo registrar la actividad.'); }
    finally { setBusy(false); }
  }

  async function updateTaskStatus(task: Task, status: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('side_28_tasks').update({ status }).eq('id', task.id);
      if (updateError) throw updateError;
      await loadTasks(organizationId, selectedProjectId); setNotice('Estado de actividad actualizado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la actividad.'); }
    finally { setBusy(false); }
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !inviteEmail.trim()) return;
    setBusy(true); setError(''); setNotice(''); setInviteResult(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('side_28_create_workspace_invite', {
        p_organization_id: organizationId, p_invited_email: inviteEmail.trim().toLowerCase(), p_invited_role: inviteRole,
      });
      if (rpcError) throw rpcError;
      setInviteResult(data as InviteResult); setInviteEmail('');
      const { data: rows, error: listError } = await supabase.rpc('side_28_list_workspace_invites', { p_organization_id: organizationId });
      if (listError) throw listError;
      setInvites(Array.isArray(rows) ? rows as Invite[] : []);
      setNotice('Invitación generada. Copia el código y entrégalo únicamente al correo indicado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo generar la invitación.'); }
    finally { setBusy(false); }
  }

  async function revokeInvite(invite: Invite) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('side_28_revoke_workspace_invite', { p_invite_id: invite.id });
      if (rpcError) throw rpcError;
      const { data } = await supabase.rpc('side_28_list_workspace_invites', { p_organization_id: organizationId });
      setInvites(Array.isArray(data) ? data as Invite[] : []); setNotice(`Invitación de ${invite.invited_email} revocada.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo revocar la invitación.'); }
    finally { setBusy(false); }
  }

  async function copyInviteCode() {
    if (!inviteResult) return;
    try { await navigator.clipboard.writeText(inviteResult.activation_code); setNotice(`Código copiado para ${inviteResult.invited_email}.`); }
    catch { setError('No se pudo copiar automáticamente. Selecciona el código y cópialo manualmente.'); }
  }

  if (loading) return <section className="card workspace28-loading"><Activity/> Cargando el espacio colaborativo…</section>;

  return <section className="workspace28">
    <header className="workspace28-hero">
      <div><span className="workspace28-eyebrow">CENTRO DE TRABAJO COLABORATIVO</span><h1>{companyName}</h1><p>Proyectos, actividades y participantes en un mismo espacio empresarial.</p></div>
      <button type="button" className="secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button>
    </header>
    {error && <p className="notice error-notice" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}

    <div className="workspace28-summary">
      <article><FolderKanban/><span>Proyectos</span><b>{projects.length}</b></article>
      <article><Users/><span>Integrantes activos</span><b>{members.length}</b></article>
      <article><Activity/><span>Actividades del proyecto</span><b>{tasks.length}</b></article>
      {canManage && <article><KeyRound/><span>Invitaciones pendientes</span><b>{invites.filter(invite => invite.status === 'created').length}</b></article>}
    </div>

    <div className="workspace28-grid">
      <section className="card workspace28-panel">
        <div className="section-title"><FolderKanban/><h2>Proyectos de la empresa</h2></div>
        <div className="workspace28-project-list">
          {projects.map(project => <button key={project.id} type="button" className={`workspace28-project ${selectedProjectId === project.id ? 'active' : ''}`} onClick={() => setSelectedProjectId(project.id)}>
            <span className="workspace28-project-name">{project.name}</span><span className="workspace28-project-meta">{statusLabels[project.status] || project.status} · Prioridad {priorityLabels[project.priority] || project.priority}</span>
            <small>Fecha límite: {formatDate(project.due_date)}</small>
          </button>)}
          {!projects.length && <p className="muted">Todavía no hay proyectos. El propietario o administrador puede crear el primero.</p>}
        </div>
        {canManage && <form className="workspace28-form" onSubmit={createProject}>
          <h3>Crear proyecto</h3>
          <label>Nombre del proyecto<input required minLength={2} maxLength={180} value={projectName} onChange={event => setProjectName(event.target.value)} placeholder="Ej. Optimización de operaciones"/></label>
          <label>Descripción<textarea value={projectDescription} onChange={event => setProjectDescription(event.target.value)} maxLength={5000} placeholder="Objetivo y alcance del proyecto…"/></label>
          <label>Fecha límite<input type="date" value={projectDueDate} onChange={event => setProjectDueDate(event.target.value)}/></label>
          <button type="submit" disabled={busy || !projectName.trim()}><Plus size={15}/> Crear proyecto</button>
        </form>}
      </section>

      <section className="card workspace28-panel">
        <div className="section-title"><CheckCircle2/><h2>{selectedProject ? selectedProject.name : 'Actividades del proyecto'}</h2></div>
        {selectedProject ? <>
          <p className="muted">{selectedProject.description || 'Proyecto sin descripción adicional.'}</p>
          <div className="workspace28-task-list">
            {tasks.map(task => <article className="workspace28-task" key={task.id}>
              <div className="workspace28-task-main"><b>{task.title}</b><span>{task.description || 'Sin descripción'} · {priorityLabels[task.priority] || task.priority}</span><small>Responsable: {members.find(member => member.user_id === task.assigned_to)?.email || (task.assigned_to ? 'Integrante asignado' : 'Sin asignar')} · Vence: {formatDate(task.due_at)}</small></div>
              <label className="workspace28-status">Estado<select value={task.status} disabled={busy || !canWork} onChange={event => void updateTaskStatus(task, event.target.value)}>{Object.entries(taskStatusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            </article>)}
            {!tasks.length && <p className="muted">Todavía no hay actividades registradas en este proyecto.</p>}
          </div>
          {canWork && <form className="workspace28-form" onSubmit={createTask}>
            <h3>Nueva actividad</h3>
            <label>Nombre<input required minLength={2} maxLength={180} value={taskTitle} onChange={event => setTaskTitle(event.target.value)} placeholder="Ej. Preparar propuesta de mejora"/></label>
            <label>Descripción<textarea maxLength={5000} value={taskDescription} onChange={event => setTaskDescription(event.target.value)} placeholder="Instrucciones y resultado esperado…"/></label>
            <div className="workspace28-form-row"><label>Responsable<select value={taskAssignee} onChange={event => setTaskAssignee(event.target.value)}><option value="">Sin asignar</option>{members.map(member => <option key={member.user_id} value={member.user_id}>{member.email}{member.user_id === currentUserId ? ' (yo)' : ''}</option>)}</select></label><label>Fecha límite<input type="datetime-local" value={taskDueDate} onChange={event => setTaskDueDate(event.target.value)}/></label></div>
            <button type="submit" disabled={busy || !taskTitle.trim()}><Plus size={15}/> Agregar actividad</button>
          </form>}
          {!canWork && <p className="workspace28-readonly-note">Tu acceso es de solo consulta. Puedes revisar los proyectos y actividades, pero no modificarlos.</p>}
        </> : <div className="workspace28-empty"><FolderKanban size={30}/><b>Selecciona un proyecto</b><span>El panel mostrará sus actividades y responsables.</span></div>}
      </section>
    </div>

    <WorkspaceInviteAccept28 onActivated={onInviteRedeemed}/>

    {canManage && <section className="card workspace28-panel">
      <div className="section-title"><Users/><h2>Invitar integrantes</h2></div>
      <p className="muted">Cada invitación queda vinculada a un correo y una organización. El código se usa una sola vez y vence en siete días. La persona invitada debe iniciar sesión con ese mismo correo.</p>
      <form className="workspace28-invite-form" onSubmit={createInvite}>
        <label>Correo del colaborador<input type="email" required value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} placeholder="persona@empresa.com"/></label>
        <label>Acceso<select value={inviteRole} onChange={event => setInviteRole(event.target.value as 'member' | 'viewer')}><option value="member">Colaborador</option><option value="viewer">Solo consulta</option></select></label>
        <button type="submit" disabled={busy || !inviteEmail.trim()}><KeyRound size={15}/> Generar invitación</button>
      </form>
      {inviteResult && <div className="workspace28-invite-result"><div><b>Invitación generada para {inviteResult.invited_email}</b><span>Capacidad usada: {inviteResult.seats_used}/{inviteResult.seat_limit} · Vence: {formatDate(inviteResult.expires_at)}</span></div><code>{inviteResult.activation_code}</code><button type="button" className="secondary" onClick={() => void copyInviteCode()}><Copy size={14}/> Copiar código</button><small>Entrega este código únicamente a la persona indicada. No se envía correo automáticamente.</small></div>}
      <div className="workspace28-invites">
        {invites.map(invite => <article key={invite.id}><div><b>{invite.invited_email}</b><span>{inviteStatusLabels[invite.status] || invite.status} · Código terminado en {invite.token_hint}</span><small>Vence: {formatDate(invite.expires_at)}</small></div>{invite.status === 'created' && <button type="button" className="danger small" disabled={busy} onClick={() => void revokeInvite(invite)}><XCircle size={14}/> Revocar</button>}</article>)}
        {!invites.length && <p className="muted">Todavía no se han generado invitaciones.</p>}
      </div>
      <p className="workspace28-seat-note"><ShieldCheck size={15}/> La invitación requiere una licencia activa y una capacidad de colaboradores configurada para ese plan. Los límites se administran desde Super Admin.</p>
    </section>}
  </section>;
}
