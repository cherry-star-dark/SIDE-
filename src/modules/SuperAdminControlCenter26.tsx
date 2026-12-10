import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Activity, Building2, CheckCircle2, Eye, FileText, KeyRound, Lock, RefreshCw, ShieldAlert, ShieldCheck, Users, Wallet } from 'lucide-react';
import './super-admin-control-26.css';

type Membership = { organization_id: string; organization_name: string; role: string };
type Account = { user_id: string; email: string; is_active: boolean; organization_count: number; memberships: Membership[]; is_creator: boolean };
type Organization = { organization_id: string; organization_name: string; members: number; creators: string[] };
type Plan = { plan_code: string; plan_name: string; description: string; duration_months: number; price_amount: number; currency: string; is_active: boolean; collaborator_seat_limit: number | null };
type Policy = { id: string; policy_key: string; title: string; version_number: number; content_markdown: string; status: 'draft'|'published'|'archived'; requires_acceptance: boolean; published_at: string|null; created_at: string };
type AdminEvent = { id: string; event_type: string; entity_type: string; entity_id: string|null; reason: string; created_at: string; target_user_id: string|null; organization_id: string|null };
type Overview = { accounts: Account[]; organizations: Organization[]; module_counts: Record<string,number>; collaborative_decisions?: { polls_total:number; polls_open:number; polls_closed:number; votes_total:number }; summary: { accounts_total:number; accounts_active:number; organizations_total:number; creators_total:number }; generated_at:string };
const fmt = (v?:string|null) => v ? new Date(v).toLocaleString('es-MX') : '—';
const moduleLabels: Record<string,string> = { all:'Todos los apartados', accounting:'Contabilidad',planning:'Planeación',budget:'Presupuestos',imports:'Importaciones',licenses:'Licencias',finance:'Finanzas' };
const policyLabels: Record<string,string> = { terms:'Términos y condiciones',privacy:'Aviso de privacidad',acceptable_use:'Uso aceptable',restrictions:'Restricciones' };

export default function SuperAdminControlCenter26() {
  const [tab,setTab] = useState<'global'|'accounts'|'plans'|'policies'|'audit'>('global');
  const [overview,setOverview] = useState<Overview|null>(null);
  const [plans,setPlans] = useState<Plan[]>([]);
  const [planDrafts,setPlanDrafts] = useState<Record<string,{name:string;description:string;price:string;currency:string;active:boolean;seats:string}>>({});
  const [policies,setPolicies] = useState<Policy[]>([]);
  const [events,setEvents] = useState<AdminEvent[]>([]);
  const [selectedOrg,setSelectedOrg] = useState('');
  const [reason,setReason] = useState('');
  const [snapshot,setSnapshot] = useState<any>(null);
  const [moduleKey,setModuleKey] = useState('all');
  const [moduleRows,setModuleRows] = useState<any>(null);
  const [draft,setDraft] = useState({key:'terms',title:'',content:'',requiresAcceptance:true});
  const [editingPolicy,setEditingPolicy] = useState<string|null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [search,setSearch] = useState('');
  const [accountAction,setAccountAction] = useState<{account:Account;suspend:boolean}|null>(null);
  const [accountActionReason,setAccountActionReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [globalResult,planResult,policyResult,eventResult] = await Promise.all([
        supabase.rpc('side_26_super_admin_overview'),
        supabase.from('side_license_plans').select('plan_code,plan_name,description,duration_months,price_amount,currency,is_active,collaborator_seat_limit').order('duration_months'),
        supabase.rpc('side_26_admin_list_policies'),
        supabase.rpc('side_26_list_admin_events',{p_limit:100})
      ]);
      if(globalResult.error) throw new Error(globalResult.error.message);
      if(planResult.error) throw new Error(planResult.error.message);
      if(policyResult.error) throw new Error(policyResult.error.message);
      if(eventResult.error) throw new Error(eventResult.error.message);
      const result=globalResult.data as Overview;
      setOverview(result); setPlans((planResult.data||[]) as Plan[]); setPolicies((policyResult.data||[]) as Policy[]); setEvents((eventResult.data||[]) as AdminEvent[]);
      setSelectedOrg(current=>current || result.organizations?.[0]?.organization_id || '');
      setPlanDrafts(Object.fromEntries(((planResult.data||[]) as Plan[]).map(p=>[p.plan_code,{name:p.plan_name,description:p.description||'',price:String(p.price_amount),currency:p.currency,active:p.is_active,seats:p.collaborator_seat_limit==null?'':String(p.collaborator_seat_limit)}])));
    } catch(e) { setError(e instanceof Error?e.message:'No se pudo cargar el centro de control 2.6.'); }
    finally { setLoading(false); }
  },[]);
  useEffect(()=>{void load();},[load]);

  const filteredAccounts=useMemo(()=> (overview?.accounts||[]).filter(a=>`${a.email} ${a.memberships.map(m=>m.organization_name).join(' ')}`.toLowerCase().includes(search.toLowerCase())),[overview,search]);

  function beginAccountAction(account:Account, suspendAccount:boolean) {
    setError(''); setNotice(''); setAccountActionReason(''); setAccountAction({account,suspend:suspendAccount});
  }

  async function applyAccountAction() {
    if(!accountAction) return;
    const {account,suspend:suspendAccount}=accountAction;
    const note=accountActionReason.trim();
    if(note.length<10) { setError('El motivo debe contener al menos 10 caracteres.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const {error:e}=await supabase.rpc('side_26_set_account_status',{p_user_id:account.user_id,p_suspend:suspendAccount,p_reason:note});
      if(e) throw e;
      setAccountAction(null); setAccountActionReason('');
      setNotice(`Cuenta ${suspendAccount?'suspendida':'reactivada'} y operación registrada.`);
      await load();
    } catch(e) { setError(e instanceof Error?e.message:'No se pudo cambiar el estado de la cuenta.'); }
    finally { setBusy(false); }
  }

  async function savePlan(plan:Plan) {
    const d=planDrafts[plan.plan_code]; if(!d) return;
    setBusy(true);setError('');setNotice('');
    try {
      const seatLimit=d.seats.trim()===''?null:Number(d.seats);
      if(!d.name.trim()||d.name.trim().length<3||d.name.trim().length>80) throw new Error('El nombre del plan debe tener entre 3 y 80 caracteres.');
      if(!Number.isFinite(Number(d.price))||Number(d.price)<0) throw new Error('Escribe un precio válido mayor o igual a cero.');
      if(seatLimit!==null&&(!Number.isInteger(seatLimit)||seatLimit<1||seatLimit>5000)) throw new Error('La capacidad debe ser un número entero entre 1 y 5000.');
      const {error:e}=await supabase.rpc('side_28_update_license_plan',{
        p_plan_code:plan.plan_code,p_plan_name:d.name.trim(),p_description:d.description.trim(),
        p_price:Number(d.price),p_currency:d.currency,p_is_active:d.active,p_seat_limit:seatLimit,
      });
      if(e) throw e;
      setNotice(`Plan ${d.name} actualizado. Capacidad: ${seatLimit===null?'pendiente de configurar':`${seatLimit} integrantes`}.`);
      await load();
    }
    catch(e){setError(e instanceof Error?e.message:'No se pudo guardar el plan.');}
    finally{setBusy(false);} 
  }

  async function inspectOrganization() {
    if(!selectedOrg||reason.trim().length<10){setError('Selecciona una organización y escribe el motivo de consulta (mínimo 10 caracteres).');return;}
    setBusy(true);setError('');setNotice('');setModuleRows(null);
    try { const {data,error:e}=await supabase.rpc('side_26_global_org_snapshot',{p_organization_id:selectedOrg,p_reason:reason.trim()}); if(e)throw e; setSnapshot(data); setNotice('Consulta global registrada en la auditoría del Super Admin.'); }
    catch(e){setError(e instanceof Error?e.message:'No se pudo consultar la organización.');}
    finally{setBusy(false);}
  }
  async function inspectModule() {
    if(!selectedOrg||reason.trim().length<10){setError('Selecciona una organización y escribe el motivo de consulta (mínimo 10 caracteres).');return;}
    setBusy(true);setError('');setNotice('');
    try {const {data,error:e}=await supabase.rpc('side_26_global_module_rows',{p_organization_id:selectedOrg,p_module_key:moduleKey,p_reason:reason.trim(),p_limit:30});if(e)throw e;setModuleRows(data);setNotice('Registros globales consultados. La lectura quedó auditada.');await load();}
    catch(e){setError(e instanceof Error?e.message:'No se pudieron consultar los registros del apartado.');}
    finally{setBusy(false);}
  }

  function startPolicy(policy:Policy) { setEditingPolicy(policy.id); setDraft({key:policy.policy_key,title:policy.title,content:policy.content_markdown,requiresAcceptance:policy.requires_acceptance}); }
  async function savePolicy() {
    if(draft.title.trim().length<5||draft.content.trim().length<50){setError('Completa un título y al menos 50 caracteres de contenido.');return;}
    setBusy(true);setError('');setNotice('');
    try {
      if(editingPolicy){const {error:e}=await supabase.rpc('side_26_update_policy_draft',{p_policy_id:editingPolicy,p_title:draft.title.trim(),p_content_markdown:draft.content.trim(),p_requires_acceptance:draft.requiresAcceptance});if(e)throw e;}
      else {const {error:e}=await supabase.rpc('side_26_save_policy_draft',{p_policy_key:draft.key,p_title:draft.title.trim(),p_content_markdown:draft.content.trim(),p_requires_acceptance:draft.requiresAcceptance});if(e)throw e;}
      setEditingPolicy(null);setDraft({key:'terms',title:'',content:'',requiresAcceptance:true});setNotice('Borrador guardado. La publicación requiere revisión jurídica.');await load();
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar la política.');}
    finally{setBusy(false);}
  }
  async function publishPolicy(policy:Policy) {
    if(!window.confirm(`Publicar ${policy.title} v${policy.version_number}? La versión publicada anterior quedará archivada.`))return;
    setBusy(true);setError('');setNotice('');
    try{const {error:e}=await supabase.rpc('side_26_publish_policy',{p_policy_id:policy.id,p_effective_at:new Date().toISOString()});if(e)throw e;setNotice('Política publicada. Los usuarios podrán consultarla y registrar su aceptación.');await load();}
    catch(e){setError(e instanceof Error?e.message:'No se pudo publicar la política.');}
    finally{setBusy(false);}
  }

  if(loading) return <section className="card side26-loading"><Activity/><p>Preparando el centro de control global…</p></section>;
  return <section id="side26-admin" className="side26-admin" aria-label="Centro de control SIDE">
    <header className="side26-head"><div><span className="side26-kicker">GOBIERNO DE PLATAFORMA</span><h2>Control global y administración avanzada</h2><p>Visibilidad entre organizaciones, gestión de cuentas, planes comerciales, políticas y auditoría.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button></header>
    {error&&<p className="notice error-notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    <div className="side26-tabs" role="tablist" aria-label="Apartados del Super Admin">
      {[['global','Visión global'],['accounts','Cuentas y creadores'],['plans','Tarifas anteriores'],['policies','Políticas'],['audit','Auditoría']].map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'active':''} onClick={()=>setTab(key as typeof tab)}>{label}</button>)}
    </div>
    {tab==='global'&&<div className="side26-grid">
      <section className="card side26-panel"><div className="section-title"><Building2/><h3>Resumen de plataforma</h3></div><div className="side26-kpis"><article><span>Cuentas</span><b>{overview?.summary.accounts_total||0}</b></article><article><span>Cuentas activas</span><b>{overview?.summary.accounts_active||0}</b></article><article><span>Organizaciones</span><b>{overview?.summary.organizations_total||0}</b></article><article><span>Creadores / propietarios</span><b>{overview?.summary.creators_total||0}</b></article></div><p className="muted">Decisiones colaborativas: {overview?.collaborative_decisions?.polls_total||0} votaciones · {overview?.collaborative_decisions?.polls_open||0} abiertas · {overview?.collaborative_decisions?.votes_total||0} votos registrados. Solo se muestran métricas agregadas; no se exponen votos individuales.</p><p className="muted">Conteos globales de tablas disponibles en Supabase:</p><div className="side26-counts">{Object.entries(overview?.module_counts||{}).map(([key,count])=><span key={key}>{key.replaceAll('_',' ')} <b>{count}</b></span>)}</div></section>
      <section className="card side26-panel"><div className="section-title"><Eye/><h3>Inspección global por organización</h3></div><label>Organización<select value={selectedOrg} onChange={e=>setSelectedOrg(e.target.value)}><option value="">Selecciona…</option>{(overview?.organizations||[]).map(o=><option key={o.organization_id} value={o.organization_id}>{o.organization_name}</option>)}</select></label><label>Motivo de acceso global<textarea value={reason} onChange={e=>setReason(e.target.value)} minLength={10} maxLength={1000} placeholder="Describe por qué necesitas revisar la información de esta organización…"/></label><div className="side26-actions"><button type="button" disabled={busy||!selectedOrg||reason.trim().length<10} onClick={()=>void inspectOrganization()}>Consultar módulos y miembros</button></div>{snapshot&&<div className="side26-output"><b>{snapshot.organization?.organization_name}</b><p>Miembros: {snapshot.members?.length||0}</p><div className="side26-counts">{Object.entries(snapshot.module_counts||{}).map(([key,count])=><span key={key}>{key.replaceAll('_',' ')} <b>{String(count)}</b></span>)}</div></div>}</section>
      <section className="card side26-panel side26-wide"><div className="section-title"><Eye/><h3>Consultar registros de un apartado</h3></div><p className="muted">La consulta es de solo lectura, limitada a 30 registros por tabla y registra el motivo en la bitácora.</p><div className="side26-inspect-row"><label>Apartado<select value={moduleKey} onChange={e=>setModuleKey(e.target.value)}>{Object.entries(moduleLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="button" disabled={busy||!selectedOrg||reason.trim().length<10} onClick={()=>void inspectModule()}>Consultar registros</button></div>{moduleRows&&<pre className="side26-json">{JSON.stringify(moduleRows.records,null,2)}</pre>}</section>
    </div>}
    {tab==='accounts'&&<section className="card side26-panel"><div className="section-title"><Users/><h3>Cuentas, creadores y propietarios de organizaciones</h3></div><label>Buscar cuenta u organización<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Correo o nombre de organización"/></label><div className="side26-account-list">{filteredAccounts.map(account=><article key={account.user_id} className={`side26-account ${!account.is_active?'suspended':''}`}><div><b>{account.email}</b><span>{account.is_creator?'Creador / propietario de organización':'Cuenta miembro'} · {account.organization_count} organización(es)</span><small>{account.memberships.map(m=>`${m.organization_name} (${m.role})`).join(' · ')||'Sin organización asociada'}</small></div><div className="side26-account-actions"><strong className={account.is_active?'active':'inactive'}>{account.is_active?'Activa':'Suspendida'}</strong>{account.is_active?<button type="button" className="danger small" disabled={busy} onClick={()=>beginAccountAction(account,true)}><Lock size={13}/> Suspender</button>:<button type="button" className="secondary small" disabled={busy} onClick={()=>beginAccountAction(account,false)}><CheckCircle2 size={13}/> Reactivar</button>}</div>
      {accountAction?.account.user_id===account.user_id&&<div className="side26-inline-review"><b>{accountAction.suspend?'Confirmar suspensión de cuenta':'Confirmar reactivación de cuenta'}</b><p>{account.email} · La operación conservará los datos y el historial de la cuenta.</p><label>Motivo obligatorio (mínimo 10 caracteres)<textarea value={accountActionReason} onChange={event=>setAccountActionReason(event.target.value)} maxLength={1000} placeholder={accountAction.suspend?'Describe el motivo de la suspensión…':'Describe el motivo de la reactivación…'}/></label><div className="side26-actions"><button type="button" disabled={busy||accountActionReason.trim().length<10} onClick={()=>void applyAccountAction()}>{busy?'Guardando…':accountAction.suspend?'Confirmar suspensión':'Confirmar reactivación'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setAccountAction(null);setAccountActionReason('');}}>Cancelar</button></div></div>}</article>)}{!filteredAccounts.length&&<p className="muted">No hay cuentas con ese criterio.</p>}</div><p className="side26-note"><ShieldAlert size={15}/> La suspensión bloquea el acceso organizacional mediante RLS y conserva el historial. No elimina la cuenta ni sus datos. La cuenta Super Admin propietaria está protegida.</p></section>}
    {tab==='plans'&&<section className="card side26-panel"><div className="section-title"><Wallet/><h3>Compatibilidad de periodos históricos</h3></div><p className="muted">Este apartado conserva la configuración base de versiones anteriores y los límites de suscripciones históricas. Los precios vigentes por tamaño empresarial se administran desde Licencias → Precios por tamaño de empresa.</p><div className="side26-plan-list">{plans.map(plan=>{const d=planDrafts[plan.plan_code]||{name:plan.plan_name,description:plan.description||'',price:String(plan.price_amount),currency:plan.currency,active:plan.is_active,seats:plan.collaborator_seat_limit==null?'':String(plan.collaborator_seat_limit)};return <article className="side26-plan" key={plan.plan_code}><div className="side26-plan-title"><b>{plan.plan_name}</b><small>{plan.duration_months} {plan.duration_months===1?'mes':'meses'} · {plan.plan_code}</small><strong className={d.active?'active':'inactive'}>{d.active?'Publicado':'No publicado'}</strong></div><label>Nombre<input value={d.name} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,name:e.target.value}}))}/></label><label>Descripción<input value={d.description} maxLength={500} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,description:e.target.value}}))}/></label><label>Precio<input type="number" min="0" step="0.01" value={d.price} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,price:e.target.value}}))}/></label><label>Moneda<select value={d.currency} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,currency:e.target.value}}))}><option value="MXN">MXN</option><option value="USD">USD</option></select></label><label>Colaboradores incluidos (1–5000)<input type="number" min="1" max="5000" step="1" value={d.seats} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,seats:e.target.value}}))} placeholder="Configurar capacidad"/></label><small className="side26-note">{d.seats.trim()?`Límite: ${d.seats} integrantes (incluye propietario).`:'Sin capacidad configurada: las invitaciones colaborativas permanecerán deshabilitadas para este plan.'}</small><label className="side26-check"><input type="checkbox" checked={d.active} onChange={e=>setPlanDrafts(x=>({...x,[plan.plan_code]:{...d,active:e.target.checked}}))}/> Publicar plan</label><button type="button" disabled={busy} onClick={()=>void savePlan(plan)}>Guardar plan</button></article>})}</div></section>}
    {tab==='policies'&&<div className="side26-grid"><section className="card side26-panel"><div className="section-title"><FileText/><h3>Políticas y documentos</h3></div><p className="muted">Los borradores se editan aquí y no se muestran a los clientes hasta publicarlos. Requieren revisión jurídica y de privacidad antes de su publicación.</p><div className="side26-policy-list">{policies.map(policy=><article key={policy.id}><div><b>{policy.title}</b><span>{policyLabels[policy.policy_key]||policy.policy_key} · v{policy.version_number} · {policy.status}</span></div><div className="side26-actions"><button type="button" className="secondary small" disabled={busy||policy.status!=='draft'} onClick={()=>startPolicy(policy)}>Editar borrador</button>{policy.status==='draft'&&<button type="button" className="small" disabled={busy} onClick={()=>void publishPolicy(policy)}>Publicar</button>}</div></article>)}</div></section><section className="card side26-panel"><div className="section-title"><FileText/><h3>{editingPolicy?'Editar borrador':'Crear / actualizar borrador'}</h3></div><label>Tipo<select value={draft.key} disabled={Boolean(editingPolicy)} onChange={e=>setDraft(x=>({...x,key:e.target.value}))}>{Object.entries(policyLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Título<input value={draft.title} onChange={e=>setDraft(x=>({...x,title:e.target.value}))} maxLength={180}/></label><label>Contenido<textarea className="side26-policy-editor" value={draft.content} onChange={e=>setDraft(x=>({...x,content:e.target.value}))} maxLength={30000} placeholder="Redacta el documento completo. Incluye responsables, alcance, vigencia y canales de contacto…"/></label><label className="side26-check"><input type="checkbox" checked={draft.requiresAcceptance} onChange={e=>setDraft(x=>({...x,requiresAcceptance:e.target.checked}))}/> Requiere aceptación registrada</label><div className="side26-actions"><button type="button" disabled={busy||draft.title.trim().length<5||draft.content.trim().length<50} onClick={()=>void savePolicy()}>Guardar borrador</button><button type="button" className="secondary" onClick={()=>{setEditingPolicy(null);setDraft({key:'terms',title:'',content:'',requiresAcceptance:true});}}>Limpiar</button></div></section></div>}
    {tab==='audit'&&<section className="card side26-panel"><div className="section-title"><Activity/><h3>Bitácora administrativa</h3></div><p className="muted">Cada acceso global, suspensión, reactivación, modificación de planes y publicación de políticas queda registrado.</p><div className="side26-event-list">{events.map(e=><article key={e.id}><div><b>{e.event_type}</b><span>{e.entity_type} · {e.entity_id||'—'} {e.target_user_id?`· Cuenta ${e.target_user_id}`:''}</span><small>{e.reason}</small></div><time>{fmt(e.created_at)}</time></article>)}{!events.length&&<p className="muted">Todavía no hay eventos administrativos registrados.</p>}</div></section>}
    <footer className="side26-foot">Datos consultados: {fmt(overview?.generated_at)} · Los accesos globales son visibles en la bitácora. Los hashes y secretos nunca se presentan.</footer>
  </section>;
}
