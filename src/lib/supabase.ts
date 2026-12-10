import { createClient } from '@supabase/supabase-js';
import config from './supabase-config.json';

export const supabaseUrl = String(config.url || '').trim();
export const supabasePublishableKey = String(config.publishableKey || '').trim();
export const supabaseAuthRedirectUrl = String(config.authRedirectUrl || '').trim();
export const supabaseConfigured = Boolean(
  /^https:\/\//i.test(supabaseUrl) &&
  supabasePublishableKey.startsWith('sb_publishable_')
);

if (!supabaseConfigured) {
  throw new Error('SIDE no tiene configurada la URL y la clave publicable de Supabase.');
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: false,
    persistSession: true,
    flowType: 'pkce',
  },
});
