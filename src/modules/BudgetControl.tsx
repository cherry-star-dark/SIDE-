import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BadgeCheck, Calculator, FileDown, Pencil, Plus, Receipt, RefreshCw, Save, Trash2, Wallet } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { supabase } from '../lib/supabase';
import { getSupabaseOrganizationId } from '../lib/prototype-api';
import './budget-control.css';

type BudgetRow = { id: string; category_id: string; category: string; period: string; amount: string; notes?: string | null };
type ExpenseRow = { id: string; category_id: string; category: string; period: string; expense_date: string; amount: string; description?: string | null };
type Props = { companyId: number; companyName: string; currency: string };
type Summary = { category: string; budget: number; actual: number; variance: number; variancePercent: number | null };
type CategoryRow = { id: string; name: string; category_type: 'income' | 'expense' };
const categories = ['Materia prima', 'Nómina', 'Transporte', 'Servicios', 'Comercialización', 'Tecnología', 'Mantenimiento', 'Administración', 'Otros'];
const monthNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const dateNow = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const normalize = (value: string) => value.trim().toLocaleLowerCase('es-MX');
const n = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
function money(value: number, currency: string) { try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); } catch { return `${currency} ${value.toLocaleString('es-MX')}`; } }
function monthBounds(period: string) { const [year, month] = period.split('-').map(Number); return { start: `${period}-01`, end: `${period}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}` }; }

export default function BudgetControl({ companyId, companyName, currency }: Props) {
  const [organizationId, setOrganizationId] = useState('');
  const [financeDepartmentId, setFinanceDepartmentId] = useState('');
  const [administrationDepartmentId, setAdministrationDepartmentId] = useState('');
  const [period, setPeriod] = useState(monthNow);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [category, setCategory] = useState('Materia prima');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetNotes, setBudgetNotes] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseCategory, setExpenseCategory] = useState('Materia prima');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(dateNow);
  const [expenseDescription, setExpenseDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [canDelete, setCanDelete] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function refresh() {
    setLoading(true); setError('');
    try {
      const orgId = organizationId || await getSupabaseOrganizationId(companyId);
      setOrganizationId(orgId);
      const [viewPermission, createPermission, editPermission, deletePermission, departments] = await Promise.all([
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'finance', p_action: 'view' }),
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'finance', p_action: 'create' }),
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'finance', p_action: 'edit' }),
        supabase.rpc('side_27_has_department_code_permission', { p_organization_id: orgId, p_department_code: 'finance', p_action: 'delete' }),
        supabase.from('side_departments').select('id,department_code').eq('organization_id', orgId).in('department_code', ['finance', 'administration']),
      ]);
      const permissionError = viewPermission.error || createPermission.error || editPermission.error || deletePermission.error;
      if (permissionError) throw new Error(`No se pudieron consultar los permisos de Finanzas: ${permissionError.message}. Verifica la migración SIDE 2.7.`);
      if (departments.error) throw new Error(`No se pudieron consultar las áreas de la empresa: ${departments.error.message}`);
      if (viewPermission.data !== true) throw new Error('Tu usuario no tiene permiso de consulta en el departamento de Finanzas. Solicita acceso al propietario.');
      setCanCreate(createPermission.data === true); setCanEdit(editPermission.data === true); setCanDelete(deletePermission.data === true);
      const deptRows = departments.data || [];
      setFinanceDepartmentId(deptRows.find(row => row.department_code === 'finance')?.id || '');
      setAdministrationDepartmentId(deptRows.find(row => row.department_code === 'administration')?.id || '');
      const { start, end } = monthBounds(period);
      const { data: budgetHeaders, error: headerError } = await supabase.from('budgets')
        .select('id').eq('organization_id', orgId).eq('budget_type', 'expense')
        .lte('period_start', end).gte('period_end', start).neq('status', 'archived');
      if (headerError) throw new Error(`No se pudieron consultar los presupuestos: ${headerError.message}`);
      const headerIds = (budgetHeaders || []).map(row => row.id);
      let budgetRows: BudgetRow[] = [];
      if (headerIds.length) {
        const { data: lineRows, error: lineError } = await supabase.from('budget_lines')
          .select('id,organization_id,budget_id,category_id,planned_amount,notes,budget:budgets!inner(period_start),category:budget_categories!inner(name)')
          .eq('organization_id', orgId).in('budget_id', headerIds);
        if (lineError) throw new Error(`No se pudieron consultar las partidas presupuestarias: ${lineError.message}`);
        budgetRows = (lineRows || []).map((row: any) => ({
          id: String(row.id), category_id: String(row.category_id), category: String(row.category?.name || 'Categoría'),
          period: String(row.budget?.period_start || start).slice(0, 7), amount: String(row.planned_amount), notes: row.notes,
        }));
      }
      const { data: expenseRows, error: expenseError } = await supabase.from('expenses')
        .select('id,category_id,amount,expense_date,description,category:budget_categories!inner(name)')
        .eq('organization_id', orgId).gte('expense_date', start).lte('expense_date', end).neq('status', 'void')
        .order('expense_date', { ascending: false });
      if (expenseError) throw new Error(`No se pudieron consultar los gastos: ${expenseError.message}`);
      setBudgets(budgetRows);
      setExpenses((expenseRows || []).map((row: any) => ({
        id: String(row.id), category_id: String(row.category_id), category: String(row.category?.name || 'Categoría'),
        period, expense_date: String(row.expense_date), amount: String(row.amount), description: row.description,
      })));
    } catch (reason) { setError((reason as Error).message || 'No se pudo cargar el control presupuestario.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); /* La empresa y el mes definen el conjunto local. */ }, [companyId, period]);
  useEffect(() => { if (!expenseDate.startsWith(period)) setExpenseDate(`${period}-01`); }, [period, expenseDate]);

  const summaries = useMemo<Summary[]>(() => {
    const grouped = new Map<string, { label: string; planned: number; actual: number }>();
    budgets.forEach(row => { const key = normalize(row.category); const item = grouped.get(key) || { label: row.category, planned: 0, actual: 0 }; item.planned += n(row.amount); grouped.set(key, item); });
    expenses.forEach(row => { const key = normalize(row.category); const item = grouped.get(key) || { label: row.category, planned: 0, actual: 0 }; item.actual += n(row.amount); grouped.set(key, item); });
    return [...grouped.values()].map(item => { const variance = item.actual - item.planned; return { category: item.label, budget: item.planned, actual: item.actual, variance, variancePercent: item.planned > 0 ? variance / item.planned * 100 : null }; })
      .sort((a, b) => b.variance - a.variance || a.category.localeCompare(b.category, 'es-MX'));
  }, [budgets, expenses]);
  const rows = summaries;
  const totalBudget = summaries.reduce((sum, row) => sum + row.budget, 0);
  const totalActual = expenses.reduce((sum, row) => sum + n(row.amount), 0);
  const totalVariance = totalActual - totalBudget;
  const usage = totalBudget > 0 ? totalActual / totalBudget * 100 : null;
  const periodLabel = new Date(`${period}-01T12:00:00`).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });

  async function getOrCreateCategory(label: string): Promise<CategoryRow> {
    if (!organizationId) throw new Error('No se identificó la empresa.');
    const { data: found, error: lookupError } = await supabase.from('budget_categories').select('id,name,category_type')
      .eq('organization_id', organizationId).eq('name', label).eq('category_type', 'expense').maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (found) return found as CategoryRow;
    if (!canCreate) throw new Error('No tienes permiso para crear nuevas categorías en Finanzas. Solicita al propietario que la registre.');
    const { data: created, error: createError } = await supabase.from('budget_categories')
      .insert({ organization_id: organizationId, name: label, category_type: 'expense', is_active: true })
      .select('id,name,category_type').single();
    if (createError || !created) throw new Error(createError?.message || 'No se pudo crear la categoría.');
    return created as CategoryRow;
  }
  async function getOrCreateMonthlyBudget(): Promise<string> {
    const { start, end } = monthBounds(period);
    const { data: existing, error: lookupError } = await supabase.from('budgets').select('id').eq('organization_id', organizationId)
      .eq('name', `Presupuesto operativo ${period}`).eq('budget_type', 'expense').maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (existing) return String(existing.id);
    const { data: actorId, error: actorError } = await supabase.rpc('side_current_user_id');
    if (actorError || !actorId) throw new Error(actorError?.message || 'No se pudo identificar al usuario.');
    const { data: created, error: createError } = await supabase.from('budgets').insert({
      organization_id: organizationId, name: `Presupuesto operativo ${period}`, description: `Presupuesto mensual de ${period}`,
      budget_type: 'expense', period_start: start, period_end: end, currency, status: 'active', created_by: actorId,
    }).select('id').single();
    if (createError || !created) throw new Error(createError?.message || 'No se pudo crear el presupuesto mensual.');
    return String(created.id);
  }
  async function saveBudget(event: React.FormEvent) {
    event.preventDefault(); const value = Number(budgetAmount); const label = category.trim();
    if (!canCreate && !canEdit) { setError('No tienes permiso para crear o editar partidas presupuestarias.'); return; }
    if (label.length < 2) { setError('Escribe una categoría de al menos dos caracteres.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('El presupuesto debe ser mayor que cero.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const categoryRow = await getOrCreateCategory(label);
      if (editingId) {
        if (!canEdit) throw new Error('Tu permiso permite consultar y crear, pero no editar partidas existentes.');
        const { error: updateError } = await supabase.from('budget_lines').update({ planned_amount: value, notes: budgetNotes.trim() || null, category_id: categoryRow.id }).eq('organization_id', organizationId).eq('id', editingId);
        if (updateError) throw new Error(updateError.message);
      } else {
        if (!canCreate) throw new Error('No tienes permiso para crear partidas presupuestarias.');
        const budgetId = await getOrCreateMonthlyBudget();
        const { error: insertError } = await supabase.from('budget_lines').insert({ organization_id: organizationId, budget_id: budgetId, category_id: categoryRow.id, planned_amount: value, notes: budgetNotes.trim() || null });
        if (insertError) throw new Error(insertError.message);
      }
      setNotice(editingId ? 'Presupuesto actualizado.' : 'Presupuesto registrado.'); setEditingId(null); setCategory('Materia prima'); setBudgetAmount(''); setBudgetNotes(''); await refresh();
    } catch (reason) { setError((reason as Error).message || 'No se pudo guardar el presupuesto.'); }
    finally { setBusy(false); }
  }
  function editBudget(row: BudgetRow) { if (!canEdit) return; setEditingId(row.id); setCategory(row.category); setBudgetAmount(String(row.amount)); setBudgetNotes(row.notes || ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  async function removeBudget(row: BudgetRow) {
    if (!canDelete || !window.confirm(`¿Eliminar el presupuesto de ${row.category}? Los gastos registrados se conservarán.`)) return;
    setBusy(true); setError(''); setNotice('');
    try { const { error: deleteError } = await supabase.from('budget_lines').delete().eq('organization_id', organizationId).eq('id', row.id); if (deleteError) throw new Error(deleteError.message); setNotice('Partida presupuestaria eliminada. Los gastos se conservaron.'); if (editingId === row.id) setEditingId(null); await refresh(); }
    catch (reason) { setError((reason as Error).message || 'No se pudo eliminar el presupuesto.'); }
    finally { setBusy(false); }
  }
  async function addExpense(event: React.FormEvent) {
    event.preventDefault(); const value = Number(expenseAmount); const label = expenseCategory.trim();
    if (!canCreate) { setError('No tienes permiso para registrar gastos en Finanzas.'); return; }
    if (label.length < 2) { setError('Escribe una categoría válida.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('El gasto debe ser mayor que cero.'); return; }
    if (!expenseDate.startsWith(period)) { setError('La fecha debe pertenecer al periodo seleccionado.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const categoryRow = await getOrCreateCategory(label);
      const { data: actorId, error: actorError } = await supabase.rpc('side_current_user_id');
      if (actorError || !actorId) throw new Error(actorError?.message || 'No se pudo identificar al usuario.');
      const { error: insertError } = await supabase.from('expenses').insert({
        organization_id: organizationId, category_id: categoryRow.id, description: expenseDescription.trim() || label,
        amount: value, currency, expense_date: expenseDate, status: 'recorded', created_by: actorId,
      });
      if (insertError) throw new Error(insertError.message);
      setExpenseAmount(''); setExpenseDescription(''); setNotice('Gasto registrado correctamente en Finanzas.'); await refresh();
    } catch (reason) { setError((reason as Error).message || 'No se pudo registrar el gasto.'); }
    finally { setBusy(false); }
  }
  async function removeExpense(row: ExpenseRow) {
    if (!canDelete || !window.confirm(`¿Eliminar el gasto de ${money(n(row.amount), currency)} en ${row.category}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try { const { error: deleteError } = await supabase.from('expenses').delete().eq('organization_id', organizationId).eq('id', row.id); if (deleteError) throw new Error(deleteError.message); setNotice('Movimiento eliminado.'); await refresh(); }
    catch (reason) { setError((reason as Error).message || 'No se pudo eliminar el gasto.'); }
    finally { setBusy(false); }
  }
  async function sendToDecisions(row: Summary) {
    if (!financeDepartmentId || !administrationDepartmentId) { setError('No se encontraron los departamentos de Finanzas y Administración para enviar la desviación.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data: actorId, error: actorError } = await supabase.rpc('side_current_user_id');
      if (actorError || !actorId) throw new Error(actorError?.message || 'No se pudo identificar al usuario.');
      const pct = row.variancePercent;
      const message = `${row.category}: presupuesto ${money(row.budget, currency)}, gasto ${money(row.actual, currency)}, desviación ${money(row.variance, currency)} (${pct === null ? 'sin base porcentual' : `${pct.toFixed(2)}%`}) en ${period}. Los importes requieren validación documental.`;
      const { error: requestError } = await supabase.from('side_department_requests').insert({
        organization_id: organizationId, source_department_id: financeDepartmentId, target_department_id: administrationDepartmentId,
        request_type: 'budget_variance', title: `Desviación presupuestaria: ${row.category} (${period})`, message, requested_by: actorId,
      });
      if (requestError) throw new Error(requestError.message);
      setNotice('Desviación enviada a Administración mediante una solicitud interdepartamental controlada.');
    } catch (reason) { setError((reason as Error).message || 'No se pudo enviar la desviación.'); }
    finally { setBusy(false); }
  }
  function exportPdf() {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' }); let y = 18;
    const line = (text: string, size = 9, color: [number, number, number] = [38, 52, 71], bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); const lines = doc.splitTextToSize(text, 185); if (y + lines.length * 5 > 282) { doc.addPage(); y = 18; } doc.text(lines, 12, y); y += lines.length * 5 + 2; };
    line('SIDE · CONTROL PRESUPUESTARIO', 15, [13, 43, 68], true); line(companyName, 10, [90, 105, 120]); line(`Periodo: ${periodLabel}`, 10, [90, 105, 120]);
    line(`Presupuesto asignado: ${money(totalBudget, currency)}`, 10, [13, 43, 68], true); line(`Gasto registrado: ${money(totalActual, currency)}`, 10, [13, 43, 68], true); line(`Desviación total: ${money(totalVariance, currency)}`, 10, totalVariance > 0 ? [173, 76, 48] : [17, 124, 137], true); y += 4; line('COMPARACIÓN POR CATEGORÍA', 10, [13, 43, 68], true);
    rows.forEach(row => line(`${row.category} | Presupuesto: ${money(row.budget, currency)} | Gasto: ${money(row.actual, currency)} | Desviación: ${money(row.variance, currency)}${row.variancePercent === null ? ' | Sin base porcentual' : ` | ${row.variancePercent.toFixed(2)}%`}`, 8));
    y += 4; line('CRITERIO DE INTERPRETACIÓN', 9, [13, 43, 68], true); line('Desviación = gasto registrado menos presupuesto asignado. Un valor positivo indica gasto por encima del presupuesto. Las cifras proceden de registros capturados por la empresa y no se verifican contra bancos ni comprobantes externos.', 8); line('Este informe es una herramienta de control interno y no sustituye estados financieros, auditoría ni asesoría profesional.', 8, [105, 105, 105]);
    doc.save(`SIDE_Control_Presupuestario_${companyId}_${period}.pdf`);
  }

  return <section className="budget-workspace" aria-label="Control presupuestario">
    <div className="budget-heading"><div><div className="budget-eyebrow"><Calculator size={14}/> GESTIÓN FINANCIERA</div><h2>Control presupuestario</h2><p>{companyName} · Compara lo que la empresa planeó gastar con los movimientos registrados.</p></div><div className="budget-heading-actions"><label className="budget-period-label">Periodo<input type="month" value={period} onChange={event => setPeriod(event.target.value)}/></label><button type="button" className="secondary" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={15}/> Actualizar</button><button type="button" onClick={exportPdf} disabled={loading}><FileDown size={15}/> Exportar PDF</button></div></div>
    {error && <div className="budget-notice budget-error" role="alert"><AlertTriangle size={16}/>{error}</div>}{notice && <div className="budget-notice budget-success" role="status"><BadgeCheck size={16}/>{notice}</div>}
    {!canCreate && !loading && <div className="budget-notice"><Wallet size={16}/> Tu acceso a Finanzas es de consulta. Solicita permisos de creación al propietario.</div>}
    <div className="budget-kpis"><article className="budget-kpi"><span>Presupuesto asignado</span><strong>{money(totalBudget, currency)}</strong><small>{budgets.length} partidas presupuestadas</small></article><article className="budget-kpi"><span>Gasto registrado</span><strong>{money(totalActual, currency)}</strong><small>{expenses.length} movimientos en el periodo</small></article><article className={`budget-kpi ${totalVariance > 0 ? 'budget-kpi-alert' : 'budget-kpi-positive'}`}><span>{totalVariance > 0 ? 'Desviación neta' : 'Saldo neto'}</span><strong>{money(Math.abs(totalVariance), currency)}</strong><small>{totalVariance > 0 ? 'Gasto menos presupuesto' : 'Presupuesto menos gasto'}</small></article><article className="budget-kpi"><span>Uso del presupuesto</span><strong>{usage === null ? '—' : `${usage.toFixed(1)}%`}</strong><small>{usage === null ? 'Registra un presupuesto para calcularlo' : 'Gasto / presupuesto asignado'}</small></article></div>
    <div className="budget-grid">
      {canCreate || canEdit ? <article className="budget-panel"><div className="budget-panel-title"><Wallet size={18}/><div><h3>{editingId === null ? 'Asignar presupuesto' : 'Editar presupuesto'}</h3><p>Define un límite por categoría para {periodLabel}.</p></div></div><form className="budget-form" onSubmit={saveBudget}><label>Categoría<input list="side-budget-categories" required minLength={2} value={category} onChange={event => setCategory(event.target.value)} placeholder="Ej. Materia prima"/><datalist id="side-budget-categories">{categories.map(item => <option key={item} value={item}/>)}</datalist></label><label>Importe presupuestado ({currency})<input type="number" required min="0.01" step="0.01" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} placeholder="0.00"/></label><label>Notas o criterio<textarea rows={2} maxLength={500} value={budgetNotes} onChange={event => setBudgetNotes(event.target.value)} placeholder="Supuestos, alcance o límites del presupuesto"/></label><div className="budget-form-actions"><button type="submit" disabled={busy || loading || (editingId ? !canEdit : !canCreate)}>{editingId === null ? <Plus size={15}/> : <Save size={15}/>} {editingId === null ? 'Guardar presupuesto' : 'Actualizar presupuesto'}</button>{editingId !== null && <button type="button" className="secondary" onClick={() => { setEditingId(null); setBudgetAmount(''); setBudgetNotes(''); setCategory('Materia prima'); }}>Cancelar</button>}</div></form></article> : null}
      {canCreate && <article className="budget-panel"><div className="budget-panel-title"><Receipt size={18}/><div><h3>Registrar gasto real</h3><p>Captura un movimiento del periodo seleccionado.</p></div></div><form className="budget-form" onSubmit={addExpense}><label>Categoría<input list="side-expense-categories" required minLength={2} value={expenseCategory} onChange={event => setExpenseCategory(event.target.value)} placeholder="Ej. Transporte"/><datalist id="side-expense-categories">{[...new Set([...categories, ...budgets.map(row => row.category)])].map(item => <option key={item} value={item}/>)}</datalist></label><div className="budget-form-row"><label>Importe ({currency})<input type="number" required min="0.01" step="0.01" value={expenseAmount} onChange={event => setExpenseAmount(event.target.value)} placeholder="0.00"/></label><label>Fecha<input type="date" required value={expenseDate} onChange={event => setExpenseDate(event.target.value)}/></label></div><label>Descripción<textarea rows={2} maxLength={500} value={expenseDescription} onChange={event => setExpenseDescription(event.target.value)} placeholder="Concepto, comprobante o referencia"/></label><div className="budget-form-actions"><button type="submit" disabled={busy || loading}><Plus size={15}/> Registrar gasto</button></div></form></article>}
    </div>
    <article className="budget-panel budget-analysis-panel"><div className="budget-panel-title"><Calculator size={18}/><div><h3>Presupuesto frente a gasto real</h3><p>Los importes provienen de registros de Finanzas; no se verifican contra bancos ni facturas externas.</p></div></div>{loading ? <div className="budget-empty">Cargando registros…</div> : rows.length === 0 ? <div className="budget-empty"><Wallet size={26}/><strong>Este periodo todavía no tiene registros</strong><span>Asigna un presupuesto y registra gastos para comparar resultados.</span></div> : <div className="budget-table-wrap"><table className="budget-table"><thead><tr><th>Categoría</th><th>Presupuesto</th><th>Gasto real</th><th>Desviación</th><th>Uso</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{rows.map(row => { const budget = budgets.find(item => normalize(item.category) === normalize(row.category)); const over = row.variance > 0; const pct = row.variancePercent; const severity = pct !== null && pct >= 25 ? 'critical' : pct !== null && pct >= 10 ? 'high' : over ? 'warning' : 'ok'; const ratio = row.budget > 0 ? Math.min(100, Math.max(0, row.actual / row.budget * 100)) : (row.actual > 0 ? 100 : 0); return <tr key={row.category}><td><strong>{row.category}</strong>{!budget && <small className="budget-unassigned">Sin presupuesto asignado</small>}</td><td>{money(row.budget, currency)}</td><td>{money(row.actual, currency)}</td><td className={over ? 'budget-variance-over' : 'budget-variance-under'}>{over ? '+' : ''}{money(row.variance, currency)}{pct !== null && <small>{pct > 0 ? '+' : ''}{pct.toFixed(1)}%</small>}</td><td><div className="budget-compare"><div className="budget-compare-track"><i style={{ width: `${ratio}%` }}/></div><small>{row.budget > 0 ? `${(row.actual / row.budget * 100).toFixed(1)}% del límite` : 'Sin base'}</small></div></td><td><span className={`budget-status budget-status-${severity}`}>{severity === 'critical' ? 'Desviación crítica' : severity === 'high' ? 'Desviación alta' : over ? 'Sobre presupuesto' : 'Dentro del límite'}</span></td><td><div className="budget-actions">{budget && <>{canEdit && <button type="button" className="budget-icon-button" title="Editar" aria-label={`Editar ${row.category}`} onClick={() => editBudget(budget)} disabled={busy}><Pencil size={14}/></button>}{canDelete && <button type="button" className="budget-icon-button budget-delete" title="Eliminar" aria-label={`Eliminar ${row.category}`} onClick={() => void removeBudget(budget)} disabled={busy}><Trash2 size={14}/></button>}</>}{over && <button type="button" className="budget-problem-button" onClick={() => void sendToDecisions(row)} disabled={busy}>Enviar a Administración</button>}</div></td></tr>; })}</tbody></table></div>}<div className="budget-legend"><span><i className="budget-legend-dot budget-legend-ok"/> Dentro del límite</span><span><i className="budget-legend-dot budget-legend-warn"/> Sobre presupuesto</span><span><i className="budget-legend-dot budget-legend-risk"/> 10%: alta · 25%: crítica</span></div></article>
    <article className="budget-panel"><div className="budget-panel-title"><Receipt size={18}/><div><h3>Movimientos registrados</h3><p>Detalle de gastos de {periodLabel}.</p></div></div>{expenses.length ? <div className="budget-expense-list">{expenses.map(row => <div className="budget-expense-row" key={row.id}><div><strong>{row.category}</strong><span>{row.expense_date}{row.description ? ` · ${row.description}` : ''}</span></div><b>{money(n(row.amount), currency)}</b>{canDelete && <button type="button" className="budget-icon-button budget-delete" aria-label={`Eliminar movimiento ${row.id}`} title="Eliminar gasto" onClick={() => void removeExpense(row)} disabled={busy}><Trash2 size={14}/></button>}</div>)}</div> : <div className="budget-empty">Todavía no hay gastos registrados en este periodo.</div>}</article>
    <p className="budget-disclaimer">SIDE consulta estos registros directamente desde las tablas de Finanzas en Supabase, protegidas por permisos departamentales. No existe conexión bancaria ni verificación externa; los informes reflejan únicamente los datos capturados por la empresa.</p>
  </section>;
}
