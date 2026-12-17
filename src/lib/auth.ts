import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { type Area, inicioPorPerfil, puedeAprobar, puedeEntrar, puedeReenviar } from "@/lib/permisos";
import type { Usuario } from "@/lib/types";

/** Sesión + perfil del usuario actual (una vez por request). */
export const getSesion = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, perfil: null };
  const { data: perfil } = await supabase
    .from("usuarios")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Usuario>();
  return { supabase, user, perfil };
});

/** Exige sesión activa con acceso a la sección indicada (para páginas). */
export async function requireArea(area: Area) {
  const s = await getSesion();
  if (!s.user) redirect("/login");
  if (!s.perfil || !s.perfil.activo) redirect("/pendiente");
  if (!puedeEntrar(s.perfil, area)) redirect(inicioPorPerfil(s.perfil));
  return { supabase: s.supabase, user: s.user, perfil: s.perfil };
}

/** Para server actions: igual que requireArea pero lanza error en vez de redirigir. */
export async function assertArea(area: Area) {
  const s = await getSesion();
  if (!s.user || !s.perfil || !s.perfil.activo || !puedeEntrar(s.perfil, area)) {
    throw new Error("No autorizado");
  }
  return { supabase: s.supabase, user: s.user, perfil: s.perfil };
}

/** Para devolver, corregir, aprobar, enviar o anular informes. */
export async function assertAprobador() {
  const s = await assertArea("informes");
  if (!puedeAprobar(s.perfil)) throw new Error("No tienes permiso para aprobar informes.");
  return s;
}

/** Para reenviar por correo un informe ya enviado. */
export async function assertReenvio() {
  const s = await assertArea("informes");
  if (!puedeReenviar(s.perfil)) throw new Error("No tienes permiso para reenviar informes.");
  return s;
}
