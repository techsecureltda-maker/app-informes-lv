import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Rol, Usuario } from "@/lib/types";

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

export function inicioPorRol(rol: Rol): string {
  if (rol === "admin") return "/admin";
  if (rol === "oficina") return "/oficina";
  return "/tecnico";
}

/** Exige sesión activa con alguno de los roles indicados. */
export async function requireRol(roles: Rol[]) {
  const s = await getSesion();
  if (!s.user) redirect("/login");
  if (!s.perfil || !s.perfil.activo) redirect("/pendiente");
  if (!roles.includes(s.perfil.rol)) redirect(inicioPorRol(s.perfil.rol));
  return { supabase: s.supabase, user: s.user, perfil: s.perfil };
}

/** Para server actions: igual que requireRol pero lanza error en vez de redirigir. */
export async function assertRol(roles: Rol[]) {
  const s = await getSesion();
  if (!s.user || !s.perfil || !s.perfil.activo || !roles.includes(s.perfil.rol)) {
    throw new Error("No autorizado");
  }
  return { supabase: s.supabase, user: s.user, perfil: s.perfil };
}

/** Para devolver, corregir, aprobar, enviar o anular: admin con permiso "Puede aprobar informes". */
export async function assertAprobador() {
  const s = await assertRol(["admin"]);
  if (!s.perfil.puede_aprobar) throw new Error("No tienes permiso para aprobar informes.");
  return s;
}
