import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './collaborative-workspace-28.css';

type Props = { companyId: number; companyName: string };
type Notification = { id: string; category: string; title: string; body: string; action_section: string; entity_id: string | null; read_at: string | null; created_at: string };
const categoryLabels: Record<string,string> = { task: 'Actividad', project: 'Proyecto', calendar: 'Calendario', invitation: 'Invitación', system: 'Sistema' };
const dateTime = (value: string) => new Date(value).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});

export default function WorkspaceNotifications28({ companyId, companyName }: Props) {
  const [organizationId,setOrganizationId]=useState('');
  const [userId,setUserId]=useState('');
  const [rows,setRows]=useState<Notification[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const unread=rows.filter(row=>!row.read_at).length;

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const orgId=await getSupabaseOrganizationId(companyId);
      const {data:user,error:userError}=await supabase.rpc('side_current_user_id');
      if(userError)throw userError;
      const userUuid=String(user||'');
      if(!userUuid)throw new Error('No se pudo identificar la cuenta autenticada.');
      const {data,error:queryError}=await supabase.from('side_28_notifications')
        .select('id,category,title,body,action_section,entity_id,read_at,created_at')
        .eq('organization_id',orgId).eq('recipient_user_id',userUuid).order('created_at',{ascending:false}).limit(100);
      if(queryError)throw new Error(`No se pudieron consultar las notificaciones. Ejecuta la migración SIDE 2.8.3: ${queryError.message}`);
      setOrganizationId(orgId);setUserId(userUuid);setRows((data||[]) as Notification[]);
    }catch(reason){setError(reason instanceof Error?reason.message:'No se pudieron cargar las notificaciones.');}
    finally{setLoading(false);}
  },[companyId]);

  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(!organizationId||!userId)return undefined;
    const channel=supabase.channel(`side-28-notifications-${userId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'side_28_notifications',filter:`recipient_user_id=eq.${userId}`},()=>{void load();})
      .subscribe();
    return()=>{void supabase.removeChannel(channel);};
  },[organizationId,userId,load]);

  async function markRead(row:Notification){
    if(row.read_at)return;
    setBusy(true);setError('');setNotice('');
    try{
      const {error:updateError}=await supabase.from('side_28_notifications').update({read_at:new Date().toISOString()}).eq('id',row.id);
      if(updateError)throw updateError;
      setRows(current=>current.map(item=>item.id===row.id?{...item,read_at:new Date().toISOString()}:item));
    }catch(reason){setError(reason instanceof Error?reason.message:'No se pudo marcar como leída.');}
    finally{setBusy(false);}
  }

  async function markAllRead(){
    if(!unread)return;
    setBusy(true);setError('');setNotice('');
    try{
      const now=new Date().toISOString();
      const {error:updateError}=await supabase.from('side_28_notifications').update({read_at:now}).eq('recipient_user_id',userId).is('read_at',null);
      if(updateError)throw updateError;
      setRows(current=>current.map(item=>item.read_at?item:{...item,read_at:now}));setNotice('Todas las notificaciones quedaron marcadas como leídas.');
    }catch(reason){setError(reason instanceof Error?reason.message:'No se pudieron marcar todas como leídas.');}
    finally{setBusy(false);}
  }

  if(loading)return <section className="card workspace28-loading"><Bell/> Cargando notificaciones…</section>;
  return <section className="workspace28">
    <header className="workspace28-hero"><div><span className="workspace28-eyebrow">CENTRO DE NOTIFICACIONES</span><h1>{companyName}</h1><p>Avisos de tareas, invitaciones y actividad del espacio colaborativo.</p></div><div className="workspace28-header-actions"><span className="workspace28-unread-count">{unread} sin leer</span><button type="button" className="secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button></div></header>
    {error&&<p className="notice error-notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
    <section className="card workspace28-panel">
      <div className="workspace28-notification-heading"><div className="section-title"><Bell/><h2>Actividad reciente</h2></div><button type="button" className="secondary small" disabled={busy||!unread} onClick={()=>void markAllRead()}><CheckCheck size={14}/> Marcar todas como leídas</button></div>
      <div className="workspace28-notifications">{rows.map(row=><article key={row.id} className={!row.read_at?'unread':''} onClick={()=>void markRead(row)}>
        <span className="workspace28-notification-dot" aria-hidden="true"/><div><div className="workspace28-notification-meta"><span>{categoryLabels[row.category]||row.category}</span><time>{dateTime(row.created_at)}</time></div><b>{row.title}</b><p>{row.body}</p></div>{row.read_at&&<span className="workspace28-read-label">Leída</span>}
      </article>)}{!rows.length&&<div className="workspace28-empty"><Bell size={30}/><b>No tienes notificaciones</b><span>Los avisos de colaboración aparecerán aquí cuando ocurran.</span></div>}</div>
    </section>
  </section>;
}
