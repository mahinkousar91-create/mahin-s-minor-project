import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// main.jsx shows a friendly setup screen instead of a blank page when false.
export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const url = supabaseUrl || "http://localhost:54321";
const key = supabaseAnonKey || "missing-key";

// Citizen client: uses a persistent ANONYMOUS session so each browser can
// read only its own reports (enforced by Row Level Security).
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "ecosort-citizen-auth" }
});

// Municipal officer client: separate session storage so officer sign-in /
// sign-out never replaces the citizen's anonymous session in the same browser.
export const officerSupabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "ecosort-officer-auth" }
});
