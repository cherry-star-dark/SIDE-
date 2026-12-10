import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowUpRight, BadgeCheck, Building2, ClipboardList, Copy, KeyRound, Mail, Plus, RefreshCw, Send, ShieldCheck, Users, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './department-center-27.css';

type Props = { companyId: number; companyName: string };
type Department = { id: string; department_code: string; name: string; description: string; is_active: boolean };
type Access = { department_id: string; department_code: string; name: string; department_role: string; permissions: Record<string, boolean> };
type OwnerDashboard = { organization_name: string; organization_status: string; departments: Array<{ department_id: string; code: string; name: string; is_active: boolean; member_count: number; open_records: number; open_requests: number; latest_activity: string | null; kpis: Array<{ code: string; label: string; value: number; unit: string; period_start: string }> }> };
type RecordRow = { id: string; record_type: string; title: string; description: string; status: string; data_classification: string; content: Record<string, unknown>; created_at: string; updated_at: string };
type MemberRow = { user_id: string; email: string; full_name: string | null; role: string; permissions: Record<string, boolean>; status: 'active' | 'suspended'; created_at: string };
type RecordField = { key: string; label: string; type?: 'text' | 'number' | 'date'; placeholder?: string };
type RequestRow = { id: string; source_department_id: string; target_department_id: string; title: string; message: string; status: string; response_message: string | null; created_at: string };
type InviteResult = { invite_id: string; activation_code: string; email: string; department_name: string; expires_at: string };

type View = 'overview' | 'workspace' | 'requests' | 'invites';
const inviteStatusText: Record<string,string> = { created: 'Pendiente de envío', sent: 'Enviada · pendiente de aceptar', redeemed: 'Utilizada', expired: 'Caducada', revoked: 'Revocada' };
const permissionDefaults = {
  manager: { view: true, create: true, edit: true, delete: true, approve: true, manage_members: true, publish_kpi: true, export: true },
  supervisor: { view: true, create: true, edit: true, delete: false, approve: true, manage_members: false, publish_kpi: true, export: false },
  member: { view: true, create: true, edit: false, delete: false, approve: false, manage_members: false, publish_kpi: false, export: false },
  viewer: { view: true, create: false, edit: false, delete: false, approve: false, manage_members: false, publish_kpi: false, export: false },
  security_officer: { view: true, create: true, edit: true, delete: false, approve: true, manage_members: false, publish_kpi: true, export: true },
  director: { view: true, create: true, edit: true, delete: true, approve: true, manage_members: true, publish_kpi: true, export: true },
};

const permissionLabels: Record<string, string> = {
  view: 'Consultar', create: 'Registrar', edit: 'Editar', delete: 'Eliminar',
  approve: 'Aprobar', manage_members: 'Administrar usuarios', publish_kpi: 'Publicar indicadores', export: 'Exportar',
};
const permissionKeys = Object.keys(permissionLabels) as Array<keyof typeof permissionDefaults.member>;
const recordTypesByDepartment: Record<string, Array<{ value: string; label: string }>> = {
  human_resources: [{ value: 'hr_employee', label: 'Expediente de personal' }, { value: 'hr_recruitment', label: 'Reclutamiento' }, { value: 'hr_attendance', label: 'Asistencia' }, { value: 'hr_training', label: 'Capacitación' }, { value: 'task', label: 'Tarea interna' }],
  production: [{ value: 'production_order', label: 'Orden de producción' }, { value: 'production_batch', label: 'Lote de producción' }, { value: 'material_request', label: 'Solicitud de materiales' }, { value: 'incident', label: 'Incidencia operativa' }],
  cybersecurity: [{ value: 'security_incident', label: 'Incidente de seguridad' }, { value: 'access_review', label: 'Revisión de accesos' }, { value: 'security_control', label: 'Control de seguridad' }, { value: 'task', label: 'Tarea de seguridad' }],
  purchasing: [{ value: 'purchase_request', label: 'Requisición de compra' }, { value: 'purchase_order', label: 'Orden de compra' }, { value: 'supplier_record', label: 'Registro de proveedor' }],
  sales: [{ value: 'sales_lead', label: 'Oportunidad comercial' }, { value: 'sales_order', label: 'Pedido de venta' }, { value: 'customer_followup', label: 'Seguimiento de cliente' }],
  inventory: [{ value: 'inventory_item', label: 'Artículo de inventario' }, { value: 'inventory_movement', label: 'Movimiento de inventario' }, { value: 'stock_alert', label: 'Alerta de existencias' }],
  logistics: [{ value: 'shipment', label: 'Envío' }, { value: 'delivery', label: 'Entrega' }, { value: 'route_incident', label: 'Incidencia de ruta' }],
  quality: [{ value: 'quality_inspection', label: 'Inspección de calidad' }, { value: 'nonconformity', label: 'No conformidad' }, { value: 'corrective_action', label: 'Acción correctiva' }],
  maintenance: [{ value: 'asset', label: 'Activo o equipo' }, { value: 'maintenance_order', label: 'Orden de mantenimiento' }, { value: 'preventive_task', label: 'Mantenimiento preventivo' }],
  administration: [{ value: 'administrative_task', label: 'Tarea administrativa' }, { value: 'administrative_policy', label: 'Política o procedimiento' }, { value: 'project', label: 'Proyecto' }],
  accounting: [{ value: 'activity', label: 'Actividad contable' }, { value: 'document_reference', label: 'Referencia documental' }],
  finance: [{ value: 'activity', label: 'Actividad financiera' }, { value: 'task', label: 'Tarea presupuestaria' }],
};
const recordFieldsByDepartment: Record<string, RecordField[]> = {
  human_resources: [{ key: 'employee_code', label: 'Clave de empleado', placeholder: 'RH-001' }, { key: 'position', label: 'Puesto o vacante', placeholder: 'Operador, auxiliar…' }, { key: 'effective_date', label: 'Fecha relacionada', type: 'date' }],
  production: [{ key: 'order_reference', label: 'Folio de orden', placeholder: 'OP-2026-001' }, { key: 'product', label: 'Producto o línea', placeholder: 'Producto / línea' }, { key: 'planned_quantity', label: 'Cantidad planeada', type: 'number' }, { key: 'due_date', label: 'Fecha compromiso', type: 'date' }],
  cybersecurity: [{ key: 'incident_reference', label: 'Folio de incidente', placeholder: 'SEC-001' }, { key: 'affected_system', label: 'Sistema o activo', placeholder: 'Sistema afectado' }, { key: 'severity', label: 'Severidad', placeholder: 'Baja, media, alta o crítica' }, { key: 'incident_date', label: 'Fecha del incidente', type: 'date' }],
  purchasing: [{ key: 'purchase_reference', label: 'Folio de requisición', placeholder: 'REQ-001' }, { key: 'supplier', label: 'Proveedor', placeholder: 'Nombre del proveedor' }, { key: 'estimated_amount', label: 'Importe estimado', type: 'number' }, { key: 'required_date', label: 'Fecha requerida', type: 'date' }],
  sales: [{ key: 'customer', label: 'Cliente', placeholder: 'Nombre o clave del cliente' }, { key: 'sales_stage', label: 'Etapa comercial', placeholder: 'Prospecto, propuesta, cierre…' }, { key: 'estimated_value', label: 'Valor estimado', type: 'number' }, { key: 'followup_date', label: 'Próximo seguimiento', type: 'date' }],
  inventory: [{ key: 'sku', label: 'SKU o clave', placeholder: 'SKU-001' }, { key: 'location', label: 'Ubicación', placeholder: 'Almacén / pasillo' }, { key: 'quantity', label: 'Cantidad', type: 'number' }, { key: 'minimum_stock', label: 'Existencia mínima', type: 'number' }],
  logistics: [{ key: 'shipment_reference', label: 'Folio de envío', placeholder: 'ENV-001' }, { key: 'destination', label: 'Destino', placeholder: 'Destino de entrega' }, { key: 'carrier', label: 'Transportista', placeholder: 'Transportista' }, { key: 'expected_date', label: 'Entrega estimada', type: 'date' }],
  quality: [{ key: 'inspection_reference', label: 'Folio de inspección', placeholder: 'CAL-001' }, { key: 'product_batch', label: 'Producto o lote', placeholder: 'Producto / lote' }, { key: 'inspection_result', label: 'Resultado', placeholder: 'Conforme / no conforme' }, { key: 'inspection_date', label: 'Fecha de inspección', type: 'date' }],
  maintenance: [{ key: 'asset_code', label: 'Clave del activo', placeholder: 'ACT-001' }, { key: 'maintenance_type', label: 'Tipo de mantenimiento', placeholder: 'Preventivo / correctivo' }, { key: 'responsible', label: 'Responsable', placeholder: 'Responsable asignado' }, { key: 'scheduled_date', label: 'Fecha programada', type: 'date' }],
  administration: [{ key: 'owner_area', label: 'Área responsable', placeholder: 'Área' }, { key: 'responsible', label: 'Responsable', placeholder: 'Responsable asignado' }, { key: 'priority', label: 'Prioridad', placeholder: 'Baja, media, alta o crítica' }, { key: 'due_date', label: 'Fecha compromiso', type: 'date' }],
};

const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleString('es-MX') : '—';

export default function DepartmentCenter27({ companyId, companyName }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [access, setAccess] = useState<Access[]>([]);
  const [orgRole, setOrgRole] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<OwnerDashboard | null>(null);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [requestReview, setRequestReview] = useState<{ id: string; status: string } | null>(null);
  const [requestResponse, setRequestResponse] = useState('');
  const [invites, setInvites] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [view, setView] = useState<View>('overview');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<keyof typeof permissionDefaults>('member');
  const [invitePermissions, setInvitePermissions] = useState<Record<string, boolean>>(permissionDefaults.member);
  const [inviteDepartmentId, setInviteDepartmentId] = useState('');
  const [memberDepartmentId, setMemberDepartmentId] = useState('');
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [recordTitle, setRecordTitle] = useState('');
  const [recordDescription, setRecordDescription] = useState('');
  const [recordType, setRecordType] = useState('activity');
  const [recordContent, setRecordContent] = useState<Record<string, string>>({});
  const [requestTargetId, setRequestTargetId] = useState('');
  const [requestTitle, setRequestTitle] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [redeemCode, setRedeemCode] = useState(() => new URLSearchParams(window.location.search).get('side_department_invite')?.trim().toUpperCase() || '');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isOrgManager = orgRole === 'owner' || orgRole === 'admin';
  const selectedDepartment = useMemo(() => departments.find(d => d.id === selectedDepartmentId) || null, [departments, selectedDepartmentId]);
  const selectedAccess = useMemo(() => access.find(a => a.department_id === selectedDepartmentId), [access, selectedDepartmentId]);
  const manageableDepartments = useMemo(() => isOrgManager ? departments.filter(d => d.is_active) : departments.filter(d => d.is_active && access.some(a => a.department_id === d.id && a.permissions.manage_members)), [isOrgManager, departments, access]);
  const departmentMap = useMemo(() => new Map(departments.map(d => [d.id, d.name])), [departments]);
  const currentRecordTypes = selectedDepartment ? (recordTypesByDepartment[selectedDepartment.department_code] || [{ value: 'activity', label: 'Actividad' }, { value: 'task', label: 'Tarea' }, { value: 'incident', label: 'Incidente' }, { value: 'project', label: 'Proyecto' }, { value: 'other', label: 'Otro' }]) : [];
  const currentRecordFields = selectedDepartment ? (recordFieldsByDepartment[selectedDepartment.department_code] || []) : [];

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const [deptResult, roleResult, accessResult, requestResult] = await Promise.all([
        supabase.from('side_departments').select('id,department_code,name,description,is_active').eq('organization_id', orgId).order('name'),
        supabase.rpc('side_27_organization_role', { p_organization_id: orgId }),
        supabase.rpc('side_27_my_department_access', { p_organization_id: orgId }),
        supabase.from('side_department_requests').select('id,source_department_id,target_department_id,title,message,status,response_message,created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
      ]);
      if (deptResult.error) throw new Error(`No se pudieron consultar los departamentos: ${deptResult.error.message}`);
      if (roleResult.error) throw new Error(`No se pudo verificar el rol empresarial: ${roleResult.error.message}`);
      if (accessResult.error) throw new Error(`No se pudieron cargar tus permisos departamentales: ${accessResult.error.message}`);
      if (requestResult.error) throw new Error(`No se pudieron consultar las solicitudes: ${requestResult.error.message}`);
      const deptRows = (deptResult.data || []) as Department[];
      const accessRows = (accessResult.data || []) as Access[];
      const role = (roleResult.data as string | null) || null;
      setDepartments(deptRows); setOrgRole(role); setAccess(accessRows); setRequests((requestResult.data || []) as RequestRow[]);

      const nextSelected = selectedDepartmentId && deptRows.some(d => d.id === selectedDepartmentId && accessRows.some(a => a.department_id === d.id))
        ? selectedDepartmentId
        : (accessRows[0]?.department_id || '');
      setSelectedDepartmentId(nextSelected);
      setInviteDepartmentId(current => current && deptRows.some(d => d.id === current) ? current : (deptRows[0]?.id || ''));
      setMemberDepartmentId(current => current && deptRows.some(d => d.id === current) ? current : (deptRows[0]?.id || ''));

      if (role === 'owner') {
        const { data, error: dashboardError } = await supabase.rpc('side_27_owner_dashboard', { p_organization_id: orgId });
        if (dashboardError) throw new Error(`No se pudo cargar el resumen ejecutivo: ${dashboardError.message}`);
        setDashboard(data as OwnerDashboard);
      } else setDashboard(null);

      if (role === 'owner' || role === 'admin' || accessRows.some(a => a.permissions.manage_members)) {
        const { data, error: invitesError } = await supabase.rpc('side_27_list_department_invites', { p_organization_id: orgId });
        if (invitesError) throw new Error(`No se pudieron consultar las invitaciones: ${invitesError.message}`);
        setInvites(Array.isArray(data) ? data : []);
      } else setInvites([]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el centro departamental.');
    } finally { setLoading(false); }
  }, [companyId, selectedDepartmentId]);

  const loadDepartmentContent = useCallback(async () => {
    if (!organizationId || !selectedDepartmentId) { setRecords([]); setMembers([]); return; }
    if (selectedAccess?.permissions.view) {
      const { data, error: recordsError } = await supabase.from('side_department_records')
        .select('id,record_type,title,description,status,data_classification,content,created_at,updated_at')
        .eq('organization_id', organizationId).eq('department_id', selectedDepartmentId)
        .order('updated_at', { ascending: false }).limit(100);
      if (recordsError) throw new Error(`No se pudieron consultar los registros del departamento: ${recordsError.message}`);
      setRecords((data || []) as RecordRow[]);
    } else setRecords([]);
    if (selectedAccess?.permissions.manage_members || isOrgManager) {
      const { data: memberData, error: memberError } = await supabase.rpc('side_27_list_department_members', {
        p_organization_id: organizationId, p_department_id: selectedDepartmentId,
      });
      if (memberError) throw new Error(`No se pudieron consultar los miembros del departamento: ${memberError.message}`);
      setMembers(Array.isArray(memberData) ? memberData : []);
    } else setMembers([]);
  }, [organizationId, selectedDepartmentId, selectedAccess, isOrgManager]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadDepartmentContent().catch(reason => setError(reason instanceof Error ? reason.message : 'No se pudo cargar el área.')); }, [loadDepartmentContent]);

  useEffect(() => {
    if (view !== 'invites' || !organizationId || !memberDepartmentId || !(isOrgManager || access.some(a => a.department_id === memberDepartmentId && a.permissions.manage_members))) return;
    let cancelled = false;
    void supabase.rpc('side_27_list_department_members', { p_organization_id: organizationId, p_department_id: memberDepartmentId })
      .then(({ data, error: memberError }) => {
        if (cancelled) return;
        if (memberError) setError(`No se pudo consultar el equipo departamental: ${memberError.message}`);
        else setMembers(Array.isArray(data) ? data : []);
      });
    return () => { cancelled = true; };
  }, [view, organizationId, memberDepartmentId, isOrgManager, access]);


  async function toggleDepartment(dept: Department) {
    if (!isOrgManager) return;
    const nextStatus = !dept.is_active;
    if (!nextStatus && departments.filter(item => item.is_active).length <= 1) {
      setError('Debe permanecer al menos un departamento activo en la empresa.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('side_departments')
        .update({ is_active: nextStatus, updated_at: new Date().toISOString() })
        .eq('organization_id', organizationId).eq('id', dept.id);
      if (updateError) throw new Error(updateError.message);
      setNotice(`${dept.name}: ${nextStatus ? 'departamento activado' : 'departamento desactivado'}.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cambiar el estado del departamento.'); }
    finally { setBusy(false); }
  }

  async function createInvitation(event: React.FormEvent) {
    event.preventDefault();
    if (!organizationId || !inviteDepartmentId || !inviteEmail.trim()) return;
    setBusy(true); setError(''); setNotice(''); setInviteResult(null);
    try {
      const { data, error: inviteError } = await supabase.rpc('side_27_create_department_invite', {
        p_organization_id: organizationId,
        p_department_id: inviteDepartmentId,
        p_email: inviteEmail.trim().toLowerCase(),
        p_department_role: inviteRole,
        p_permissions: invitePermissions,
        p_valid_days: 7,
      });
      if (inviteError) throw new Error(inviteError.message);
      const result = data as InviteResult;
      setInviteResult(result);
      setInviteEmail('');
      const { data: mailResult, error: mailError } = await supabase.functions.invoke('side-27-send-department-invitation', {
        body: { inviteId: result.invite_id, activationCode: result.activation_code },
      });
      if (mailError || mailResult?.error) {
        setNotice(`Invitación creada, pero el correo automático no se pudo enviar: ${mailError?.message || mailResult?.error}. Puedes copiar el código y compartirlo con el destinatario por un canal seguro.`);
      } else setNotice(`Invitación enviada a ${result.email}. El código vence el ${dateLabel(result.expires_at)}.`);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear la invitación.'); }
    finally { setBusy(false); }
  }

  async function revokeInvitation(id: string) {
    if (!window.confirm('¿Revocar esta invitación? El código dejará de funcionar.')) return;
    setBusy(true); setError('');
    try { const { error: rpcError } = await supabase.rpc('side_27_revoke_department_invite', { p_invite_id: id }); if (rpcError) throw new Error(rpcError.message); setNotice('Invitación revocada.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo revocar la invitación.'); }
    finally { setBusy(false); }
  }

  async function redeemInvitation(event: React.FormEvent) {
    event.preventDefault(); if (!redeemCode.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_27_redeem_department_invite', { p_activation_code: redeemCode.trim().toUpperCase() });
      if (rpcError) throw new Error(rpcError.message);
      const result = data as { status?: string; message?: string; already_redeemed?: boolean } | null;
      if (result?.status === 'expired') throw new Error(result.message || 'La invitación venció. Solicita una nueva al propietario.');
      setRedeemCode('');
      const url = new URL(window.location.href);
      url.searchParams.delete('side_department_invite');
      window.history.replaceState({}, '', url.toString());
      setNotice(result?.already_redeemed ? 'Esta invitación ya había sido aceptada por tu cuenta. Se conserva tu acceso actual.' : 'Tu cuenta quedó vinculada al departamento con los permisos asignados.');
      await load();
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo activar la invitación.'); }
    finally { setBusy(false); }
  }

  async function createRecord(event: React.FormEvent) {
    event.preventDefault(); if (!organizationId || !selectedDepartmentId || !recordTitle.trim()) return;
    setBusy(true); setError('');
    try {
      const { data: userData, error: userError } = await supabase.rpc('side_current_user_id');
      if (userError || !userData) throw new Error(userError?.message || 'No se pudo identificar tu cuenta SIDE.');
      const { error: insertError } = await supabase.from('side_department_records').insert({
        organization_id: organizationId, department_id: selectedDepartmentId, record_type: recordType,
        title: recordTitle.trim(), description: recordDescription.trim(), created_by: userData,
        updated_by: userData, content: Object.fromEntries(Object.entries(recordContent).filter(([, value]) => value.trim())),
        data_classification: ['human_resources','cybersecurity'].includes(selectedDepartment?.department_code || '') ? 'restricted' : ['accounting','finance'].includes(selectedDepartment?.department_code || '') ? 'confidential' : 'internal',
      });
      if (insertError) throw new Error(insertError.message);
      setRecordTitle(''); setRecordDescription(''); setRecordContent({}); setNotice('Registro guardado en el espacio del departamento.'); await loadDepartmentContent();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el registro.'); }
    finally { setBusy(false); }
  }

  async function updateRecordStatus(row: RecordRow, status: RecordRow['status']) {
    if (!selectedAccess?.permissions.edit) return;
    setBusy(true); setError('');
    try {
      const { data: userData, error: userError } = await supabase.rpc('side_current_user_id');
      if (userError || !userData) throw new Error(userError?.message || 'No se pudo identificar tu cuenta SIDE.');
      const { error: updateError } = await supabase.from('side_department_records')
        .update({ status, updated_by: userData, updated_at: new Date().toISOString() })
        .eq('organization_id', organizationId).eq('department_id', selectedDepartmentId).eq('id', row.id);
      if (updateError) throw new Error(updateError.message);
      setNotice('Estado del registro actualizado.'); await loadDepartmentContent();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el registro.'); }
    finally { setBusy(false); }
  }

  async function deleteRecord(row: RecordRow) {
    if (!selectedAccess?.permissions.delete || !window.confirm(`¿Eliminar el registro "${row.title}"?`)) return;
    setBusy(true); setError('');
    try {
      const { error: deleteError } = await supabase.from('side_department_records')
        .delete().eq('organization_id', organizationId).eq('department_id', selectedDepartmentId).eq('id', row.id);
      if (deleteError) throw new Error(deleteError.message);
      setNotice('Registro eliminado.'); await loadDepartmentContent();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el registro.'); }
    finally { setBusy(false); }
  }

  async function createRequest(event: React.FormEvent) {
    event.preventDefault(); if (!organizationId || !selectedDepartmentId || !requestTargetId || !requestTitle.trim()) return;
    setBusy(true); setError('');
    try {
      const { data: userData, error: userError } = await supabase.rpc('side_current_user_id');
      if (userError || !userData) throw new Error(userError?.message || 'No se pudo identificar tu cuenta SIDE.');
      const { error: insertError } = await supabase.from('side_department_requests').insert({
        organization_id: organizationId, source_department_id: selectedDepartmentId,
        target_department_id: requestTargetId, title: requestTitle.trim(), message: requestMessage.trim(),
        requested_by: userData,
      });
      if (insertError) throw new Error(insertError.message);
      setRequestTitle(''); setRequestMessage(''); setNotice('Solicitud enviada al departamento destino.');
      const { data, error: reqError } = await supabase.from('side_department_requests').select('id,source_department_id,target_department_id,title,message,status,response_message,created_at').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(100);
      if (reqError) throw new Error(reqError.message); setRequests((data || []) as RequestRow[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear la solicitud.'); }
    finally { setBusy(false); }
  }

  function beginRequestReview(row: RequestRow, status: string) {
    setError(''); setNotice(''); setRequestResponse(''); setRequestReview({ id: row.id, status });
  }

  async function updateRequest(row: RequestRow, status: string) {
    const response = requestResponse.trim();
    if (status === 'rejected' && response.length < 5) { setError('Para rechazar una solicitud debes indicar un motivo de al menos cinco caracteres.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data: userData, error: userError } = await supabase.rpc('side_current_user_id');
      if (userError || !userData) throw new Error(userError?.message || 'No se pudo identificar tu cuenta SIDE.');
      const { error: updateError } = await supabase.from('side_department_requests').update({ status, response_message: response, responded_by: userData, updated_at: new Date().toISOString() }).eq('id', row.id).eq('target_department_id', selectedDepartmentId);
      if (updateError) throw new Error(updateError.message);
      setRequestReview(null); setRequestResponse('');
      setNotice(status === 'approved' ? 'Solicitud aceptada y respuesta registrada.' : status === 'rejected' ? 'Solicitud rechazada y motivo registrado.' : 'Estado de solicitud actualizado.');
      const { data, error: reqError } = await supabase.from('side_department_requests').select('id,source_department_id,target_department_id,title,message,status,response_message,created_at').eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(100);
      if (reqError) throw new Error(reqError.message); setRequests((data || []) as RequestRow[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la solicitud.'); }
    finally { setBusy(false); }
  }

  async function updateMemberStatus(member: MemberRow, status: 'active' | 'suspended', departmentId = selectedDepartmentId) {
    const action = status === 'suspended' ? 'suspender' : 'reactivar';
    if (!window.confirm(`¿Deseas ${action} el acceso de ${member.full_name || member.email} a este departamento?`)) return;
    setBusy(true); setError('');
    try {
      const { error: updateError } = await supabase.rpc('side_27_set_department_member_status', {
        p_organization_id: organizationId, p_department_id: departmentId,
        p_target_user_id: member.user_id, p_status: status,
      });
      if (updateError) throw new Error(updateError.message);
      setNotice(`Acceso ${status === 'active' ? 'reactivado' : 'suspendido'}.`);
      const { data, error: memberError } = await supabase.rpc('side_27_list_department_members', {
        p_organization_id: organizationId, p_department_id: departmentId,
      });
      if (memberError) throw new Error(memberError.message);
      setMembers(Array.isArray(data) ? data : []);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo modificar el acceso.'); }
    finally { setBusy(false); }
  }

  const canCreate = Boolean(selectedAccess?.permissions.create);
  const canManageMembers = Boolean(selectedAccess?.permissions.manage_members);
  const canCreateInvites = manageableDepartments.length > 0;

  if (loading) return <section className="card department27-loading"><Activity/><h2>Preparando los departamentos de {companyName}</h2><p className="muted">Verificando membresías y permisos en Supabase…</p></section>;

  return <section className="department27-shell">
    <div className="department27-intro card">
      <div className="department27-intro-icon"><Building2 size={25}/></div>
      <div><div className="eyebrow">ESTRUCTURA ORGANIZACIONAL</div><h2>{companyName}</h2><p className="muted">Cada departamento tiene usuarios, actividades y permisos propios. Ser miembro de la empresa no concede acceso automático a las demás áreas.</p></div>
      <button className="secondary" type="button" onClick={() => void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button>
    </div>

    {error && <div className="notice error-notice" role="alert">{error}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}

    <div className="department27-tabs" role="tablist" aria-label="Administración de departamentos">
      <button className={view==='overview'?'active':''} type="button" onClick={() => setView('overview')}>Resumen</button>
      {access.length > 0 && <button className={view==='workspace'?'active':''} type="button" onClick={() => setView('workspace')}>Mi departamento</button>}
      {access.some(a => a.permissions.create) && <button className={view==='requests'?'active':''} type="button" onClick={() => setView('requests')}>Colaboración</button>}
      {canCreateInvites && <button className={view==='invites'?'active':''} type="button" onClick={() => setView('invites')}>Usuarios e invitaciones</button>}
    </div>

    {view==='overview' && <>
      {orgRole==='owner' && dashboard ? <>
        <div className="department27-owner-note"><ShieldCheck size={18}/><span>Vista ejecutiva del propietario: muestra indicadores y actividad agregada. Los expedientes y operaciones internas permanecen dentro de cada departamento.</span></div>
        <div className="department27-grid">{dashboard.departments.map(dept => <article className="card department27-card" key={dept.department_id}>
          <div className="department27-card-head"><span className="department27-code">{dept.code.replaceAll('_',' ')}</span><BadgeCheck size={17}/></div>
          <h3>{dept.name}</h3>
          <span className={`department27-access ${dept.is_active?'allowed':'restricted'}`}>{dept.is_active?'Departamento activo':'Departamento desactivado'}</span>
          {isOrgManager && <button type="button" className={dept.is_active?'danger small':'secondary small'} disabled={busy} onClick={() => void toggleDepartment({id:dept.department_id,department_code:dept.code,name:dept.name,description:'',is_active:dept.is_active})}>{dept.is_active?'Desactivar departamento':'Activar departamento'}</button>}
          <div className="department27-stats"><div><b>{dept.member_count}</b><span>Usuarios</span></div><div><b>{dept.open_records}</b><span>Actividades abiertas</span></div><div><b>{dept.open_requests}</b><span>Solicitudes</span></div></div>
          {dept.kpis?.length > 0 && <div className="department27-kpis">{dept.kpis.slice(0,3).map(kpi => <div key={`${kpi.code}-${kpi.period_start}`}><span>{kpi.label}</span><b>{Number(kpi.value).toLocaleString('es-MX')} {kpi.unit}</b></div>)}</div>}
          <small className="muted">Última actividad: {dateLabel(dept.latest_activity)}</small>
        </article>)}</div>
      </> : <>
        <div className="department27-section-head"><div><h3>Departamentos de la empresa</h3><p className="muted">Tus áreas autorizadas y los departamentos disponibles para colaboración.</p></div></div>
        <div className="department27-grid">{departments.map(dept => {
          const mine = access.some(a => a.department_id===dept.id);
          return <article className={`card department27-card ${mine?'authorized':''}`} key={dept.id}><div className="department27-card-head"><span className="department27-code">{dept.department_code.replaceAll('_',' ')}</span>{mine?<BadgeCheck size={18}/>:<ShieldCheck size={18}/>}</div><h3>{dept.name}</h3><p className="muted">{dept.description}</p><span className={`department27-access ${!dept.is_active?'restricted':mine?'allowed':'restricted'}`}>{!dept.is_active?'Departamento desactivado':mine?'Acceso asignado':'Acceso no asignado'}</span>{isOrgManager&&<button type="button" className={dept.is_active?'danger small':'secondary small'} disabled={busy} onClick={()=>void toggleDepartment(dept)}>{dept.is_active?'Desactivar':'Activar'}</button>}{mine&&<button className="secondary small" type="button" onClick={()=>{setSelectedDepartmentId(dept.id);setView('workspace');}}>Abrir espacio</button>}</article>;
        })}</div>
      </>}
    </>}

    {view==='workspace' && <>
      <div className="card department27-workspace">
        <div className="department27-section-head"><div><h3>Espacio de trabajo departamental</h3><p className="muted">Solo se muestran registros del departamento al que tienes acceso.</p></div>
          <select value={selectedDepartmentId} onChange={e=>setSelectedDepartmentId(e.target.value)} aria-label="Seleccionar departamento">
            {access.map(a=><option key={a.department_id} value={a.department_id}>{a.name} · {a.department_role}</option>)}
          </select>
        </div>
        {selectedDepartment && <><div className="department27-permission-strip"><b>{selectedDepartment.name}</b><span>{Object.entries(selectedAccess?.permissions||{}).filter(([,v])=>v).map(([k])=>k).join(' · ')}</span></div>
          {canCreate && <form className="department27-record-form" onSubmit={createRecord}><h4><Plus size={17}/> Registrar actividad</h4><div className="form-grid"><label>Tipo<select value={recordType} onChange={e=>setRecordType(e.target.value)}>{currentRecordTypes.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Título<input required minLength={2} maxLength={180} value={recordTitle} onChange={e=>setRecordTitle(e.target.value)}/></label><label className="wide">Descripción<textarea maxLength={5000} value={recordDescription} onChange={e=>setRecordDescription(e.target.value)}/></label>{currentRecordFields.map(field=><label key={field.key}>{field.label}<input type={field.type || 'text'} placeholder={field.placeholder || ''} value={recordContent[field.key] || ''} onChange={e=>setRecordContent(current=>({...current,[field.key]:e.target.value}))}/></label>)}<div className="wide"><button disabled={busy}><Plus size={15}/> Guardar registro</button></div></div></form>}
          <div className="records">{records.map(row=><article className="record" key={row.id}><b>{row.title}</b><span>{row.record_type} · {row.status} · {row.data_classification}</span>{row.description&&<p>{row.description}</p>}{Object.entries(row.content || {}).filter(([,value])=>String(value ?? '').trim()).length>0&&<div className="department27-record-details">{Object.entries(row.content || {}).filter(([,value])=>String(value ?? '').trim()).map(([key,value])=><span key={key}><b>{key.replaceAll('_',' ')}:</b> {String(value)}</span>)}</div>}<small>Actualizado: {dateLabel(row.updated_at)}</small>{(selectedAccess?.permissions.edit||selectedAccess?.permissions.delete)&&<div className="record-actions">{selectedAccess?.permissions.edit&&<select aria-label={`Estado de ${row.title}`} value={row.status} disabled={busy} onChange={event=>void updateRecordStatus(row,event.target.value as RecordRow['status'])}><option value="open">Abierto</option><option value="in_progress">En proceso</option><option value="blocked">Bloqueado</option><option value="completed">Completado</option><option value="cancelled">Cancelado</option></select>}{selectedAccess?.permissions.delete&&<button type="button" className="danger small" disabled={busy} onClick={()=>void deleteRecord(row)}><XCircle size={14}/> Eliminar</button>}</div>}</article>)}{!records.length&&<p className="muted">No hay registros en este departamento todavía.</p>}</div>
          {canManageMembers && <div className="department27-members"><h4><Users size={17}/> Usuarios del departamento</h4>{members.map(member=><div className="department27-member-row" key={member.user_id}><div><b>{member.full_name||member.email}</b><span>{member.email} · {member.role}</span></div><small>{member.status}</small><button type="button" className={member.status==='active'?'danger small':'secondary small'} disabled={busy} onClick={()=>void updateMemberStatus(member,member.status==='active'?'suspended':'active')}>{member.status==='active'?'Suspender':'Reactivar'}</button></div>)}{!members.length&&<p className="muted">Todavía no hay usuarios asignados.</p>}</div>}
        </>}
      </div>
    </>}

    {view==='requests' && <div className="card department27-requests">
      <div className="department27-section-head"><div><h3>Solicitudes entre departamentos</h3><p className="muted">Se comparte una solicitud específica, no el acceso al contenido interno del otro departamento.</p></div></div>
      {selectedAccess && selectedAccess.permissions.create && <form onSubmit={createRequest} className="department27-request-form"><label>Enviar a<select required value={requestTargetId} onChange={e=>setRequestTargetId(e.target.value)}><option value="">Selecciona un departamento</option>{departments.filter(d=>d.id!==selectedDepartmentId).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Título<input required minLength={3} value={requestTitle} onChange={e=>setRequestTitle(e.target.value)}/></label><label>Mensaje<textarea required minLength={5} value={requestMessage} onChange={e=>setRequestMessage(e.target.value)}/></label><button disabled={busy}><Send size={15}/> Enviar solicitud</button></form>}
      <div className="records">{requests.map(row=>{const outbound=row.source_department_id===selectedDepartmentId;const target=departmentMap.get(row.target_department_id)||'Departamento';const source=departmentMap.get(row.source_department_id)||'Departamento';return <article className="record" key={row.id}><div className="department27-request-meta">{outbound?<ArrowUpRight size={15}/>:<ArrowDownLeft size={15}/>}<b>{outbound?`Enviada a ${target}`:`Recibida de ${source}`}</b><span>{row.status}</span></div><b>{row.title}</b><p>{row.message}</p>{row.response_message&&<small>Respuesta: {row.response_message}</small>}{!outbound && selectedAccess?.permissions.approve && ['pending','in_progress'].includes(row.status)&&<div className="record-actions"><button className="secondary small" type="button" disabled={busy} onClick={()=>beginRequestReview(row,'in_progress')}>En proceso</button><button className="small" type="button" disabled={busy} onClick={()=>beginRequestReview(row,'approved')}>Aceptar</button><button className="danger small" type="button" disabled={busy} onClick={()=>beginRequestReview(row,'rejected')}>Rechazar</button></div>}{requestReview?.id===row.id&&<div className="department27-review-form"><b>{requestReview.status==='approved'?'Confirmar aceptación':requestReview.status==='rejected'?'Confirmar rechazo':'Actualizar a en proceso'}</b><label>Respuesta o comentario{requestReview.status==='rejected'?' (motivo obligatorio)':' (opcional)'}<textarea value={requestResponse} onChange={event=>setRequestResponse(event.target.value)} maxLength={2000} placeholder={requestReview.status==='rejected'?'Indica el motivo del rechazo':'Añade contexto para el departamento que envió la solicitud'}/></label><div className="record-actions"><button type="button" disabled={busy||(requestReview.status==='rejected'&&requestResponse.trim().length<5)} onClick={()=>void updateRequest(row,requestReview.status)}>{busy?'Guardando…':'Confirmar decisión'}</button><button type="button" className="secondary small" disabled={busy} onClick={()=>{setRequestReview(null);setRequestResponse('');}}>Cancelar</button></div></div>}</article>;})}{!requests.length&&<p className="muted">No hay solicitudes de colaboración visibles para tus departamentos.</p>}</div>
    </div>}

    {view==='invites' && <div className="department27-invites-grid">
      <div className="card"><div className="section-title"><Mail/><h3>Invitar a un administrador o colaborador</h3></div><p className="muted">El usuario recibirá un código de un solo uso y solo podrá activar el departamento y los permisos seleccionados.</p><form onSubmit={createInvitation} className="department27-invite-form"><label>Correo electrónico<input required type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="persona@empresa.com"/></label><label>Departamento<select value={inviteDepartmentId} onChange={e=>setInviteDepartmentId(e.target.value)}>{manageableDepartments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Perfil<select value={inviteRole} onChange={e=>{const role=e.target.value as keyof typeof permissionDefaults;setInviteRole(role);setInvitePermissions({...permissionDefaults[role]});}}><option value="member">Colaborador</option><option value="viewer">Solo consulta</option>{isOrgManager&&<><option value="supervisor">Supervisor</option><option value="manager">Administrador de departamento</option><option value="director">Director de departamento</option><option value="security_officer">Responsable de ciberseguridad</option></>}</select></label><div className="department27-permission-preview"><b>Permisos personalizados</b><div className="department27-permission-grid">{permissionKeys.map(key=><label key={key}><input type="checkbox" checked={Boolean(invitePermissions[key])} disabled={key==='view'} onChange={e=>setInvitePermissions(current=>({...current,[key]:e.target.checked}))}/>{permissionLabels[key]}</label>)}</div><span>Los permisos se validan nuevamente en Supabase antes de crear la invitación.</span></div><button disabled={busy || !manageableDepartments.length}><Mail size={15}/> Crear y enviar invitación</button></form>
        {inviteResult&&<div className="department27-token-result"><div><KeyRound size={18}/><b>Código de invitación</b></div><code>{inviteResult.activation_code}</code><button type="button" className="secondary small" onClick={()=>void navigator.clipboard.writeText(inviteResult.activation_code)}><Copy size={14}/> Copiar código</button><small>Para: {inviteResult.email} · Departamento: {inviteResult.department_name} · Vence: {dateLabel(inviteResult.expires_at)}</small><p className="muted">El código no es una licencia. Solo activa la membresía departamental invitada.</p></div>}
      </div>
      <div className="card"><div className="section-title"><ClipboardList/><h3>Invitaciones emitidas</h3></div><div className="records">{invites.map(invite=><article className="record" key={invite.id}><b>{invite.email}</b><span>{invite.department_name} · {invite.role} · {inviteStatusText[invite.status] || invite.status}</span><small>Creada: {dateLabel(invite.created_at)} · Vence: {dateLabel(invite.expires_at)} · Código termina en {invite.token_hint}</small>{!['redeemed','revoked'].includes(invite.status)&&<button type="button" className="danger small" disabled={busy} onClick={()=>void revokeInvitation(invite.id)}><XCircle size={14}/> Revocar</button>}</article>)}{!invites.length&&<p className="muted">No hay invitaciones registradas.</p>}</div></div>
      {(isOrgManager || access.some(a => a.permissions.manage_members)) && <div className="card department27-members"><div className="section-title"><Users/><h3>Usuarios por departamento</h3></div><label>Departamento<select value={memberDepartmentId} onChange={event=>setMemberDepartmentId(event.target.value)}>{manageableDepartments.map(dept=><option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label><div className="records">{members.map(member=><article className="record" key={member.user_id}><b>{member.full_name||member.email}</b><span>{member.email} · {member.role}</span><small>Permisos: {Object.entries(member.permissions||{}).filter(([,value])=>value).map(([key])=>key).join(' · ')}</small><div className="record-actions"><span>{member.status==='active'?'Activo':'Suspendido'}</span><button type="button" className={member.status==='active'?'danger small':'secondary small'} disabled={busy} onClick={()=>void updateMemberStatus(member,member.status==='active'?'suspended':'active',memberDepartmentId)}>{member.status==='active'?'Suspender acceso':'Reactivar acceso'}</button></div></article>)}{!members.length&&<p className="muted">No hay usuarios activos o asignados en este departamento.</p>}</div></div>}
    </div>}

    <div className="card department27-redeem"><div className="section-title"><KeyRound/><h3>Activar invitación recibida</h3></div><p className="muted">Si recibiste un código por correo, inicia sesión con la misma dirección a la que fue enviado y actívalo aquí.</p><form onSubmit={redeemInvitation}><input aria-label="Código de invitación" value={redeemCode} onChange={e=>setRedeemCode(e.target.value.toUpperCase())} placeholder="Código de invitación" autoComplete="off"/><button disabled={busy || !redeemCode.trim()}>Activar departamento</button></form></div>
  </section>;
}
