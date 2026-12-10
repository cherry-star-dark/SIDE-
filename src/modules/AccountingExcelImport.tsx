import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, History, LoaderCircle, Upload, WandSparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { excelAmount, excelDateToIso, normalizeExcelHeader, readXlsxWorkbook, type XlsxSheet } from './xlsx-reader';
import type { Account } from './accounting-types';
import './accounting-import.css';

type ImportMode = 'monthly' | 'custom';
type FieldKey = 'date' | 'description' | 'reference' | 'accountCode' | 'debit' | 'credit';
type ImportLine = { account_id: string; description: string; debit: number; credit: number };
type ImportEntry = { entry_date: string; description: string; reference: string | null; lines: ImportLine[] };
type Preview = { entries: ImportEntry[]; lineCount: number; errors: string[]; warnings: string[]; totalDebit: number; totalCredit: number };
type BatchRow = { id: string; batch_name: string; source_file_name: string; import_mode: ImportMode; period_start: string; period_end: string; entry_count: number; line_count: number; total_debit: number | string; total_credit: number | string; status: string; created_at: string };
type Props = { organizationId: string; accounts: Account[]; currency: string; canWrite: boolean; onImported: () => void };

const FIELDS: Array<{ key: FieldKey; label: string; required: boolean }> = [
  { key: 'date', label: 'Fecha del asiento', required: true },
  { key: 'description', label: 'Concepto / descripción', required: true },
  { key: 'reference', label: 'Folio / referencia para agrupar', required: false },
  { key: 'accountCode', label: 'Código de cuenta', required: true },
  { key: 'debit', label: 'Debe / cargo', required: true },
  { key: 'credit', label: 'Haber / abono', required: true },
];

const ALIASES: Record<FieldKey, string[]> = {
  date: ['fecha', 'fecha asiento', 'fecha operacion', 'fecha movimiento', 'date', 'entry date'],
  description: ['concepto', 'descripcion', 'detalle', 'movimiento', 'glosa', 'description'],
  reference: ['referencia', 'folio', 'folio interno', 'referencia asiento', 'poliza', 'numero poliza', 'reference'],
  accountCode: ['codigo cuenta', 'cuenta codigo', 'cuenta', 'codigo', 'account code', 'account'],
  debit: ['debe', 'cargo', 'debito', 'debit', 'debe mxn'],
  credit: ['haber', 'abono', 'credito', 'credit', 'haber mxn'],
};

function detectMapping(headers: string[]): Record<FieldKey, number | null> {
  const normalized = headers.map(normalizeExcelHeader);
  const result = {} as Record<FieldKey, number | null>;
  for (const field of FIELDS) {
    const aliases = ALIASES[field.key].map(normalizeExcelHeader);
    const index = normalized.findIndex(header => aliases.includes(header));
    result[field.key] = index >= 0 ? index : null;
  }
  return result;
}

function detectHeaderRow(rows: string[][]): number {
  let bestIndex = 0;
  let bestScore = -1;
  const scanLimit = Math.min(rows.length, 30);
  for (let index = 0; index < scanLimit; index += 1) {
    const mapping = detectMapping(rows[index] || []);
    const score = FIELDS.reduce((sum, field) => sum + (mapping[field.key] !== null ? (field.required ? 2 : 1) : 0), 0);
    if (score > bestScore) { bestScore = score; bestIndex = index; }
    if (score === 11) break;
  }
  return bestIndex;
}

function monthRange(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const last = new Date(year, monthNumber, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

function fileSha256(file: File): Promise<string> {
  return file.arrayBuffer().then(async buffer => {
    if (!globalThis.crypto?.subtle) throw new Error('No está disponible SHA-256 en este entorno. Abre SIDE desde la aplicación actualizada.');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, '0')).join('');
  });
}

function money(value: number, currency: string): string {
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency} ${value.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`; }
}

function makePreview(
  sheet: XlsxSheet,
  mapping: Record<FieldKey, number | null>,
  headerRowIndex: number,
  accountByCode: Map<string, Account>,
  periodStart: string,
  periodEnd: string,
): Preview {
  const errors: string[] = [];
  const warnings: string[] = [];
  const groups = new Map<string, ImportEntry>();
  let lineCount = 0;
  const get = (row: string[], key: FieldKey) => {
    const index = mapping[key];
    return index === null ? '' : String(row[index] ?? '').trim();
  };

  for (let rowIndex = headerRowIndex + 1; rowIndex < sheet.rows.length; rowIndex += 1) {
    const row = sheet.rows[rowIndex];
    if (!row || row.every(value => !String(value ?? '').trim())) continue;
    const excelRowNumber = rowIndex + 1;
    const date = excelDateToIso(get(row, 'date'));
    const description = get(row, 'description');
    const reference = get(row, 'reference');
    const accountCodeRaw = get(row, 'accountCode');
    const accountCode = /^\d+$/.test(accountCodeRaw) ? accountCodeRaw.padStart(4, '0') : accountCodeRaw;
    const debit = excelAmount(get(row, 'debit'));
    const credit = excelAmount(get(row, 'credit'));
    const account = accountByCode.get(accountCode);
    const rowErrors: string[] = [];
    if (!date) rowErrors.push('fecha inválida');
    else if (date < periodStart || date > periodEnd) rowErrors.push(`fecha fuera del periodo ${periodStart} a ${periodEnd}`);
    if (description.length < 3) rowErrors.push('concepto vacío o muy corto');
    if (!account) rowErrors.push(`cuenta ${accountCode || '(vacía)'} no existe o no está activa en el catálogo`);
    if (!Number.isFinite(debit) || !Number.isFinite(credit)) rowErrors.push('importe no numérico');
    else if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0) || debit < 0 || credit < 0) rowErrors.push('la línea debe tener un importe positivo en debe o haber, nunca ambos');
    if (rowErrors.length) {
      errors.push(`Fila ${excelRowNumber}: ${rowErrors.join('; ')}.`);
      continue;
    }
    const groupKey = `${date}|${reference || description}`.toLowerCase();
    const current = groups.get(groupKey) || { entry_date: date, description, reference: reference || null, lines: [] };
    if (current.description !== description) warnings.push(`La referencia ${reference} reúne conceptos distintos; el primer concepto será el encabezado del asiento.`);
    current.lines.push({ account_id: account!.id, description, debit, credit });
    groups.set(groupKey, current);
    lineCount += 1;
  }

  const entries: ImportEntry[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  for (const entry of groups.values()) {
    const debit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = entry.lines.reduce((sum, line) => sum + line.credit, 0);
    if (entry.lines.length < 2) errors.push(`El asiento ${entry.reference || entry.description} del ${entry.entry_date} tiene menos de dos líneas.`);
    if (Math.abs(debit - credit) >= 0.01) errors.push(`El asiento ${entry.reference || entry.description} del ${entry.entry_date} no está cuadrado: debe ${debit.toFixed(2)} / haber ${credit.toFixed(2)}.`);
    totalDebit += debit;
    totalCredit += credit;
    entries.push(entry);
  }
  if (!entries.length && !errors.length) errors.push('No se encontraron movimientos debajo del encabezado.');
  if (entries.length > 1000) errors.push('El archivo supera el máximo de 1,000 asientos por importación. Divide el periodo en varios archivos.');
  if (lineCount > 2500) errors.push('El archivo supera el máximo de 2,500 movimientos. Divide el periodo en varios archivos.');
  if (!mapping.reference) warnings.push('No se asignó folio/referencia. SIDE agrupará las líneas por fecha y concepto; utiliza una referencia para distinguir asientos que coincidan.');
  return { entries, lineCount, errors, warnings: Array.from(new Set(warnings)), totalDebit, totalCredit };
}

export default function AccountingExcelImport({ organizationId, accounts, currency, canWrite, onImported }: Props) {
  const [mode, setMode] = useState<ImportMode>('monthly');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [customStart, setCustomStart] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<XlsxSheet[]>([]);
  const [sheetName, setSheetName] = useState('');
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [mapping, setMapping] = useState<Record<FieldKey, number | null>>({ date: null, description: null, reference: null, accountCode: null, debit: null, credit: null });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<BatchRow[]>([]);

  const selectedSheet = useMemo(() => sheets.find(sheet => sheet.name === sheetName) || null, [sheets, sheetName]);
  const headers = selectedSheet?.rows[headerRowIndex] || [];
  const period = mode === 'monthly' ? monthRange(month) : { start: customStart, end: customEnd };
  const accountByCode = useMemo(() => new Map(accounts.filter(account => account.is_active && account.is_postable).map(account => [account.account_code, account])), [accounts]);

  const loadHistory = useCallback(async () => {
    if (!organizationId) return;
    const { data, error: historyError } = await supabase.from('accounting_import_batches')
      .select('id,batch_name,source_file_name,import_mode,period_start,period_end,entry_count,line_count,total_debit,total_credit,status,created_at')
      .eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(20);
    if (!historyError) setHistory((data || []) as BatchRow[]);
  }, [organizationId]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  async function chooseFile(selected: File | null) {
    setFile(selected); setSheets([]); setSheetName(''); setHeaderRowIndex(0); setPreview(null); setError(''); setNotice('');
    if (!selected) return;
    setLoadingFile(true);
    try {
      const result = await readXlsxWorkbook(selected);
      setSheets(result);
      const first = result[0];
      const detectedHeaderRow = detectHeaderRow(first.rows);
      setSheetName(first.name);
      setHeaderRowIndex(detectedHeaderRow);
      setMapping(detectMapping(first.rows[detectedHeaderRow] || []));
      setNotice(`Libro leído: ${result.length} hoja(s). Revisa el encabezado y asigna las columnas antes de importar.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo leer el archivo Excel.'); }
    finally { setLoadingFile(false); }
  }

  function changeSheet(name: string) {
    const next = sheets.find(sheet => sheet.name === name);
    const detectedHeaderRow = detectHeaderRow(next?.rows || []);
    setSheetName(name); setHeaderRowIndex(detectedHeaderRow); setPreview(null); setMapping(detectMapping(next?.rows[detectedHeaderRow] || []));
  }

  function buildPreview() {
    setError(''); setNotice(''); setPreview(null);
    const requiredMissing = FIELDS.filter(field => field.required && mapping[field.key] === null);
    if (requiredMissing.length) { setError(`Asigna estas columnas: ${requiredMissing.map(field => field.label).join(', ')}.`); return; }
    if (!period.start || !period.end || period.start > period.end) { setError('Indica un periodo válido.'); return; }
    if (!selectedSheet) { setError('Selecciona una hoja del libro.'); return; }
    const result = makePreview(selectedSheet, mapping, headerRowIndex, accountByCode, period.start, period.end);
    setPreview(result);
    if (result.errors.length) setError(`Se encontraron ${result.errors.length} problema(s). Corrige el Excel o el mapeo antes de confirmar.`);
    else setNotice(`Vista previa válida: ${result.entries.length} asiento(s), ${result.lineCount} movimiento(s).`);
  }

  async function confirmImport() {
    if (!file || !preview || preview.errors.length || !canWrite || !organizationId) return;
    if (!window.confirm(`Se importarán ${preview.entries.length} asientos y ${preview.lineCount} movimientos. Los asientos quedarán publicados e inmutables. ¿Deseas continuar?`)) return;
    setImporting(true); setError(''); setNotice('');
    try {
      const hash = await fileSha256(file);
      const { data, error: importError } = await supabase.rpc('side_accounting_import_journal_batch', {
        p_organization_id: organizationId,
        p_batch_name: `${mode === 'monthly' ? 'Importación mensual' : 'Importación formato propio'} · ${period.start} a ${period.end}`,
        p_source_file_name: file.name,
        p_source_file_sha256: hash,
        p_import_mode: mode,
        p_period_start: period.start,
        p_period_end: period.end,
        p_entries: preview.entries,
      });
      if (importError) throw new Error(importError.message);
      setNotice(`Importación terminada. Lote registrado: ${String(data).slice(0, 8)}…`);
      setFile(null); setSheets([]); setSheetName(''); setPreview(null);
      await loadHistory();
      onImported();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar la importación.'); }
    finally { setImporting(false); }
  }

  return <div className="accounting-import-layout">
    <article className="accounting-panel">
      <div className="accounting-panel-title"><FileSpreadsheet size={18}/><div><h3>Importar finanzas desde Excel</h3><p>Admite el formato mensual de SIDE y libros propios de cada empresa con asignación manual de columnas.</p></div></div>
      {!canWrite && <div className="accounting-import-hint"><AlertTriangle size={16}/> Tu acceso a Contabilidad es de consulta. Solicita al propietario el permiso de importación.</div>}
      <div className="accounting-import-mode">
        <button type="button" className={mode === 'monthly' ? 'active' : 'secondary'} onClick={() => { setMode('monthly'); setPreview(null); }}>Excel mensual</button>
        <button type="button" className={mode === 'custom' ? 'active' : 'secondary'} onClick={() => { setMode('custom'); setPreview(null); }}>Formato propio de empresa</button>
      </div>
      {mode === 'monthly' ? <label>Mes que se va a registrar<input type="month" value={month} onChange={event => { setMonth(event.target.value); setPreview(null); }}/></label> : <div className="accounting-import-period"><label>Desde<input type="date" value={customStart} onChange={event => { setCustomStart(event.target.value); setPreview(null); }}/></label><label>Hasta<input type="date" value={customEnd} onChange={event => { setCustomEnd(event.target.value); setPreview(null); }}/></label></div>}
      <label className="accounting-import-file">Archivo Excel (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={!canWrite || loadingFile || importing} onChange={event => void chooseFile(event.target.files?.[0] || null)}/><small>Máximo 15 MB. Los libros .xls antiguos deben guardarse como .xlsx.</small></label>
      {loadingFile && <div className="accounting-import-progress"><LoaderCircle size={16}/> Leyendo el libro de Excel…</div>}
      {sheets.length > 0 && <>
        <div className="accounting-import-period"><label>Hoja del libro<select value={sheetName} onChange={event => changeSheet(event.target.value)}>{sheets.map(sheet => <option key={sheet.name} value={sheet.name}>{sheet.name}</option>)}</select></label><label>Fila de encabezados<select value={String(headerRowIndex)} onChange={event => { const nextIndex = Number(event.target.value); setHeaderRowIndex(nextIndex); setMapping(detectMapping(selectedSheet?.rows[nextIndex] || [])); setPreview(null); }}>{(selectedSheet?.rows || []).slice(0, 30).map((_, index) => <option key={index} value={index}>Fila {index + 1}</option>)}</select></label></div>
        <div className="accounting-import-hint"><WandSparkles size={16}/> SIDE detecta la fila de encabezados y propone las columnas. Puedes cambiarla si tu archivo tiene títulos o notas antes de la tabla.</div>
        <div className="accounting-mapping-grid">{FIELDS.map(field => <label key={field.key}>{field.label}{field.required ? ' *' : ''}<select value={mapping[field.key] === null ? '' : String(mapping[field.key])} onChange={event => { setMapping(current => ({ ...current, [field.key]: event.target.value === '' ? null : Number(event.target.value) })); setPreview(null); }}><option value="">No asignar</option>{headers.map((header, index) => <option key={`${index}-${header}`} value={index}>{header || `Columna ${index + 1}`}</option>)}</select></label>)}</div>
        <div className="accounting-import-table-wrap"><table className="accounting-table"><thead><tr>{headers.slice(0, 8).map((header, index) => <th key={index}>{header || `Columna ${index + 1}`}</th>)}</tr></thead><tbody>{selectedSheet?.rows.slice(headerRowIndex + 1, headerRowIndex + 5).map((row, index) => <tr key={index}>{headers.slice(0, 8).map((_, col) => <td key={col}>{row[col] || '—'}</td>)}</tr>)}</tbody></table></div>
        <div className="accounting-import-actions"><button type="button" className="secondary" onClick={buildPreview} disabled={!canWrite || loadingFile || importing}>Validar y previsualizar</button><button type="button" onClick={() => void confirmImport()} disabled={!canWrite || !preview || preview.errors.length > 0 || importing}>{importing ? 'Importando…' : 'Confirmar importación'}</button></div>
      </>}
      {error && <div className="accounting-import-message is-error" role="alert"><AlertTriangle size={16}/>{error}</div>}
      {notice && <div className="accounting-import-message is-ok" role="status"><CheckCircle2 size={16}/>{notice}</div>}
      {preview && <div className="accounting-import-preview"><h4>Resumen de validación</h4><div><span>Asientos válidos</span><b>{preview.entries.length}</b><span>Movimientos</span><b>{preview.lineCount}</b><span>Debe</span><b>{money(preview.totalDebit, currency)}</b><span>Haber</span><b>{money(preview.totalCredit, currency)}</b></div>{preview.warnings.map((warning, index) => <p className="is-warning" key={index}>{warning}</p>)}{preview.errors.slice(0, 30).map((item, index) => <p className="is-error" key={index}>{item}</p>)}{preview.errors.length > 30 && <p>Y {preview.errors.length - 30} error(es) adicional(es).</p>}</div>}
      <p className="accounting-form-hint">Solo se publican asientos completos y cuadrados. La importación se guarda como una operación transaccional: si una línea no cumple las reglas, no se publica ninguna parte del archivo. SIDE no calcula impuestos ni sustituye la revisión contable.</p>
    </article>
    <article className="accounting-panel">
      <div className="accounting-panel-title"><History size={18}/><div><h3>Historial de importaciones</h3><p>Últimos 20 libros importados para esta empresa.</p></div></div>
      {history.length ? <div className="accounting-import-history">{history.map(batch => <div key={batch.id}><div><b>{batch.batch_name}</b><small>{batch.source_file_name} · {new Date(batch.created_at).toLocaleString('es-MX')}</small></div><span>{batch.entry_count} asientos · {batch.line_count} movimientos</span><b>{money(Number(batch.total_debit), currency)}</b><small>{batch.status === 'posted' ? 'Publicado' : batch.status}</small></div>)}</div> : <p className="accounting-empty">Todavía no hay importaciones registradas.</p>}
    </article>
  </div>;
}
