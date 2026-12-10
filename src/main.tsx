import React, {useEffect, useState} from 'react';
import AppErrorBoundary from './app/AppErrorBoundary';
import {createRoot} from 'react-dom/client';
import {Building2, ShieldCheck, Database, Target, Plus, LogIn, LogOut, Save, BriefcaseBusiness, ClipboardList, Pencil, Trash2, X, TrendingUp, Activity, BarChart3, Eye, EyeOff, KeyRound, ArrowLeft, Mail, RefreshCw} from 'lucide-react';
import './style.css';
import DecisionCenter from './DecisionCenter';
import { AdvancedCharts } from './analytics/AdvancedCharts';
import { AdvancedInsights } from './analytics/AdvancedInsights';
import { supabase, supabaseConfigured } from './lib/supabase';
import { createSupabaseAccount, signInSupabaseAccount, resendSupabaseVerification, requestSupabasePasswordReset, exchangeSupabaseAuthCode, setSupabaseSessionFromTokens, finishSupabasePasswordReset, signOutSupabase } from './lib/supabase-auth';
import { prototypeRequest, prototypeImportMetrics, prototypeExportMetrics, getSupabaseOrganizationId } from './lib/prototype-api';
import ModuleNavigation from './modules/ModuleNavigation';
import ModuleHome from './modules/ModuleHome';
import ModuleHeader from './modules/ModuleHeader';
import BudgetControl from './modules/BudgetControl';
import AccountingFinance from './modules/AccountingFinance';
import BusinessPlanning from './modules/BusinessPlanning';
import LicenseCenter from './modules/LicenseCenter';
import SuperAdminDashboard from './modules/SuperAdminDashboard';
import MasterBusiness from './modules/MasterBusiness';
import CompanyOnboarding from './modules/CompanyOnboarding';
import { SECTION_LABELS, type WorkspaceSection } from './modules/section-types';
import './side-2-5.css';
import PoliciesCenter26 from './modules/PoliciesCenter26';
import AccountCenter261 from './modules/AccountCenter261';
import DepartmentCenter27 from './modules/DepartmentCenter27';
import DepartmentInviteAccept27 from './modules/DepartmentInviteAccept27';
import CollaborativeWorkspace28 from './modules/CollaborativeWorkspace28';
import WorkspaceCalendar28 from './modules/WorkspaceCalendar28';
import WorkspaceNotifications28 from './modules/WorkspaceNotifications28';
import WorkspaceInviteAccept28 from './modules/WorkspaceInviteAccept28';
import DocumentManagement284 from './modules/DocumentManagement284';
import AdvancedTasks284 from './modules/AdvancedTasks284';
import BusinessDashboard284 from './modules/BusinessDashboard284';
import ApprovalsCenter284 from './modules/ApprovalsCenter284';
import WorkTracking284 from './modules/WorkTracking284';
import StrategicCenter290 from './modules/StrategicCenter290';
import EnterpriseSuite300, { ExternalPortalWelcome300 } from './modules/EnterpriseSuite300';
import BusinessGrowthSuite410 from './modules/BusinessGrowthSuite410';
import './modules/enterprise-suite-300.css';
import './side-2-9.css';
import './side-2-9-1.css';
import './side-2-9-2.css';
type Company = {id:number; name:string; industry?:string|null; country?:string|null; currency:string};
type Profile = {employee_count:number|string|null; monthly_revenue:number|string|null; monthly_expenses:number|string|null; available_budget:number|string|null; operating_capacity_notes:string|null; constraints_notes:string|null};
type Objective = {id:number;title:string;description?:string|null;priority:string;status:string};
type Problem = {id:number;title:string;description:string;impact_area?:string|null;urgency:string;status:string};
const emptyProfile:Profile={employee_count:null,monthly_revenue:null,monthly_expenses:null,available_budget:null,operating_capacity_notes:'',constraints_notes:''};
type AuthView = 'login' | 'register' | 'recover' | 'reset';

const REMEMBERED_EMAIL_KEY = 'side.remembered-email';
const INITIAL_DEPARTMENT_INVITE = new URLSearchParams(window.location.search).get('side_department_invite')?.trim().toUpperCase() || '';
const INITIAL_PORTAL_INVITE = new URLSearchParams(window.location.search).get('side_portal_invite')?.trim().toUpperCase() || '';
function readRememberedEmail(): string {
 try { return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || ''; } catch { return ''; }
}

function withAuthTimeout<T>(operation: Promise<T>, timeoutMs = 20000): Promise<T> {
 return new Promise<T>((resolve, reject) => {
  const timer = window.setTimeout(() => reject(new Error('La operación tardó más de 20 segundos. Comprueba Internet y vuelve a intentarlo.')), timeoutMs);
  operation.then(value => { window.clearTimeout(timer); resolve(value); }).catch(error => { window.clearTimeout(timer); reject(error); });
 });
}

function authErrorMessage(error:any):string {
 const raw=String(error?.message||'No se pudo completar la operación de autenticación.');
 const code=String(error?.code||'').toLowerCase();
 const value=`${code} ${raw}`.toLowerCase();
 if(value.includes('user already registered') || value.includes('email address is already registered')) return 'Ese correo ya tiene una cuenta SIDE. Inicia sesión o solicita recuperar la contraseña.';
 if(value.includes('invalid email') || value.includes('email address is invalid')) return 'El correo electrónico no tiene un formato válido.';
 if(value.includes('password should be at least') || value.includes('weak password')) return 'La contraseña debe tener al menos 8 caracteres.';
 if(value.includes('email not confirmed')) return 'Confirma tu dirección de correo antes de iniciar sesión.';
 if(value.includes('invalid login credentials')) return 'Correo o contraseña incorrectos. Comprueba tus datos e inténtalo de nuevo.';
 if(value.includes('too many requests') || value.includes('rate limit')) return 'Se realizaron demasiados intentos. Espera unos minutos y vuelve a intentarlo.';
 if(value.includes('redirect url') && value.includes('not allowed')) return 'El enlace de autenticación no está autorizado. El administrador debe agregar side://auth/callback en Supabase → Authentication → URL Configuration.';
 if(value.includes('failed to fetch') || value.includes('network')) return 'No se pudo conectar con Supabase. Comprueba tu conexión a Internet.';
 if(value.includes('invalid api key') || value.includes('apikey')) return 'La configuración pública de Supabase no es válida. Contacta al administrador de SIDE.';
 if(value.includes('email rate limit exceeded')) return 'Se alcanzó el límite temporal de correos. Inténtalo más tarde.';
 if(/supabase|postgrest|http\s?5\d\d/i.test(value)) return 'No se pudo completar la operación. Inténtalo nuevamente y, si el problema continúa, contacta al administrador de SIDE.';
 return raw;
}

function ProblemUrgencyChart({problems}: {problems:Problem[]}) {
 const levels = [{key:'critical',label:'Crítica'},{key:'high',label:'Alta'},{key:'medium',label:'Media'},{key:'low',label:'Baja'}];
 const counts = levels.map(level=>({...level,count:problems.filter(p=>p.urgency===level.key).length}));
 const max=Math.max(1,...counts.map(x=>x.count));
 return <section className="card chart-card"><div className="section-title"><BarChart3/><h2>Problemas por nivel de urgencia</h2></div>{problems.length ? <div className="urgency-bars">{counts.map(row=><div className="urgency-row" key={row.key}><span>{row.label}</span><div className="urgency-track"><i style={{width:`${row.count/max*100}%`}}/></div><b>{row.count}</b></div>)}</div> : <div className="empty-chart"><span>Cuando registres problemas, aquí aparecerá su distribución por urgencia.</span></div>}<p className="chart-source">Conteos calculados a partir de los problemas registrados para esta empresa.</p></section>;
}

function MetricCharts({analytics}: {analytics:any}) {
 const entries = Object.entries(analytics?.metrics_series || {}) as [string, any[]][];
 const series = entries.map(([name, rows]) => ({name, rows: [...(rows || [])].filter(r => Number.isFinite(Number(r.value))).sort((a,b)=>String(a.period_start).localeCompare(String(b.period_start))).slice(-12)})).filter(x=>x.rows.length);
 if (!series.length) return <section className="card chart-card"><div className="section-title"><BarChart3/><h2>Indicadores y tendencias</h2></div><div className="empty-chart"><Activity size={28}/><b>Gráficas listas para tus datos</b><span>Importa observaciones CSV con periodos, valores, unidades y fuentes para visualizar tendencias reales. No se muestran cifras de ejemplo como si fueran resultados.</span></div></section>;
 return <section className="charts-grid">{series.map(item=>{const vals=item.rows.map(r=>Number(r.value));const min=Math.min(...vals),max=Math.max(...vals),range=max-min||1;const points=vals.map((v,i)=>`${36+i*(528/Math.max(vals.length-1,1))},${166-((v-min)/range)*124}`).join(' ');return <article className="card chart-card" key={item.name}><div className="section-title"><TrendingUp/><h2>{item.name}</h2></div><div className="chart-summary"><b>{vals[vals.length-1]}</b><span>{item.rows[item.rows.length-1]?.unit || 'Valor'} · último periodo {item.rows[item.rows.length-1]?.period_start}</span></div><svg className="trend-chart" viewBox="0 0 600 205" role="img" aria-label={`Tendencia de ${item.name}`}><defs><linearGradient id="sideArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#10bcd4" stopOpacity=".28"/><stop offset="1" stopColor="#10bcd4" stopOpacity="0"/></linearGradient></defs>{[42,104,166].map(y=><line key={y} x1="30" x2="570" y1={y} y2={y} stroke="#dbe7f1" strokeDasharray="5 6"/>)}<polygon points={`36,166 ${points} ${36+(vals.length-1)*(528/Math.max(vals.length-1,1))},166`} fill="url(#sideArea)"/><polyline points={points} fill="none" stroke="#08aeca" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>{vals.map((v,i)=><circle key={i} cx={36+i*(528/Math.max(vals.length-1,1))} cy={166-((v-min)/range)*124} r="5" fill="#f2a72c" stroke="white" strokeWidth="2"/> )}</svg><div className="chart-labels"><span>{item.rows[0]?.period_start}</span><span>{item.rows[item.rows.length-1]?.period_start}</span></div><p className="chart-source">Fuente y trazabilidad disponibles en Indicadores comparables.</p></article>})}</section>;
}

function App(){
 useEffect(()=>{
  const electronRuntime=window.location.protocol==='file:' || /electron/i.test(navigator.userAgent);
  if(electronRuntime) document.documentElement.classList.add('side-electron-layout');
  return()=>document.documentElement.classList.remove('side-electron-layout');
 },[]);
 const [token,setToken]=useState('');
 const [email,setEmail]=useState<string>(()=>readRememberedEmail()); const [rememberEmail,setRememberEmail]=useState<boolean>(()=>Boolean(readRememberedEmail())); const [password,setPassword]=useState(''); const [confirmationEmail,setConfirmationEmail]=useState('');
 const [authView,setAuthView]=useState<AuthView>('login'); const [showPassword,setShowPassword]=useState(false); const [newPassword,setNewPassword]=useState(''); const [confirmNewPassword,setConfirmNewPassword]=useState(''); const [showNewPassword,setShowNewPassword]=useState(false);
 const [companies,setCompanies]=useState<Company[]>([]); const [companiesLoaded,setCompaniesLoaded]=useState(false); const [companiesLoadError,setCompaniesLoadError]=useState(''); const [selected,setSelected]=useState<number|null>(null);
 const [activeSection,setActiveSection]=useState<WorkspaceSection>('home');
 const [platformRole,setPlatformRole]=useState<string|null>(null);
 const [departmentCodes,setDepartmentCodes]=useState<string[]>([]);
 const [pendingDepartmentInvite,setPendingDepartmentInvite]=useState(INITIAL_DEPARTMENT_INVITE);
 const [organizationRole,setOrganizationRole]=useState<string|null>(null);
 const [name,setName]=useState(''); const [industry,setIndustry]=useState(''); const [country,setCountry]=useState(''); const [currency,setCurrency]=useState('MXN');
 const [profile,setProfile]=useState<Profile>(emptyProfile); const [objectives,setObjectives]=useState<Objective[]>([]); const [problems,setProblems]=useState<Problem[]>([]);
 const [editingObjectiveId,setEditingObjectiveId]=useState<number|null>(null); const [editingProblemId,setEditingProblemId]=useState<number|null>(null);
 const [objectiveTitle,setObjectiveTitle]=useState(''); const [objectiveDescription,setObjectiveDescription]=useState(''); const [objectivePriority,setObjectivePriority]=useState('medium');
 const [problemTitle,setProblemTitle]=useState(''); const [problemDescription,setProblemDescription]=useState(''); const [impactArea,setImpactArea]=useState(''); const [urgency,setUrgency]=useState('medium');
 const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false); const [resetCode,setResetCode]=useState('');
 const [quality,setQuality]=useState<any>(null); const [analytics,setAnalytics]=useState<any>(null); const [auditRows,setAuditRows]=useState<any[]>([]); const [readiness,setReadiness]=useState<any>(null); const [indicators,setIndicators]=useState<any[]>([]); const [csvFile,setCsvFile]=useState<File|null>(null); const [importPreview,setImportPreview]=useState<any>(null);
 const [licenseAccess,setLicenseAccess]=useState<any>(null); const [licenseAccessError,setLicenseAccessError]=useState('');
 async function request(path:string, options:RequestInit={}){
  // Supabase Auth identifies the user; organization data is synchronized with Supabase PostgreSQL under RLS.
  return prototypeRequest(path, options);
 }
 async function loadCompanies():Promise<Company[]>{setCompaniesLoaded(false);setCompaniesLoadError('');try{const rows=await request('/api/v1/companies') as Company[];setCompanies(rows);setSelected(current=>current===null&&rows.length?rows[0].id:current);return rows;}catch(error){setCompaniesLoadError((error as Error).message||'No se pudieron consultar las empresas.');throw error;}finally{setCompaniesLoaded(true);}}
 async function retryCompanies(){try{await loadCompanies();}catch{/* El estado de error se muestra en la pantalla de acceso empresarial. */}}
 async function loadWorkspace(id:number){const [p,o,pr,q,a,log,r,i]=await Promise.all([request(`/api/v1/companies/${id}/profile`),request(`/api/v1/companies/${id}/objectives`),request(`/api/v1/companies/${id}/problems`),request(`/api/v1/companies/${id}/governance/quality`),request(`/api/v1/companies/${id}/analytics/overview`),request(`/api/v1/companies/${id}/governance/audit`),request(`/api/v1/companies/${id}/readiness`),request(`/api/v1/companies/${id}/analytics/indicators`)]);setProfile(p||emptyProfile);setObjectives(o);setProblems(pr);setQuality(q);setAnalytics(a);setAuditRows(log);setReadiness(r);setIndicators(i.indicators||[]);}
 useEffect(()=>{
  if(!token||selected===null){setLicenseAccess(null);setLicenseAccessError('');return;}
  let cancelled=false;
  (async()=>{
   try{
    const organizationId=await getSupabaseOrganizationId(selected);
    const {data,error}=await supabase.rpc('side_31_get_license_entitlements',{p_organization_id:organizationId});
    if(error)throw error;
    if(!cancelled){setLicenseAccess(data);setLicenseAccessError('');}
   }catch(reason){
    if(!cancelled){setLicenseAccess(null);setLicenseAccessError(reason instanceof Error?reason.message:'No se pudo comprobar la licencia.');}
   }
  })();
  return()=>{cancelled=true;};
 },[token,selected]);
 const licenseBlocked=Boolean(licenseAccess?.enforcement_enabled && !licenseAccess?.has_access);

 async function recordAuthSession(_accessToken:string){
  try{await prototypeRequest('/api/v1/auth/session',{method:'POST'});}catch{/* El registro de sesión no debe bloquear un inicio de sesión válido. */}
 }
 useEffect(()=>{
  let active=true;
  const handleAuthCallback=async(rawUrl:string)=>{
   try{
    const callbackUrl=new URL(rawUrl);
    const code=callbackUrl.searchParams.get('code');
    const callbackType=callbackUrl.searchParams.get('type')||'';
    if(code){
     const user=await exchangeSupabaseAuthCode(code);
     if(!active)return;
     if(callbackType==='recovery'){
      setResetCode('supabase-recovery');setAuthView('reset');setMessage(`Enlace válido para ${user.email||'tu cuenta'}. Define una nueva contraseña para terminar.`);
     }else{
      setAuthView('login');setMessage('Correo confirmado. Ya puedes iniciar sesión en SIDE.');
     }
     return;
    }
    const hash=new URLSearchParams(callbackUrl.hash.replace(/^#/,''));
    const accessToken=hash.get('access_token');
    const refreshToken=hash.get('refresh_token');
    if(accessToken&&refreshToken){
     const user=await setSupabaseSessionFromTokens(accessToken,refreshToken);
     if(!active)return;
     if(hash.get('type')==='recovery'){
      setResetCode('supabase-recovery');setAuthView('reset');setMessage(`Enlace válido para ${user.email||'tu cuenta'}. Define una nueva contraseña para terminar.`);
     }else{
      setAuthView('login');setMessage('Correo confirmado. Ya puedes iniciar sesión en SIDE.');
     }
    }
   }catch(error){if(active)setMessage(authErrorMessage(error));}
  };
  const currentUrl=new URL(window.location.href);
  if(currentUrl.searchParams.has('code')||currentUrl.hash.includes('access_token')) void handleAuthCallback(currentUrl.href);
  const onDeepLink=(event:Event)=>{
   const detail=(event as CustomEvent<string>).detail;
   if(detail)void handleAuthCallback(detail);
  };
  window.addEventListener('side-auth-callback',onDeepLink);
  return()=>{active=false;window.removeEventListener('side-auth-callback',onDeepLink);};
 },[]);
 useEffect(()=>{
  if(!supabaseConfigured)return;
  const unsubscribe=supabase.auth.onAuthStateChange((_event,session)=>{
   if(!session?.user || !session.user.email_confirmed_at){setToken('');return;}
   setToken(session.access_token);
  });
  return()=>unsubscribe.data.subscription.unsubscribe();
 },[]);
 useEffect(()=>{
  let cancelled=false;
  if(!token||!supabaseConfigured)return()=>{cancelled=true;};
  void (async()=>{
   const {data,error}=await supabase.rpc('side_26_check_account_access');
   if(cancelled)return;
   if(!error&&data!==true){
    await supabase.auth.signOut();
    if(!cancelled){setToken('');setPlatformRole(null);setMessage('Tu cuenta SIDE está suspendida o no está habilitada. Contacta al soporte de la plataforma.');}
   }
  })();
  return()=>{cancelled=true;};
 },[token]);
 useEffect(()=>{
  let cancelled=false;
  if(!token){setPlatformRole(null);return()=>{cancelled=true;};}
  void (async()=>{
   try{
    const {data,error}=await supabase.rpc('side_24_is_owner_super_admin');
    if(!cancelled)setPlatformRole(!error&&data===true?'super_admin':null);
   }catch{
    if(!cancelled)setPlatformRole(null);
   }
  })();
  return()=>{cancelled=true;};
 },[token]);
 useEffect(()=>{
  let cancelled=false;
  if(!token){setCompanies([]);setSelected(null);setCompaniesLoaded(false);setCompaniesLoadError('');return()=>{cancelled=true;};}
  setCompaniesLoaded(false);setCompaniesLoadError('');
  request('/api/v1/companies').then(rows=>{if(!cancelled){setCompanies(rows);setSelected(current=>current===null&&rows.length?rows[0].id:current);}}).catch(e=>{if(!cancelled)setCompaniesLoadError(e.message||'No se pudieron consultar las empresas.');}).finally(()=>{if(!cancelled)setCompaniesLoaded(true);});
  return()=>{cancelled=true;};
 },[token]);
 useEffect(()=>{
  let cancelled=false;
  if(!token||selected===null){setDepartmentCodes([]);setOrganizationRole(null);return()=>{cancelled=true;};}
  setDepartmentCodes([]);setOrganizationRole(null);
  void (async()=>{
   try{
    const organizationId=await getSupabaseOrganizationId(selected);
    const [codesResult,roleResult]=await Promise.all([
     supabase.rpc('side_27_my_department_codes',{p_organization_id:organizationId}),
     supabase.rpc('side_27_organization_role',{p_organization_id:organizationId})
    ]);
    if(codesResult.error)throw codesResult.error;
    if(roleResult.error)throw roleResult.error;
    if(!cancelled){setDepartmentCodes(Array.isArray(codesResult.data)?codesResult.data:[]);setOrganizationRole((roleResult.data as string|null)||null);}
   }catch(reason){if(!cancelled){setDepartmentCodes([]);setOrganizationRole(null);setMessage(reason instanceof Error?reason.message:'No se pudieron cargar los permisos departamentales.');}}
  })();
  return()=>{cancelled=true;};
 },[token,selected]);
 useEffect(()=>{
  if(!token||selected===null)return;
  let cancelled=false;
  if(!departmentCodes.includes('administration')){
   setProfile(emptyProfile);setObjectives([]);setProblems([]);setQuality(null);setAnalytics(null);setAuditRows([]);setReadiness(null);setIndicators([]);
   return()=>{cancelled=true;};
  }
  Promise.all([request(`/api/v1/companies/${selected}/profile`),request(`/api/v1/companies/${selected}/objectives`),request(`/api/v1/companies/${selected}/problems`),request(`/api/v1/companies/${selected}/governance/quality`),request(`/api/v1/companies/${selected}/analytics/overview`),request(`/api/v1/companies/${selected}/governance/audit`),request(`/api/v1/companies/${selected}/readiness`),request(`/api/v1/companies/${selected}/analytics/indicators`)]).then(([p,o,pr,q,a,log,r,i])=>{if(!cancelled){setProfile(p||emptyProfile);setObjectives(o);setProblems(pr);setQuality(q);setAnalytics(a);setAuditRows(log);setReadiness(r);setIndicators(i.indicators||[]);}}).catch(e=>{if(!cancelled)setMessage(e.message);});
  return()=>{cancelled=true;};
 },[token,selected,departmentCodes]);
 useEffect(()=>{
  if(token&&selected!==null&&organizationRole!==null&&platformRole!=='super_admin'&&activeSection==='home')setActiveSection('departments');
 },[token,selected,organizationRole,platformRole,activeSection]);
 useEffect(()=>{setProfile(emptyProfile);setObjectives([]);setProblems([]);setEditingObjectiveId(null);setEditingProblemId(null);setObjectiveTitle('');setObjectiveDescription('');setObjectivePriority('medium');setProblemTitle('');setProblemDescription('');setImpactArea('');setUrgency('medium');},[selected]);
 async function auth(mode:'login'|'register'){
  const normalizedEmail=email.trim().toLowerCase();
  setBusy(true);setMessage(mode==='register'?'Creando tu cuenta…':'Verificando tus datos de acceso…');
  try{
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))throw new Error('Escribe un correo electrónico válido.');
   if(!password)throw new Error('Escribe tu contraseña.');
   if(!supabaseConfigured)throw new Error('SIDE no está configurado para el acceso. Contacta al administrador.');
   if(mode==='register'){
    setConfirmationEmail(normalizedEmail);
    const createdUser=await withAuthTimeout(createSupabaseAccount(normalizedEmail,password));
    setAuthView('login');
    setMessage(createdUser.email_confirmed_at ? 'Cuenta creada y confirmada. Ya puedes iniciar sesión.' : 'Cuenta creada en SIDE. Revisa tu correo y confirma la dirección mediante el enlace de Supabase; después inicia sesión.');
   }else{
    const user=await withAuthTimeout(signInSupabaseAccount(normalizedEmail,password));
    const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
    if(sessionError||!sessionData.session)throw sessionError||new Error('Supabase no devolvió una sesión activa.');
    setToken(sessionData.session.access_token);setConfirmationEmail('');
    try { if (rememberEmail) window.localStorage.setItem(REMEMBERED_EMAIL_KEY, normalizedEmail); else window.localStorage.removeItem(REMEMBERED_EMAIL_KEY); } catch { /* El guardado del correo no debe bloquear el acceso. */ }
    void recordAuthSession(sessionData.session.access_token);setMessage('Sesión iniciada correctamente.');
   }
  }catch(error){
   const detail=error as any;
   if(mode==='login'&&String(detail?.message||'').toLowerCase().includes('email not confirmed'))setConfirmationEmail(normalizedEmail);
   if(mode==='register')setConfirmationEmail(normalizedEmail);
   setMessage(authErrorMessage(error));
  }finally{setBusy(false);}
 }
 async function resendConfirmation(){
  if(!confirmationEmail){setMessage('Escribe el correo que utilizaste para registrarte.');return;}
  setBusy(true);setMessage('Enviando el correo de confirmación…');
  try{await withAuthTimeout(resendSupabaseVerification(confirmationEmail));setMessage('Solicitud enviada. Revisa tu correo, incluyendo Spam y Promociones.');}
  catch(error){setMessage(authErrorMessage(error));}
  finally{setBusy(false);}
 }

 async function recoverPassword(){
  const normalizedEmail=email.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)){setMessage('Escribe primero el correo de tu cuenta para recuperar la contraseña.');return;}
  setBusy(true);setMessage('Solicitando el enlace de recuperación…');
  try{await withAuthTimeout(requestSupabasePasswordReset(normalizedEmail));setMessage('Si el correo corresponde a una cuenta, recibirás un enlace para restablecer tu contraseña. Revisa también Spam y Promociones.');}
  catch(error){setMessage(authErrorMessage(error));}
  finally{setBusy(false);}
 }
 async function completePasswordReset(e:React.FormEvent){
  e.preventDefault();
  if(!resetCode){setMessage('Abre el enlace de recuperación que recibiste por correo para definir una nueva contraseña.');return;}
  if(!newPassword){setMessage('Escribe la nueva contraseña.');return;}
  if(newPassword!==confirmNewPassword){setMessage('Las contraseñas nuevas no coinciden.');return;}
  if(newPassword.length<8){setMessage('La contraseña debe tener al menos 8 caracteres.');return;}
  setBusy(true);setMessage('Actualizando tu contraseña…');
  try{await withAuthTimeout(finishSupabasePasswordReset(newPassword));setResetCode('');setNewPassword('');setConfirmNewPassword('');setMessage('Contraseña actualizada. Ya puedes iniciar sesión con la nueva contraseña.');setAuthView('login');}
  catch(error){setMessage(authErrorMessage(error));}
  finally{setBusy(false);}
 }
 async function addCompany(e:React.FormEvent){e.preventDefault();setBusy(true);try{const row=await request('/api/v1/companies',{method:'POST',body:JSON.stringify({name,industry:industry||null,country:country||null,currency})});setName('');setIndustry('');setCountry('');setCurrency('MXN');await loadCompanies();setSelected(row.id);setActiveSection('companies');setMessage('Empresa registrada correctamente.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function saveProfile(e:React.FormEvent){e.preventDefault();if(selected===null)return;setBusy(true);try{const amount=(v:number|string|null)=>v==null||v===''?null:v;await request(`/api/v1/companies/${selected}/profile`,{method:'PUT',body:JSON.stringify({...profile,employee_count:profile.employee_count==null||profile.employee_count===''?null:Number(profile.employee_count),monthly_revenue:amount(profile.monthly_revenue),monthly_expenses:amount(profile.monthly_expenses),available_budget:amount(profile.available_budget)})});setMessage('Perfil de recursos guardado.');await loadWorkspace(selected);}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function addObjective(e:React.FormEvent){e.preventDefault();if(selected===null)return;setBusy(true);try{const editing=editingObjectiveId!==null;const path=`/api/v1/companies/${selected}/objectives${editing?`/${editingObjectiveId}`:''}`;await request(path,{method:editing?'PUT':'POST',body:JSON.stringify({title:objectiveTitle,description:objectiveDescription||null,priority:objectivePriority})});setObjectiveTitle('');setObjectiveDescription('');setObjectivePriority('medium');setEditingObjectiveId(null);await loadWorkspace(selected);setMessage(editing?'Objetivo actualizado.':'Objetivo registrado.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 function editObjective(x:Objective){setEditingObjectiveId(x.id);setObjectiveTitle(x.title);setObjectiveDescription(x.description||'');setObjectivePriority(x.priority);}
 async function deleteObjective(id:number){if(selected===null||!window.confirm('¿Eliminar este objetivo?'))return;setBusy(true);try{await request(`/api/v1/companies/${selected}/objectives/${id}`,{method:'DELETE'});if(editingObjectiveId===id){setEditingObjectiveId(null);setObjectiveTitle('');setObjectiveDescription('');setObjectivePriority('medium');}await loadWorkspace(selected);setMessage('Objetivo eliminado.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function addProblem(e:React.FormEvent){e.preventDefault();if(selected===null)return;setBusy(true);try{const editing=editingProblemId!==null;const path=`/api/v1/companies/${selected}/problems${editing?`/${editingProblemId}`:''}`;await request(path,{method:editing?'PUT':'POST',body:JSON.stringify({title:problemTitle,description:problemDescription,impact_area:impactArea||null,urgency})});setProblemTitle('');setProblemDescription('');setImpactArea('');setUrgency('medium');setEditingProblemId(null);await loadWorkspace(selected);setMessage(editing?'Problema actualizado.':'Problema registrado.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 function editProblem(x:Problem){setEditingProblemId(x.id);setProblemTitle(x.title);setProblemDescription(x.description);setImpactArea(x.impact_area||'');setUrgency(x.urgency);}
 async function deleteProblem(id:number){if(selected===null||!window.confirm('¿Eliminar este problema?'))return;setBusy(true);try{await request(`/api/v1/companies/${selected}/problems/${id}`,{method:'DELETE'});if(editingProblemId===id){setEditingProblemId(null);setProblemTitle('');setProblemDescription('');setImpactArea('');setUrgency('medium');}await loadWorkspace(selected);setMessage('Problema eliminado.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function importCsv(commit:boolean){if(selected===null||!csvFile)return;setBusy(true);try{const result=await prototypeImportMetrics(selected,csvFile,commit);setImportPreview(result);if(commit&&result.committed){await loadWorkspace(selected);}setMessage(result.message||`Importación: ${result.status}`);}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function exportMetrics(){if(selected===null)return;setBusy(true);try{const csv=await prototypeExportMetrics(selected);const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`SIDE_${selected}_metricas.csv`;link.click();URL.revokeObjectURL(url);setMessage('Exportación CSV descargada.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 async function handleDepartmentInviteActivated(organizationId:string){
  setPendingDepartmentInvite('');
  const rows=await loadCompanies();
  let matchingCompany:Company|undefined;
  for(const company of rows){
   try{if(await getSupabaseOrganizationId(company.id)===organizationId){matchingCompany=company;break;}}catch{/* Se descarta una organización que aún no esté hidratada. */}
  }
  if(matchingCompany){setSelected(matchingCompany.id);setActiveSection('departments');setMessage(`Acceso activado en ${matchingCompany.name}.`);}
  else{setMessage('La invitación fue aceptada. Actualiza la lista de empresas para abrir el nuevo espacio.');}
 }
 async function handleWorkspaceInviteActivated(organizationId:string){
  try{
   const rows=await loadCompanies();
   let matchingCompany:Company|undefined;
   for(const company of rows){
    try{if(await getSupabaseOrganizationId(company.id)===organizationId){matchingCompany=company;break;}}catch{/* La organización puede tardar en reflejarse en la API empresarial. */}
   }
   if(matchingCompany){setSelected(matchingCompany.id);setActiveSection('collaboration');setMessage(`Invitación aceptada. Ya perteneces al espacio de ${matchingCompany.name}.`);}
   else{setMessage('La invitación fue aceptada. La organización está vinculada; actualiza la lista de empresas para abrirla.');}
  }catch(error){setMessage(`La invitación fue aceptada, pero no se pudo actualizar la lista de empresas: ${(error as Error).message}`);}
 }
 async function logout(){
  setBusy(true);
  let signOutError:unknown=null;
  try{
   const {data:sessionData}=await supabase.auth.getSession();
   if(sessionData.session){try{await prototypeRequest('/api/v1/auth/logout',{method:'POST'});}catch{/* La auditoría no debe impedir el cierre de sesión. */}}
   if(supabaseConfigured)await signOutSupabase();
  }catch(error){signOutError=error;}
  finally{
   setToken('');setPlatformRole(null);setCompanies([]);setCompaniesLoaded(false);setCompaniesLoadError('');setSelected(null);setActiveSection('home');setProfile(emptyProfile);setObjectives([]);setProblems([]);
   setConfirmationEmail('');setPassword('');setNewPassword('');setConfirmNewPassword('');setResetCode('');
   setAuthView('login');setShowPassword(false);setShowNewPassword(false);setBusy(false);
   setMessage(signOutError?`La pantalla se cerró, pero Supabase no confirmó el cierre de sesión: ${authErrorMessage(signOutError)}`:'Sesión cerrada correctamente.');
  }
 }
 const updateProfile=(key:keyof Profile,value:string)=>setProfile(old=>({...old,[key]:value===''?null:value}));
 function navigateToSection(section:WorkspaceSection){
  if(section==='superadmin'&&platformRole!=='super_admin'){setMessage('Tu cuenta no tiene el rol Super Admin activo en Supabase.');return;}
  const requiredDepartment:Partial<Record<WorkspaceSection,string>>={management:'administration',analytics:'administration',budget:'finance',accounting:'accounting',planning:'administration',master:'finance',data:'administration',decisions:'administration'};
  if(requiredDepartment[section]&&!departmentCodes.includes(requiredDepartment[section]!)){setMessage('Tu usuario no tiene permiso para abrir este departamento. Solicita acceso al propietario de la empresa.');return;}
  if(section!=='home'&&section!=='companies'&&section!=='licenses'&&section!=='superadmin'&&section!=='policies'&&section!=='account'&&selected===null){setMessage('Primero registra o selecciona una empresa para abrir este apartado.');setActiveSection('companies');return;}
  setActiveSection(section);
  window.scrollTo({top:0,behavior:'smooth'});
 }
 return <main className={`shell side-v16-shell ${token ? 'side-v16-authenticated' : 'side-v16-guest'}`}><header id="inicio"><div className="brand"><img className="brand-logo" src="./assets/side-logo.png" alt="Logotipo SIDE"/><div><b>SIDE</b><span>Sistema Inteligente de Decisiones Empresariales</span></div></div><div className="header-meta"><div className="version">PLATAFORMA EMPRESARIAL</div>{token&&<button type="button" className="secondary header-logout" onClick={()=>void logout()} disabled={busy} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={16}/> Cerrar sesión</button>}</div></header>
 {!token?<section className="login card">
  <img className="login-logo" src="./assets/side-logo.png" alt="SIDE"/>
  <div className="eyebrow">PLATAFORMA EMPRESARIAL</div>
  <h1>{authView==='login'?'Bienvenido de nuevo.':authView==='register'?'Crea tu cuenta SIDE.':authView==='recover'?'Recupera tu acceso.':'Define una nueva contraseña.'}</h1>
  <p>{authView==='login'?'SIDE es una plataforma de gestión e inteligencia empresarial que reúne herramientas para administrar empresas y recursos, dar seguimiento a objetivos e indicadores, controlar presupuestos, trabajar la contabilidad y planificar decisiones con información organizada. Inicia sesión para entrar a tu espacio de trabajo.':authView==='register'?'SIDE reúne herramientas de gestión empresarial, recursos, objetivos, indicadores, presupuestos, contabilidad y planificación administrativa. Crea tu cuenta para acceder a tu espacio de trabajo; te enviaremos un correo para verificar tu dirección.':authView==='recover'?'Recibirás un enlace seguro para restablecer tu contraseña.':'Define una nueva contraseña para recuperar el acceso a tu cuenta.'}</p>
  {(authView==='login'||authView==='register')&&<form className="auth-form" onSubmit={e=>{e.preventDefault();void auth(authView==='register'?'register':'login');}}>
   <label>Correo electrónico<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nombre@empresa.com" autoComplete="username"/></label>
   <label>Contraseña<div className="password-field"><input type={showPassword?'text':'password'} required maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Escribe tu contraseña" autoComplete={authView==='register'?'new-password':'current-password'}/><button type="button" className="password-toggle" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Ocultar contraseña':'Mostrar contraseña'} title={showPassword?'Ocultar contraseña':'Mostrar contraseña'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}<span>{showPassword?'Ocultar':'Ver'}</span></button></div></label>
   {authView==='login'&&<label className="side-remember-email"><input type="checkbox" checked={rememberEmail} onChange={event=>{const checked=event.target.checked;setRememberEmail(checked);if(!checked){try{window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);}catch{/* almacenamiento no disponible */}}}}/> Recordar mi correo en este dispositivo</label>}
   <div className="actions"><button type="submit" disabled={busy}>{authView==='register'?<KeyRound size={16}/>:<LogIn size={16}/>} {busy?'Procesando…':authView==='register'?'Crear mi cuenta':'Iniciar sesión'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setMessage('');setAuthView(authView==='login'?'register':'login');setShowPassword(false);}}>{authView==='login'?'Ir a crear cuenta':'Ya tengo cuenta'}</button></div>
  </form>}
  {authView==='recover'&&<form className="auth-form" onSubmit={e=>{e.preventDefault();void recoverPassword();}}>
   <label>Correo electrónico<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nombre@empresa.com" autoComplete="email"/></label>
   <div className="actions"><button type="submit" disabled={busy}><Mail size={16}/>{busy?'Enviando…':'Enviar enlace de recuperación'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setMessage('');setAuthView('login');}}>Volver al acceso</button></div>
  </form>}
  {authView==='reset'&&<form className="auth-form" onSubmit={completePasswordReset}>
   <label>Nueva contraseña<div className="password-field"><input type={showNewPassword?'text':'password'} required maxLength={128} value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="Escribe la nueva contraseña" autoComplete="new-password"/><button type="button" className="password-toggle" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?'Ocultar contraseña':'Mostrar contraseña'}>{showNewPassword?<EyeOff size={17}/>:<Eye size={17}/>}<span>{showNewPassword?'Ocultar':'Ver'}</span></button></div></label>
   <label>Confirmar nueva contraseña<input type={showNewPassword?'text':'password'} required maxLength={128} value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} placeholder="Repite la nueva contraseña" autoComplete="new-password"/></label>
   <div className="actions"><button type="submit" disabled={busy}><KeyRound size={16}/>{busy?'Actualizando…':'Guardar nueva contraseña'}</button></div>
  </form>}
  {message&&<div className="notice auth-feedback" role="status" aria-live="polite">{message}</div>}
  <div className="auth-help">
   {(authView==='login'||authView==='register')&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setMessage('');setAuthView('recover');}}>¿Olvidaste tu contraseña?</button>}
   {confirmationEmail&&authView!=='reset'&&<button type="button" className="text-button" disabled={busy} onClick={resendConfirmation}><RefreshCw size={14}/> Reenviar confirmación a {confirmationEmail}</button>}
   {(authView==='recover'||authView==='reset')&&<button type="button" className="text-button" disabled={busy} onClick={()=>{setMessage('');setAuthView('login');}}><ArrowLeft size={14}/> Volver a iniciar sesión</button>}
  </div>
  <div className="auth-footer">SIDE protege tus credenciales. Tu contraseña no se muestra ni se guarda en los datos empresariales.</div>
 </section>:pendingDepartmentInvite?<DepartmentInviteAccept27 initialCode={pendingDepartmentInvite} onActivated={handleDepartmentInviteActivated}/>:!companiesLoaded?<section className="card onboarding-loading"><div className="section-title"><Activity/><h2>Preparando tu espacio de trabajo</h2></div><p className="muted">Consultando tus empresas y permisos en Supabase…</p></section>:companiesLoadError&&platformRole!=='super_admin'?<section className="card onboarding-loading onboarding-load-error"><div className="section-title"><ShieldCheck/><h2>No pudimos consultar tus empresas</h2></div><p className="muted">{companiesLoadError}</p><p className="muted">Por seguridad, SIDE no mostrará el asistente de creación mientras no pueda confirmar si tu cuenta ya tiene una empresa.</p><button type="button" onClick={()=>void retryCompanies()} disabled={busy}><RefreshCw size={16}/> Reintentar conexión</button></section>:companies.length===0&&platformRole!=='super_admin'&&activeSection!=='licenses'&&activeSection!=='superadmin'?<><WorkspaceInviteAccept28 onActivated={handleWorkspaceInviteActivated}/><ExternalPortalWelcome300 initialCode={INITIAL_PORTAL_INVITE}/><CompanyOnboarding onComplete={company=>{setCompanies([company]);setSelected(company.id);setActiveSection('home');setProfile(emptyProfile);setObjectives([]);setProblems([]);setMessage('Tu espacio empresarial quedó configurado. Bienvenido a SIDE.');}}/><div className="card"><button type="button" className="secondary" onClick={()=>setActiveSection('licenses')}>Abrir licencias y activación</button></div></>:<>
 <div className="side-workspace-layout">
 <ModuleNavigation active={activeSection} hasCompany={selected!==null} isSuperAdmin={platformRole==='super_admin'} departmentCodes={departmentCodes} onNavigate={navigateToSection}/>
 <div className="side-workspace-content">
 <div className="side-workspace-breadcrumb" aria-label={`Ubicación actual: SIDE / ${SECTION_LABELS[activeSection]}`}><span>SIDE</span><span aria-hidden="true">/</span><strong>{SECTION_LABELS[activeSection]}</strong></div>
 {activeSection==='home'&&<section className="side-app-overview card" aria-labelledby="side-app-overview-title"><div className="side-app-overview-kicker">CONOCE SIDE</div><h2 id="side-app-overview-title">Gestión, crecimiento e inteligencia empresarial en un solo espacio</h2><p>SIDE integra administración, finanzas, trabajo colaborativo, análisis, marketing, CRM, planificación de recursos, entornos simulados y herramientas de apoyo a decisiones. Sus módulos se organizan por empresa y aplican las capacidades de la licencia vigente.</p></section>}
 {licenseBlocked&&activeSection!=='licenses'&&activeSection!=='superadmin'&&activeSection!=='policies'?<section className="card license-blocked"><div className="section-title"><ShieldCheck/><h2>La licencia de esta empresa venció</h2></div><p>Tu información permanece guardada. Para continuar utilizando los módulos de trabajo, renueva la licencia o activa un nuevo token.</p><button type="button" onClick={()=>navigateToSection('licenses')}>Administrar licencia</button><p className="muted">Puedes seguir consultando el centro de licencias. La consulta y exportación de datos se conserva según las políticas de la empresa.</p></section>:<>
 {activeSection==='home'&&<ModuleHome
  companiesCount={companies.length}
  objectivesCount={objectives.filter(item=>!['completed','closed','done'].includes(String(item.status||'').toLowerCase())).length}
  problemsCount={problems.filter(item=>!['resolved','closed','completed','done'].includes(String(item.status||'').toLowerCase())).length}
  urgentProblemsCount={problems.filter(item=>['critical','high'].includes(String(item.urgency||'').toLowerCase())&&!['resolved','closed','completed','done'].includes(String(item.status||'').toLowerCase())).length}
  qualityPercent={quality?.completeness_percent??null}
  readinessPercent={readiness?.readiness_percent??null}
  hasCompany={selected!==null}
  activeCompanyName={selected!==null?(companies.find(company=>company.id===selected)?.name||'Empresa'):''}
  analytics={analytics}
  problems={problems}
  auditRows={auditRows}
  profile={profile}
  currency={companies.find(company=>company.id===selected)?.currency||'MXN'}
  onNavigate={navigateToSection}
/>}
 {activeSection!=='home'&&<ModuleHeader section={activeSection} companyName={selected!==null?(companies.find(company=>company.id===selected)?.name||'Empresa'):''} onBack={()=>navigateToSection('home')}/> }
 {activeSection==='collaboration'&&selected!==null&&<CollaborativeWorkspace28 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} onInviteRedeemed={handleWorkspaceInviteActivated}/> }
 {activeSection==='calendar'&&selected!==null&&<WorkspaceCalendar28 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/> }
 {activeSection==='notifications'&&selected!==null&&<WorkspaceNotifications28 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/> }
 {activeSection==='documents'&&selected!==null&&<DocumentManagement284 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/> }
 {activeSection==='tasks'&&selected!==null&&<AdvancedTasks284 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/> }
 {activeSection==='businessDashboard'&&selected!==null&&<BusinessDashboard284 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'} onBack={()=>navigateToSection('companies')}/> }
 {activeSection==='approvals'&&selected!==null&&<ApprovalsCenter284 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/> }
 {activeSection==='tracking'&&selected!==null&&<WorkTracking284 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/> }
 {activeSection==='growth'&&selected!==null&&<BusinessGrowthSuite410 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'} tierCode={typeof licenseAccess?.tier_code==='string'?licenseAccess.tier_code:null} featureMatrix={licenseAccess?.feature_matrix||null}/> }
 {activeSection==='enterprise300'&&selected!==null&&<EnterpriseSuite300 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/>}
 {activeSection==='strategic'&&selected!==null&&<StrategicCenter290 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/> }
 {activeSection==='departments'&&selected!==null&&<DepartmentCenter27 companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'}/>}
 {activeSection==='companies'&&<section className="grid" id="companies-workspace"><div className="card"><div className="section-title"><Building2/><h2>Mis empresas</h2></div>{companies.length===0?<p className="muted">Aún no hay empresas. Registra la primera para comenzar.</p>:companies.map(c=><button type="button" className={`company company-button ${selected===c.id?'selected':''}`} key={c.id} onClick={()=>setSelected(c.id)}><div className="company-icon"><Building2/></div><div><b>{c.name}</b><span>{c.industry||'Sector por definir'} · {c.country||'País sin definir'} · {c.currency}</span></div><small>#{c.id}</small></button>)}</div>
 {(!selected || organizationRole==='owner' || platformRole==='super_admin')&&<div className="card"><div className="section-title"><Plus/><h2>Registrar empresa</h2></div><form onSubmit={addCompany}><label>Nombre de la empresa<input required minLength={2} value={name} onChange={e=>setName(e.target.value)} placeholder="Ej. Empresa del Norte"/></label><label>Sector o industria<input value={industry} onChange={e=>setIndustry(e.target.value)} placeholder="Ej. Comercio, manufactura..."/></label><label>País<input value={country} onChange={e=>setCountry(e.target.value)} placeholder="Ej. México"/></label><label>Moneda<select value={currency} onChange={e=>setCurrency(e.target.value)}><option value="MXN">MXN · Peso mexicano</option><option value="USD">USD · Dólar estadounidense</option><option value="EUR">EUR · Euro</option><option value="CAD">CAD · Dólar canadiense</option><option value="GBP">GBP · Libra esterlina</option><option value="COP">COP · Peso colombiano</option><option value="PEN">PEN · Sol peruano</option><option value="CLP">CLP · Peso chileno</option><option value="ARS">ARS · Peso argentino</option></select></label><button disabled={busy}><Plus size={16}/> Guardar empresa</button></form></div>}</section>}
 {activeSection==='companies'&&selected!==null&&!departmentCodes.includes('administration')&&<section className="card workspace-card"><div className="section-title"><BriefcaseBusiness/><h2>Perfil de recursos empresariales</h2></div><p className="muted">Este perfil pertenece al departamento de Administración. Tu cuenta puede consultar los datos generales de la empresa, pero requiere una membresía departamental para acceder a la información operativa.</p><button type="button" className="secondary" onClick={()=>navigateToSection('departments')}>Consultar departamentos y permisos</button></section>}{activeSection==='companies'&&selected!==null&&departmentCodes.includes('administration')&&<section className="card workspace-card" id="resources"><div className="section-title"><BriefcaseBusiness/><h2>Perfil de recursos empresariales</h2></div><p className="muted">Captura cifras actuales. SIDE no las verificará externamente en esta versión; se conservarán como datos proporcionados por la empresa.</p><form onSubmit={saveProfile} className="form-grid"><label>Número de colaboradores<input type="number" min="0" value={profile.employee_count??''} onChange={e=>updateProfile('employee_count',e.target.value)}/></label><label>Ingresos mensuales ({companies.find(c=>c.id===selected)?.currency||'MXN'})<input type="number" min="0" step="0.01" value={profile.monthly_revenue??''} onChange={e=>updateProfile('monthly_revenue',e.target.value)}/></label><label>Gastos mensuales<input type="number" min="0" step="0.01" value={profile.monthly_expenses??''} onChange={e=>updateProfile('monthly_expenses',e.target.value)}/></label><label>Presupuesto disponible<input type="number" min="0" step="0.01" value={profile.available_budget??''} onChange={e=>updateProfile('available_budget',e.target.value)}/></label><label className="wide">Capacidad operativa<textarea value={profile.operating_capacity_notes||''} onChange={e=>updateProfile('operating_capacity_notes',e.target.value)} placeholder="Personal, equipos, horarios, capacidad de producción..."/></label><label className="wide">Restricciones y limitaciones<textarea value={profile.constraints_notes||''} onChange={e=>updateProfile('constraints_notes',e.target.value)} placeholder="Límites de presupuesto, contratos, espacio, tecnología..."/></label><div className="wide"><button disabled={busy}><Save size={16}/> Guardar recursos</button></div></form></section>}
 {activeSection==='management'&&selected!==null&&<section className="grid data-grid" id="management"><div className="card"><div className="section-title"><Target/><h2>Objetivos empresariales</h2></div><form onSubmit={addObjective}><label>Objetivo<input required minLength={2} value={objectiveTitle} onChange={e=>setObjectiveTitle(e.target.value)} placeholder="Ej. Reducir costos operativos"/></label><label>Descripción<textarea value={objectiveDescription} onChange={e=>setObjectiveDescription(e.target.value)}/></label><label>Prioridad<select value={objectivePriority} onChange={e=>setObjectivePriority(e.target.value)}><option value="low">Baja</option><option value="medium">Media</option><option value="high">Alta</option><option value="critical">Crítica</option></select></label><div className="form-actions"><button disabled={busy}>{editingObjectiveId!==null?<Save size={16}/>:<Plus size={16}/>} {editingObjectiveId!==null?'Guardar cambios':'Agregar objetivo'}</button>{editingObjectiveId!==null&&<button type="button" className="secondary" onClick={()=>{setEditingObjectiveId(null);setObjectiveTitle('');setObjectiveDescription('');setObjectivePriority('medium');}}><X size={16}/> Cancelar</button>}</div></form><div className="records">{objectives.map(x=><article className="record" key={x.id}><b>{x.title}</b><span>Prioridad: {x.priority} · {x.status}</span>{x.description&&<p>{x.description}</p>}<div className="record-actions"><button type="button" className="secondary small" disabled={busy} onClick={()=>editObjective(x)}><Pencil size={13}/> Editar</button><button type="button" className="danger small" disabled={busy} onClick={()=>deleteObjective(x.id)}><Trash2 size={13}/> Eliminar</button></div></article>)}{!objectives.length&&<p className="muted">Todavía no hay objetivos registrados.</p>}</div></div>
 <div className="card"><div className="section-title"><ClipboardList/><h2>Problemas empresariales</h2></div><form onSubmit={addProblem}><label>Problema<input required minLength={2} value={problemTitle} onChange={e=>setProblemTitle(e.target.value)} placeholder="Ej. Retrasos en entregas"/></label><label>Descripción<textarea required minLength={5} value={problemDescription} onChange={e=>setProblemDescription(e.target.value)}/></label><label>Área de impacto<input value={impactArea} onChange={e=>setImpactArea(e.target.value)} placeholder="Ej. Logística, ventas, finanzas"/></label><label>Urgencia<select value={urgency} onChange={e=>setUrgency(e.target.value)}><option value="low">Baja</option><option value="medium">Media</option><option value="high">Alta</option><option value="critical">Crítica</option></select></label><div className="form-actions"><button disabled={busy}>{editingProblemId!==null?<Save size={16}/>:<Plus size={16}/>} {editingProblemId!==null?'Guardar cambios':'Registrar problema'}</button>{editingProblemId!==null&&<button type="button" className="secondary" onClick={()=>{setEditingProblemId(null);setProblemTitle('');setProblemDescription('');setImpactArea('');setUrgency('medium');}}><X size={16}/> Cancelar</button>}</div></form><div className="records">{problems.map(x=><article className="record" key={x.id}><b>{x.title}</b><span>Urgencia: {x.urgency} · {x.impact_area||'Área sin definir'}</span><p>{x.description}</p><div className="record-actions"><button type="button" className="secondary small" disabled={busy} onClick={()=>editProblem(x)}><Pencil size={13}/> Editar</button><button type="button" className="danger small" disabled={busy} onClick={()=>deleteProblem(x.id)}><Trash2 size={13}/> Eliminar</button></div></article>)}{!problems.length&&<p className="muted">Todavía no hay problemas registrados.</p>}</div></div></section>}
 {activeSection==='analytics'&&selected!==null&&<><section className="charts-grid" id="analytics"><ProblemUrgencyChart problems={problems}/><MetricCharts analytics={analytics}/></section><AdvancedCharts objectives={objectives} problems={problems} profile={profile} analytics={analytics} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/><AdvancedInsights objectives={objectives} problems={problems} profile={profile} analytics={analytics} readiness={readiness} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/></> }
 {activeSection==='budget'&&selected!==null&&<BudgetControl companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/>}
 {activeSection==='accounting'&&selected!==null&&<AccountingFinance companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/> }
 {activeSection==='planning'&&selected!==null&&<BusinessPlanning companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/> }
 {activeSection==='master'&&selected!==null&&<MasterBusiness companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} currency={companies.find(company=>company.id===selected)?.currency||'MXN'}/>}
 {activeSection==='data'&&selected!==null&&<section className="grid data-grid"><div className="card"><div className="section-title"><ShieldCheck/><h2>Gobierno y calidad de datos</h2></div>{quality&&<><div className="quality-score">{quality.completeness_percent}% <span>completitud de campos</span></div><p className="muted">{quality.method}</p><div className="records">{quality.issues.map((issue:any)=><article className="record" key={issue.code}><b>{issue.code}</b><p>{issue.message}</p></article>)}{!quality.issues.length&&<p className="muted">No se detectaron campos faltantes.</p>}</div><p className="muted">La completitud no verifica la veracidad de los datos.</p></>}</div>
 <div className="card"><div className="section-title"><Database/><h2>Importación de datos CSV</h2></div><p className="muted">Columnas: period_start, metric_key, value, unit, source y notes. Fecha YYYY-MM-DD. Máximo 5 MB y 5,000 filas.</p><p className="muted">Encabezados CSV: period_start, metric_key, value, unit, source, notes. Ejemplo de fecha: 2026-01-01.</p><label>Archivo CSV<input type="file" accept=".csv,text/csv" onChange={e=>{setCsvFile(e.target.files?.[0]||null);setImportPreview(null);}}/></label><div className="form-actions"><button disabled={busy||!csvFile} onClick={()=>importCsv(false)}>Validar / vista previa</button><button disabled={busy||!csvFile||!importPreview||importPreview.status!=='preview'} onClick={()=>importCsv(true)}>Confirmar importación</button></div>{importPreview&&<p className="notice">{importPreview.message} {importPreview.valid_rows!==undefined&&`Filas válidas: ${importPreview.valid_rows}`}</p>}{importPreview?.errors?.map((x:any,i:number)=><p className="muted" key={i}>Línea {x.line}: {x.error}</p>)}</div>
 <div className="card"><div className="section-title"><Database/><h2>Analítica descriptiva</h2></div>{analytics&&<><div className="stats"><div className="stat"><span>Objetivos activos</span><b>{analytics.counts.objectives_active}</b></div><div className="stat"><span>Problemas abiertos</span><b>{analytics.counts.problems_open}</b></div><div className="stat"><span>Observaciones</span><b>{analytics.counts.metric_observations}</b></div></div>{Object.entries(analytics.metrics_series).map(([key,values]:[string,any])=><article className="record" key={key}><b>{key}</b>{values.map((v:any,i:number)=><p key={i}>{v.period_start}: {v.value} {v.unit} · {v.source} · {v.verification_status}</p>)}</article>)}<p className="muted">{analytics.data_notice}</p></>}</div>
 <div className="card"><div className="section-title"><ShieldCheck/><h2>Preparación para diagnóstico</h2></div>{readiness&&<><div className="quality-score">{readiness.readiness_percent}% <span>preparación documental</span></div><p className="muted">{readiness.meaning}</p>{readiness.checks.map((item:any)=><article className="record" key={item.key}><b>{item.ready?"✓":"•"} {item.key}</b><p>{item.reason}</p></article>)}</>}</div>
 <div className="card"><div className="section-title"><Database/><h2>Indicadores comparables</h2></div>{indicators.map((item:any)=><article className="record" key={`${item.metric_key}-${item.unit}-${item.source}`}><b>{item.metric_key} · {item.unit}</b><span>Fuente: {item.source} · {item.observations} observaciones</span><p>Último: {item.latest_value} ({item.latest_period}){item.change_percent!==null?` · Variación frente al anterior: ${item.change_percent}%`:" · Sin comparación disponible"}</p><small>{item.comparison_note}</small></article>)}{!indicators.length&&<p className="muted">Aún no hay series suficientes para calcular variaciones.</p>}</div>
 <div className="card"><div className="section-title"><Database/><h2>Exportación de datos</h2></div><p className="muted">Descarga las observaciones con periodo, unidad, fuente y estado de verificación para conservar trazabilidad.</p><button disabled={busy} onClick={exportMetrics}>Exportar métricas CSV</button></div>
 <div className="card"><div className="section-title"><ClipboardList/><h2>Registro de actividad</h2></div><div className="records">{auditRows.map((row:any)=><article className="record" key={row.id}><b>{row.action}</b><span>{row.entity_type} #{row.entity_id||'—'} · {new Date(row.created_at).toLocaleString()}</span></article>)}{!auditRows.length&&<p className="muted">Aún no hay eventos registrados.</p>}</div></div></section>}
 {activeSection==='decisions'&&selected!==null&&<section id="decisions"><DecisionCenter companyId={selected} companyName={companies.find(company=>company.id===selected)?.name||'Empresa'} problems={problems} objectives={objectives}/></section> }
 {activeSection==='licenses'&&<LicenseCenter companyId={selected} companyName={selected!==null?(companies.find(company=>company.id===selected)?.name||'Empresa'):'Cuenta de plataforma'}/> }
 {activeSection==='superadmin'&&<SuperAdminDashboard onOpenLicenses={()=>navigateToSection('licenses')}/> }
 {activeSection==='policies'&&<PoliciesCenter26/>}
 {activeSection==='account'&&<AccountCenter261 onSignOut={()=>void logout()}/> }
 </>}
 {licenseAccessError&&activeSection!=='licenses'&&<p className="muted">No se pudo consultar el estado de la licencia: {licenseAccessError}. El acceso no se bloqueará hasta confirmar el estado desde Supabase.</p>}
 {message&&<p className="notice global-notice">{message}</p>}
 <footer className="side-workspace-footer">SIDE · Sistema de inteligencia empresarial · Datos sincronizados en Supabase cuando la sesión y la conexión están disponibles.</footer>
 </div>
 </div></>}
 <footer className="side-global-footer">SIDE · Sistema de inteligencia empresarial · Datos de la empresa sincronizados en Supabase cuando la sesión y la conexión están disponibles.</footer></main>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><AppErrorBoundary><App /></AppErrorBoundary></React.StrictMode>);
