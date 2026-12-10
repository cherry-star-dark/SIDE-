import React, { FormEvent, useState } from 'react';
import { CheckCircle2, KeyRound, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import './collaborative-workspace-28.css';

type Props = { onActivated: (organizationId: string) => void };

export default function WorkspaceInviteAccept28({ onActivated }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.trim().length < 12) { setError('Escribe el código completo de invitación.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('side_28_redeem_workspace_invite', { p_activation_code: code.trim().toUpperCase() });
      if (rpcError) throw rpcError;
      const result = data as { status?: string; organization_id?: string };
      if (!result?.organization_id) throw new Error('Supabase no devolvió la organización de la invitación.');
      setNotice(result.status === 'already_redeemed' ? 'Esta invitación ya estaba aceptada por tu cuenta.' : 'Invitación aceptada. Tu cuenta quedó vinculada a la organización.');
      onActivated(result.organization_id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo aceptar la invitación.'); }
    finally { setBusy(false); }
  }

  return <section className="card workspace28-accept">
    <div className="section-title"><Users/><h2>¿Te invitaron a un espacio colaborativo?</h2></div>
    <p className="muted">Inicia sesión con el correo al que se dirigió la invitación y pega aquí el código que te entregó el propietario o administrador.</p>
    <form onSubmit={submit} className="workspace28-invite-form">
      <label>Código de invitación<input required autoComplete="off" value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/\s/g,''))} placeholder="Pega tu código de invitación"/></label>
      <button type="submit" disabled={busy || !code.trim()}><KeyRound size={15}/>{busy ? 'Validando…' : 'Aceptar invitación'}</button>
    </form>
    {error && <p className="notice error-notice" role="alert">{error}</p>}
    {notice && <p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
  </section>;
}
