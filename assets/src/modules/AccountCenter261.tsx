import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { KeyRound, Mail, ShieldCheck, LogOut, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import './account-center-26.css';

type Props = { onSignOut: () => void };

function formatDate(value?: string | null): string {
  if (!value) return 'No disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No disponible' : date.toLocaleString();
}

export default function AccountCenter261({ onSignOut }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'success' | 'error'>('success');

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setMessage(error.message || 'No se pudo consultar la cuenta.');
        setMessageKind('error');
      } else {
        setUser(data.user);
      }
      setLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setMessage(error instanceof Error ? error.message : 'No se pudo consultar la cuenta.');
      setMessageKind('error');
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    if (newPassword.length < 8) {
      setMessage('La contraseña debe tener al menos 8 caracteres.');
      setMessageKind('error');
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage('Las contraseñas no coinciden.');
      setMessageKind('error');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Contraseña actualizada mediante Supabase Auth. SIDE no conserva la contraseña.');
      setMessageKind('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la contraseña.');
      setMessageKind('error');
    } finally {
      setBusy(false);
    }
  }

  async function closeOtherSessions() {
    if (!window.confirm('Se cerrarán las demás sesiones de esta cuenta. La sesión actual permanecerá abierta. ¿Continuar?')) return;
    setBusy(true);
    setMessage('');
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) throw error;
      setMessage('Las demás sesiones se cerraron correctamente.');
      setMessageKind('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudieron cerrar las otras sesiones.');
      setMessageKind('error');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <section className="side-account-card card"><div className="section-title"><MonitorSmartphone/><h2>Mi cuenta</h2></div><p className="muted">Consultando los datos de tu cuenta…</p></section>;
  }

  if (!user) {
    return <section className="side-account-card card"><div className="section-title"><ShieldCheck/><h2>Mi cuenta</h2></div><p className="muted">No hay una sesión activa. Vuelve a iniciar sesión.</p></section>;
  }

  return (
    <section className="side-account-layout" aria-label="Administración de cuenta SIDE">
      <article className="side-account-card card">
        <div className="section-title"><ShieldCheck/><h2>Información de la cuenta</h2></div>
        <div className="side-account-identity">
          <div className="side-account-avatar" aria-hidden="true">{(user.email?.[0] || 'U').toUpperCase()}</div>
          <div><b>{user.email || 'Cuenta SIDE'}</b><span>Cuenta autenticada con Supabase</span></div>
        </div>
        <dl className="side-account-details">
          <div><dt>Correo electrónico</dt><dd><Mail size={15}/>{user.email || 'No disponible'}</dd></div>
          <div><dt>Verificación de correo</dt><dd>{user.email_confirmed_at ? 'Confirmado' : 'Pendiente de confirmar'}</dd></div>
          <div><dt>Cuenta creada</dt><dd>{formatDate(user.created_at)}</dd></div>
          <div><dt>Último inicio de sesión</dt><dd>{formatDate(user.last_sign_in_at)}</dd></div>
          <div><dt>Identificador de cuenta</dt><dd className="side-account-uid">{user.id}</dd></div>
        </dl>
      </article>

      <article className="side-account-card card">
        <div className="section-title"><KeyRound/><h2>Seguridad y contraseña</h2></div>
        <p className="muted">Puedes cambiar tu contraseña desde tu sesión actual. La operación se procesa mediante Supabase Auth; SIDE no guarda ni puede mostrar tu contraseña actual.</p>
        <form className="side-account-password-form" onSubmit={changePassword}>
          <label>Nueva contraseña
            <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128} required value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="Escribe una nueva contraseña" />
          </label>
          <label>Confirmar contraseña
            <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={128} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Repite la nueva contraseña" />
          </label>
          <label className="side-account-checkbox"><input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)}/> Mostrar contraseñas mientras escribo</label>
          <button type="submit" disabled={busy}><KeyRound size={16}/>{busy ? 'Actualizando…' : 'Actualizar contraseña'}</button>
        </form>
      </article>

      <article className="side-account-card card">
        <div className="section-title"><MonitorSmartphone/><h2>Sesiones y dispositivos</h2></div>
        <p className="muted">SIDE conserva la sesión de este dispositivo mediante la persistencia de Supabase Auth. Puedes cerrar las sesiones de otros dispositivos sin cerrar la actual.</p>
        <div className="side-account-actions">
          <button type="button" className="secondary" onClick={() => void closeOtherSessions()} disabled={busy}><RefreshCw size={16}/> Cerrar otras sesiones</button>
          <button type="button" className="danger" onClick={onSignOut} disabled={busy}><LogOut size={16}/> Cerrar sesión actual</button>
        </div>
      </article>

      {message && <div className={`side-account-message ${messageKind}`} role="status" aria-live="polite">{message}</div>}
      <p className="side-account-security-note">Para guardar la contraseña en el dispositivo, utiliza el administrador de contraseñas de tu navegador o sistema operativo. SIDE solo recuerda tu correo cuando activas esa opción en la pantalla de acceso.</p>
    </section>
  );
}
