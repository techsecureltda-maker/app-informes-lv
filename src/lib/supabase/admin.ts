import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Cliente con service role: IGNORA RLS. Solo se usa en acciones del
 * administrador para crear usuarios y cambiar contraseñas.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "Falta SUPABASE_SERVICE_ROLE_KEY en .env.local (necesaria para crear usuarios).",
    );
  }
  return createClient(env.supabaseUrl(), key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
