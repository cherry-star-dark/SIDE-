import React, { useCallback, useEffect, useState } from 'react';
import { BadgeDollarSign, CheckCircle2, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import './accounting-services.css';

type Frequency = 'one_time' | 'monthly' | 'bimonthly' | 'quarterly' | 'semiannual' | 'annual';
type ServiceRow = { id: string; service_name: string; category: string; description: string | null; fee_amount: number | string; currency: string; billing_frequency: Frequency; is_active: boolean; created_at: string };
type Props = { organizationId: string; currency: string; canWrite: boolean };

const FREQUENCIES: Array<{ value: Frequency; label: string }> = [
  { value: 'one_time', label: 'Por servicio' }, { value: 'monthly', label: 'Mensual' },
  { value: 'bimonthly', label: 'Bimestral' }, { value: 'quarterly', label: 'Trimestral' },
  { value: 'semiannual', label: 'Semestral' }, { value: 'annual', label: 'Anual' },
];

function money(value: number, currency: string): string {
  try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency} ${value.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`; }
}

export default function AccountingServices({ organizationId, currency, canWrite }: Props) {
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Contaduría');
  const [description, setDescription] = useState('');
  const [fee, setFee] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true); setError('');
    const { data, error: loadError } = await supabase.from('accounting_service_catalog')
      .select('id,service_name,category,description,fee_amount,currency,billing_frequency,is_active,created_at')
      .eq('organization_id', organizationId).order('is_active', { ascending: false }).order('service_name', { ascending: true });
    if (loadError) setError(`No se pudo consultar el catálogo: ${loadError.message}. Verifica que esté instalada la migración integral de SIDE 2.7.`);
    else setServices((data || []) as ServiceRow[]);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { void load(); }, [load]);

  async function createService(event: React.FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    const amount = Number(fee);
    if (!name.trim() || name.trim().length < 3) { setError('El nombre del servicio debe tener al menos tres caracteres.'); return; }
    if (!Number.isFinite(amount) || amount < 0) { setError('Indica un valor válido y no negativo.'); return; }
    if (!canWrite) { setError('Tu permiso actual solo permite consultar el catálogo.'); return; }
    setBusy(true);
    try {
      const { data: actorId, error: actorError } = await supabase.rpc('side_current_user_id');
      if (actorError || !actorId) throw new Error(actorError?.message || 'No se pudo identificar al usuario.');
      const { error: insertError } = await supabase.from('accounting_service_catalog').insert({
        organization_id: organizationId, created_by: actorId, service_name: name.trim(), category: category.trim() || 'General',
        description: description.trim() || null, fee_amount: amount, currency, billing_frequency: frequency, is_active: true,
      });
      if (insertError) throw new Error(insertError.message);
      setName(''); setDescription(''); setFee('');
      await load(); setNotice('Servicio contable agregado al catálogo.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el servicio.'); }
    finally { setBusy(false); }
  }

  async function toggleService(service: ServiceRow) {
    if (!canWrite || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: updateError } = await supabase.from('accounting_service_catalog')
        .update({ is_active: !service.is_active }).eq('organization_id', organizationId).eq('id', service.id);
      if (updateError) throw new Error(updateError.message);
      await load(); setNotice(service.is_active ? 'Servicio desactivado. Su registro histórico se conserva.' : 'Servicio activado.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el servicio.'); }
    finally { setBusy(false); }
  }

  return <div className="accounting-services-grid">
    <article className="accounting-panel">
      <div className="accounting-panel-title"><BadgeDollarSign size={18}/><div><h3>Servicios contables y honorarios</h3><p>Define los servicios que ofrece la empresa y el valor o tarifa que cobra por cada uno.</p></div></div>
      {!canWrite && <div className="accounting-service-note"><ShieldCheck size={16}/> Tu acceso al catálogo es de consulta. Solicita al propietario el permiso de administración de servicios.</div>}
      {error && <div className="accounting-service-message is-error">{error}</div>}
      {notice && <div className="accounting-service-message is-ok"><CheckCircle2 size={16}/>{notice}</div>}
      {canWrite && <form className="accounting-service-form" onSubmit={createService}>
        <label>Nombre del servicio<input required minLength={3} maxLength={140} value={name} onChange={event => setName(event.target.value)} placeholder="Ej. Contabilidad mensual"/></label>
        <label>Categoría<select value={category} onChange={event => setCategory(event.target.value)}><option>Contaduría</option><option>Asesoría financiera</option><option>Impuestos y cumplimiento</option><option>Nómina</option><option>Auditoría interna</option><option>Consultoría administrativa</option><option>Otro</option></select></label>
        <label>Valor / honorario ({currency})<input required type="number" min="0" step="0.01" value={fee} onChange={event => setFee(event.target.value)} placeholder="0.00"/></label>
        <label>Periodicidad<select value={frequency} onChange={event => setFrequency(event.target.value as Frequency)}>{FREQUENCIES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="wide">Descripción<textarea rows={3} maxLength={600} value={description} onChange={event => setDescription(event.target.value)} placeholder="Alcance, entregables y condiciones del servicio…"/></label>
        <div className="wide"><button type="submit" disabled={busy}><Plus size={15}/> Guardar servicio</button></div>
      </form>}
    </article>
    <article className="accounting-panel">
      <div className="accounting-panel-title"><BadgeDollarSign size={18}/><div><h3>Catálogo de servicios</h3><p>Lista de valores y periodicidades configurados por la empresa.</p></div><button type="button" className="secondary small" onClick={() => void load()} disabled={loading || busy}><RefreshCw size={14}/> Actualizar</button></div>
      {loading ? <div className="accounting-empty">Cargando servicios…</div> : services.length ? <div className="accounting-service-list">{services.map(service => <article key={service.id} className={!service.is_active ? 'inactive' : ''}><div className="accounting-service-head"><div><b>{service.service_name}</b><small>{service.category} · {FREQUENCIES.find(item => item.value === service.billing_frequency)?.label || service.billing_frequency}</small></div><strong>{money(Number(service.fee_amount), service.currency)}</strong></div>{service.description && <p>{service.description}</p>}<div className="accounting-service-footer"><span>{service.is_active ? 'Activo' : 'Inactivo'} · {new Date(service.created_at).toLocaleDateString('es-MX')}</span>{canWrite && <button type="button" className="secondary small" disabled={busy} onClick={() => void toggleService(service)}>{service.is_active ? 'Desactivar' : 'Activar'}</button>}</div></article>)}</div> : <p className="accounting-empty">Todavía no has registrado servicios contables.</p>}
      <p className="accounting-form-hint">Este catálogo administra servicios y honorarios. No genera facturas ni registra cobros o pagos a clientes.</p>
    </article>
  </div>;
}
