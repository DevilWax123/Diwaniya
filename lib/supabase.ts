import { createClient } from "@supabase/supabase-js";

function validHttpUrl(s: string | undefined): boolean {
  try {
    const u = new URL(s ?? "");
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// Fall back to a valid placeholder so createClient doesn't throw synchronously
// when env vars aren't configured yet. API calls will still fail gracefully.
const supabaseUrl = validHttpUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)
  ? process.env.NEXT_PUBLIC_SUPABASE_URL!
  : "https://placeholder.supabase.co";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "placeholder";

export const supabase = createClient(supabaseUrl, supabaseKey);
