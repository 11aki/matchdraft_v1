// ============================================================
// Supabase Client — NO AUTH version
// The architecture spec explicitly says: no Supabase Auth,
// no RLS, no profiles. Players are sessionStorage UUIDs.
// ============================================================

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '⚠️ Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env — app will not work.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // No auth config — we don't use Supabase Auth at all
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});
