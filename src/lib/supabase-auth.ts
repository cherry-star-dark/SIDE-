import type { User } from '@supabase/supabase-js';
import { supabase, supabaseAuthRedirectUrl } from './supabase';

export type SideAuthUser = User;

export function subscribeToSupabaseAuth(
  callback: (user: User | null, accessToken: string | null, event: string) => void,
): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(session?.user ?? null, session?.access_token ?? null, event);
  });
  return () => data.subscription.unsubscribe();
}

export async function createSupabaseAccount(email: string, password: string): Promise<User> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { emailRedirectTo: supabaseAuthRedirectUrl },
  });
  if (error) throw error;
  if (!data.user) throw new Error('Supabase no devolvió el usuario creado.');
  return data.user;
}

export async function signInSupabaseAccount(email: string, password: string): Promise<User> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  if (!data.user || !data.session) throw new Error('No se obtuvo una sesión activa de Supabase. Confirma tu correo e inténtalo de nuevo.');
  return data.user;
}

export async function resendSupabaseVerification(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: supabaseAuthRedirectUrl },
  });
  if (error) throw error;
}

export async function requestSupabasePasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: supabaseAuthRedirectUrl,
  });
  if (error) throw error;
}

export async function exchangeSupabaseAuthCode(code: string): Promise<User> {
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
  if (!data.user) throw new Error('El enlace no devolvió un usuario válido.');
  return data.user;
}

export async function setSupabaseSessionFromTokens(accessToken: string, refreshToken: string): Promise<User> {
  const { data, error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
  if (!data.user) throw new Error('No se pudo establecer la sesión de Supabase.');
  return data.user;
}

export async function finishSupabasePasswordReset(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function signOutSupabase(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
