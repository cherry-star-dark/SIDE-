import React, { useCallback, useEffect, useState } from 'react';
import { FileText, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import './policies-center-26.css';
type Policy={policy_id:string;policy_key:string;title:string;version_number:number;content_markdown:string;requires_acceptance:boolean;accepted_at:string|null;published_at:string|null};
const labels:Record<string,string>={terms:'Términos y condiciones',privacy:'Aviso de privacidad',acceptable_use:'Política de uso aceptable',restrictions:'Política de restricciones'};
export default function PoliciesCenter26(){
 const [rows,setRows]=useState<Policy[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const load=useCallback(async()=>{setLoading(true);setError('');try{const {data,error:e}=await supabase.rpc('side_26_list_published_policies');if(e)throw e;setRows((data||[]) as Policy[]);}catch(e){setError(e instanceof Error?e.message:'No se pudieron cargar las políticas.');}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 async function accept(row:Policy){if(!window.confirm(`Confirmas que leíste y aceptas ${row.title}, versión ${row.version_number}?`))return;setBusy(true);setError('');setNotice('');try{const {error:e}=await supabase.rpc('side_26_accept_policy',{p_policy_id:row.policy_id});if(e)throw e;setNotice(`Aceptación registrada para ${row.title}.`);await load();}catch(e){setError(e instanceof Error?e.message:'No se pudo registrar la aceptación.');}finally{setBusy(false);}}
 if(loading)return <section className="card side26-public-loading">Cargando documentos publicados…</section>;
 return <section className="side26-policies"><header><div className="side26-public-icon"><ShieldCheck/></div><div><span>INFORMACIÓN DE LA PLATAFORMA</span><h1>Políticas, restricciones y términos</h1><p>Consulta las versiones publicadas por el administrador de SIDE y registra tu aceptación.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={busy}><RefreshCw size={15}/> Actualizar</button></header>
 {error&&<p className="notice error-notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
 {!rows.length&&<section className="card"><p>El administrador todavía no ha publicado documentos legales. Los borradores no se muestran como políticas vigentes.</p></section>}
 {rows.map(row=><article className="card side26-policy-card" key={row.policy_id}><div className="side26-policy-meta"><FileText/><span>{labels[row.policy_key]||row.policy_key} · Versión {row.version_number}</span><span>{row.accepted_at?'Aceptada':'Pendiente de aceptación'}</span></div><h2>{row.title}</h2><div className="side26-policy-content">{row.content_markdown}</div><footer><small>Publicada: {row.published_at?new Date(row.published_at).toLocaleDateString('es-MX'):'—'}</small>{row.requires_acceptance&&<button type="button" disabled={busy||Boolean(row.accepted_at)} onClick={()=>void accept(row)}>{row.accepted_at?<><CheckCircle2 size={15}/> Aceptada</>:'He leído y acepto'}</button>}</footer></article>)}
 <p className="side26-legal-note">Los documentos mostrados son las versiones publicadas en SIDE. Las políticas legales deben revisarse y mantenerse actualizadas por el responsable de la plataforma.</p>
 </section>;
}
