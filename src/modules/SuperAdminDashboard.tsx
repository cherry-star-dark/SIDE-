import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, BadgeCheck, Building2, CalendarClock, CheckCircle2, ClipboardList,
  Copy, CreditCard, KeyRound, RefreshCw, ShieldAlert, ShieldCheck, Users
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import './super-admin-dashboard.css';
import SuperAdminControlCenter26 from './SuperAdminControlCenter26';

type Summary = {
  generated_at: string;
  organizations_total: number;
  users_total: number;
  platform_admins_active: number;
  requests_total: number;
  requests_waiting_review: number;
  requests_ready_for_token: number;
  subscriptions_active: number;
  subscriptions_expiring_7d: number;
  tokens_created: number;
  tokens_sent: number;
  tokens_redeemed: number;
  tokens_expired: number;
  recent_events: Array<{ event_id: string; event_type: string; created_at: string; actor_email: string | null; folio: string | null; details: Record<string, unknown> }>;
};
type DepartmentOverviewRow = { department_id: string; department_code: string; department_name: string; is_active: boolean; members_active: number; invites_pending: number; requests_pending: number };
type OrganizationOverviewRow = { organization_id: string; organization_name: string; organization_status: string; departments_total: number; departments_active: number; members_active: number; invites_pending: number; requests_pending: number; departments: DepartmentOverviewRow[] };
type DepartmentOverview = { generated_at: string; organizations_total: number; departments_total: number; departments_active: number; members_active: number; invites_pending: number; invites_redeemed: number; requests_pending: number; organizations: OrganizationOverviewRow[] };
type Organization = { organization_id: string; organization_name: string };
type Plan = { plan_code: string; plan_name: string; duration_months: number; price_amount: number; currency: string; is_active: boolean };
type RequestRow = { request_id: string; folio: string; organization_id: string; organization_name: string; requester_email: string; plan_code: string; plan_name: string; amount: number; currency: string; status: string; replacement_count: number; review_note: string | null; receipt_submitted_at: string | null };
type TokenRow = { token_id: string; folio: string; organization_name: string; requester_email: string; plan_name: string; token_hint: string; status: string; replacement_number: number; created_at: string; sent_at: string | null; expires_at: string | null };
type IssuedToken = { token_id: string; activation_code: string; requester_email: string; folio: string; replacement_number: number; issue_type?: string; organization_name?: string; plan_name?: string; reason?: string; license_mode?: 'trial'|'commercial'; tier_code?: string | null; tier_name?: string | null; amount?: number; counts_as_sale?: boolean };
type LicenseModeSummary = { commercial_active: number; trial_active: number; commercial_scheduled: number; trial_scheduled: number; commercial_requests: number; trial_requests: number };

const fmtDate = (value?: string | null) => value ? new Date(value).toLocaleString('es-MX') : '—';
const statusText: Record<string, string> = {
  awaiting_super_admin: 'Pendiente de revisión', awaiting_admin: 'Transferida a administrador',
  approved: 'Aprobada · lista para token', replacement_pending: 'Sustitución pendiente',
  replacement_pending_admin: 'Sustitución transferida', token_pending_send: 'Pendiente de entrega manual',
  created: 'Generado · pendiente de entrega', sent: 'Entregado · disponible para canje', redeemed: 'Canjeado', expired: 'Caducado', revoked: 'Revocado'
};

export default function SuperAdminDashboard({ onOpenLicenses }: { onOpenLicenses: () => void }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [sessionEmail, setSessionEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [licenseModeSummary, setLicenseModeSummary] = useState<LicenseModeSummary | null>(null);
  const [departmentOverview, setDepartmentOverview] = useState<DepartmentOverview | null>(null);
  const [departmentOverviewError, setDepartmentOverviewError] = useState('');
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [licenseMode, setLicenseMode] = useState<'trial'|'commercial'>('trial');
  const [grantTierCode, setGrantTierCode] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [reason, setReason] = useState('');
  const [issuedToken, setIssuedToken] = useState<IssuedToken | null>(null);
  const [manualDeliveryConfirmed, setManualDeliveryConfirmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: ownerRole, error: roleError } = await supabase.rpc('side_24_is_owner_super_admin');
      if (roleError) { setAllowed(false); throw new Error(`No se pudo verificar el acceso del propietario en Supabase: ${roleError.message}`); }
      if (ownerRole !== true) {
        setAllowed(false);
        setSummary(null);
        setLicenseModeSummary(null);
        setRequests([]);
        setOrganizations([]);
        setPlans([]);
        setTokens([]);
        setDepartmentOverview(null);
        setDepartmentOverviewError('');
        return;
      }
      setAllowed(true);
      const { data: userResult } = await supabase.auth.getUser();
      setSessionEmail(userResult.user?.email || 'Cuenta autenticada');
      const [dashboard, modeSummary, requestRows, organizationRows, tokenRows, planRows, departmentOverviewResult] = await Promise.all([
        supabase.rpc('side_24_super_admin_dashboard'),
        supabase.rpc('side_31_license_mode_summary'),
        supabase.rpc('side_23_list_license_requests'),
        supabase.rpc('side_24_list_organizations'),
        supabase.rpc('side_24_list_activation_tokens'),
        supabase.from('side_license_plans').select('plan_code,plan_name,duration_months,price_amount,currency,is_active').eq('is_active', true).gt('price_amount', 0).order('duration_months'),
        supabase.rpc('side_27_superadmin_department_overview')
      ]);
      if (dashboard.error) throw new Error(`No se pudo cargar el dashboard: ${dashboard.error.message}`);
      if (modeSummary.error) throw new Error(`No se pudo separar el resumen de licencias de prueba y comerciales: ${modeSummary.error.message}. Ejecuta la migración SIDE 3.1.1.`);
      if (requestRows.error) throw new Error(`No se pudo consultar la bandeja de solicitudes: ${requestRows.error.message}`);
      if (organizationRows.error) throw new Error(`No se pudieron consultar las organizaciones: ${organizationRows.error.message}`);
      if (tokenRows.error) throw new Error(`No se pudo consultar el historial de tokens: ${tokenRows.error.message}`);
      if (planRows.error) throw new Error(`No se pudieron consultar los planes: ${planRows.error.message}`);
      if (departmentOverviewResult.error) {
        setDepartmentOverview(null);
        setDepartmentOverviewError(`El resumen global de departamentos requiere ejecutar SUPABASE_SIDE_2_7_1_PATCH.sql: ${departmentOverviewResult.error.message}`);
      } else {
        setDepartmentOverview(departmentOverviewResult.data as DepartmentOverview);
        setDepartmentOverviewError('');
      }
      setSummary(dashboard.data as Summary);
      setLicenseModeSummary(modeSummary.data as LicenseModeSummary);
      setRequests((requestRows.data || []) as RequestRow[]);
      const orgs = (organizationRows.data || []) as Organization[];
      setOrganizations(orgs);
      const activePlans = (planRows.data || []) as Plan[];
      setPlans(activePlans);
      setTokens((tokenRows.data || []) as TokenRow[]);
      setOrganizationId(current => current || orgs[0]?.organization_id || '');
      setPlanCode(current => activePlans.some(plan => plan.plan_code === current) ? current : activePlans[0]?.plan_code || '');
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'No se pudo cargar la consola de Super Admin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const readyRequests = useMemo(() => requests.filter(row => ['approved', 'replacement_pending', 'replacement_pending_admin', 'token_pending_send'].includes(row.status)), [requests]);

  async function issueForRequest(row: RequestRow) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_23_issue_activation_token', { p_request_id: row.request_id });
      if (rpcError) throw new Error(rpcError.message);
      const generated = data as IssuedToken;
      if (!generated?.token_id || !generated.activation_code || !generated.requester_email) {
        throw new Error('Supabase no devolvió el código completo del token. Actualiza la bandeja y revisa la solicitud.');
      }
      setIssuedToken(generated);
      setManualDeliveryConfirmed(false);
      await load();
      setNotice(`Token generado para ${row.folio}. El código completo solo se muestra en esta pantalla.`);
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'No se pudo generar el token.');
    } finally { setBusy(false); }
  }

  async function createDirectToken(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !planCode || !recipientEmail.trim() || reason.trim().length < 5 || (licenseMode === 'commercial' && !grantTierCode)) {
      setError(licenseMode === 'commercial' && !grantTierCode ? 'Selecciona el tamaño empresarial para una licencia comercial.' : 'Completa organización, duración, correo y motivo de emisión.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_31_create_superadmin_grant', {
        p_organization_id: organizationId,
        p_plan_code: planCode,
        p_recipient_email: recipientEmail.trim().toLowerCase(),
        p_reason: reason.trim(),
        p_license_mode: licenseMode,
        p_tier_code: grantTierCode || null
      });
      if (rpcError) throw new Error(rpcError.message);
      const generated = data as IssuedToken;
      if (!generated?.token_id || !generated.activation_code || !generated.requester_email) {
        throw new Error('Supabase no devolvió el código completo del token. No se mostró ni se confirmó su emisión.');
      }
      setRecipientEmail(''); setReason('');
      setLicenseMode('trial'); setGrantTierCode('');
      setManualDeliveryConfirmed(false);
      await load();
      setIssuedToken(generated);
      setNotice(licenseMode === 'trial' ? 'Licencia de prueba creada. No genera cobro ni se contabiliza como venta.' : 'Licencia comercial de cortesía creada. No genera cobro ni se contabiliza como venta.');
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'No se pudo crear el token directo.');
    } finally { setBusy(false); }
  }

  async function copyIssuedToken() {
    if (!issuedToken) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('El portapapeles no está disponible en este entorno.');
      await navigator.clipboard.writeText(issuedToken.activation_code);
      setError('');
      setNotice(`Token copiado. Entrégalo manualmente a ${issuedToken.requester_email}.`);
    } catch {
      setError('No se pudo copiar automáticamente. Selecciona el código visible y cópialo manualmente.');
    }
  }

  async function copyDeliveryMessage() {
    if (!issuedToken) return;
    const modeLabel = issuedToken.license_mode === 'trial' ? 'PRUEBA' : issuedToken.license_mode === 'commercial' ? 'COMERCIAL' : 'SEGÚN SOLICITUD';
    const tierLabel = issuedToken.tier_name || 'Según el nivel registrado en la solicitud';
    const amountLine = issuedToken.counts_as_sale === false ? 'Importe de este otorgamiento: $0.00 (no es una venta)\n' : '';
    const message = `SIDE | Activación de licencia ${modeLabel} ${issuedToken.folio}\n\nCuenta destinataria: ${issuedToken.requester_email}\nModalidad: ${modeLabel}\nTamaño empresarial: ${tierLabel}\nToken de activación: ${issuedToken.activation_code}\n${amountLine}\nCanjea este código desde el Centro de licencias de SIDE con la cuenta destinataria. El plazo de siete días inicia cuando el emisor confirma la entrega.`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('El portapapeles no está disponible en este entorno.');
      await navigator.clipboard.writeText(message);
      setNotice(`Mensaje copiado. Entrégalo manualmente a ${issuedToken.requester_email}.`);
      setError('');
    } catch {
      setError('No se pudo copiar automáticamente. Copia el mensaje visible y el código manualmente.');
    }
  }

  async function confirmSent() {
    if (!issuedToken) return;
    if (!manualDeliveryConfirmed) { setError('Confirma que ya entregaste el token a la cuenta indicada.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_23_mark_activation_token_sent', { p_token_id: issuedToken.token_id });
      if (rpcError) throw new Error(rpcError.message);
      setIssuedToken(null);
      setManualDeliveryConfirmed(false);
      await load();
      setNotice(`Entrega manual confirmada. El token ya puede canjearse y vence el ${fmtDate(data)}.`);
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'No se pudo registrar el envío.');
    } finally { setBusy(false); }
  }

  if (loading) return <section className="card side-admin-loading"><Activity/><p>Verificando tu rol y preparando el centro de control…</p></section>;
  if (allowed === false) return <section className="card side-admin-denied"><ShieldAlert/><h2>Acceso restringido</h2><p>Esta sección solo está disponible para una cuenta con rol <b>super_admin</b> activo en Supabase.</p></section>;

  return <section className="side-admin-dashboard">
    <div className="side-admin-hero">
      <div><div className="side-admin-eyebrow">CONTROL DE PLATAFORMA</div><h1>Centro de control Super Admin</h1><p>Administración global, licencias, solicitudes y emisión de tokens de activación.</p><span className="side-admin-account"><ShieldCheck size={15}/> {sessionEmail || 'Cuenta autenticada'} · rol confirmado por Supabase</span></div>
      <div className="side-admin-hero-actions"><a className="button-link secondary" href="#side26-admin"><ShieldCheck size={15}/> Administración avanzada</a><a className="button-link secondary" href="#side-admin-departments"><Building2 size={15}/> Departamentos</a><button type="button" className="secondary" onClick={onOpenLicenses}><CreditCard size={15}/> Solicitudes y licencias</button><button type="button" className="secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={15}/> Actualizar</button></div>
    </div>

    {error && <p className="notice error-notice" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}

    {summary && <div className="side-admin-kpis">
      <article className="side-admin-kpi"><Building2/><span>Organizaciones</span><b>{summary.organizations_total}</b></article>
      <article className="side-admin-kpi"><Users/><span>Cuentas activas</span><b>{summary.users_total}</b></article>
      <article className="side-admin-kpi"><ClipboardList/><span>Solicitudes por revisar</span><b>{summary.requests_waiting_review}</b></article>
      <article className="side-admin-kpi"><BadgeCheck/><span>Licencias comerciales activas · Programadas: {licenseModeSummary?.commercial_scheduled ?? 0}</span><b>{licenseModeSummary?.commercial_active ?? 0}</b></article>
      <article className="side-admin-kpi"><KeyRound/><span>Pruebas activas · Programadas: {licenseModeSummary?.trial_scheduled ?? 0}</span><b>{licenseModeSummary?.trial_active ?? 0}</b></article>
      <article className="side-admin-kpi"><KeyRound/><span>Tokens pendientes de envío</span><b>{summary.tokens_created}</b></article>
      <article className="side-admin-kpi"><CalendarClock/><span>Licencias por vencer en 7 días</span><b>{summary.subscriptions_expiring_7d}</b></article>
    </div>}


    <section className="card side-admin-panel side-admin-department-overview" id="side-admin-departments">
      <div className="section-title"><Building2/><h2>Departamentos de todas las empresas</h2></div>
      <p className="muted">Control global de los 12 departamentos por organización. Esta vista muestra únicamente indicadores agregados; no expone expedientes ni datos personales de los colaboradores.</p>
      {departmentOverviewError && <p className="notice error-notice" role="alert">{departmentOverviewError}</p>}
      {departmentOverview && <>
        <div className="side-admin-department-kpis">
          <article><span>Departamentos registrados</span><b>{departmentOverview.departments_total}</b></article>
          <article><span>Departamentos activos</span><b>{departmentOverview.departments_active}</b></article>
          <article><span>Miembros activos</span><b>{departmentOverview.members_active}</b></article>
          <article><span>Invitaciones pendientes</span><b>{departmentOverview.invites_pending}</b></article>
          <article><span>Solicitudes pendientes</span><b>{departmentOverview.requests_pending}</b></article>
        </div>
        <div className="side-admin-org-list">
          {(departmentOverview.organizations || []).map(org => <details className="side-admin-org-card" key={org.organization_id}>
            <summary>
              <span><b>{org.organization_name}</b><small>{org.organization_status === 'active' ? 'Empresa activa' : `Estado: ${org.organization_status}`}</small></span>
              <span className="side-admin-org-meta">{org.departments_active}/{org.departments_total} departamentos activos · {org.members_active} miembros</span>
            </summary>
            <div className="side-admin-department-grid">
              {(org.departments || []).map(dept => <article className="side-admin-department-card" key={dept.department_id}>
                <div><b>{dept.department_name}</b><small>{dept.is_active ? 'Activo' : 'Desactivado'}</small></div>
                <span>{dept.members_active} miembros · {dept.invites_pending} invitaciones · {dept.requests_pending} solicitudes</span>
              </article>)}
              {!org.departments?.length && <p className="muted">Esta empresa todavía no tiene departamentos inicializados.</p>}
            </div>
          </details>)}
          {!departmentOverview.organizations?.length && <p className="muted">No hay organizaciones registradas.</p>}
        </div>
        <p className="side-admin-footnote">Resumen actualizado: {fmtDate(departmentOverview.generated_at)}. La gestión de miembros y expedientes permanece dentro de cada organización y bajo sus permisos departamentales.</p>
      </>}
    </section>

    <div className="side-admin-columns">
      <section className="card side-admin-panel">
        <div className="section-title"><KeyRound/><h2>Generar token directamente</h2></div>
        <p className="muted">Emite una licencia sin cobro desde Super Admin. Las pruebas quedan separadas de las licencias comerciales y no se contabilizan como ventas. La cuenta destino debe existir, estar confirmada y ser propietaria o administradora activa de la organización.</p>
        <form className="side-admin-form" onSubmit={createDirectToken}>
          <label>Organización<select required value={organizationId} onChange={event => setOrganizationId(event.target.value)}><option value="">Selecciona una organización</option>{organizations.map(org => <option key={org.organization_id} value={org.organization_id}>{org.organization_name}</option>)}</select></label>
          <label>Duración<select required value={planCode} onChange={event => setPlanCode(event.target.value)}><option value="">Selecciona duración</option>{plans.map(plan => <option key={plan.plan_code} value={plan.plan_code}>{plan.plan_name} · {plan.duration_months} {plan.duration_months === 1 ? 'mes' : 'meses'}</option>)}</select></label>
          <label>Modalidad<select required value={licenseMode} onChange={event => setLicenseMode(event.target.value as 'trial'|'commercial')}><option value="trial">Prueba · sin cobro y excluida de ventas</option><option value="commercial">Comercial · emisión de cortesía sin cobro</option></select></label>
          <label>Tamaño empresarial<select value={grantTierCode} onChange={event => setGrantTierCode(event.target.value)}><option value="">{licenseMode === 'trial' ? 'Prueba general (sin nivel)' : 'Selecciona un tamaño obligatorio'}</option><option value="small">Pequeña</option><option value="medium">Mediana</option><option value="large">Grande</option><option value="multinational">Multinacional</option></select></label>
          <p className="side-admin-form-wide muted">{licenseMode === 'trial' ? 'Puedes dejar el tamaño vacío para una prueba general o elegir un nivel para probar sus capacidades. No se registra como venta.' : 'Una licencia comercial de cortesía requiere un tamaño empresarial. Este otorgamiento sigue siendo gratuito: importe histórico $0.00 y no genera una venta ni un cobro.'}</p>
          <label className="side-admin-form-wide">Correo de la cuenta SIDE destinataria<input type="email" required value={recipientEmail} onChange={event => setRecipientEmail(event.target.value)} placeholder="cuenta@empresa.com" autoComplete="off"/></label>
          <label className="side-admin-form-wide">Motivo de la emisión<textarea required minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder={licenseMode === 'trial' ? 'Ej. Prueba interna de capacidades SIDE…' : 'Ej. Licencia comercial de cortesía…'}/></label>
          <div className="side-admin-form-wide"><button type="submit" disabled={busy || !organizations.length || !plans.length || (licenseMode === 'commercial' && !grantTierCode)}><KeyRound size={15}/> {busy ? 'Generando…' : licenseMode === 'trial' ? 'Generar licencia de prueba' : 'Generar licencia comercial de cortesía'}</button></div>
        </form>
        {!organizations.length && <p className="muted">No hay organizaciones disponibles para emitir tokens.</p>}
        {!plans.length && <p className="muted">No hay planes activos. Publica al menos un plan desde Configuración de licencias.</p>}
      </section>

      <section className="card side-admin-panel">
        <div className="section-title"><ClipboardList/><h2>Solicitudes listas para token</h2></div>
        <p className="muted">Las solicitudes pagadas y aprobadas, así como las sustituciones autorizadas, pueden emitir su token desde aquí.</p>
        <div className="side-admin-list">{readyRequests.slice(0, 12).map(row => <article className="side-admin-request" key={row.request_id}>
          <div><b>{row.folio}</b><span>{row.organization_name} · {row.requester_email}</span><small>{row.plan_name} · {statusText[row.status] || row.status}</small></div>
          <button type="button" className="small" disabled={busy} onClick={() => void issueForRequest(row)}><KeyRound size={14}/> Generar</button>
        </article>)}{!readyRequests.length && <p className="muted">No hay solicitudes aprobadas ni sustituciones pendientes de token.</p>}</div>
      </section>
    </div>

    {issuedToken && <section className="card side-admin-token-result">
      <div className="section-title"><CheckCircle2/><h2>Token generado · pendiente de entrega · {issuedToken.folio}</h2></div>
      <p><b>Cuenta autorizada:</b> {issuedToken.requester_email} · <b>Organización:</b> {issuedToken.organization_name || 'Según la solicitud'} · <b>Plan:</b> {issuedToken.plan_name || 'Según la solicitud'}</p>
      <p><b>Modalidad:</b> {issuedToken.license_mode === 'trial' ? 'PRUEBA · excluida de ventas' : issuedToken.license_mode === 'commercial' ? (issuedToken.counts_as_sale === false ? 'COMERCIAL DE CORTESÍA · $0.00' : 'COMERCIAL') : 'Según la solicitud'} · <b>Tamaño:</b> {issuedToken.tier_name || 'Según el nivel registrado en la solicitud'}</p>
      <code>{issuedToken.activation_code}</code>
      <p className="side-admin-delivery-help"><b>Entrega manual:</b> copia este código y compártelo por un canal externo y seguro, únicamente con la cuenta SIDE indicada. El token no se puede canjear hasta confirmar la entrega; el plazo de siete días comienza después de esa confirmación.</p>
      <div className="side-admin-token-actions">
        <button type="button" className="secondary" onClick={() => void copyIssuedToken()}><Copy size={14}/> Copiar código</button>
        <button type="button" className="secondary" onClick={() => void copyDeliveryMessage()}><Copy size={14}/> Copiar mensaje de entrega</button>
      </div>
      <label className="checkbox-inline"><input type="checkbox" checked={manualDeliveryConfirmed} onChange={event => setManualDeliveryConfirmed(event.target.checked)}/> Confirmo que ya entregué el token a {issuedToken.requester_email}.</label>
      <div className="side-admin-token-actions">
        <button type="button" disabled={busy || !manualDeliveryConfirmed} onClick={() => void confirmSent()}><CheckCircle2 size={14}/> Confirmar entrega manual e iniciar vigencia</button>
      </div>
      <p className="muted">No se envía ningún correo desde SIDE. El contador de siete días comienza únicamente al confirmar que ya entregaste el código. El token solo puede canjearlo la cuenta autorizada.</p>
    </section>}

    <section className="card side-admin-panel" id="side-admin-token-history">
      <div className="section-title"><KeyRound/><h2>Historial reciente de tokens</h2></div>
      <div className="side-admin-table-wrap"><table className="side-admin-table"><thead><tr><th>Folio</th><th>Organización</th><th>Destinatario</th><th>Plan</th><th>Token</th><th>Estado</th><th>Creado</th><th>Vence</th></tr></thead><tbody>{tokens.map(row => <tr key={row.token_id}><td>{row.folio}</td><td>{row.organization_name}</td><td>{row.requester_email}</td><td>{row.plan_name}</td><td>••••••{row.token_hint}</td><td>{statusText[row.status] || row.status}</td><td>{fmtDate(row.created_at)}</td><td>{fmtDate(row.expires_at)}</td></tr>)}{!tokens.length && <tr><td colSpan={8}>Todavía no hay tokens emitidos.</td></tr>}</tbody></table></div>
    </section>

    <section className="card side-admin-panel">
      <div className="section-title"><Activity/><h2>Actividad reciente de plataforma</h2></div>
      <div className="side-admin-list">{(summary?.recent_events || []).map(event => <article className="side-admin-event" key={event.event_id}><div><b>{event.event_type}</b><span>{event.folio || 'Evento global'} · {event.actor_email || 'Sistema'}</span></div><small>{fmtDate(event.created_at)}</small></article>)}{!summary?.recent_events?.length && <p className="muted">No hay eventos registrados.</p>}</div>
    </section>
    <SuperAdminControlCenter26 />
    <p className="side-admin-footnote">Última actualización: {fmtDate(summary?.generated_at)}. Las pruebas se contabilizan por separado de las licencias comerciales. Los otorgamientos de cortesía registran $0.00 y no cuentan como ventas. El historial no expone hashes ni códigos completos de tokens ya entregados.</p>
  </section>;
}
