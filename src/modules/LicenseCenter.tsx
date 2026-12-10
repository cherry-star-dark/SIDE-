import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Building2, CalendarClock, CheckCircle2, Clock3, Copy, CreditCard, FileCheck2, FileImage, KeyRound, Landmark, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './license-center.css';

type Props = { companyId: number | null; companyName?: string };
type Plan = { plan_code: string; plan_name: string; duration_months: number; price_amount: number; currency: string; is_active: boolean };
type Tier = { tier_code: string; tier_name: string; description: string; features: string[]; limits: { collaborators?: number; departments?: number | null; projects?: number | null; branches?: number | null; storage_gb?: number | null }; display_order: number; is_active: boolean };
type TierPrice = { tier_code: string; plan_code: string; price_amount: number; currency: string; is_active: boolean };
type RequestRow = { id: string; folio: string; organization_id: string; plan_code: string; plan_name_snapshot: string; amount_snapshot: number; currency_snapshot: string; status: string; receipt_object_path: string | null; receipt_submitted_at: string | null; created_at: string; replacement_count: number; review_note?: string | null; license_mode?: 'trial'|'commercial'; tier_code?: string|null };
type QueueRow = { request_id: string; folio: string; organization_id: string; organization_name: string; requester_email: string; plan_code: string; plan_name: string; amount: number; currency: string; status: string; receipt_object_path: string | null; receipt_submitted_at: string | null; assigned_to: string | null; assigned_role: string | null; super_admin_deadline: string | null; escalated_at: string | null; replacement_count: number; review_note: string | null };
type Bank = { bank_name: string; account_holder: string; clabe: string; account_number: string; instructions: string };
type IssuedToken = { token_id: string; activation_code: string; requester_email: string; folio: string; replacement_number: number };
type ReviewDraft = { row: QueueRow; decision: 'approve' | 'reject' };

const emptyBank: Bank = { bank_name: '', account_holder: '', clabe: '', account_number: '', instructions: 'Realiza la transferencia desde tu banca y adjunta el comprobante en SIDE.' };
const money = (value: number, currency: string) => new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value || 0));
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString('es-MX') : '—';
const licenseModeLabel = (mode?: string) => mode === 'trial' ? 'Licencia de prueba' : 'Licencia comercial';
const statusLabel: Record<string, string> = {
  awaiting_payment: 'Esperando comprobante', awaiting_super_admin: 'En revisión del Super Admin', awaiting_admin: 'Transferida al administrador', approved: 'Pago aprobado', rejected: 'Pago rechazado',
  token_pending_send: 'Token generado, pendiente de envío', token_issued: 'Token enviado', replacement_pending: 'Sustitución en Super Admin', replacement_pending_admin: 'Sustitución transferida al administrador', activated: 'Licencia activada', cancelled: 'Cancelada'
};

export default function LicenseCenter({ companyId, companyName = 'Empresa' }: Props) {
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierPrices, setTierPrices] = useState<TierPrice[]>([]);
  const [bank, setBank] = useState<Bank>(emptyBank);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [admins, setAdmins] = useState<any[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [enforcement, setEnforcement] = useState(false);
  const [planChoice, setPlanChoice] = useState('monthly');
  const [tierChoice, setTierChoice] = useState('small');
  const [pendingRequest, setPendingRequest] = useState<any>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [activationCode, setActivationCode] = useState('');
  const [issuedToken, setIssuedToken] = useState<IssuedToken | null>(null);
  const [manualDeliveryConfirmed, setManualDeliveryConfirmed] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<ReviewDraft | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [bankDraft, setBankDraft] = useState<Bank>(emptyBank);
  const [planDrafts, setPlanDrafts] = useState<Record<string, { price: string; currency: string; active: boolean }>>({});
  const [tierPriceDrafts, setTierPriceDrafts] = useState<Record<string, { price: string; currency: string; active: boolean }>>({});
  const [adminEmail, setAdminEmail] = useState('');
  const [adminReview, setAdminReview] = useState(true);
  const [adminIssue, setAdminIssue] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const isSuper = role === 'super_admin';
  const isAdmin = role === 'admin' || isSuper;
  const selectedPlan = useMemo(() => plans.find(plan => plan.plan_code === planChoice && plan.is_active), [plans, planChoice]);
  const selectedTier = useMemo(() => tiers.find(tier => tier.tier_code === tierChoice && tier.is_active), [tiers, tierChoice]);
  const selectedTierPrice = useMemo(() => tierPrices.find(price => price.tier_code === tierChoice && price.plan_code === planChoice && price.is_active && Number(price.price_amount) > 0), [tierPrices, tierChoice, planChoice]);
  const tierPriceKey = (tierCode: string, planCode: string) => `${tierCode}::${planCode}`;

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [roleResult, planResult, bankResult, tierResult, tierPriceResult] = await Promise.all([
        supabase.rpc('side_23_current_platform_role'),
        supabase.from('side_license_plans').select('plan_code,plan_name,duration_months,price_amount,currency,is_active').order('duration_months'),
        supabase.from('side_payment_settings').select('bank_name,account_holder,clabe,account_number,instructions').eq('id', 1).maybeSingle(),
        supabase.from('side_license_tiers').select('tier_code,tier_name,description,features,limits,display_order,is_active').order('display_order'),
        supabase.from('side_license_tier_prices').select('tier_code,plan_code,price_amount,currency,is_active'),
      ]);
      const { data: roleData, error: roleError } = roleResult;
      const { data: planData, error: planError } = planResult;
      const { data: bankData, error: bankError } = bankResult;
      if (roleError) throw new Error(`No se pudo consultar el rol de plataforma: ${roleError.message}`);
      if (planError) throw new Error(`No se pudieron consultar los periodos: ${planError.message}.`);
      if (bankError) throw new Error(`No se pudieron consultar los datos bancarios: ${bankError.message}`);
      if (tierResult.error) throw new Error(`No se pudo consultar el catálogo de tamaños empresariales: ${tierResult.error.message}. Ejecuta la migración SIDE 3.1.0.`);
      if (tierPriceResult.error) throw new Error(`No se pudo consultar la matriz de precios: ${tierPriceResult.error.message}. Ejecuta la migración SIDE 3.1.0.`);
      const activeRole = (roleData as string | null) || null;
      setRole(activeRole);
      setPlans((planData || []) as Plan[]);
      setTiers((tierResult.data || []) as Tier[]);
      setTierPrices((tierPriceResult.data || []) as TierPrice[]);
      setTierPriceDrafts(Object.fromEntries((tierPriceResult.data || []).map((price: TierPrice) => [tierPriceKey(price.tier_code, price.plan_code), { price: String(price.price_amount), currency: price.currency, active: price.is_active }])));
      if (bankData) { setBank(bankData as Bank); setBankDraft(bankData as Bank); }
      const { data: settingsData, error: settingsError } = await supabase.from('side_license_settings').select('enforcement_enabled').eq('id', 1).maybeSingle();
      if (!settingsError && settingsData) setEnforcement(Boolean(settingsData.enforcement_enabled));

      if (companyId !== null) {
        const orgId = await getSupabaseOrganizationId(companyId);
        setOrganizationId(orgId);
        const [requestResult, subscriptionResult] = await Promise.all([
          supabase.from('side_license_requests').select('id,folio,organization_id,plan_code,plan_name_snapshot,amount_snapshot,currency_snapshot,status,receipt_object_path,receipt_submitted_at,created_at,replacement_count,review_note,license_mode,tier_code').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(30),
          supabase.from('side_organization_subscriptions').select('id,plan_code,tier_code,license_mode,status,period_start,period_end').eq('organization_id', orgId).order('period_start', { ascending: false }).limit(10),
        ]);
        if (requestResult.error) throw new Error(`No se pudieron consultar las solicitudes: ${requestResult.error.message}`);
        if (subscriptionResult.error) throw new Error(`No se pudo consultar la licencia: ${subscriptionResult.error.message}`);
        setRequests((requestResult.data || []) as RequestRow[]);
        setSubscriptions(subscriptionResult.data || []);
      } else {
        setOrganizationId(null); setRequests([]); setSubscriptions([]);
      }

      if (activeRole) {
        const { data: queueData, error: queueError } = await supabase.rpc('side_23_list_license_requests');
        if (queueError) throw new Error(`No se pudo cargar la bandeja administrativa: ${queueError.message}`);
        setQueue((queueData || []) as QueueRow[]);
      } else setQueue([]);
      if (activeRole === 'super_admin') {
        const { data: adminData, error: adminError } = await supabase.rpc('side_23_list_platform_admins');
        if (adminError) throw new Error(`No se pudieron consultar los administradores: ${adminError.message}`);
        setAdmins(adminData || []);
      } else setAdmins([]);
      setPlanDrafts(Object.fromEntries((planData || []).map((plan: Plan) => [plan.plan_code, { price: String(plan.price_amount), currency: plan.currency, active: plan.is_active }])));
      if (tierResult.data?.length) {
        const activeTiers = tierResult.data as Tier[];
        setTierChoice(current => activeTiers.some(tier => tier.tier_code === current && tier.is_active)
          ? current
          : activeTiers.find(tier => tier.is_active)?.tier_code || 'small');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el centro de licencias.');
    } finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (selectedPlan) return;
    const firstActivePlan = plans.find(plan => plan.is_active && Number(plan.price_amount) > 0);
    if (firstActivePlan && firstActivePlan.plan_code !== planChoice) {
      setPlanChoice(firstActivePlan.plan_code);
    }
  }, [plans, planChoice, selectedPlan]);

  async function createRequest() {
    if (!organizationId || !selectedPlan || !selectedTier || !selectedTierPrice) { setError('Selecciona un tamaño empresarial y un periodo con precio publicado.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_31_create_license_request', { p_organization_id: organizationId, p_plan_code: selectedPlan.plan_code, p_tier_code: tierChoice });
      if (rpcError) throw new Error(rpcError.message);
      setPendingRequest(data); setReceipt(null); setPaymentReference('');
      await load(); setNotice(`Solicitud creada. Conserva el folio ${data.folio} para identificar tu transferencia.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear la solicitud.'); }
    finally { setBusy(false); }
  }

  async function uploadReceipt() {
    if (!pendingRequest || !receipt) { setError('Selecciona el comprobante de pago.'); return; }
    if (receipt.size > 10 * 1024 * 1024) { setError('El comprobante no puede superar 10 MB.'); return; }
    const allowed = ['application/pdf','image/jpeg','image/png','image/webp'];
    if (!allowed.includes(receipt.type)) { setError('Adjunta un PDF, JPG, PNG o WEBP.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error('No se pudo verificar tu sesión.');
      const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
      const path = `${userData.user.id}/${pendingRequest.request_id}/${Date.now()}-${safeName}`;
      const { error: storageError } = await supabase.storage.from('side-license-receipts').upload(path, receipt, { upsert: false, contentType: receipt.type });
      if (storageError) throw new Error(`No se pudo guardar el comprobante: ${storageError.message}`);
      const { error: submitError } = await supabase.rpc('side_23_submit_payment_receipt', { p_request_id: pendingRequest.request_id, p_object_path: path, p_payment_reference: paymentReference.trim() || null });
      if (submitError) throw new Error(submitError.message);
      setPendingRequest(null); setReceipt(null); await load(); setNotice('Comprobante enviado. Tu solicitud llegó primero al Super Admin y tiene un plazo inicial de 24 horas de revisión.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo enviar el comprobante.'); }
    finally { setBusy(false); }
  }

  async function redeemToken() {
    if (!activationCode.trim()) { setError('Escribe el token que recibiste del administrador.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: redeemError } = await supabase.rpc('side_23_redeem_activation_token', { p_activation_code: activationCode.trim() });
      if (redeemError) throw new Error(redeemError.message);
      const result = data as { status?: string; message?: string; period_start?: string; period_end?: string } | null;
      if (result?.status === 'expired') throw new Error(result.message || 'El token caducó. Solicita una sustitución al Super Admin.');
      setActivationCode('');
      await load();
      setNotice(result?.status === 'already_redeemed_by_you'
        ? `Esta licencia ya había sido activada por tu cuenta. Vigencia: ${dateTime(result.period_start)} a ${dateTime(result.period_end)}.`
        : `Licencia activada. Vigencia: ${dateTime(result?.period_start)} a ${dateTime(result?.period_end)}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo activar el token.'); }
    finally { setBusy(false); }
  }

  async function requestReplacement(requestId: string) {
    setBusy(true); setError(''); setNotice('');
    try { const { error: result } = await supabase.rpc('side_23_request_token_replacement', { p_request_id: requestId }); if (result) throw new Error(result.message); await load(); setNotice('Solicitud de sustitución enviada al Super Admin. Si no se atiende en 24 horas, se transferirá al administrador autorizado.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo solicitar la sustitución.'); }
    finally { setBusy(false); }
  }

  function beginReview(row: QueueRow, decision: 'approve'|'reject') {
    setError(''); setNotice(''); setReviewNote(''); setReviewDraft({ row, decision });
  }

  async function reviewRequest() {
    if (!reviewDraft) return;
    const { row, decision } = reviewDraft;
    const note = reviewNote.trim();
    if (decision === 'reject' && note.length < 5) { setError('Para rechazar, escribe un motivo de al menos cinco caracteres.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: result } = await supabase.rpc('side_23_review_license_request', {
        p_request_id: row.request_id, p_decision: decision, p_note: note || null,
      });
      if (result) throw new Error(result.message);
      setReviewDraft(null); setReviewNote('');
      await load();
      setNotice(decision === 'approve' ? `Pago aprobado para ${row.folio}. Ya puedes generar su token.` : `Solicitud ${row.folio} rechazada. El motivo quedó registrado.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo revisar la solicitud.'); }
    finally { setBusy(false); }
  }

  async function openReceipt(row: QueueRow) {
    if (!row.receipt_object_path) return;
    const { data, error: signError } = await supabase.storage.from('side-license-receipts').createSignedUrl(row.receipt_object_path, 300);
    if (signError || !data?.signedUrl) { setError(signError?.message || 'No se pudo abrir el comprobante.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function issueToken(row: QueueRow) {
    setBusy(true); setError(''); setNotice('');
    try { const { data, error: issueError } = await supabase.rpc('side_23_issue_activation_token', { p_request_id: row.request_id }); if (issueError) throw new Error(issueError.message); const generated = data as IssuedToken; if (!generated?.token_id || !generated.activation_code || !generated.requester_email) throw new Error('Supabase no devolvió el código completo del token. Actualiza la bandeja y revisa el estado de la solicitud.'); setIssuedToken(generated); setManualDeliveryConfirmed(false); await load(); setNotice('Token generado. Cópialo y entrégalo manualmente a la cuenta destinataria; confirma después de entregarlo.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo generar el token.'); }
    finally { setBusy(false); }
  }

  async function copyActivationToken() {
    if (!issuedToken) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('El portapapeles no está disponible en este entorno.');
      await navigator.clipboard.writeText(issuedToken.activation_code);
      setNotice(`Token copiado. Entrégalo manualmente a ${issuedToken.requester_email}.`);
      setError('');
    } catch {
      setError('No se pudo copiar automáticamente. Selecciona el código visible y cópialo manualmente.');
    }
  }

  async function copyDeliveryMessage() {
    if (!issuedToken) return;
    const message = `SIDE | Activación de licencia ${issuedToken.folio}\n\nCuenta destinataria: ${issuedToken.requester_email}\nToken de activación: ${issuedToken.activation_code}\n\nCanjea este código desde el Centro de licencias de SIDE con la cuenta destinataria. El plazo de siete días inicia cuando el emisor confirma la entrega.`;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('El portapapeles no está disponible en este entorno.');
      await navigator.clipboard.writeText(message);
      setNotice('Mensaje de entrega copiado. Compártelo únicamente con la cuenta destinataria.');
      setError('');
    } catch {
      setError('No se pudo copiar el mensaje. Puedes copiar el token visible y redactar el aviso manualmente.');
    }
  }

  async function markTokenSent() {
    if (!issuedToken) return;
    if (!manualDeliveryConfirmed) { setError('Confirma que ya entregaste el token antes de iniciar su vigencia.'); return; }
    setBusy(true); setError('');
    try { const { data, error: sendError } = await supabase.rpc('side_23_mark_activation_token_sent', { p_token_id: issuedToken.token_id }); if (sendError) throw new Error(sendError.message); setIssuedToken(null); setManualDeliveryConfirmed(false); await load(); setNotice(`Entrega manual confirmada. El token vence el ${dateTime(data)}.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo registrar el envío.'); }
    finally { setBusy(false); }
  }

  async function saveBank() {
    setBusy(true); setError(''); setNotice('');
    try { const { error: saveError } = await supabase.rpc('side_23_update_payment_settings', { p_bank_name: bankDraft.bank_name, p_account_holder: bankDraft.account_holder, p_clabe: bankDraft.clabe, p_account_number: bankDraft.account_number, p_instructions: bankDraft.instructions }); if (saveError) throw new Error(saveError.message); await load(); setNotice('Datos bancarios guardados. SIDE solo muestra la información; la transferencia se realiza en la banca externa.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron guardar los datos bancarios.'); }
    finally { setBusy(false); }
  }

  async function saveTierPrice(tierCode: string, planCode: string) {
    const key = tierPriceKey(tierCode, planCode);
    const draft = tierPriceDrafts[key];
    if (!draft) return;
    const price = Number(draft.price);
    if (!Number.isFinite(price) || price <= 0) { setError('El precio debe ser mayor que cero.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: saveError } = await supabase.rpc('side_31_update_tier_price', {
        p_tier_code: tierCode, p_plan_code: planCode, p_price: price,
        p_currency: draft.currency.toUpperCase(), p_is_active: draft.active,
      });
      if (saveError) throw new Error(saveError.message);
      await load();
      setNotice(`Precio de ${tiers.find(t => t.tier_code === tierCode)?.tier_name || tierCode} actualizado.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el precio del nivel empresarial.'); }
    finally { setBusy(false); }
  }

  async function savePlan(code: string) {
    const draft = planDrafts[code]; if (!draft) return;
    setBusy(true); setError(''); setNotice('');
    try { const { error: saveError } = await supabase.rpc('side_23_update_license_plan', { p_plan_code: code, p_price: Number(draft.price), p_currency: draft.currency.toUpperCase(), p_is_active: draft.active }); if (saveError) throw new Error(saveError.message); await load(); setNotice(`Plan ${code} actualizado.`); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el plan.'); }
    finally { setBusy(false); }
  }

  async function toggleEnforcement(value: boolean) {
    setBusy(true); setError(''); setNotice('');
    try { const { error: toggleError } = await supabase.rpc('side_23_set_license_enforcement', { p_enabled: value }); if (toggleError) throw new Error(toggleError.message); setEnforcement(value); setNotice(value ? 'Control de licencias activado. Las empresas sin periodo vigente quedarán en modo de acceso limitado.' : 'Control de licencias desactivado.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cambiar el control de licencias.'); }
    finally { setBusy(false); }
  }

  async function saveAdmin() {
    setBusy(true); setError(''); setNotice('');
    try { const { error: adminError } = await supabase.rpc('side_23_upsert_platform_admin', { p_email: adminEmail.trim(), p_review_payments: adminReview, p_issue_tokens: adminIssue, p_is_active: true }); if (adminError) throw new Error(adminError.message); setAdminEmail(''); await load(); setNotice('Administrador delegado guardado. Su acceso de plataforma es perpetuo, pero solo tendrá los permisos asignados.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el administrador.'); }
    finally { setBusy(false); }
  }

  async function deactivateAdmin(email: string) {
    const ok = window.confirm(`¿Desactivar el acceso de plataforma de ${email}?`); if (!ok) return;
    setBusy(true); setError('');
    try { const { error: adminError } = await supabase.rpc('side_23_upsert_platform_admin', { p_email: email, p_review_payments: false, p_issue_tokens: false, p_is_active: false }); if (adminError) throw new Error(adminError.message); await load(); setNotice('Administrador desactivado.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo desactivar el administrador.'); }
    finally { setBusy(false); }
  }

  if (loading) return <section className="card license-card"><p className="muted">Cargando licencias y solicitudes…</p></section>;

  return <section className="license-workspace">
    <div className="license-intro card"><div className="section-title"><CreditCard/><h2>Licencias y activación SIDE</h2></div><p>Solicita una licencia, realiza la transferencia desde tu banca externa y adjunta el comprobante. SIDE no procesa pagos ni se conecta a bancos.</p><div className="license-policy"><span><ShieldCheck size={16}/> Transferencia externa</span><span><Clock3 size={16}/> 7 días para activar el token</span><span><RefreshCw size={16}/> Hasta 3 sustituciones por compra</span></div></div>

    {error && <p className="notice error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}

    {!isAdmin && <div className="card"><div className="section-title"><Landmark/><h2>Solicitar licencia para {companyName}</h2></div>{!organizationId ? <p className="muted">Selecciona una empresa para solicitar una licencia.</p> : <>
      <p className="muted">Compara los cuatro tamaños de empresa. Todos incluyen las herramientas base de SIDE; el nivel determina principalmente la capacidad de colaboración y el alcance operativo publicado para tu organización. Selecciona un plan para consultar su descripción, beneficios y precio antes de solicitarlo.</p>
      <div className="license-common-benefits">
        <div className="license-common-benefits-heading"><h3>Incluido en todos los planes</h3><p>Las funciones disponibles se muestran según los permisos y departamentos asignados a cada usuario.</p></div>
        <div className="license-common-benefits-grid">
          <article><b>Administración centralizada</b><span>Empresa, departamentos, cuenta y panel de trabajo.</span></article>
          <article><b>Trabajo colaborativo</b><span>Calendario, tareas, notificaciones y espacios de colaboración.</span></article>
          <article><b>Control operativo</b><span>Documentos, seguimiento de actividades y flujos de aprobación.</span></article>
          <article><b>Gestión y análisis</b><span>Herramientas de planeación, indicadores, presupuestos y finanzas según permisos.</span></article>
          <article><b>Centro de licencias</b><span>Solicitudes, consulta de vigencia, comprobantes y activación de tokens.</span></article>
        </div>
      </div>
      <div className="license-tier-grid">{tiers.filter(tier => tier.is_active).map(tier => {
        const monthly = tierPrices.find(price => price.tier_code === tier.tier_code && price.plan_code === 'monthly' && price.is_active);
        return <button type="button" key={tier.tier_code} className={`license-tier-card ${tierChoice === tier.tier_code ? 'selected' : ''}`} onClick={() => setTierChoice(tier.tier_code)} aria-pressed={tierChoice === tier.tier_code}>
          <b>SIDE {tier.tier_name}</b><strong>{monthly ? `${money(monthly.price_amount, monthly.currency)} / mes` : 'Precio por configurar'}</strong><small>{tier.description}</small><span className="license-tier-card-capacity">Hasta {tier.limits.collaborators ?? 'capacidad acordada'} colaboradores</span><span className="license-tier-card-link">Ver descripción y beneficios</span>
        </button>;
      })}</div>
      <label className="license-duration-label">Duración de la licencia<select value={planChoice} onChange={event => setPlanChoice(event.target.value)}>{plans.filter(plan => plan.is_active).map(plan => <option key={plan.plan_code} value={plan.plan_code}>{plan.plan_name} · {plan.duration_months} {plan.duration_months === 1 ? 'mes' : 'meses'}</option>)}</select></label>
      {selectedTier && <div className="license-tier-details"><div><span className="license-tier-eyebrow">DESCRIPCIÓN DEL PLAN</span><h3>SIDE {selectedTier.tier_name}</h3><p className="license-tier-description">{selectedTier.description}</p><h3>Beneficios y capacidades del nivel</h3><ul>{selectedTier.features.map((feature, index) => <li key={`${selectedTier.tier_code}-${index}`}>{feature}</li>)}</ul></div><div><h3>Capacidades publicadas</h3><div className="license-tier-limits"><span><b>{selectedTier.limits.collaborators ?? 'Personalizado'}</b> colaboradores</span><span><b>{selectedTier.limits.departments ?? 'Personalizado'}</b> departamentos</span><span><b>{selectedTier.limits.projects ?? 'Personalizado'}</b> proyectos activos</span><span><b>{selectedTier.limits.branches ?? 'Personalizado'}</b> sucursales</span><span><b>{selectedTier.limits.storage_gb ?? 'Personalizado'} GB</b> de almacenamiento propuesto</span></div><p className="license-tier-fit"><b>Este nivel se recomienda para:</b> {selectedTier.tier_code === 'small' ? 'negocios pequeños que desean organizar su operación diaria.' : selectedTier.tier_code === 'medium' ? 'empresas en crecimiento que coordinan diferentes áreas.' : selectedTier.tier_code === 'large' ? 'organizaciones con equipos numerosos y procesos administrativos complejos.' : 'grupos empresariales con operaciones amplias y necesidades de configuración contractual.'}</p></div></div>}
      <div className="license-selected-price"><span>Total de la licencia seleccionada</span><strong>{selectedTierPrice ? money(selectedTierPrice.price_amount, selectedTierPrice.currency) : 'Precio no disponible'}</strong><small>{selectedPlan ? selectedPlan.plan_name : 'Periodo no publicado'} · {selectedTier?.tier_name || 'Tamaño sin seleccionar'}</small></div>
      <div className="license-comparison"><h3>Comparación rápida de capacidades</h3><div className="license-comparison-scroll"><table><thead><tr><th>Plan</th><th>Colaboradores</th><th>Departamentos</th><th>Proyectos</th><th>Sucursales</th><th>Almacenamiento</th></tr></thead><tbody>{tiers.filter(tier => tier.is_active).map(tier => <tr key={`compare-${tier.tier_code}`} className={tierChoice === tier.tier_code ? 'selected' : ''}><th scope="row">SIDE {tier.tier_name}</th><td>{tier.limits.collaborators ?? 'Acordado'}</td><td>{tier.limits.departments ?? 'Acordado'}</td><td>{tier.limits.projects ?? 'Acordado'}</td><td>{tier.limits.branches ?? 'Acordado'}</td><td>{tier.limits.storage_gb ? `${tier.limits.storage_gb} GB` : 'Acordado'}</td></tr>)}</tbody></table></div><p>Las cifras de colaboradores, departamentos, proyectos, sucursales y almacenamiento son las capacidades publicadas para cada nivel.</p></div>
      <p className="muted license-limit-note"><b>Transparencia sobre los límites:</b> actualmente SIDE valida en el servidor el número de colaboradores. Los límites de departamentos, proyectos, sucursales y almacenamiento son capacidades comerciales publicadas, pero sus bloqueos automáticos requieren controles adicionales de servidor. Los módulos base no se eliminan por contratar un plan menor; el acceso a cada función depende de los permisos del usuario.</p>
      <button type="button" disabled={busy || !selectedPlan || !selectedTier || !selectedTierPrice || !bank.bank_name.trim() || !bank.account_holder.trim() || !/^[0-9]{18}$/.test(bank.clabe)} onClick={() => void createRequest()}>Generar folio de pago</button>
      {pendingRequest && <div className="license-payment-box"><div className="section-title"><FileCheck2/><h3>Solicitud {pendingRequest.folio}</h3></div><p>Importe: <b>{money(pendingRequest.amount, pendingRequest.currency)}</b> · {pendingRequest.plan_name}</p><div className="bank-details"><b>{pendingRequest.bank.bank_name}</b><span>Titular: {pendingRequest.bank.account_holder}</span><span>CLABE: <code>{pendingRequest.bank.clabe}</code></span>{pendingRequest.bank.account_number && <span>Cuenta: <code>{pendingRequest.bank.account_number}</code></span>}<p>{pendingRequest.bank.instructions}</p></div><label>Referencia o folio bancario (opcional)<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} maxLength={100}/></label><label>Comprobante (PDF, JPG, PNG o WEBP)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => setReceipt(e.target.files?.[0] || null)}/></label><button type="button" disabled={busy || !receipt} onClick={() => void uploadReceipt()}>Enviar comprobante al Super Admin</button></div>}
      <div className="license-redeem"><h3>¿Ya recibiste un token?</h3><label>Código de activación<input value={activationCode} onChange={e => setActivationCode(e.target.value.toUpperCase())} placeholder="Pega aquí el token de 48 caracteres" autoComplete="off"/></label><button type="button" disabled={busy || !activationCode.trim()} onClick={() => void redeemToken()}>Activar licencia</button></div>
      <h3>Licencias de la empresa</h3><div className="records">{subscriptions.map((row:any) => <article className="record" key={row.id}><b>{row.tier_code ? `SIDE ${tiers.find(tier => tier.tier_code === row.tier_code)?.tier_name || row.tier_code}` : 'Licencia anterior'} · {plans.find(plan => plan.plan_code === row.plan_code)?.plan_name || row.plan_code}</b><span className={`license-status ${row.status}`}>{row.status === 'active' ? 'Vigente' : row.status === 'scheduled' ? 'Programada' : row.status === 'expired' ? 'Vencida' : 'Cancelada'}</span><small>{licenseModeLabel(row.license_mode)} · {tiers.find(tier => tier.tier_code === row.tier_code)?.tier_name || (row.license_mode === 'trial' ? 'Prueba general' : 'Nivel histórico no asignado')}</small><small>Inicio: {dateTime(row.period_start)} · Fin: {dateTime(row.period_end)}</small></article>)}{!subscriptions.length && <p className="muted">Todavía no hay una licencia activada para esta empresa.</p>}</div>
      <h3>Mis solicitudes</h3><div className="records">{requests.map(row => <article className="record" key={row.id}><b>{row.folio} · {row.plan_name_snapshot}</b><span>{money(row.amount_snapshot,row.currency_snapshot)} · {statusLabel[row.status] || row.status}</span><small>{licenseModeLabel(row.license_mode)} · {tiers.find(tier => tier.tier_code === row.tier_code)?.tier_name || (row.license_mode === 'trial' ? 'Prueba general' : 'Nivel histórico no asignado')}</small><small>Creada: {dateTime(row.created_at)} · Sustituciones: {row.replacement_count}/3</small>{row.review_note && <p>{row.review_note}</p>}{row.status === 'token_issued' && <button className="secondary small" type="button" disabled={busy} onClick={() => void requestReplacement(row.id)}>Solicitar sustitución si mi token ya caducó</button>}</article>)}{!requests.length && <p className="muted">Todavía no tienes solicitudes de licencia.</p>}</div>
    </>}</div>}

    {isAdmin && <div className="card"><div className="section-title"><ShieldCheck/><h2>{isSuper ? 'Bandeja global del Super Admin' : 'Solicitudes transferidas al administrador'}</h2></div><p className="muted">{isSuper ? 'Todas las solicitudes nuevas llegan primero aquí. Si no se atienden en 24 horas, el sistema las transfiere al administrador delegado.' : 'Solo aparecen solicitudes que el sistema te transfirió después de 24 horas sin respuesta del Super Admin.'}</p><div className="records">{queue.map(row => <article className="record license-queue-row" key={row.request_id}><div className="license-queue-top"><b>{row.folio} · {row.organization_name}</b><span className={`license-status ${row.status}`}>{statusLabel[row.status] || row.status}</span></div><span>{row.requester_email} · {row.plan_name} · {money(row.amount,row.currency)}</span><small>Comprobante: {dateTime(row.receipt_submitted_at)} · SLA: {dateTime(row.super_admin_deadline)} · Asignado: {row.assigned_role || '—'}</small>{row.receipt_object_path && <button className="secondary small" type="button" onClick={() => void openReceipt(row)}><FileImage size={14}/> Ver comprobante (enlace privado temporal)</button>}
      {(row.status === 'awaiting_super_admin' || row.status === 'awaiting_admin') && <div className="license-review-actions">
        <div className="record-actions"><button className="small" type="button" disabled={busy} onClick={() => beginReview(row,'approve')}><CheckCircle2 size={14}/> Aprobar</button><button className="danger small" type="button" disabled={busy} onClick={() => beginReview(row,'reject')}><XCircle size={14}/> Rechazar</button></div>
        {reviewDraft?.row.request_id === row.request_id && <div className="license-review-form">
          <b>{reviewDraft.decision === 'approve' ? 'Confirmar aprobación de pago' : 'Confirmar rechazo de solicitud'}</b>
          <label>{reviewDraft.decision === 'approve' ? 'Nota de aprobación (opcional)' : 'Motivo obligatorio del rechazo'}<textarea value={reviewNote} onChange={event => setReviewNote(event.target.value)} maxLength={2000} placeholder={reviewDraft.decision === 'approve' ? 'Observación para el expediente (opcional)' : 'Explica por qué no se aprueba el comprobante'} /></label>
          <div className="record-actions"><button type="button" disabled={busy || (reviewDraft.decision === 'reject' && reviewNote.trim().length < 5)} onClick={() => void reviewRequest()}>{busy ? 'Guardando…' : reviewDraft.decision === 'approve' ? 'Confirmar aprobación' : 'Confirmar rechazo'}</button><button type="button" className="secondary small" disabled={busy} onClick={() => { setReviewDraft(null); setReviewNote(''); }}>Cancelar</button></div>
        </div>}
      </div>}
      {(row.status === 'approved' || row.status === 'replacement_pending' || row.status === 'replacement_pending_admin' || row.status === 'token_pending_send') && <button type="button" className="small" disabled={busy} onClick={() => void issueToken(row)}><KeyRound size={14}/> Generar token</button>}
    </article>)}{!queue.length && <p className="muted">No hay solicitudes pendientes o asignadas.</p>}</div>
      {issuedToken && <div className="license-token-box"><div className="section-title"><KeyRound/><h3>Token generado para {issuedToken.folio}</h3></div><p><b>Destinatario:</b> {issuedToken.requester_email}</p><code>{issuedToken.activation_code}</code><div className="record-actions"><button className="secondary" type="button" onClick={() => void copyActivationToken()}><Copy size={14}/> Copiar token</button><button className="secondary" type="button" onClick={() => void copyDeliveryMessage()}><Copy size={14}/> Copiar mensaje de entrega</button></div><p className="muted">Entrega el código por un canal externo y seguro únicamente a la cuenta destinataria. El token todavía no puede canjearse y el plazo de siete días no ha comenzado.</p><label className="checkbox-inline"><input type="checkbox" checked={manualDeliveryConfirmed} onChange={event => setManualDeliveryConfirmed(event.target.checked)}/> Confirmo que ya entregué el token manualmente a {issuedToken.requester_email}.</label><button type="button" disabled={busy || !manualDeliveryConfirmed} onClick={() => void markTokenSent()}>Confirmar entrega manual e iniciar vigencia de 7 días</button></div>}
    </div>}

    {isSuper && <div className="card"><div className="section-title"><Landmark/><h2>Configuración de cobros por transferencia externa</h2></div><p className="muted">SIDE no recibe dinero, no consulta movimientos bancarios y no utiliza APIs bancarias. Estos datos solo se muestran al cliente para que transfiera desde su propia banca.</p><div className="form-grid"><label>Banco<input value={bankDraft.bank_name} onChange={e => setBankDraft(v => ({...v,bank_name:e.target.value}))}/></label><label>Titular de la cuenta<input value={bankDraft.account_holder} onChange={e => setBankDraft(v => ({...v,account_holder:e.target.value}))}/></label><label>CLABE (18 dígitos)<input inputMode="numeric" maxLength={18} value={bankDraft.clabe} onChange={e => setBankDraft(v => ({...v,clabe:e.target.value.replace(/\D/g,'')}))}/></label><label>Número de cuenta (opcional)<input value={bankDraft.account_number} onChange={e => setBankDraft(v => ({...v,account_number:e.target.value}))}/></label><label className="wide">Instrucciones<textarea value={bankDraft.instructions} onChange={e => setBankDraft(v => ({...v,instructions:e.target.value}))}/></label><div className="wide"><button disabled={busy} type="button" onClick={() => void saveBank()}>Guardar datos bancarios</button></div></div></div>}

    {isSuper && <div className="card"><div className="section-title"><BadgeCheck/><h2>Precios por tamaño de empresa</h2></div><p className="muted">Configura cada combinación de tamaño empresarial y periodo. Los cambios solo afectan solicitudes nuevas; los folios existentes conservan su importe histórico.</p>{tiers.map(tier => <section className="license-tier-admin" key={tier.tier_code}><div><b>SIDE {tier.tier_name}</b><p className="muted">{tier.description}</p><small>Colaboradores: {tier.limits.collaborators ?? 'Personalizado'} · Departamentos: {tier.limits.departments ?? 'Personalizado'} · Proyectos: {tier.limits.projects ?? 'Personalizado'}</small><details className="license-tier-admin-details"><summary>Ver beneficios del plan ({tier.features.length})</summary><ul>{tier.features.map((feature,index)=><li key={`${tier.tier_code}-admin-${index}`}>{feature}</li>)}</ul></details></div>{plans.map(plan => {const key = tierPriceKey(tier.tier_code, plan.plan_code);const draft = tierPriceDrafts[key] || {price:'',currency:'MXN',active:false};return <div className="license-tier-price-row" key={key}><b>{plan.plan_name}</b><label>Precio<input type="number" min="0.01" step="0.01" value={draft.price} onChange={event => setTierPriceDrafts(value => ({...value,[key]:{...draft,price:event.target.value}}))}/></label><label>Moneda<select value={draft.currency} onChange={event => setTierPriceDrafts(value => ({...value,[key]:{...draft,currency:event.target.value}}))}><option value="MXN">MXN</option></select></label><label className="checkbox-inline"><input type="checkbox" checked={draft.active} onChange={event => setTierPriceDrafts(value => ({...value,[key]:{...draft,active:event.target.checked}}))}/> Publicado</label><button className="secondary small" type="button" disabled={busy} onClick={() => void saveTierPrice(tier.tier_code,plan.plan_code)}>Guardar</button></div>;})}</section>)}</div>}

    {isSuper && <div className="card"><div className="section-title"><BadgeCheck/><h2>Tarifas base de compatibilidad</h2></div><p className="muted">Estas tarifas base mantienen compatibilidad con registros y clientes anteriores. Los precios comerciales nuevos se administran arriba, por tamaño empresarial y duración.</p>{plans.map(plan => {const draft = planDrafts[plan.plan_code] || {price:String(plan.price_amount),currency:plan.currency,active:plan.is_active};return <div className="license-plan-admin" key={plan.plan_code}><b>{plan.plan_name} · {plan.duration_months} {plan.duration_months===1?'mes':'meses'}</b><label>Precio<input type="number" min="0.01" step="0.01" value={draft.price} onChange={e=>setPlanDrafts(v=>({...v,[plan.plan_code]:{...draft,price:e.target.value}}))}/></label><label>Moneda<select value={draft.currency} onChange={e=>setPlanDrafts(v=>({...v,[plan.plan_code]:{...draft,currency:e.target.value}}))}><option value="MXN">MXN</option></select></label><label className="checkbox-inline"><input type="checkbox" checked={draft.active} onChange={e=>setPlanDrafts(v=>({...v,[plan.plan_code]:{...draft,active:e.target.checked}}))}/> Publicado</label><button className="secondary small" disabled={busy} type="button" onClick={() => void savePlan(plan.plan_code)}>Guardar</button></div>})}</div>}

    {isSuper && <div className="card"><div className="section-title"><ShieldCheck/><h2>Control de licencias</h2></div><p className="muted">Mantén esta opción apagada durante la configuración y pruebas. Actívala únicamente cuando precios, cuenta bancaria, Super Admin y administradores estén verificados.</p><label className="license-toggle"><input type="checkbox" checked={enforcement} onChange={e=>void toggleEnforcement(e.target.checked)} disabled={busy}/> Activar bloqueo de funciones empresariales cuando la licencia venza.</label><p className="muted">El Super Admin y los administradores de plataforma conservan acceso perpetuo. Los clientes sin licencia vigente conservan el acceso al centro de licencias; los módulos empresariales quedan bloqueados mientras no exista una licencia vigente. La información se conserva y no se elimina.</p></div>}

    {isSuper && <div className="card"><div className="section-title"><BadgeCheck/><h2>Administradores delegados perpetuos</h2></div><p className="muted">Los administradores tienen acceso de plataforma sin vencimiento, pero solo pueden revisar comprobantes y emitir tokens cuando la solicitud les ha sido transferida por el sistema. Nunca pueden cambiar datos bancarios, precios, Super Admin ni activar el control de licencias.</p><div className="form-grid"><label className="wide">Correo de la cuenta SIDE<input type="email" value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} placeholder="admin@empresa.com"/></label><label className="checkbox-inline"><input type="checkbox" checked={adminReview} onChange={e=>setAdminReview(e.target.checked)}/> Revisar comprobantes</label><label className="checkbox-inline"><input type="checkbox" checked={adminIssue} onChange={e=>setAdminIssue(e.target.checked)}/> Emitir tokens transferidos</label><div className="wide"><button type="button" disabled={busy || !adminEmail.trim()} onClick={() => void saveAdmin()}>Guardar administrador</button></div></div><div className="records">{admins.map(admin=><article className="record" key={admin.user_id}><b>{admin.email}</b><span>{admin.role==='super_admin'?'Super Admin propietario':'Administrador delegado perpetuo'} · {admin.is_active?'Activo':'Desactivado'}</span>{admin.role==='admin' && admin.is_active && <button className="danger small" type="button" disabled={busy} onClick={() => void deactivateAdmin(admin.email)}>Desactivar administrador</button>}</article>)}</div></div>}

    {isAdmin && <div className="card"><div className="section-title"><CalendarClock/><h2>Reglas de operación</h2></div><ul className="license-rules"><li>El comprobante siempre llega primero al Super Admin.</li><li>Después de 24 horas sin respuesta, la solicitud se asigna al administrador autorizado disponible.</li><li>El administrador no puede intervenir antes de la transferencia automática.</li><li>El token se genera después de aprobar el comprobante.</li><li>Los siete días empiezan cuando el administrador confirma que envió el correo.</li><li>Se permiten hasta tres sustituciones por compra cuando el token caduca sin utilizarse.</li></ul></div>}
  </section>;
}
