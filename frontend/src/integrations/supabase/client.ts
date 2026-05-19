// src/integrations/supabase/client.ts
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error(
    "[SafeWatch] Missing Supabase environment variables.\n" +
    "Create a file at frontend/.env with:\n" +
    "  VITE_SUPABASE_URL=https://<your-project>.supabase.co\n" +
    "  VITE_SUPABASE_ANON_KEY=<your-anon-key>\n" +
    "You can find these in your Supabase project → Settings → API."
  );
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
