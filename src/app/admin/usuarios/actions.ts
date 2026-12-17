"use server";
import { revalidatePath } from "next/cache";
import { assertRol } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type E = { error?: string; ok?: string } | null;
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;

export async function crearUsuario(_p: E, f: FormData): Promise<E> {
  await assertRol(["admin"]);
  const email = t(f, "email");
  const password = t(f, "password");
  if (!email || !password || password.length < 8) return { error: "Correo y contraseña (mínimo 8 caracteres) son obligatorios." };
  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { nombre: t(f, "nombre") ?? "" },
  });
  if (error) return { error: error.message };
  // El trigger del esquema crea el perfil inactivo; aquí se activa con su rol.
  const { error: e2 } = await admin.from("usuarios").upsert({
    id: data.user.id, email, nombre: t(f, "nombre") ?? "", rol: t(f, "rol") ?? "tecnico", cargo: t(f, "cargo"), telefono: t(f, "telefono"), activo: true,
  });
  if (e2) return { error: e2.message };
  revalidatePath("/admin/usuarios");
  return { ok: `Usuario ${email} creado y activo. Entrégale su contraseña.` };
}

export async function actualizarUsuario(_p: E, f: FormData): Promise<E> {
  const { supabase, user } = await assertRol(["admin"]);
  const id = String(f.get("id"));
  const activo = f.get("activo") === "on";
  const rol = t(f, "rol");
  if (id === user.id && (!activo || rol !== "admin")) return { error: "No puedes quitarte tu propio acceso de administrador." };
  const esFirmante = f.get("es_firmante") === "on";
  if (esFirmante) {
    // Solo puede haber un firmante: se le quita a quien lo tenía.
    await supabase.from("usuarios").update({ es_firmante: false }).eq("es_firmante", true).neq("id", id);
  }
  const puedeAprobar = f.get("puede_aprobar") === "on";
  if (puedeAprobar && rol !== "admin") return { error: "Para aprobar informes el usuario debe tener rol Administración." };
  const { error } = await supabase.from("usuarios").update({
    es_firmante: esFirmante,
    puede_aprobar: puedeAprobar,
    nombre: t(f, "nombre") ?? "", rol, activo, cargo: t(f, "cargo"), titulo: t(f, "titulo"), telefono: t(f, "telefono"),
  }).eq("id", id);
  if (error) return { error: error.message.includes("puede_aprobar") ? "Falta ejecutar la migración 004 en Supabase." : error.message.includes("es_firmante") ? "Falta ejecutar la migración 003 en Supabase." : error.message };
  const nueva = t(f, "nueva_password");
  if (nueva) {
    if (nueva.length < 8) return { error: "La nueva contraseña debe tener al menos 8 caracteres." };
    try {
      const { error: e3 } = await createAdminClient().auth.admin.updateUserById(id, { password: nueva });
      if (e3) return { error: e3.message };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }
  revalidatePath("/admin/usuarios");
  return { ok: nueva ? "Guardado y contraseña cambiada." : "Guardado." };
}
