function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name} (ver .env.local.example)`);
  return v;
}

export const env = {
  supabaseUrl: () => req("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => req("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  resendApiKey: () => req("RESEND_API_KEY"),
  emailFrom: () => req("EMAIL_FROM"),
  /** Correos de la oficina que van en copia (separados por coma). */
  emailOficina: () =>
    (process.env.EMAIL_OFICINA ?? "")
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean),
  siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
};
