import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Team mode talks to Supabase. Both values are public by design (the database rules protect
 * the data) and come from the build: .env.local on a computer, repository variables on GitHub.
 */
const URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/[/.]+$/, '');
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

/** True when this build knows its Supabase project, so rooms can open. */
export const ONLINE = /^https:\/\/.+/.test(URL) && KEY.length > 20;

/** The quick-look preview build, which has no internet access. */
export const PREVIEW = import.meta.env.VITE_PREVIEW === '1';

/** A message a player can act on. */
export class OnlineError extends Error {}

let client: Promise<SupabaseClient> | null = null;

/** The Supabase client, loaded only when someone opens Team mode (keeps solo start-up fast). */
export function supabase(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kfindy-auth' } }),
  );
  return client;
}

let signing: Promise<SupabaseClient> | null = null;

/**
 * A signed-in client. Each device gets a private anonymous player ID the first time,
 * and keeps it, so coming back to a room works.
 */
export function signedIn(): Promise<SupabaseClient> {
  signing ??= (async () => {
    const sb = await supabase();
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new OnlineError(authMessage(error));
    }
    return sb;
  })().catch((e) => {
    signing = null;
    throw e instanceof OnlineError ? e : new OnlineError(OFFLINE);
  });
  return signing;
}

/** Start over with a fresh player ID (used when the saved one is no longer accepted). */
export async function resetSignIn() {
  const sb = await supabase();
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
  signing = null;
}

const OFFLINE = 'Can’t reach the game server. Check your connection and try again.';

function authMessage(error: { message?: string; status?: number; code?: string }) {
  const text = `${error.code ?? ''} ${error.message ?? ''}`.toLowerCase();
  if (text.includes('anonymous')) return 'Team mode isn’t switched on yet: in Supabase, turn on anonymous sign-ins.';
  if (error.status === 429 || text.includes('rate limit')) return 'Too many new players from this network just now. Try again in a little while.';
  return OFFLINE;
}

/** Turn a failed database call into something a player can read. */
export function callMessage(error: { message?: string; code?: string; status?: number }) {
  // Messages raised by the game's own database functions are written for players.
  if (error.code === 'P0001' && error.message) return error.message;
  if (error.code === '42883' || error.code === 'PGRST202') return 'Team mode’s database isn’t set up yet: run supabase/team.sql in the SQL Editor.';
  if (!error.code || /fetch|network/i.test(error.message ?? '')) return OFFLINE;
  return `Something went wrong (${error.code}). Please try again.`;
}

/** True when the saved player ID was rejected and signing in afresh may help. */
export const isAuthFailure = (error: { code?: string; status?: number }) =>
  error.status === 401 || error.code === 'PGRST301' || error.code === 'PGRST302' || error.code === 'PGRST303';
