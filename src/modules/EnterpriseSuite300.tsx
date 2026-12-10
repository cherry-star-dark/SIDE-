import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity, AlertTriangle, Archive, ArrowDownToLine, ArrowUpFromLine, BadgeCheck, Building2,
  CalendarClock, CheckCircle2, CircleHelp, Cloud, Database, Download, FileSpreadsheet,
  FileUp, HardDrive, History, KeyRound, ListChecks, LoaderCircle, Package, Plus, RefreshCw,
  Save, Search, Settings2, ShieldCheck, Store, Target, Trash2, Users, Warehouse, X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import { readXlsxWorkbook, normalizeExcelHeader } from './xlsx-reader';
import './enterprise-suite-300.css';

type SuiteTab = 'security' | 'backups' | 'imports' | 'portal' | 'inventory' | 'objectives' | 'settings' | 'health';
type Props = { companyId: number; companyName: string; currency: string };
type Member = { user_id: string; email: string; role: string };
type InventoryItem = { id: string; sku: string; name: string; category: string; unit: string; min_stock: number; stock_on_hand: number; unit_cost: number; is_active: boolean };
type BusinessObjective = { id: string; title: string; description: string; owner_name: string; category: string; target_value: number | null; current_value: number; unit: string; due_date: string | null; status: string };
type ExternalContact = { id: string; contact_type: 'customer' | 'supplier'; display_name: string; email: string; company_name: string; status: string };
type PortalEntry = { id: string; contact_id: string; entry_type: string; title: string; body: string; reference_code: string; status: string; visible_to_external: boolean; created_at: string };
type BackupRow = { id: string; archive_name: string; record_count: number; byte_size: number; created_at: string; snapshot_sha256: string };
type ParsedImport = { headers: string[]; rows: Record<string, string>[]; errors: string[]; sheetName: string };

const tabs: { id: SuiteTab; label: string; description: string; icon: typeof ShieldCheck }[] = [
  { id: 'security', label: 'Seguridad', description: 'Accesos y revisiones', icon: ShieldCheck },
  { id: 'backups', label: 'Respaldos', description: 'Copias y recuperación', icon: Archive },
  { id: 'imports', label: 'Importación', description: 'Excel y CSV', icon: FileSpreadsheet },
  { id: 'portal', label: 'Portal externo', description: 'Clientes y proveedores', icon: Store },
  { id: 'inventory', label: 'Inventarios', description: 'Existencias y movimientos', icon: Warehouse },
  { id: 'objectives', label: 'Objetivos', description: 'Metas y resultados', icon: Target },
  { id: 'settings', label: 'Configuración', description: 'Parámetros empresariales', icon: Settings2 },
  { id: 'health', label: 'Salud de SIDE', description: 'Estado de servicios', icon: Activity },
];

function formatDate(value?: string | null) {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
}
function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}
function downloadText(name: string, text: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function sha256File(file: File) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(hash)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function makeToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function parseCsv(source: string): string[][] {
  const clean = source.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const countSeparator = (separator: string) => { let count = 0; let quoted = false; for (let i=0;i<firstLine.length;i+=1) { if (firstLine[i] === '"') { if (quoted && firstLine[i+1] === '"') i+=1; else quoted=!quoted; } else if (firstLine[i] === separator && !quoted) count+=1; } return count; };
  const separator = countSeparator(';') > countSeparator(',') ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (char === '"') {
      if (quoted && clean[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = !quoted;
    } else if (char === separator && !quoted) { row.push(field); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field); if (row.some(value => value.trim() !== '')) rows.push(row);
  if (quoted) throw new Error('El CSV contiene un campo entre comillas que no está cerrado.');
  return rows;
}
async function parseImportFile(file: File): Promise<ParsedImport> {
  if (file.size > 15 * 1024 * 1024) throw new Error('El archivo supera el límite de 15 MB.');
  let matrix: string[][]; let sheetName = 'CSV';
  if (file.name.toLowerCase().endsWith('.xlsx')) {
    const workbook = await readXlsxWorkbook(file); sheetName = workbook[0].name; matrix = workbook[0].rows;
  } else if (file.name.toLowerCase().endsWith('.csv')) {
    matrix = parseCsv(await file.text());
  } else throw new Error('Formato no compatible. Selecciona un archivo CSV o XLSX.');
  if (matrix.length < 2) throw new Error('El archivo debe incluir encabezados y al menos una fila de datos.');
  const headers = matrix[0].map((header, index) => normalizeExcelHeader(header) || `columna ${index + 1}`);
  if (new Set(headers).size !== headers.length) throw new Error('Hay encabezados duplicados. Corrígelos antes de importar.');
  if (headers.length > 80 || matrix.length > 10001) throw new Error('El archivo supera el límite de 80 columnas o 10,000 filas.');
  const rows: Record<string, string>[] = [];
  for (const raw of matrix.slice(1)) {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => { record[header] = String(raw[index] ?? '').trim(); });
    if (Object.values(record).some(value => value !== '')) rows.push(record);
  }
  if (!rows.length) throw new Error('No se encontraron filas con datos.');
  return { headers, rows, errors: [], sheetName };
}

export default function EnterpriseSuite300({ companyId, companyName, currency }: Props) {
  const [tab, setTab] = useState<SuiteTab>('security');
  const [organizationId, setOrganizationId] = useState('');
  const [userId, setUserId] = useState('');
  const [isManager, setIsManager] = useState(false);
  const [isEditor, setIsEditor] = useState(false);
  const [restorePending, setRestorePending] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [objectives, setObjectives] = useState<BusinessObjective[]>([]);
  const [contacts, setContacts] = useState<ExternalContact[]>([]);
  const [portalEntries, setPortalEntries] = useState<PortalEntry[]>([]);
  const [settings, setSettings] = useState({ legal_name: '', tax_id: '', timezone: 'America/Merida', start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] as number[], notifications: true, weekly_summary: true, date_format: 'dd/MM/yyyy' });
  const [healthRows, setHealthRows] = useState<{ label: string; status: 'ok' | 'warning' | 'error'; detail: string }[]>([]);
  const [parsedFile, setParsedFile] = useState<File | null>(null);
  const [parsedImport, setParsedImport] = useState<ParsedImport | null>(null);
  const [importDataset, setImportDataset] = useState('general');
  const [productForm, setProductForm] = useState({ sku: '', name: '', category: 'general', unit: 'pieza', min_stock: '0', unit_cost: '0' });
  const [movementForm, setMovementForm] = useState({ item_id: '', movement_type: 'inbound', quantity: '1', note: '' });
  const [objectiveForm, setObjectiveForm] = useState({ title: '', description: '', owner_name: '', category: 'general', target_value: '', current_value: '0', unit: '%', due_date: '' });
  const [progressForm, setProgressForm] = useState({ objective_id: '', new_value: '', note: '' });
  const [contactForm, setContactForm] = useState({ contact_type: 'customer', display_name: '', email: '', company_name: '' });
  const [portalForm, setPortalForm] = useState({ contact_id: '', entry_type: 'service_update', title: '', body: '', reference_code: '', visible_to_external: true });
  const [inviteCode, setInviteCode] = useState('');
  const [redeemedPortal, setRedeemedPortal] = useState<{ organization_id: string; contact_id: string; contact_name: string } | null>(null);
  const [externalEntries, setExternalEntries] = useState<PortalEntry[]>([]);

  const flash = (message: string) => { setNotice(message); setError(''); };
  const fail = (reason: unknown, fallback: string) => { setError(reason instanceof Error ? reason.message : fallback); setNotice(''); };
  const refresh = useCallback(async (orgId: string) => {
    if (!orgId) return;
    setLoading(true); setError('');
    try {
      const [memberResult, roleResult, editResult, reviewResult, backupResult, itemResult, objectiveResult, contactResult, entryResult, settingResult] = await Promise.all([
        supabase.rpc('side_28_list_workspace_members', { p_organization_id: orgId }),
        supabase.rpc('side_28_is_workspace_manager', { p_organization_id: orgId }),
        supabase.rpc('side_28_is_workspace_editor', { p_organization_id: orgId }),
        supabase.from('side_300_access_reviews').select('id,member_count,review_note,created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(20),
        supabase.from('side_300_backup_archives').select('id,archive_name,record_count,byte_size,created_at,snapshot_sha256').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(30),
        supabase.from('side_300_inventory_items').select('id,sku,name,category,unit,min_stock,stock_on_hand,unit_cost,is_active').eq('organization_id', orgId).eq('is_active', true).order('name').limit(1000),
        supabase.from('side_300_business_objectives').select('id,title,description,owner_name,category,target_value,current_value,unit,due_date,status').eq('organization_id', orgId).order('due_date', { ascending: true }).limit(500),
        supabase.from('side_300_external_contacts').select('id,contact_type,display_name,email,company_name,status').eq('organization_id', orgId).order('display_name').limit(500),
        supabase.from('side_300_portal_entries').select('id,contact_id,entry_type,title,body,reference_code,status,visible_to_external,created_at').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(500),
        supabase.from('side_300_org_settings').select('legal_name,tax_id,timezone,working_hours,preferences').eq('organization_id', orgId).maybeSingle(),
      ]);
      const firstError = [memberResult.error, roleResult.error, editResult.error, reviewResult.error, backupResult.error, itemResult.error, objectiveResult.error, contactResult.error, entryResult.error, settingResult.error].find(Boolean);
      if (firstError) throw firstError;
      const manager = roleResult.data === true;
      setIsManager(manager);
      setIsEditor(editResult.data === true);
      setMembers(Array.isArray(memberResult.data) ? memberResult.data as Member[] : []);
      setReviews(manager ? (reviewResult.data || []) : []);
      setBackups(manager ? (backupResult.data || []) : []);
      setItems(itemResult.data || []);
      setObjectives(objectiveResult.data || []); setContacts(contactResult.data || []); setPortalEntries(entryResult.data || []);
      if (settingResult.data) {
        const s = settingResult.data as any; const hours = s.working_hours || {}; const prefs = s.preferences || {};
        setSettings({ legal_name: s.legal_name || '', tax_id: s.tax_id || '', timezone: s.timezone || 'America/Merida', start: hours.start || '09:00', end: hours.end || '18:00', days: Array.isArray(hours.days) ? hours.days : [1,2,3,4,5], notifications: prefs.notifications !== false, weekly_summary: prefs.weekly_summary !== false, date_format: prefs.date_format || 'dd/MM/yyyy' });
      }
    } catch (reason) { fail(reason, 'No se pudo cargar el Centro Empresarial 3.0. Comprueba que la migración 3.0 esté instalada.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true); setError('');
      try {
        const [orgIdResult, userResult] = await Promise.all([
          getSupabaseOrganizationId(companyId), supabase.rpc('side_current_user_id'),
        ]);
        if (!userResult.data) throw new Error('No se pudo identificar tu usuario SIDE. Cierra sesión y vuelve a entrar.');
        if (!active) return;
        setOrganizationId(orgIdResult); setUserId(String(userResult.data));
        await refresh(orgIdResult);
      } catch (reason) { if (active) fail(reason, 'No se pudo resolver la organización actual.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [companyId]);

  async function registerReview() {
    if (!organizationId || !userId || !isManager) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_300_access_reviews').insert({ organization_id: organizationId, reviewed_by: userId, member_count: members.length, review_note: 'Revisión manual de accesos desde SIDE 3.0.0.', roster_snapshot: members.map(member => ({ user_id: member.user_id, email: member.email, role: member.role })) });
      if (insertError) throw insertError;
      await refresh(organizationId); flash('La revisión de acceso quedó registrada. La lista revisada se conserva en el historial.');
    } catch (reason) { fail(reason, 'No se pudo registrar la revisión de acceso. Se requiere rol de propietario, administrador o gerente.'); }
    finally { setBusy(false); }
  }

  async function createBackup() {
    if (!organizationId || !userId || !isManager) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const tables = ['side_300_inventory_items','side_300_inventory_movements','side_300_business_objectives','side_300_objective_updates','side_300_external_contacts','side_300_portal_entries','side_300_org_settings'];
      const snapshotTables: Record<string, any[]> = {};
      for (const table of tables) {
        const { data, error: queryError } = await supabase.from(table as any).select('*').eq('organization_id', organizationId).limit(10000);
        if (queryError) throw new Error(`No se pudo respaldar ${table}: ${queryError.message}`);
        snapshotTables[table] = (data || []) as any[];
      }
      const snapshot = { product: 'SIDE', version: '3.0.0', organization_id: organizationId, created_at: new Date().toISOString(), tables: snapshotTables, limitations: ['Este respaldo cubre los módulos SIDE 3.0 de inventario, objetivos, portal externo y configuración empresarial.', 'No sustituye el respaldo administrado de Supabase.', 'No incluye autenticación, sesiones, tokens de licencia, invitaciones activas, lotes de importación en staging, archivos binarios de Storage ni registros de módulos anteriores.'] };
      const serialized = JSON.stringify(snapshot);
      const bytes = new TextEncoder().encode(serialized).length;
      if (bytes > 10 * 1024 * 1024) throw new Error('El respaldo supera 10 MB. Exporta por periodo o solicita un respaldo administrado de Supabase.');
      const digest = await sha256(serialized);
      const count = Object.values(snapshotTables).reduce((sum, rows) => sum + rows.length, 0);
      const name = `SIDE-${companyName.replace(/[^a-z0-9]+/gi, '-')}-backup-${new Date().toISOString().slice(0,10)}.json`;
      const { error: insertError } = await supabase.from('side_300_backup_archives').insert({ organization_id: organizationId, archive_name: name, schema_version: '3.0.0', snapshot, snapshot_sha256: digest, record_count: count, byte_size: bytes, created_by: userId });
      if (insertError) throw insertError;
      downloadText(name, serialized);
      await refresh(organizationId); flash(`Respaldo lógico SIDE 3.0 creado: ${count.toLocaleString()} registros. Huella SHA-256 calculada; no sustituye un respaldo completo de Supabase.`);
    } catch (reason) { fail(reason, 'No se pudo crear el respaldo.'); }
    finally { setBusy(false); }
  }

  async function restoreBackup(backupId: string) {
    if (!organizationId || !isManager || !backupId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: restoreError } = await supabase.rpc('side_300_restore_archive', { p_organization_id: organizationId, p_archive_id: backupId });
      if (restoreError) throw restoreError;
      setRestorePending('');
      await refresh(organizationId); flash(`Recuperación terminada. Filas recuperadas sin sobrescribir registros existentes: ${data?.restored_rows ?? 0}.`);
    } catch (reason) { fail(reason, 'No se pudo recuperar el respaldo. Comprueba permisos y compatibilidad.'); }
    finally { setBusy(false); setRestorePending(''); }
  }

  async function validateImport(file: File) {
    setParsedFile(file); setParsedImport(null); setError(''); setNotice('');
    try {
      const parsed = await parseImportFile(file);
      if (importDataset === 'inventory') {
        const required = ['sku','name'];
        const missing = required.filter(key => !parsed.headers.includes(key));
        if (missing.length) throw new Error(`Para inventario faltan columnas: ${missing.join(', ')}. Encabezados requeridos: sku, name. Opcionales: category, unit, min stock, unit cost.`);
      }
      setParsedImport(parsed); flash(`Vista previa lista: ${parsed.rows.length.toLocaleString()} filas y ${parsed.headers.length} columnas en ${parsed.sheetName}.`);
    } catch (reason) { fail(reason, 'No se pudo leer el archivo.'); }
  }

  async function commitImport() {
    if (!parsedFile || !parsedImport || !organizationId || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const fileHash = await sha256File(parsedFile);
      const rows = parsedImport.rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [normalizeExcelHeader(key).replace(/\s+/g,'_'), value])));
      const { data, error: rpcError } = await supabase.rpc('side_300_commit_import', { p_organization_id: organizationId, p_dataset_key: importDataset, p_source_file_name: parsedFile.name, p_source_sha256: fileHash, p_rows: rows });
      if (rpcError) throw rpcError;
      setParsedImport(null); setParsedFile(null); await refresh(organizationId);
      const batchLabel = String(data?.batch_id || '').slice(0,8);
      if (data?.status === 'review_required') flash(`Lote ${batchLabel} guardado en staging para revisión. ${data?.row_count ?? rows.length} filas; no se modificaron saldos ni registros operativos.`);
      else flash(`Importación aplicada al conjunto ${importDataset}. Lote ${batchLabel} · ${data?.row_count ?? rows.length} filas.`);
    } catch (reason) { fail(reason, 'No se pudo confirmar la importación.'); }
    finally { setBusy(false); }
  }

  async function addInventoryItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !userId || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_300_inventory_items').insert({ organization_id: organizationId, sku: productForm.sku.trim(), name: productForm.name.trim(), category: productForm.category.trim() || 'general', unit: productForm.unit.trim() || 'pieza', min_stock: Number(productForm.min_stock), unit_cost: Number(productForm.unit_cost), created_by: userId });
      if (insertError) throw insertError;
      setProductForm({ sku: '', name: '', category: 'general', unit: 'pieza', min_stock: '0', unit_cost: '0' }); await refresh(organizationId); flash('Artículo registrado en el inventario.');
    } catch (reason) { fail(reason, 'No se pudo guardar el artículo. Comprueba que el SKU no esté duplicado.'); }
    finally { setBusy(false); }
  }

  async function recordMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !movementForm.item_id || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('side_300_record_inventory_movement', { p_organization_id: organizationId, p_item_id: movementForm.item_id, p_movement_type: movementForm.movement_type, p_quantity: Number(movementForm.quantity), p_note: movementForm.note });
      if (rpcError) throw rpcError;
      setMovementForm({ item_id: '', movement_type: 'inbound', quantity: '1', note: '' }); await refresh(organizationId); flash('Movimiento registrado y existencias actualizadas de forma transaccional.');
    } catch (reason) { fail(reason, 'No se pudo registrar el movimiento.'); }
    finally { setBusy(false); }
  }

  async function addObjective(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !userId || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_300_business_objectives').insert({ organization_id: organizationId, title: objectiveForm.title.trim(), description: objectiveForm.description.trim(), owner_name: objectiveForm.owner_name.trim(), category: objectiveForm.category, target_value: objectiveForm.target_value ? Number(objectiveForm.target_value) : null, current_value: Number(objectiveForm.current_value || 0), unit: objectiveForm.unit.trim() || '%', due_date: objectiveForm.due_date || null, created_by: userId });
      if (insertError) throw insertError;
      setObjectiveForm({ title: '', description: '', owner_name: '', category: 'general', target_value: '', current_value: '0', unit: '%', due_date: '' }); await refresh(organizationId); flash('Objetivo empresarial creado.');
    } catch (reason) { fail(reason, 'No se pudo crear el objetivo.'); }
    finally { setBusy(false); }
  }

  async function updateObjective(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!progressForm.objective_id || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('side_300_update_objective_progress', { p_objective_id: progressForm.objective_id, p_new_value: Number(progressForm.new_value), p_note: progressForm.note });
      if (rpcError) throw rpcError;
      setProgressForm({ objective_id: '', new_value: '', note: '' }); await refresh(organizationId); flash('Progreso actualizado y registrado en el historial del objetivo.');
    } catch (reason) { fail(reason, 'No se pudo actualizar el progreso.'); }
    finally { setBusy(false); }
  }

  async function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !userId || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_300_external_contacts').insert({ organization_id: organizationId, contact_type: contactForm.contact_type, display_name: contactForm.display_name.trim(), email: contactForm.email.trim().toLowerCase(), company_name: contactForm.company_name.trim(), created_by: userId });
      if (insertError) throw insertError;
      setContactForm({ contact_type: 'customer', display_name: '', email: '', company_name: '' }); await refresh(organizationId); flash('Contacto externo registrado. Ya puedes crear una invitación privada.');
    } catch (reason) { fail(reason, 'No se pudo registrar el contacto.'); }
    finally { setBusy(false); }
  }

  async function createExternalInvite(contact: ExternalContact) {
    if (!organizationId || !userId || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const token = makeToken(); const tokenHash = await sha256(token);
      const hint = token.slice(-6); const expires = new Date(Date.now() + 7 * 86400000).toISOString();
      const { error: insertError } = await supabase.from('side_300_external_invites').insert({ organization_id: organizationId, contact_id: contact.id, invited_email: contact.email.toLowerCase(), token_hash: tokenHash, token_hint: hint, invited_by: userId, expires_at: expires });
      if (insertError) throw insertError;
      await navigator.clipboard?.writeText(token).catch(() => undefined);
      await refresh(organizationId); flash(`Invitación creada para ${contact.email}. Código: ${token}. Se intentó copiar al portapapeles; entrégalo al destinatario por un canal seguro.`);
    } catch (reason) { fail(reason, 'No se pudo crear la invitación.'); }
    finally { setBusy(false); }
  }

  async function addPortalEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !userId || !portalForm.contact_id || !isEditor) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: insertError } = await supabase.from('side_300_portal_entries').insert({ organization_id: organizationId, ...portalForm, created_by: userId, status: 'published' });
      if (insertError) throw insertError;
      setPortalForm({ contact_id: '', entry_type: 'service_update', title: '', body: '', reference_code: '', visible_to_external: true }); await refresh(organizationId); flash('Actualización creada en el portal. Solo el contacto asignado podrá consultar entradas publicadas y visibles.');
    } catch (reason) { fail(reason, 'No se pudo publicar la actualización externa.'); }
    finally { setBusy(false); }
  }

  async function redeemExternalInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!inviteCode.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_300_redeem_external_invite', { p_token: inviteCode.trim() });
      if (rpcError) throw rpcError;
      const access = data as { organization_id: string; contact_id: string; contact_name: string };
      setRedeemedPortal(access);
      const { data: rows, error: entriesError } = await supabase.from('side_300_portal_entries').select('id,contact_id,entry_type,title,body,reference_code,status,visible_to_external,created_at').eq('organization_id', access.organization_id).eq('contact_id', access.contact_id).eq('status', 'published').eq('visible_to_external', true).order('created_at', { ascending: false });
      if (entriesError) throw entriesError;
      setExternalEntries(rows || []); flash(`Acceso externo aceptado. Bienvenido al portal de ${access.contact_name}.`);
    } catch (reason) { fail(reason, 'No se pudo aceptar la invitación. Inicia sesión con el correo exacto al que se envió.'); }
    finally { setBusy(false); }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!organizationId || !userId || !isManager) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: upsertError } = await supabase.from('side_300_org_settings').upsert({ organization_id: organizationId, legal_name: settings.legal_name.trim(), tax_id: settings.tax_id.trim(), timezone: settings.timezone, working_hours: { start: settings.start, end: settings.end, days: settings.days }, preferences: { notifications: settings.notifications, weekly_summary: settings.weekly_summary, date_format: settings.date_format }, updated_by: userId });
      if (upsertError) throw upsertError;
      flash('Configuración empresarial guardada. Los datos principales de la organización y sus licencias no se modificaron.');
    } catch (reason) { fail(reason, 'No se pudo guardar la configuración. Esta acción requiere permisos de propietario, administrador o gerente.'); }
    finally { setBusy(false); }
  }

  async function runHealthCheck() {
    if (!organizationId) return;
    setBusy(true); setHealthRows([]); setError(''); setNotice('');
    const results: { label: string; status: 'ok' | 'warning' | 'error'; detail: string }[] = [];
    try {
      const session = await supabase.auth.getSession();
      results.push({ label: 'Sesión de autenticación', status: session.data.session ? 'ok' : 'error', detail: session.data.session ? `Sesión activa para ${session.data.session.user.email || 'usuario autenticado'}.` : 'No hay una sesión activa de Supabase.' });
      const user = await supabase.rpc('side_current_user_id');
      results.push({ label: 'Vinculación de cuenta SIDE', status: user.data ? 'ok' : 'error', detail: user.data ? 'La sesión se vincula con un usuario interno SIDE.' : (user.error?.message || 'No se pudo resolver el usuario interno.') });
      const member = await supabase.rpc('side_is_org_member', { p_organization_id: organizationId });
      results.push({ label: 'Membresía de organización', status: member.data === true ? 'ok' : 'error', detail: member.data === true ? 'La cuenta pertenece a la organización actual.' : (member.error?.message || 'La cuenta no tiene membresía activa.') });
      const schema = await supabase.rpc('side_300_health_summary', { p_organization_id: organizationId });
      const health = (schema.data || {}) as { schema_300?: boolean; functions_300?: boolean; pgcrypto_available?: boolean };
      results.push({ label: 'Tablas y seguridad RLS 3.0', status: !schema.error && health.schema_300 ? 'ok' : 'error', detail: schema.error?.message || (health.schema_300 ? 'Las 13 tablas del paquete 3.0 están presentes con RLS activo.' : 'Faltan tablas o alguna tabla no tiene RLS activo.') });
      results.push({ label: 'Funciones de SIDE 3.0', status: !schema.error && health.functions_300 ? 'ok' : 'error', detail: schema.error?.message || (health.functions_300 ? 'Las funciones RPC del paquete 3.0 están disponibles.' : 'Faltan funciones RPC del paquete 3.0.') });
      results.push({ label: 'Hash seguro de invitaciones', status: !schema.error && health.pgcrypto_available ? 'ok' : 'error', detail: schema.error?.message || (health.pgcrypto_available ? 'La función pgcrypto digest está disponible.' : 'No se encuentra extensions.digest de pgcrypto.') });
      const inventory = await supabase.from('side_300_inventory_items').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId);
      results.push({ label: 'Acceso a inventarios', status: inventory.error ? 'warning' : 'ok', detail: inventory.error ? inventory.error.message : `${inventory.count ?? 0} artículos consultables bajo RLS.` });
      const objectivesCheck = await supabase.from('side_300_business_objectives').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId);
      results.push({ label: 'Acceso a objetivos', status: objectivesCheck.error ? 'warning' : 'ok', detail: objectivesCheck.error ? objectivesCheck.error.message : `${objectivesCheck.count ?? 0} objetivos consultables bajo RLS.` });
      setHealthRows(results);
      if (results.some(row => row.status === 'error')) setError('Se detectaron componentes que requieren atención. Revisa el detalle antes de usar funciones administrativas.');
      else flash('Comprobación terminada. Los servicios comprobados responden para esta sesión y organización.');
    } catch (reason) { fail(reason, 'No se pudo completar el diagnóstico.'); }
    finally { setBusy(false); }
  }

  const lowStock = useMemo(() => items.filter(item => Number(item.min_stock) > 0 && Number(item.stock_on_hand) <= Number(item.min_stock)), [items]);
  const objectiveCompletion = useMemo(() => objectives.length ? Math.round(objectives.filter(item => item.status === 'completed').length / objectives.length * 100) : 0, [objectives]);

  const content = (() => {
    switch (tab) {
      case 'security': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">CONTROL DE ACCESO</span><h2>Seguridad empresarial</h2><p>Consulta integrantes, roles actuales y deja constancia de revisiones periódicas de acceso.</p></div><button className="side300-button secondary" onClick={() => void refresh(organizationId)} disabled={loading}><RefreshCw size={15}/> Actualizar</button></div>
        <div className="side300-stat-grid"><div className="side300-stat"><span>Miembros activos</span><b>{members.length}</b></div><div className="side300-stat"><span>Revisiones registradas</span><b>{reviews.length}</b></div><div className="side300-stat"><span>Roles de administración</span><b>{members.filter(m => ['owner','admin','manager'].includes(m.role)).length}</b></div></div>
        <section className="side300-card"><div className="side300-card-head"><div><h3>Integrantes y roles</h3><p>La lista procede de la función segura de membresía de SIDE. {isManager ? 'Tienes permisos administrativos.' : 'Acceso de consulta.'}</p></div>{isManager && <button className="side300-button" disabled={busy} onClick={() => void registerReview()}><ShieldCheck size={15}/> Registrar revisión de acceso</button>}</div>
          {members.length ? <div className="side300-table-wrap"><table className="side300-table"><thead><tr><th>Cuenta</th><th>Rol colaborativo</th><th>Acceso</th></tr></thead><tbody>{members.map(member => <tr key={member.user_id}><td>{member.email}</td><td>{member.role}</td><td><span className="side300-pill good">Activo</span></td></tr>)}</tbody></table></div> : <p className="side300-empty">No se devolvieron integrantes o la cuenta no tiene permiso para consultar la lista.</p>}
        </section>
        <section className="side300-card"><h3>Historial de revisiones</h3>{reviews.map(review => <div className="side300-list-row" key={review.id}><div><b>{review.member_count} integrantes revisados</b><span>{review.review_note || 'Revisión de accesos'}</span></div><time>{formatDate(review.created_at)}</time></div>)}{!reviews.length && <p className="side300-empty">{isManager ? 'Todavía no hay revisiones registradas.' : 'El historial de revisiones solo está disponible para propietarios, administradores y gerentes.'}</p>}</section>
        {!isEditor && <p className="side300-note">Tu rol tiene permisos de consulta. Para registrar o modificar información solicita acceso de colaborador o administrador al propietario.</p>}
        <p className="side300-note"><ShieldCheck size={16}/> SIDE muestra roles y revisiones. La revocación administrativa de sesiones de Supabase requiere un servicio backend con privilegios y no se ejecuta desde este cliente.</p>
      </>;
      case 'backups': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">CONTINUIDAD OPERATIVA</span><h2>Respaldos y recuperación</h2><p>Genera un respaldo lógico de inventarios, objetivos, contactos del portal y configuración 3.0. Se guarda en Supabase y descarga un archivo JSON con huella SHA-256 calculada. Incluye hasta 10,000 filas por tabla.</p></div>{isManager && <button className="side300-button" disabled={busy} onClick={() => void createBackup()}><Archive size={15}/> Crear respaldo</button>}</div>
        <div className="side300-callout"><AlertTriangle size={18}/><span>Este es un respaldo lógico parcial de los módulos SIDE 3.0. No incluye staging de importaciones, documentos binarios, proyectos anteriores, autenticación, sesiones ni tokens de licencia. No sustituye los respaldos administrados de Supabase Database y Storage.</span></div>
        <section className="side300-card"><h3>Respaldos disponibles</h3>{backups.map(backup => <div className="side300-list-row" key={backup.id}><div><b>{backup.archive_name}</b><span>{backup.record_count.toLocaleString()} registros · {formatBytes(Number(backup.byte_size))} · SHA-256 {backup.snapshot_sha256.slice(0,12)}…</span><time>{formatDate(backup.created_at)}</time></div>{isManager && (restorePending===backup.id ? <div className="side300-restore-confirm"><span>Se insertarán únicamente registros faltantes de los módulos 3.0 compatibles. No se eliminarán ni sobrescribirán registros existentes.</span><button className="side300-button danger" disabled={busy} onClick={() => void restoreBackup(backup.id)}><History size={15}/> Confirmar recuperación</button><button className="side300-button secondary" type="button" disabled={busy} onClick={() => setRestorePending('')}>Cancelar</button></div> : <button className="side300-button secondary" disabled={busy} onClick={() => setRestorePending(backup.id)}><History size={15}/> Preparar recuperación</button>)}</div>)}{!backups.length && <p className="side300-empty">{isManager ? 'No hay respaldos guardados para esta organización.' : 'Los respaldos y su recuperación están disponibles para propietarios, administradores y gerentes.'}</p>}</section>
        <p className="side300-note"><Cloud size={16}/> La recuperación agrega únicamente registros faltantes de inventarios, objetivos, contactos y entradas del portal. No elimina ni sobrescribe registros existentes; tampoco restaura archivos binarios o invitaciones secretas.</p>
      </>;
      case 'imports': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">ENTRADA CONTROLADA DE INFORMACIÓN</span><h2>Importación de datos</h2><p>Valida archivos CSV o XLSX antes de guardarlos. El sistema conserva el archivo de origen mediante su huella SHA-256.</p></div></div>
        <section className="side300-card"><form className="side300-form" onSubmit={event => { event.preventDefault(); void commitImport(); }}>
          <label>Tipo de conjunto<select value={importDataset} onChange={event => { setImportDataset(event.target.value); setParsedImport(null); setParsedFile(null); }}><option value="general">Datos generales (staging)</option><option value="inventory">Catálogo de inventario</option><option value="customers">Clientes (contactos externos)</option><option value="suppliers">Proveedores (contactos externos)</option><option value="finance">Finanzas (staging)</option><option value="operations">Operaciones (staging)</option></select></label>
          <label>Archivo CSV o XLSX<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { const file = event.target.files?.[0]; if (file) void validateImport(file); }}/></label>
          <div className="side300-form-actions"><button type="submit" className="side300-button" disabled={busy || !isEditor || !parsedImport || !parsedFile}><FileUp size={15}/> Confirmar importación</button>{parsedFile && <button type="button" className="side300-button secondary" onClick={() => { setParsedFile(null); setParsedImport(null); }}>Limpiar</button>}</div>
        </form>
        {parsedImport && <div className="side300-preview"><div className="side300-card-head"><div><h3>Vista previa</h3><p>{parsedFile?.name} · Hoja: {parsedImport.sheetName} · {parsedImport.rows.length} filas</p></div><span className="side300-pill good">Validado</span></div><div className="side300-table-wrap"><table className="side300-table"><thead><tr>{parsedImport.headers.slice(0,8).map(header => <th key={header}>{header}</th>)}</tr></thead><tbody>{parsedImport.rows.slice(0,8).map((row,index) => <tr key={index}>{parsedImport.headers.slice(0,8).map(header => <td key={header}>{row[header] || '—'}</td>)}</tr>)}</tbody></table></div>
          {importDataset==='inventory' && <p className="side300-note">Para inventario se requieren las columnas SKU y nombre. La importación actualiza catálogo y mínimos; las existencias iniciales deben registrarse como movimientos para conservar trazabilidad.</p>}
          {['customers','suppliers'].includes(importDataset) && <p className="side300-note">Este conjunto crea o actualiza contactos del portal por correo y tipo. Requiere nombre y correo electrónico válidos.</p>}
          {['general','finance','operations'].includes(importDataset) && <p className="side300-note">Este conjunto se conserva en staging para revisión y mapeo posterior; todavía no modifica saldos financieros ni operaciones contables.</p>}
        </div>}
        </section>
      </>;
      case 'portal': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">COLABORACIÓN CON TERCEROS</span><h2>Portal de clientes y proveedores</h2><p>Registra contactos externos y comparte únicamente actualizaciones que marques como visibles para ese contacto.</p></div></div>
        <div className="side300-two-col"><section className="side300-card"><h3>Nuevo contacto</h3><form className="side300-form" onSubmit={event => void addContact(event)}><label>Tipo<select value={contactForm.contact_type} onChange={event => setContactForm({ ...contactForm, contact_type: event.target.value })}><option value="customer">Cliente</option><option value="supplier">Proveedor</option></select></label><label>Nombre<input required minLength={2} value={contactForm.display_name} onChange={event => setContactForm({ ...contactForm, display_name: event.target.value })}/></label><label>Correo<input type="email" required value={contactForm.email} onChange={event => setContactForm({ ...contactForm, email: event.target.value })}/></label><label>Empresa<input value={contactForm.company_name} onChange={event => setContactForm({ ...contactForm, company_name: event.target.value })}/></label><button className="side300-button" disabled={busy || !isEditor}><Plus size={15}/> Guardar contacto</button></form></section>
          <section className="side300-card"><h3>Contactos registrados</h3>{contacts.map(contact => <div className="side300-list-row" key={contact.id}><div><b>{contact.display_name}</b><span>{contact.contact_type==='customer'?'Cliente':'Proveedor'} · {contact.email}</span></div><button className="side300-button secondary" disabled={busy || !isEditor || contact.status!=='active'} onClick={() => void createExternalInvite(contact)}><KeyRound size={15}/> Crear invitación</button></div>)}{!contacts.length && <p className="side300-empty">Todavía no hay clientes ni proveedores registrados.</p>}</section></div>
        <section className="side300-card"><h3>Publicar información para un contacto</h3><form className="side300-form side300-form-grid" onSubmit={event => void addPortalEntry(event)}><label>Contacto<select required value={portalForm.contact_id} onChange={event => setPortalForm({ ...portalForm, contact_id: event.target.value })}><option value="">Selecciona un contacto</option>{contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.display_name} · {contact.email}</option>)}</select></label><label>Tipo<select value={portalForm.entry_type} onChange={event => setPortalForm({ ...portalForm, entry_type: event.target.value })}><option value="service_update">Actualización de servicio</option><option value="order_status">Estado de pedido</option><option value="document_reference">Referencia documental</option><option value="message">Mensaje</option></select></label><label>Título<input required value={portalForm.title} onChange={event => setPortalForm({ ...portalForm, title: event.target.value })}/></label><label>Referencia<input value={portalForm.reference_code} onChange={event => setPortalForm({ ...portalForm, reference_code: event.target.value })}/></label><label className="wide">Detalle<textarea rows={3} value={portalForm.body} onChange={event => setPortalForm({ ...portalForm, body: event.target.value })}/></label><label className="side300-check"><input type="checkbox" checked={portalForm.visible_to_external} onChange={event => setPortalForm({ ...portalForm, visible_to_external: event.target.checked })}/> Visible para el contacto externo</label><button className="side300-button" disabled={busy || !isEditor || !contacts.length}><Plus size={15}/> Publicar actualización</button></form></section>
        <section className="side300-card"><h3>Información publicada</h3>{portalEntries.map(entry => <div className="side300-list-row" key={entry.id}><div><b>{entry.title}</b><span>{contacts.find(contact => contact.id===entry.contact_id)?.display_name || 'Contacto'} · {entry.reference_code || 'Sin referencia'} · {entry.visible_to_external?'Visible':'Interna'}</span></div><span className={`side300-pill ${entry.visible_to_external?'good':'neutral'}`}>{entry.status}</span></div>)}{!portalEntries.length && <p className="side300-empty">No hay actualizaciones publicadas.</p>}</section>
        <section className="side300-card"><h3>Aceptar una invitación externa</h3><p>El destinatario inicia sesión en SIDE con el correo invitado y canjea aquí su código para acceder únicamente a su portal.</p><form className="side300-inline-form" onSubmit={event => void redeemExternalInvite(event)}><input value={inviteCode} onChange={event => setInviteCode(event.target.value.toUpperCase())} placeholder="Código de invitación" required/><button className="side300-button" disabled={busy}><KeyRound size={15}/> Aceptar acceso</button></form>{redeemedPortal && <div className="side300-portal-view"><b>Portal de {redeemedPortal.contact_name}</b>{externalEntries.map(entry => <article className="side300-record" key={entry.id}><b>{entry.title}</b><span>{entry.reference_code} · {formatDate(entry.created_at)}</span><p>{entry.body}</p></article>)}{!externalEntries.length && <p className="side300-empty">La invitación está aceptada. Todavía no hay información publicada para este contacto.</p>}</div>}</section>
      </>;
      case 'inventory': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">EXISTENCIAS Y ALMACENES</span><h2>Inventarios</h2><p>Controla artículos, niveles mínimos y movimientos con saldo transaccional.</p></div><span className={`side300-pill ${lowStock.length?'warning':'good'}`}>{lowStock.length} alertas de mínimo</span></div>
        <div className="side300-stat-grid"><div className="side300-stat"><span>Artículos activos</span><b>{items.length}</b></div><div className="side300-stat"><span>Existencia baja o mínima</span><b>{lowStock.length}</b></div><div className="side300-stat"><span>Valor estimado</span><b>{currency} {items.reduce((sum,item)=>sum+Number(item.stock_on_hand)*Number(item.unit_cost),0).toLocaleString('es-MX',{maximumFractionDigits:2})}</b></div></div>
        <div className="side300-two-col"><section className="side300-card"><h3>Registrar artículo</h3><form className="side300-form" onSubmit={event => void addInventoryItem(event)}><label>SKU<input required value={productForm.sku} onChange={event => setProductForm({ ...productForm, sku: event.target.value })}/></label><label>Nombre<input required value={productForm.name} onChange={event => setProductForm({ ...productForm, name: event.target.value })}/></label><label>Categoría<input value={productForm.category} onChange={event => setProductForm({ ...productForm, category: event.target.value })}/></label><label>Unidad<input value={productForm.unit} onChange={event => setProductForm({ ...productForm, unit: event.target.value })}/></label><label>Existencia mínima<input type="number" min="0" step="0.001" value={productForm.min_stock} onChange={event => setProductForm({ ...productForm, min_stock: event.target.value })}/></label><label>Costo unitario<input type="number" min="0" step="0.01" value={productForm.unit_cost} onChange={event => setProductForm({ ...productForm, unit_cost: event.target.value })}/></label><button className="side300-button" disabled={busy || !isEditor}><Plus size={15}/> Guardar artículo</button></form></section>
          <section className="side300-card"><h3>Registrar movimiento</h3><form className="side300-form" onSubmit={event => void recordMovement(event)}><label>Artículo<select required value={movementForm.item_id} onChange={event => setMovementForm({ ...movementForm, item_id: event.target.value })}><option value="">Selecciona artículo</option>{items.map(item=><option key={item.id} value={item.id}>{item.sku} · {item.name} ({item.stock_on_hand} {item.unit})</option>)}</select></label><label>Tipo<select value={movementForm.movement_type} onChange={event => setMovementForm({ ...movementForm, movement_type: event.target.value })}><option value="inbound">Entrada</option><option value="outbound">Salida</option><option value="adjustment">Ajuste a existencia final</option></select></label><label>Cantidad<input required type="number" min="0.001" step="0.001" value={movementForm.quantity} onChange={event => setMovementForm({ ...movementForm, quantity: event.target.value })}/></label><label>Nota<input value={movementForm.note} onChange={event => setMovementForm({ ...movementForm, note: event.target.value })}/></label><button className="side300-button" disabled={busy || !isEditor || !items.length}><ArrowUpFromLine size={15}/> Registrar movimiento</button></form></section></div>
        <section className="side300-card"><h3>Catálogo y existencias</h3><div className="side300-table-wrap"><table className="side300-table"><thead><tr><th>SKU</th><th>Artículo</th><th>Categoría</th><th>Existencia</th><th>Mínimo</th><th>Costo unitario</th><th>Estado</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td>{item.sku}</td><td>{item.name}</td><td>{item.category}</td><td>{Number(item.stock_on_hand).toLocaleString('es-MX')} {item.unit}</td><td>{Number(item.min_stock).toLocaleString('es-MX')}</td><td>{new Intl.NumberFormat('es-MX',{style:'currency',currency: currency || 'MXN'}).format(Number(item.unit_cost || 0))}</td><td><span className={`side300-pill ${Number(item.stock_on_hand)<=Number(item.min_stock)?'warning':'good'}`}>{Number(item.stock_on_hand)<=Number(item.min_stock)?'Revisar mínimo':'Normal'}</span></td></tr>)}</tbody></table></div>{!items.length && <p className="side300-empty">No hay artículos. Registra uno o importa un catálogo.</p>}</section>
      </>;
      case 'objectives': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">METAS Y CUMPLIMIENTO</span><h2>Objetivos empresariales</h2><p>Define metas medibles, responsables y fechas; cada actualización queda en el historial.</p></div><span className="side300-pill good">{objectiveCompletion}% completados</span></div>
        <section className="side300-card"><h3>Crear objetivo</h3><form className="side300-form side300-form-grid" onSubmit={event => void addObjective(event)}><label>Objetivo<input required minLength={2} value={objectiveForm.title} onChange={event => setObjectiveForm({ ...objectiveForm, title: event.target.value })}/></label><label>Responsable<input value={objectiveForm.owner_name} onChange={event => setObjectiveForm({ ...objectiveForm, owner_name: event.target.value })}/></label><label>Categoría<input value={objectiveForm.category} onChange={event => setObjectiveForm({ ...objectiveForm, category: event.target.value })}/></label><label>Meta<input type="number" min="0" step="0.001" value={objectiveForm.target_value} onChange={event => setObjectiveForm({ ...objectiveForm, target_value: event.target.value })}/></label><label>Valor actual<input type="number" min="0" step="0.001" value={objectiveForm.current_value} onChange={event => setObjectiveForm({ ...objectiveForm, current_value: event.target.value })}/></label><label>Unidad<input value={objectiveForm.unit} onChange={event => setObjectiveForm({ ...objectiveForm, unit: event.target.value })}/></label><label>Fecha objetivo<input type="date" value={objectiveForm.due_date} onChange={event => setObjectiveForm({ ...objectiveForm, due_date: event.target.value })}/></label><label className="wide">Descripción<textarea rows={2} value={objectiveForm.description} onChange={event => setObjectiveForm({ ...objectiveForm, description: event.target.value })}/></label><button className="side300-button" disabled={busy || !isEditor}><Plus size={15}/> Crear objetivo</button></form></section>
        <section className="side300-card"><h3>Actualizar progreso</h3><form className="side300-inline-form" onSubmit={event => void updateObjective(event)}><select required value={progressForm.objective_id} onChange={event => setProgressForm({ ...progressForm, objective_id: event.target.value })}><option value="">Selecciona objetivo</option>{objectives.map(objective=><option key={objective.id} value={objective.id}>{objective.title}</option>)}</select><input required type="number" min="0" step="0.001" placeholder="Nuevo valor" value={progressForm.new_value} onChange={event => setProgressForm({ ...progressForm, new_value: event.target.value })}/><input placeholder="Nota del avance" value={progressForm.note} onChange={event => setProgressForm({ ...progressForm, note: event.target.value })}/><button className="side300-button" disabled={busy || !isEditor}><Save size={15}/> Registrar avance</button></form></section>
        <section className="side300-card"><h3>Seguimiento de objetivos</h3>{objectives.map(objective=>{const progress=objective.target_value && objective.target_value>0?Math.min(100,Math.round(Number(objective.current_value)/Number(objective.target_value)*100)):null;return <div className="side300-objective" key={objective.id}><div className="side300-list-row"><div><b>{objective.title}</b><span>{objective.owner_name || 'Sin responsable'} · {objective.due_date || 'Sin fecha objetivo'}</span></div><span className={`side300-pill ${objective.status==='completed'?'good':objective.status==='at_risk'?'warning':'neutral'}`}>{objective.status}</span></div>{progress!==null&&<><div className="side300-progress"><i style={{width:`${progress}%`}}/></div><small>{objective.current_value} / {objective.target_value} {objective.unit} · {progress}%</small></>}</div>})}{!objectives.length&&<p className="side300-empty">No hay objetivos registrados.</p>}</section>
      </>;
      case 'settings': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">PARÁMETROS DE LA ORGANIZACIÓN</span><h2>Configuración empresarial</h2><p>Administra información legal, horario y preferencias internas sin cambiar planes, precios ni licencias.</p></div></div>
        <section className="side300-card"><form className="side300-form side300-form-grid" onSubmit={event => void saveSettings(event)}><label>Nombre legal<input value={settings.legal_name} onChange={event => setSettings({ ...settings, legal_name: event.target.value })} placeholder={companyName}/></label><label>RFC / ID fiscal<input value={settings.tax_id} onChange={event => setSettings({ ...settings, tax_id: event.target.value })}/></label><label>Zona horaria<input value={settings.timezone} onChange={event => setSettings({ ...settings, timezone: event.target.value })}/></label><label>Formato de fecha<select value={settings.date_format} onChange={event => setSettings({ ...settings, date_format: event.target.value })}><option value="dd/MM/yyyy">DD/MM/AAAA</option><option value="MM/dd/yyyy">MM/DD/AAAA</option><option value="yyyy-MM-dd">AAAA-MM-DD</option></select></label><label>Inicio de jornada<input type="time" value={settings.start} onChange={event => setSettings({ ...settings, start: event.target.value })}/></label><label>Fin de jornada<input type="time" value={settings.end} onChange={event => setSettings({ ...settings, end: event.target.value })}/></label><div className="side300-days wide">{['L','M','X','J','V','S','D'].map((day,index)=><label key={day}><input type="checkbox" checked={settings.days.includes(index+1)} onChange={event => setSettings({ ...settings, days: event.target.checked ? [...settings.days,index+1].sort() : settings.days.filter(value=>value!==index+1) })}/>{day}</label>)}</div><label className="side300-check"><input type="checkbox" checked={settings.notifications} onChange={event => setSettings({ ...settings, notifications: event.target.checked })}/> Notificaciones internas habilitadas</label><label className="side300-check"><input type="checkbox" checked={settings.weekly_summary} onChange={event => setSettings({ ...settings, weekly_summary: event.target.checked })}/> Resumen semanal</label><button className="side300-button" disabled={busy || !isManager}><Save size={15}/> Guardar configuración</button></form>{!isManager && <p className="side300-note">Solo el propietario, administrador o gerente puede modificar los parámetros empresariales.</p>}</section>
      </>;
      case 'health': return <>
        <div className="side300-intro"><div><span className="side300-eyebrow">DIAGNÓSTICO DEL ENTORNO</span><h2>Centro de Salud de SIDE</h2><p>Comprueba autenticación, vinculación de usuario, membresía, migración 3.0 y acceso a los módulos principales.</p></div><button className="side300-button" onClick={() => void runHealthCheck()} disabled={busy}><Activity size={15}/> Ejecutar diagnóstico</button></div>
        <div className="side300-health-grid">{healthRows.map((row,index)=><article className="side300-health-item" key={row.label}><span className={`side300-health-indicator ${row.status}`}/><div><b>{row.label}</b><p>{row.detail}</p></div><span className={`side300-pill ${row.status==='ok'?'good':row.status==='warning'?'warning':'danger'}`}>{row.status==='ok'?'Correcto':row.status==='warning'?'Revisar':'Error'}</span></article>)}</div>
        <p className="side300-note"><CircleHelp size={16}/> El Centro de Salud solo ejecuta verificaciones de lectura. No consulta secretos, no modifica permisos y no realiza cambios de datos.</p>
      </>;
    }
  })();

  return <section className="side300-suite">
    <header className="side300-hero"><div><span className="side300-eyebrow">SIDE 3.0.0 · PLATAFORMA EMPRESARIAL</span><h1>Centro empresarial</h1><p>{companyName} · Seguridad, continuidad, datos, inventario y gestión organizacional.</p></div><button className="side300-button secondary" onClick={() => void refresh(organizationId)} disabled={loading || busy}><RefreshCw size={15}/> Actualizar</button></header>
    <div className="side300-tab-grid" role="tablist" aria-label="Módulos de SIDE 3.0">
      {tabs.map(({ id, label, description, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab===id} className={`side300-tab ${tab===id?'active':''}`} onClick={() => setTab(id)}><Icon size={18}/><span><b>{label}</b><small>{description}</small></span></button>)}
    </div>
    {error && <div className="side300-alert error" role="alert"><AlertTriangle size={17}/>{error}</div>}
    {notice && <div className="side300-alert success" role="status"><CheckCircle2 size={17}/>{notice}</div>}
    {loading ? <div className="side300-loading"><LoaderCircle className="spin"/><span>Consultando datos de la organización…</span></div> : content}
    {busy && <div className="side300-busy" role="status"><LoaderCircle className="spin"/> Procesando operación…</div>}
  </section>;
}

export function ExternalPortalWelcome300({ initialCode = '' }: { initialCode?: string }) {
  const [code,setCode] = useState(initialCode);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [entries,setEntries] = useState<any[]>([]);
  const [access,setAccess] = useState<{ organization_id:string; contact_id:string; contact_name:string } | null>(null);
  async function redeem(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const { data,error:rpcError } = await supabase.rpc('side_300_redeem_external_invite',{p_token:code.trim()});
      if(rpcError) throw rpcError;
      const result = data as {organization_id:string;contact_id:string;contact_name:string};
      setAccess(result);
      const {data:rows,error:selectError} = await supabase.from('side_300_portal_entries').select('id,title,body,entry_type,reference_code,created_at').eq('organization_id',result.organization_id).eq('contact_id',result.contact_id).eq('status','published').eq('visible_to_external',true).order('created_at',{ascending:false});
      if(selectError) throw selectError;
      setEntries(rows||[]);
    } catch(reason) { setError(reason instanceof Error?reason.message:'No se pudo aceptar la invitación.'); }
    finally {setBusy(false);}
  }
  return <section className="side300-portal-welcome"><div className="side300-portal-welcome-head"><Store size={24}/><div><span className="side300-eyebrow">PORTAL EXTERNO</span><h2>Acceso de cliente o proveedor</h2><p>Canjea una invitación para consultar únicamente la información que la empresa decidió compartir contigo.</p></div></div>
    {!access ? <form className="side300-inline-form" onSubmit={event=>void redeem(event)}><input required value={code} onChange={event=>setCode(event.target.value.toUpperCase())} placeholder="Código de invitación"/><button className="side300-button" disabled={busy}><KeyRound size={15}/> {busy?'Verificando…':'Aceptar invitación'}</button></form> : <div className="side300-portal-view"><b>Portal de {access.contact_name}</b>{entries.map(entry=><article className="side300-record" key={entry.id}><b>{entry.title}</b><span>{entry.reference_code||entry.entry_type} · {formatDate(entry.created_at)}</span><p>{entry.body}</p></article>)}{!entries.length&&<p className="side300-empty">Tu acceso está activo. La empresa aún no ha publicado información para tu cuenta.</p>}</div>}
    {error&&<p className="side300-inline-error" role="alert">{error}</p>}
  </section>;
}
