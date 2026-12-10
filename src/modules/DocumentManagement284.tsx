import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FileText, FolderOpen, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './operational-284.css';

type Props = { companyId: number; companyName: string };
type DocumentRow = {
  id: string; title: string; description: string; category: string; file_name: string;
  storage_path: string; content_type: string; byte_size: number; created_by: string; created_at: string;
};
const categories = [
  ['general', 'General'], ['contracts', 'Contratos'], ['finance', 'Finanzas'],
  ['projects', 'Proyectos'], ['hr', 'Recursos humanos'], ['policies', 'Políticas'],
] as const;
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

export default function DocumentManagement284({ companyId, companyName }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [userId, setUserId] = useState('');
  const [canEdit, setCanEdit] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [rows, setRows] = useState<DocumentRow[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const [file, setFile] = useState<File | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      const [userResult, permissionResult, roleResult, docsResult] = await Promise.all([
        supabase.rpc('side_current_user_id'),
        supabase.rpc('side_28_is_workspace_editor', { p_organization_id: orgId }),
        supabase.rpc('side_28_is_workspace_manager', { p_organization_id: orgId }),
        supabase.from('side_284_documents').select('id,title,description,category,file_name,storage_path,content_type,byte_size,created_by,created_at').eq('organization_id', orgId).order('created_at', { ascending: false }),
      ]);
      if (userResult.error) throw userResult.error;
      if (permissionResult.error) throw permissionResult.error;
      if (roleResult.error) throw roleResult.error;
      if (docsResult.error) throw new Error(`No se pudieron cargar los documentos. Comprueba la migración 2.8.4: ${docsResult.error.message}`);
      setOrganizationId(orgId); setUserId(String(userResult.data || ''));
      setCanEdit(Boolean(permissionResult.data)); setCanManage(Boolean(roleResult.data));
      setRows((docsResult.data || []) as DocumentRow[]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el archivo documental.'); }
    finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!organizationId) return undefined;
    const channel = supabase.channel(`side-284-documents-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'side_284_documents', filter: `organization_id=eq.${organizationId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizationId, load]);

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!organizationId || !userId || !file || !title.trim()) return;
    if (file.size > 20 * 1024 * 1024) { setError('El archivo supera el límite de 20 MB.'); return; }
    setBusy(true); setError(''); setNotice('');
    const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-120) || 'documento';
    const path = `${organizationId}/${crypto.randomUUID()}-${safeName}`;
    try {
      const { data: documentRow, error: insertError } = await supabase.from('side_284_documents').insert({
        organization_id: organizationId, title: title.trim(), description: description.trim(), category,
        file_name: file.name, storage_path: path, content_type: file.type || 'application/octet-stream',
        byte_size: file.size, created_by: userId,
      }).select('id').single();
      if (insertError || !documentRow?.id) throw new Error(`No se pudo registrar el documento: ${insertError?.message || 'No se recibió el identificador.'}`);
      const { error: storageError } = await supabase.storage.from('side-company-documents').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
      if (storageError) {
        await supabase.from('side_284_documents').delete().eq('id', documentRow.id);
        throw new Error(`No se pudo subir el archivo: ${storageError.message}`);
      }
      setTitle(''); setDescription(''); setCategory('general'); setFile(null);
      const input = document.getElementById('side-284-document-file') as HTMLInputElement | null;
      if (input) input.value = '';
      await load(); setNotice('Documento guardado en el espacio privado de la empresa.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el documento.'); }
    finally { setBusy(false); }
  }

  async function downloadDocument(row: DocumentRow) {
    setBusy(true); setError('');
    try {
      const { data, error: signedError } = await supabase.storage.from('side-company-documents').createSignedUrl(row.storage_path, 60);
      if (signedError || !data?.signedUrl) throw signedError || new Error('No se pudo generar el enlace seguro.');
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo descargar el documento.'); }
    finally { setBusy(false); }
  }

  async function deleteDocument(row: DocumentRow) {
    if (!window.confirm(`¿Eliminar el documento “${row.title}”?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: storageError } = await supabase.storage.from('side-company-documents').remove([row.storage_path]);
      if (storageError) throw new Error(`No se pudo retirar el archivo del almacenamiento: ${storageError.message}`);
      const { error: deleteError } = await supabase.from('side_284_documents').delete().eq('id', row.id);
      if (deleteError) throw new Error(`El archivo se retiró, pero no se pudo borrar el registro: ${deleteError.message}`);
      await load(); setNotice('Documento eliminado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el documento.'); }
    finally { setBusy(false); }
  }

  const filteredRows = rows.filter(row => (filter === 'all' || row.category === filter)
    && `${row.title} ${row.description} ${row.file_name}`.toLowerCase().includes(query.toLowerCase()));

  return <section className="op284-page">
    <header className="op284-hero"><div><span className="op284-eyebrow">ORGANIZACIÓN Y CONTROL OPERATIVO</span><h1>Gestión documental</h1><p>Repositorio privado de {companyName}. Los archivos se almacenan en Supabase Storage y se consultan mediante enlaces temporales.</p></div><button className="secondary" type="button" onClick={() => void load()} disabled={loading || busy}><RefreshCw size={15}/> Actualizar</button></header>
    {error && <p className="notice error-notice" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
    <div className="op284-doc-layout">
      <section className="card op284-panel"><div className="section-title"><UploadCloud/><h2>Agregar documento</h2></div>
        {canEdit ? <form className="op284-form" onSubmit={uploadDocument}>
          <label>Nombre del documento<input required minLength={2} maxLength={180} value={title} onChange={event => setTitle(event.target.value)} placeholder="Ej. Contrato de proveedor"/></label>
          <label>Clasificación<select value={category} onChange={event => setCategory(event.target.value)}>{categories.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Descripción<textarea maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Información que ayude a identificar el archivo"/></label>
          <label>Archivo (máximo 20 MB)<input id="side-284-document-file" type="file" onChange={(event: ChangeEvent<HTMLInputElement>) => setFile(event.target.files?.[0] || null)}/></label>
          {file && <p className="op284-helper">{file.name} · {formatSize(file.size)}</p>}
          <button type="submit" disabled={busy || !file || !title.trim()}><UploadCloud size={16}/> Guardar documento</button>
        </form> : <p className="op284-readonly">Tu rol permite consultar documentos, pero no subir archivos.</p>}
        <p className="op284-helper">Los documentos no son públicos. La descarga utiliza enlaces firmados que vencen en 60 segundos.</p>
      </section>
      <section className="card op284-panel"><div className="op284-section-head"><div className="section-title"><FolderOpen/><h2>Archivo de la empresa</h2></div><span className="op284-count">{rows.length} archivos</span></div>
        <div className="op284-toolbar"><input aria-label="Buscar documentos" placeholder="Buscar por nombre o descripción" value={query} onChange={event => setQuery(event.target.value)}/><select aria-label="Filtrar documentos" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Todas las categorías</option>{categories.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        {loading ? <p className="muted">Cargando documentos…</p> : <div className="op284-record-list">{filteredRows.map(row => <article className="op284-record" key={row.id}><div className="op284-record-icon"><FileText size={20}/></div><div className="op284-record-main"><b>{row.title}</b><span>{categories.find(item => item[0] === row.category)?.[1] || row.category} · {row.file_name} · {formatSize(row.byte_size)}</span>{row.description && <p>{row.description}</p>}<small>{new Date(row.created_at).toLocaleString('es-MX')}</small></div><div className="op284-actions"><button type="button" className="secondary small" onClick={() => void downloadDocument(row)} disabled={busy}><Download size={14}/> Descargar</button>{(canManage || row.created_by === userId) && <button type="button" className="danger small" onClick={() => void deleteDocument(row)} disabled={busy} aria-label={`Eliminar ${row.title}`}><Trash2 size={14}/></button>}</div></article>)}{!filteredRows.length && <p className="op284-empty">{rows.length ? 'No hay documentos que coincidan con la búsqueda.' : 'Todavía no hay documentos registrados para esta empresa.'}</p>}</div>}
      </section>
    </div>
  </section>;
}
