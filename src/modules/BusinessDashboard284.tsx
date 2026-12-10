import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, ClipboardCheck, FileText, FolderKanban, RefreshCw, ShieldCheck, Building2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './operational-284.css';

type Props = { companyId: number; companyName: string; currency: string; onBack?: () => void };
type Summary = { projects_total:number; projects_active:number; tasks_total:number; tasks_completed:number; tasks_open:number; tasks_overdue:number; approvals_pending:number; approvals_approved:number; approvals_rejected:number; documents_total:number; completion_percent:number; recent_tasks:Array<{id:string;title:string;status:string;due_at:string|null}> };
const empty:Summary={projects_total:0,projects_active:0,tasks_total:0,tasks_completed:0,tasks_open:0,tasks_overdue:0,approvals_pending:0,approvals_approved:0,approvals_rejected:0,documents_total:0,completion_percent:0,recent_tasks:[]};
type AccessState = 'ready' | 'denied' | 'setup' | 'unavailable';

export default function BusinessDashboard284({companyId,companyName,currency,onBack}:Props){
 const [summary,setSummary]=useState<Summary>(empty);const [loading,setLoading]=useState(true);const [accessState,setAccessState]=useState<AccessState>('ready');const [message,setMessage]=useState('');const [updatedAt,setUpdatedAt]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setMessage('');setAccessState('ready');
  try{
   const org=await getSupabaseOrganizationId(companyId);
   const {data,error:rpcError}=await supabase.rpc('side_290_dashboard_summary',{p_organization_id:org});
   if(rpcError){
    const detail=rpcError.message||'No se pudo consultar el resumen operativo.';
    if(/function .*side_290_dashboard_summary.* does not exist|schema cache/i.test(detail)){
     setAccessState('setup');setMessage('La actualización de datos SIDE 2.9.0 todavía no está aplicada. Ejecuta PRECHECK y después la migración 2.9.0 desde Supabase.');
    }else{setAccessState('unavailable');setMessage('No se pudo consultar el resumen operativo. Verifica tu conexión y vuelve a intentar.');}
    setSummary(empty);return;
   }
   const payload=data as (Summary & {status?:string;message?:string})|null;
   if(payload?.status==='access_denied'||payload?.status==='user_link_missing'||payload?.status==='unauthenticated'){
    setAccessState('denied');setMessage(payload.message||'Tu sesión no tiene acceso activo a esta organización.');setSummary(empty);return;
   }
   if(!payload||payload.status!=='ok'){
    setAccessState('unavailable');setMessage('Supabase no devolvió un resumen válido. Actualiza los datos e inténtalo de nuevo.');setSummary(empty);return;
   }
   setSummary({...empty,...payload});setUpdatedAt(new Date().toLocaleString('es-MX'));
  }catch(reason){
   setAccessState('denied');setMessage(reason instanceof Error?reason.message:'No se pudo resolver la organización activa.');setSummary(empty);
  }finally{setLoading(false);}
 },[companyId]);
 useEffect(()=>{void load();},[load]);
 return <section className="op284-page"><header className="op284-hero"><div><span className="op284-eyebrow">DASHBOARD EMPRESARIAL</span><h1>Resumen operativo</h1><p>Indicadores calculados con registros de {companyName}. Moneda de referencia: {currency}.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Actualizar</button></header>
 {loading?<div className="op284-access-panel"><RefreshCw className="op284-spin"/><div><b>Consultando el espacio empresarial…</b><p>Verificando tu membresía y los indicadores disponibles.</p></div></div>:accessState!=='ready'?<div className={`op284-access-panel ${accessState==='denied'?'is-denied':''}`} role="status"><div className="op284-access-icon">{accessState==='setup'?<ShieldCheck/>:accessState==='denied'?<Building2/>:<AlertTriangle/>}</div><div className="op284-access-content"><span className="op284-eyebrow">{accessState==='setup'?'ACTUALIZACIÓN PENDIENTE':accessState==='denied'?'ACCESO A LA ORGANIZACIÓN':'CONEXIÓN CON SIDE'}</span><h2>{accessState==='setup'?'Falta aplicar la migración 2.9.0':accessState==='denied'?'No hay una membresía activa para esta empresa':'No se pudo cargar el dashboard'}</h2><p>{message}</p><div className="op284-access-actions"><button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Reintentar</button>{onBack&&<button type="button" className="secondary" onClick={onBack}>Ver mis empresas</button>}</div></div></div>:<>
 <div className="op284-kpi-grid"><article className="op284-kpi"><span><FolderKanban/> Proyectos activos</span><b>{summary.projects_active}</b><small>{summary.projects_total} registrados</small></article><article className="op284-kpi"><span><ClipboardCheck/> Tareas abiertas</span><b>{summary.tasks_open}</b><small>{summary.tasks_total} en total</small></article><article className="op284-kpi"><span><CheckCircle2/> Cumplimiento</span><b>{summary.completion_percent}%</b><small>{summary.tasks_completed} tareas completadas</small></article><article className={`op284-kpi ${summary.tasks_overdue?'is-warning':''}`}><span><AlertTriangle/> Atrasadas</span><b>{summary.tasks_overdue}</b><small>Requieren seguimiento</small></article><article className="op284-kpi"><span><ShieldCheck/> Aprobaciones pendientes</span><b>{summary.approvals_pending}</b><small>{summary.approvals_approved} aprobadas · {summary.approvals_rejected} rechazadas</small></article><article className="op284-kpi"><span><FileText/> Documentos</span><b>{summary.documents_total}</b><small>En el repositorio empresarial</small></article></div>
 <div className="op284-dashboard-bottom"><section className="card op284-panel"><div className="section-title"><Activity/><h2>Actividad reciente</h2></div>{summary.recent_tasks.length?<div className="op284-record-list">{summary.recent_tasks.map(task=><article className="op284-record" key={task.id}><div className="op284-record-icon"><ClipboardCheck size={18}/></div><div className="op284-record-main"><b>{task.title}</b><span>{task.status==='completed'?'Completada':task.status==='in_progress'?'En progreso':task.status==='blocked'?'Bloqueada':'Pendiente'}</span><small>{task.due_at?`Fecha límite: ${new Date(task.due_at).toLocaleDateString('es-MX')}`:'Sin fecha límite'}</small></div></article>)}</div>:<p className="op284-empty">No hay tareas registradas para mostrar.</p>}</section><section className="card op284-panel"><div className="section-title"><Activity/><h2>Estado de ejecución</h2></div><div className="op284-progress"><div><span>Completadas</span><b>{summary.completion_percent}%</b></div><div className="op284-progress-track"><i style={{width:`${summary.completion_percent}%`}}/></div></div><p className="op284-helper">El porcentaje se calcula como tareas completadas entre tareas registradas. No equivale a productividad individual ni mide calidad.</p><p className="op284-helper">Última actualización: {updatedAt}</p></section></div>
 </>}
 </section>;
}
