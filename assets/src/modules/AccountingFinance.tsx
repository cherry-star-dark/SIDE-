import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, BookOpenCheck, Calculator, CheckCircle2, CircleDollarSign,
  Download, FileText, Landmark, Plus, RefreshCw, RotateCcw, Scale, ShieldCheck, Trash2,
  TrendingUp, Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import AccountingExcelImport from './AccountingExcelImport';
import AccountingServices from './AccountingServices';
import type { Account, AccountType } from './accounting-types';
import './accounting-finance.css';
type JournalEntry = {
  id: string;
  organization_id: string;
  entry_number: number;
  entry_date: string;
  description: string;
  reference: string | null;
  status: 'posted';
  source: 'manual' | 'reversal' | 'import';
  reverses_entry_id: string | null;
  created_at: string;
};
type JournalLine = {
  id: string;
  organization_id: string;
  journal_entry_id: string;
  account_id: string;
  line_number: number;
  description: string | null;
  debit: number | string;
  credit: number | string;
};
type DraftLine = { key: number; account_id: string; description: string; debit: string; credit: string };
type Tab = 'overview' | 'journal' | 'accounts' | 'trial' | 'income' | 'balance' | 'imports' | 'services';
type Props = { companyId: number; companyName: string; currency: string };

const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  asset: 'Activo', liability: 'Pasivo', equity: 'Capital', income: 'Ingreso', expense: 'Gasto / costo',
};
const DEFAULT_TYPES: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const currentMonth = () => today().slice(0, 7);
const amount = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
  }
}

function monthBounds(month: string): { start: string; end: string } {
  const [year, m] = month.split('-').map(Number);
  const last = new Date(year, m, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  const csv = rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const emptyLine = (key: number): DraftLine => ({ key, account_id: '', description: '', debit: '', credit: '' });

export default function AccountingFinance({ companyId, companyName, currency }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [lines, setLines] = useState<JournalLine[]>([]);
  const [month, setMonth] = useState(currentMonth);
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);
  const [canWrite, setCanWrite] = useState(false);
  const [canReverse, setCanReverse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [entryDate, setEntryDate] = useState(today);
  const [entryDescription, setEntryDescription] = useState('');
  const [entryReference, setEntryReference] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([emptyLine(1), emptyLine(2)]);
  const [nextLineKey, setNextLineKey] = useState(3);
  const [newAccountCode, setNewAccountCode] = useState('');
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountType, setNewAccountType] = useState<AccountType>('asset');
  const [newAccountDescription, setNewAccountDescription] = useState('');

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const orgId = await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const [createPermission, approvePermission] = await Promise.all([
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'accounting', p_action: 'create' }),
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'accounting', p_action: 'approve' }),
      ]);
      if (createPermission.error || approvePermission.error) throw new Error(`No se pudieron consultar los permisos de Contabilidad: ${createPermission.error?.message || approvePermission.error?.message}. Verifica que esté aplicada la migración integral SIDE 2.7.`);
      const writer = createPermission.data === true;
      setCanWrite(writer);
      setCanReverse(approvePermission.data === true);
      if (writer) {
        const { error: seedError } = await supabase.rpc('side_accounting_seed_chart', { p_organization_id: orgId });
        if (seedError) throw new Error(`No se pudo preparar el catálogo contable: ${seedError.message}. Verifica la migración contable y SIDE 2.7.`);
      }

      const [accountResult, entryResult] = await Promise.all([
        supabase.from('accounting_accounts').select('id,organization_id,account_code,account_name,account_type,normal_balance,description,is_postable,is_system,is_active').eq('organization_id', orgId).order('account_code', { ascending: true }),
        supabase.from('accounting_journal_entries').select('id,organization_id,entry_number,entry_date,description,reference,status,source,reverses_entry_id,created_at').eq('organization_id', orgId).order('entry_date', { ascending: false }).order('entry_number', { ascending: false }).limit(5000),
      ]);
      if (accountResult.error) throw new Error(`No se pudieron consultar las cuentas: ${accountResult.error.message}`);
      if (entryResult.error) throw new Error(`No se pudieron consultar los asientos: ${entryResult.error.message}`);
      const entryRows = (entryResult.data || []) as JournalEntry[];
      const entryIds = entryRows.map(row => row.id);
      const lineRows: JournalLine[] = [];
      for (let i = 0; i < entryIds.length; i += 250) {
        const chunk = entryIds.slice(i, i + 250);
        if (!chunk.length) continue;
        const { data, error: lineError } = await supabase.from('accounting_journal_lines')
          .select('id,organization_id,journal_entry_id,account_id,line_number,description,debit,credit')
          .eq('organization_id', orgId).in('journal_entry_id', chunk).order('line_number', { ascending: true });
        if (lineError) throw new Error(`No se pudieron consultar los movimientos contables: ${lineError.message}`);
        lineRows.push(...((data || []) as JournalLine[]));
      }
      setAccounts((accountResult.data || []) as Account[]);
      setEntries(entryRows);
      setLines(lineRows);
      if (entryRows.length >= 5000) setNotice('El libro contiene más de 5,000 asientos. Esta pantalla muestra los 5,000 más recientes.');
      else setNotice('Los registros contables se consultan directamente desde Supabase y están separados por empresa.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el módulo contable.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [companyId]);

  useEffect(() => { void loadData(); }, [loadData]);

  const accountById = useMemo(() => new Map(accounts.map(account => [account.id, account])), [accounts]);
  const entryById = useMemo(() => new Map(entries.map(entry => [entry.id, entry])), [entries]);
  const enrichedLines = useMemo(() => lines.map(line => ({
    ...line,
    entry: entryById.get(line.journal_entry_id),
    account: accountById.get(line.account_id),
  })).filter(line => line.entry && line.account), [lines, entryById, accountById]);
  const bounds = useMemo(() => monthBounds(month), [month]);

  const periodLines = useMemo(() => enrichedLines.filter(line => line.entry!.entry_date >= bounds.start && line.entry!.entry_date <= bounds.end), [enrichedLines, bounds]);
  const historicalLines = useMemo(() => enrichedLines.filter(line => line.entry!.entry_date <= bounds.end), [enrichedLines, bounds]);

  const sumFor = (rows: typeof enrichedLines, type: AccountType, creditNormal = type === 'income' || type === 'liability' || type === 'equity') => {
    return rows.filter(line => line.account!.account_type === type).reduce((total, line) => {
      const debit = amount(line.debit); const credit = amount(line.credit);
      return total + (creditNormal ? credit - debit : debit - credit);
    }, 0);
  };

  const periodIncome = roundMoney(sumFor(periodLines, 'income'));
  const periodExpenses = roundMoney(sumFor(periodLines, 'expense'));
  const periodResult = roundMoney(periodIncome - periodExpenses);
  const cashBalance = roundMoney(historicalLines.filter(line => ['1010','1020'].includes(line.account!.account_code)).reduce((total, line) => total + amount(line.debit) - amount(line.credit), 0));
  const receivableBalance = roundMoney(historicalLines.filter(line => line.account!.account_code === '1050').reduce((total, line) => total + amount(line.debit) - amount(line.credit), 0));
  const payableBalance = roundMoney(historicalLines.filter(line => line.account!.account_code === '2010').reduce((total, line) => total + amount(line.credit) - amount(line.debit), 0));

  const trialRows = useMemo(() => accounts.filter(account => account.is_active && account.is_postable).map(account => {
    const accountLines = historicalLines.filter(line => line.account_id === account.id);
    const debit = roundMoney(accountLines.reduce((total, line) => total + amount(line.debit), 0));
    const credit = roundMoney(accountLines.reduce((total, line) => total + amount(line.credit), 0));
    const balance = roundMoney(account.normal_balance === 'debit' ? debit - credit : credit - debit);
    return { account, debit, credit, balance };
  }).sort((a,b) => a.account.account_code.localeCompare(b.account.account_code)), [accounts, historicalLines]);
  const trialDebit = roundMoney(trialRows.reduce((total, row) => total + row.debit, 0));
  const trialCredit = roundMoney(trialRows.reduce((total, row) => total + row.credit, 0));
  const trialBalanced = Math.abs(trialDebit - trialCredit) < 0.01;

  const incomeRows = useMemo(() => accounts.filter(account => account.is_active && account.is_postable && ['income','expense'].includes(account.account_type)).map(account => {
    const accountLines = periodLines.filter(line => line.account_id === account.id);
    const debit = accountLines.reduce((total,line)=>total+amount(line.debit),0);
    const credit = accountLines.reduce((total,line)=>total+amount(line.credit),0);
    const value = account.account_type === 'income' ? credit - debit : debit - credit;
    return { account, value: roundMoney(value) };
  }).filter(row => Math.abs(row.value) > 0.001).sort((a,b)=>a.account.account_code.localeCompare(b.account.account_code)), [accounts, periodLines]);

  const balanceRows = useMemo(() => accounts.filter(account => account.is_active && account.is_postable && ['asset','liability','equity'].includes(account.account_type)).map(account => {
    const accountLines = historicalLines.filter(line => line.account_id === account.id);
    const debit = accountLines.reduce((total,line)=>total+amount(line.debit),0);
    const credit = accountLines.reduce((total,line)=>total+amount(line.credit),0);
    const value = account.normal_balance === 'debit' ? debit-credit : credit-debit;
    return { account, value: roundMoney(value) };
  }).filter(row => Math.abs(row.value) > 0.001).sort((a,b)=>a.account.account_code.localeCompare(b.account.account_code)), [accounts, historicalLines]);

  const assetTotal = roundMoney(balanceRows.filter(row=>row.account.account_type==='asset').reduce((total,row)=>total+row.value,0));
  const liabilityTotal = roundMoney(balanceRows.filter(row=>row.account.account_type==='liability').reduce((total,row)=>total+row.value,0));
  const equityAccountsTotal = roundMoney(balanceRows.filter(row=>row.account.account_type==='equity').reduce((total,row)=>total+row.value,0));
  const accumulatedIncome = roundMoney(sumFor(historicalLines, 'income'));
  const accumulatedExpenses = roundMoney(sumFor(historicalLines, 'expense'));
  const accumulatedResult = roundMoney(accumulatedIncome - accumulatedExpenses);
  const equityAndResult = roundMoney(equityAccountsTotal + accumulatedResult);
  const balanceDifference = roundMoney(assetTotal - liabilityTotal - equityAndResult);

  const visibleEntries = useMemo(() => entries.filter(entry => entry.entry_date >= bounds.start && entry.entry_date <= bounds.end), [entries, bounds]);
  const debitTotal = roundMoney(draftLines.reduce((total,line)=>total+amount(line.debit),0));
  const creditTotal = roundMoney(draftLines.reduce((total,line)=>total+amount(line.credit),0));
  const canPost = draftLines.length >= 2 && draftLines.every(line => line.account_id && ((amount(line.debit)>0 && amount(line.credit)===0) || (amount(line.credit)>0 && amount(line.debit)===0))) && Math.abs(debitTotal-creditTotal)<0.01;

  async function submitEntry(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!canWrite) { setError('Tu permiso departamental permite consultar, pero no crear movimientos contables.'); return; }
    if (!organizationId) { setError('No se pudo identificar la empresa en Supabase.'); return; }
    if (entryDescription.trim().length < 3) { setError('Escribe un concepto de al menos 3 caracteres.'); return; }
    if (!canPost) { setError('El asiento debe tener al menos dos movimientos y el total del debe debe coincidir con el haber.'); return; }
    setBusy(true);
    try {
      const payload = draftLines.map(line => ({ account_id: line.account_id, description: line.description.trim() || null, debit: amount(line.debit), credit: amount(line.credit) }));
      const { error: postError } = await supabase.rpc('side_accounting_post_journal_entry', {
        p_organization_id: organizationId,
        p_entry_date: entryDate,
        p_description: entryDescription.trim(),
        p_reference: entryReference.trim() || null,
        p_lines: payload,
      });
      if (postError) throw new Error(postError.message);
      setEntryDescription(''); setEntryReference(''); setEntryDate(today()); setDraftLines([emptyLine(nextLineKey), emptyLine(nextLineKey+1)]); setNextLineKey(nextLineKey+2);
      await loadData(false);
      setNotice('Asiento publicado. Los movimientos quedaron registrados de forma inmutable en el libro diario.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo publicar el asiento contable.');
    } finally { setBusy(false); }
  }

  async function createAccount(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    const code = newAccountCode.trim(); const name = newAccountName.trim();
    if (!/^\d{4,10}$/.test(code)) { setError('El código debe contener entre 4 y 10 dígitos.'); return; }
    if (name.length < 2) { setError('El nombre de la cuenta debe tener al menos 2 caracteres.'); return; }
    if (!canWrite) { setError('No tienes permisos para modificar el catálogo contable.'); return; }
    if (!organizationId) return;
    setBusy(true);
    try {
      const { data: actorId, error: actorError } = await supabase.rpc('side_current_user_id');
      if (actorError || !actorId) throw new Error(`No se pudo identificar al usuario que crea la cuenta: ${actorError?.message || 'identidad no disponible'}`);
      const normal = newAccountType === 'asset' || newAccountType === 'expense' ? 'debit' : 'credit';
      const { error: insertError } = await supabase.from('accounting_accounts').insert({
        organization_id: organizationId, created_by: actorId, account_code: code, account_name: name,
        account_type: newAccountType, normal_balance: normal,
        description: newAccountDescription.trim() || null, is_postable: true,
        is_system: false, is_active: true,
      });
      if (insertError) {
        if (insertError.code === '23505') throw new Error('Ese código de cuenta ya existe en esta empresa.');
        throw new Error(insertError.message);
      }
      setNewAccountCode(''); setNewAccountName(''); setNewAccountDescription('');
      await loadData(false);
      setNotice('Cuenta contable agregada.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo crear la cuenta.'); }
    finally { setBusy(false); }
  }

  async function reverseEntry(entry: JournalEntry) {
    if (!canReverse || !organizationId || entry.reverses_entry_id) return;
    if (!window.confirm(`¿Crear una reversión del asiento #${entry.entry_number}? Se generará un nuevo asiento; el original no se eliminará.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: reverseError } = await supabase.rpc('side_accounting_reverse_journal_entry', {
        p_organization_id: organizationId, p_entry_id: entry.id, p_reverse_date: today(),
      });
      if (reverseError) throw new Error(reverseError.message);
      await loadData(false);
      setNotice(`Se creó la reversión del asiento #${entry.entry_number}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo revertir el asiento.'); }
    finally { setBusy(false); }
  }

  function exportCurrent() {
    const prefix = `SIDE_${companyId}_${month}`;
    if (tab === 'trial') {
      downloadCsv(`${prefix}_balance_comprobacion.csv`, [['Código','Cuenta','Tipo','Debe','Haber','Saldo'], ...trialRows.map(row=>[row.account.account_code,row.account.account_name,ACCOUNT_TYPE_LABEL[row.account.account_type],row.debit.toFixed(2),row.credit.toFixed(2),row.balance.toFixed(2)]), ['TOTALES','','',trialDebit.toFixed(2),trialCredit.toFixed(2),'']]);
      return;
    }
    if (tab === 'income') {
      downloadCsv(`${prefix}_estado_resultados.csv`, [['Código','Cuenta','Tipo','Importe'], ...incomeRows.map(row=>[row.account.account_code,row.account.account_name,ACCOUNT_TYPE_LABEL[row.account.account_type],row.value.toFixed(2)]), ['Ingresos','','',periodIncome.toFixed(2)], ['Gastos y costos','','',periodExpenses.toFixed(2)], ['Resultado neto','','',periodResult.toFixed(2)]]);
      return;
    }
    if (tab === 'balance') {
      downloadCsv(`${prefix}_balance_general.csv`, [['Código','Cuenta','Tipo','Saldo'], ...balanceRows.map(row=>[row.account.account_code,row.account.account_name,ACCOUNT_TYPE_LABEL[row.account.account_type],row.value.toFixed(2)]), ['Total activo','','',assetTotal.toFixed(2)], ['Total pasivo','','',liabilityTotal.toFixed(2)], ['Capital más resultado acumulado','','',equityAndResult.toFixed(2)], ['Diferencia','','',balanceDifference.toFixed(2)]]);
      return;
    }
    if (tab === 'journal') {
      downloadCsv(`${prefix}_libro_diario.csv`, [['Asiento','Fecha','Concepto','Referencia','Código','Cuenta','Debe','Haber'], ...periodLines.map(line=>[line.entry!.entry_number,line.entry!.entry_date,line.entry!.description,line.entry!.reference||'',line.account!.account_code,line.account!.account_name,amount(line.debit).toFixed(2),amount(line.credit).toFixed(2)])]);
      return;
    }
    downloadCsv(`${prefix}_catalogo_cuentas.csv`, [['Código','Cuenta','Tipo','Naturaleza','Estado'], ...accounts.map(account=>[account.account_code,account.account_name,ACCOUNT_TYPE_LABEL[account.account_type],account.normal_balance,account.is_active?'Activa':'Inactiva'])]);
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Resumen' }, { id: 'journal', label: 'Libro diario' },
    { id: 'accounts', label: 'Catálogo de cuentas' }, { id: 'trial', label: 'Balance de comprobación' },
    { id: 'income', label: 'Estado de resultados' }, { id: 'balance', label: 'Balance general' },
    { id: 'imports', label: 'Importar Excel' }, { id: 'services', label: 'Servicios y honorarios' },
  ];

  return <section className="accounting-workspace">
    <header className="accounting-heading">
      <div><div className="accounting-eyebrow"><BookOpenCheck size={15}/> CONTABILIDAD Y FINANZAS</div><h2>Contabilidad empresarial</h2><p>{companyName} · Libro diario de partida doble y reportes financieros calculados desde los movimientos registrados.</p></div>
      <div className="accounting-heading-actions"><label className="accounting-period">Periodo de análisis<input type="month" value={month} onChange={event=>setMonth(event.target.value)}/></label><button type="button" className="secondary" onClick={()=>void loadData()} disabled={loading||busy}><RefreshCw size={15}/> Actualizar</button><button type="button" onClick={exportCurrent} disabled={loading||accounts.length===0}><Download size={15}/> Exportar CSV</button></div>
    </header>

    {!canWrite && !loading && <div className="accounting-notice accounting-readonly" role="status"><ShieldCheck size={17}/><span>Tu acceso de Contabilidad es de consulta. Solicita al propietario permisos de creación o aprobación para realizar otras operaciones.</span></div>}
    {error && <div className="accounting-notice accounting-error" role="alert"><ShieldCheck size={17}/><span>{error}</span></div>}
    {notice && !error && <div className="accounting-notice accounting-success" role="status"><CheckCircle2 size={17}/><span>{notice}</span></div>}

    <nav className="accounting-tabs" aria-label="Módulos contables">{tabs.map(item=><button key={item.id} type="button" className={tab===item.id?'active':''} onClick={()=>setTab(item.id)}>{item.label}</button>)}</nav>

    {loading ? <div className="accounting-empty"><RefreshCw size={22}/> Preparando el catálogo y consultando la contabilidad de la empresa…</div> : <>
      {tab === 'overview' && <>
        <div className="accounting-kpis">
          <article><span>Ingresos del periodo</span><strong>{money(periodIncome,currency)}</strong><small><ArrowUpRight size={13}/> Ingresos contabilizados</small></article>
          <article><span>Gastos y costos</span><strong>{money(periodExpenses,currency)}</strong><small><ArrowDownRight size={13}/> Movimientos del periodo</small></article>
          <article className={periodResult<0?'accounting-kpi-negative':'accounting-kpi-positive'}><span>Resultado del periodo</span><strong>{money(periodResult,currency)}</strong><small><TrendingUp size={13}/> Ingresos menos gastos y costos</small></article>
          <article><span>Efectivo y bancos</span><strong>{money(cashBalance,currency)}</strong><small><Landmark size={13}/> Saldo contable acumulado</small></article>
        </div>
        <div className="accounting-secondary-kpis"><span>Cuentas por cobrar <b>{money(receivableBalance,currency)}</b></span><span>Cuentas por pagar <b>{money(payableBalance,currency)}</b></span><span>Asientos del periodo <b>{visibleEntries.length}</b></span><span>Catálogo <b>{accounts.filter(account=>account.is_active&&account.is_postable).length} cuentas activas</b></span></div>
        <div className="accounting-grid">
          <article className="accounting-panel"><div className="accounting-panel-title"><Scale size={18}/><div><h3>Comprobación de partida doble</h3><p>Todos los asientos publicados deben mantener el debe y el haber iguales.</p></div></div><div className="accounting-checkline"><span>Total debe acumulado</span><b>{money(trialDebit,currency)}</b></div><div className="accounting-checkline"><span>Total haber acumulado</span><b>{money(trialCredit,currency)}</b></div><div className={`accounting-balance-flag ${trialBalanced?'is-ok':'is-error'}`}>{trialBalanced?<CheckCircle2 size={16}/>:<ShieldCheck size={16}/>} {trialBalanced?'Balance de comprobación cuadrado':'Se detectó una diferencia; revisa el libro diario'}</div></article>
          <article className="accounting-panel"><div className="accounting-panel-title"><Calculator size={18}/><div><h3>Posición financiera</h3><p>Balance acumulado hasta el último día del periodo seleccionado.</p></div></div><div className="accounting-checkline"><span>Total activo</span><b>{money(assetTotal,currency)}</b></div><div className="accounting-checkline"><span>Pasivo</span><b>{money(liabilityTotal,currency)}</b></div><div className="accounting-checkline"><span>Capital + resultado acumulado</span><b>{money(equityAndResult,currency)}</b></div><div className={`accounting-balance-flag ${Math.abs(balanceDifference)<0.01?'is-ok':'is-error'}`}>{Math.abs(balanceDifference)<0.01?'Ecuación contable equilibrada':`Diferencia: ${money(balanceDifference,currency)}`}</div></article>
        </div>
        <article className="accounting-panel"><div className="accounting-panel-title"><FileText size={18}/><div><h3>Actividad reciente</h3><p>Últimos asientos publicados para esta empresa.</p></div></div>{entries.slice(0,6).length? <div className="accounting-entry-list">{entries.slice(0,6).map(entry=><div className="accounting-entry-row" key={entry.id}><span className="accounting-entry-number">#{entry.entry_number}</span><div><b>{entry.description}</b><small>{entry.entry_date} · {entry.reference||'Sin referencia'}</small></div><span className={entry.source==='reversal'?'accounting-reversal':'accounting-posted'}>{entry.source==='reversal'?'Reversión':'Publicado'}</span></div>)}</div>:<div className="accounting-empty">Aún no hay asientos. Publica el primero desde el Libro diario.</div>}</article>
      </>}

      {tab === 'journal' && <div className="accounting-journal-layout">
        {canWrite && <article className="accounting-panel"><div className="accounting-panel-title"><Plus size={18}/><div><h3>Registrar asiento contable</h3><p>Registra una operación con partida doble. El sistema no permitirá publicar asientos descuadrados.</p></div></div>
          <form className="accounting-form" onSubmit={submitEntry}>
            <div className="accounting-form-row"><label>Fecha<input type="date" required value={entryDate} onChange={event=>setEntryDate(event.target.value)}/></label><label>Referencia<input maxLength={120} value={entryReference} onChange={event=>setEntryReference(event.target.value)} placeholder="Factura, recibo o folio interno"/></label></div>
            <label>Concepto<input required minLength={3} maxLength={500} value={entryDescription} onChange={event=>setEntryDescription(event.target.value)} placeholder="Ej. Venta de productos al contado"/></label>
            <div className="accounting-lines-title"><b>Movimientos del asiento</b><button type="button" className="secondary small" onClick={()=>{setDraftLines(current=>[...current,emptyLine(nextLineKey)]);setNextLineKey(key=>key+1);}} disabled={draftLines.length>=80}><Plus size={14}/> Agregar línea</button></div>
            <div className="accounting-line-head"><span>Cuenta contable</span><span>Debe</span><span>Haber</span><span>Acción</span></div>
            {draftLines.map((line,index)=><div className="accounting-line-input" key={line.key}>
              <select required value={line.account_id} onChange={event=>setDraftLines(current=>current.map(item=>item.key===line.key?{...item,account_id:event.target.value}:item))}><option value="">Selecciona una cuenta</option>{accounts.filter(account=>account.is_active&&account.is_postable).map(account=><option key={account.id} value={account.id}>{account.account_code} · {account.account_name}</option>)}</select>
              <input aria-label={`Debe línea ${index+1}`} type="number" min="0" step="0.01" value={line.debit} onChange={event=>setDraftLines(current=>current.map(item=>item.key===line.key?{...item,debit:event.target.value,credit:event.target.value?'0':''}:item))} placeholder="0.00"/>
              <input aria-label={`Haber línea ${index+1}`} type="number" min="0" step="0.01" value={line.credit} onChange={event=>setDraftLines(current=>current.map(item=>item.key===line.key?{...item,credit:event.target.value,debit:event.target.value?'0':''}:item))} placeholder="0.00"/>
              <button type="button" className="accounting-remove-line" aria-label={`Quitar línea ${index+1}`} onClick={()=>setDraftLines(current=>current.length>2?current.filter(item=>item.key!==line.key):current)} disabled={draftLines.length<=2}><Trash2 size={14}/></button>
            </div>)}
            <div className="accounting-totals"><span>Debe <b>{money(debitTotal,currency)}</b></span><span>Haber <b>{money(creditTotal,currency)}</b></span><strong className={Math.abs(debitTotal-creditTotal)<0.01&&debitTotal>0?'is-balanced':'is-unbalanced'}>{debitTotal>0&&Math.abs(debitTotal-creditTotal)<0.01?'Asiento cuadrado':`Diferencia ${money(Math.abs(debitTotal-creditTotal),currency)}`}</strong></div>
            <button type="submit" disabled={busy||!canPost||!entryDescription.trim()||!organizationId}><BookOpenCheck size={16}/> {busy?'Publicando…':'Publicar asiento contable'}</button>
          </form>
        </article>}
        <article className="accounting-panel"><div className="accounting-panel-title"><FileText size={18}/><div><h3>Libro diario del periodo</h3><p>Los registros publicados no se editan ni se eliminan. Se corrigen mediante reversión.</p></div></div>{visibleEntries.length?<div className="accounting-entry-list">{visibleEntries.map(entry=>{const entryLines=enrichedLines.filter(line=>line.journal_entry_id===entry.id);const alreadyReversed=entries.some(item=>item.reverses_entry_id===entry.id);return <details className="accounting-entry-detail" key={entry.id}><summary><span className="accounting-entry-number">#{entry.entry_number}</span><span><b>{entry.description}</b><small>{entry.entry_date} · {entry.reference||'Sin referencia'}</small></span><b>{money(entryLines.reduce((sum,line)=>sum+amount(line.debit),0),currency)}</b></summary><div className="accounting-entry-lines">{entryLines.map(line=><div key={line.id}><span>{line.account?.account_code} · {line.account?.account_name}</span><b>{line.debit?money(amount(line.debit),currency):'—'}</b><b>{line.credit?money(amount(line.credit),currency):'—'}</b></div>)}</div>{canReverse&&!alreadyReversed&&entry.source!=='reversal'&&<button type="button" className="secondary small" onClick={()=>void reverseEntry(entry)} disabled={busy}><RotateCcw size={14}/> Crear reversión</button>}</details>;})}</div>:<div className="accounting-empty">No hay asientos publicados en este periodo.</div>}</article>
      </div>}

      {tab === 'accounts' && (
        <div className="accounting-journal-layout">
          {canWrite && (
            <article className="accounting-panel">
              <div className="accounting-panel-title"><Plus size={18}/><div><h3>Agregar cuenta</h3><p>Amplía el catálogo contable de tu empresa.</p></div></div>
              <form className="accounting-form" onSubmit={createAccount}>
                <label>Código numérico<input required minLength={4} maxLength={10} pattern="[0-9]{4,10}" value={newAccountCode} onChange={event=>setNewAccountCode(event.target.value)} placeholder="Ej. 6080"/></label>
                <label>Nombre de la cuenta<input required minLength={2} maxLength={140} value={newAccountName} onChange={event=>setNewAccountName(event.target.value)} placeholder="Ej. Capacitación"/></label>
                <label>Tipo de cuenta<select value={newAccountType} onChange={event=>setNewAccountType(event.target.value as AccountType)}>{DEFAULT_TYPES.map(type=><option key={type} value={type}>{ACCOUNT_TYPE_LABEL[type]}</option>)}</select></label>
                <label>Descripción<textarea rows={2} maxLength={500} value={newAccountDescription} onChange={event=>setNewAccountDescription(event.target.value)}/></label>
                <p className="accounting-form-hint">La naturaleza del saldo se asigna automáticamente según el tipo de cuenta.</p>
                <button type="submit" disabled={busy}><Plus size={15}/> Guardar cuenta</button>
              </form>
            </article>
          )}
          <article className="accounting-panel">
            <div className="accounting-panel-title"><Calculator size={18}/><div><h3>Catálogo de cuentas</h3><p>Las cuentas predeterminadas están protegidas para mantener la estructura contable.</p></div></div>
            <div className="accounting-table-wrap">
              <table className="accounting-table">
                <thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th>Naturaleza</th><th>Origen</th></tr></thead>
                <tbody>{accounts.map(account=><tr key={account.id}><td>{account.account_code}</td><td><b>{account.account_name}</b>{account.description&&<small>{account.description}</small>}</td><td>{ACCOUNT_TYPE_LABEL[account.account_type]}</td><td>{account.normal_balance==='debit'?'Deudora':'Acreedora'}</td><td>{account.is_system?'Estándar':'Personalizada'}</td></tr>)}</tbody>
              </table>
            </div>
          </article>
        </div>
      )}

      {tab === 'trial' && <article className="accounting-panel"><div className="accounting-panel-title"><Scale size={18}/><div><h3>Balance de comprobación</h3><p>Movimientos acumulados desde el inicio de los registros hasta {bounds.end}.</p></div></div><div className="accounting-table-wrap"><table className="accounting-table"><thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th>Debe</th><th>Haber</th><th>Saldo natural</th></tr></thead><tbody>{trialRows.map(row=><tr key={row.account.id}><td>{row.account.account_code}</td><td><b>{row.account.account_name}</b></td><td>{ACCOUNT_TYPE_LABEL[row.account.account_type]}</td><td>{money(row.debit,currency)}</td><td>{money(row.credit,currency)}</td><td>{money(row.balance,currency)}</td></tr>)}</tbody><tfoot><tr><th colSpan={3}>Totales</th><th>{money(trialDebit,currency)}</th><th>{money(trialCredit,currency)}</th><th>{trialBalanced?'Cuadrado':'Revisar'}</th></tr></tfoot></table></div><div className={`accounting-balance-flag ${trialBalanced?'is-ok':'is-error'}`}>{trialBalanced?'Debe y haber coinciden.':'Existe una diferencia entre debe y haber.'}</div></article>}

      {tab === 'income' && <article className="accounting-panel"><div className="accounting-panel-title"><TrendingUp size={18}/><div><h3>Estado de resultados</h3><p>Resultados del {bounds.start} al {bounds.end}. No sustituye estados fiscales o dictaminados.</p></div></div><div className="accounting-statement">{incomeRows.map(row=><div className="accounting-statement-row" key={row.account.id}><span>{row.account.account_code} · {row.account.account_name}</span><b>{money(row.value,currency)}</b></div>)}<div className="accounting-statement-total"><span>Ingresos</span><b>{money(periodIncome,currency)}</b></div><div className="accounting-statement-total"><span>Gastos y costos</span><b>{money(periodExpenses,currency)}</b></div><div className="accounting-statement-result"><span>Resultado neto del periodo</span><b>{money(periodResult,currency)}</b></div></div></article>}

      {tab === 'imports' && organizationId && <AccountingExcelImport organizationId={organizationId} accounts={accounts} currency={currency} canWrite={canWrite} onImported={()=>void loadData(false)}/> }
      {tab === 'services' && organizationId && <AccountingServices organizationId={organizationId} currency={currency} canWrite={canWrite}/> }
      {tab === 'balance' && <article className="accounting-panel"><div className="accounting-panel-title"><Scale size={18}/><div><h3>Balance general</h3><p>Posición acumulada al {bounds.end}. El resultado acumulado se presenta separado del capital registrado.</p></div></div><div className="accounting-statement"><h4>Activos</h4>{balanceRows.filter(row=>row.account.account_type==='asset').map(row=><div className="accounting-statement-row" key={row.account.id}><span>{row.account.account_code} · {row.account.account_name}</span><b>{money(row.value,currency)}</b></div>)}<div className="accounting-statement-total"><span>Total activo</span><b>{money(assetTotal,currency)}</b></div><h4>Pasivos</h4>{balanceRows.filter(row=>row.account.account_type==='liability').map(row=><div className="accounting-statement-row" key={row.account.id}><span>{row.account.account_code} · {row.account.account_name}</span><b>{money(row.value,currency)}</b></div>)}<div className="accounting-statement-total"><span>Total pasivo</span><b>{money(liabilityTotal,currency)}</b></div><h4>Capital y resultados</h4>{balanceRows.filter(row=>row.account.account_type==='equity').map(row=><div className="accounting-statement-row" key={row.account.id}><span>{row.account.account_code} · {row.account.account_name}</span><b>{money(row.value,currency)}</b></div>)}<div className="accounting-statement-row"><span>Resultado acumulado (antes de cierre)</span><b>{money(accumulatedResult,currency)}</b></div><div className="accounting-statement-total"><span>Capital + resultado acumulado</span><b>{money(equityAndResult,currency)}</b></div><div className="accounting-statement-result"><span>Diferencia de la ecuación contable</span><b>{money(balanceDifference,currency)}</b></div></div><p className="accounting-form-hint">El resultado acumulado es informativo y se muestra antes de cualquier proceso de cierre contable. SIDE 2.7 no realiza cierres fiscales ni determina impuestos.</p></article>}
    </>}
    <footer className="accounting-disclaimer"><ShieldCheck size={15}/><span>Los asientos se almacenan en Supabase por organización. SIDE 2.7 ofrece contabilidad administrativa de partida doble; no es un sistema de facturación electrónica, no se conecta a bancos y no sustituye la revisión de un profesional contable o fiscal. Los datos y reportes dependen de la información capturada.</span></footer>
  </section>;
}
