import React, { useState } from 'react';
import { BadgeCheck, Building2, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';

type Props = {
  initialCode: string;
  onActivated: (organizationId: string) => Promise<void> | void;
};

export default function DepartmentInviteAccept27({ initialCode, onActivated }: Props) {
  const [code, setCode] = useState(initialCode.trim().toUpperCase());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');

  async function activate(event: React.FormEvent) {
    event.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.rpc('side_27_redeem_department_invite', {
        p_activation_code: code.trim().toUpperCase(),
      });
      if (error) throw new Error(error.message);
      const result = data as { organization_id?: string; status?: string; message?: string; already_redeemed?: boolean } | null;
      if (result?.status === 'expired') throw new Error(result.message || 'La invitación venció. Solicita una nueva al propietario.');
      const organizationId = String(result?.organization_id || '');
      if (!organizationId) throw new Error('La invitación se aceptó, pero SIDE no recibió el identificador de la empresa. Contacta al propietario.');
      const url = new URL(window.location.href);
      url.searchParams.delete('side_department_invite');
      window.history.replaceState({}, '', url.toString());
      setDone(true);
      setMessage(result?.already_redeemed ? 'Esta invitación ya estaba aceptada por tu cuenta. Estamos verificando tus accesos.' : 'Invitación activada correctamente. Estamos actualizando tus empresas.');
      try { await onActivated(organizationId); } catch { setMessage('La invitación se activó correctamente, pero no se pudo actualizar la lista de empresas. Pulsa Actualizar SIDE.'); }
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'No se pudo activar la invitación.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card side-invite-accept27">
      <div className="section-title"><Building2/><h2>Invitación a una empresa en SIDE</h2></div>
      <p className="muted">Estás aceptando una invitación departamental. SIDE vinculará tu cuenta únicamente con la empresa, el departamento y los permisos definidos por quien te invitó.</p>
      <div className="department27-owner-note"><ShieldCheck size={18}/><span>El código es individual, de un solo uso, temporal y no activa una licencia empresarial.</span></div>
      {!done ? (
        <form className="auth-form" onSubmit={activate}>
          <label>Código de invitación<input value={code} onChange={event => setCode(event.target.value.toUpperCase())} required autoComplete="one-time-code"/></label>
          <button type="submit" disabled={busy || !code.trim()}><KeyRound size={16}/>{busy ? 'Validando invitación…' : 'Aceptar invitación'}</button>
        </form>
      ) : <div className="notice"><BadgeCheck size={17}/> Invitación aceptada correctamente.</div>}
      {message && <p className="notice" role="status">{message}</p>}
      <button type="button" className="secondary" disabled={busy} onClick={() => window.location.reload()}><RefreshCw size={15}/> Actualizar SIDE</button>
    </section>
  );
}
