import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Cliente, Contacto, Equipo, Usuario } from "@/lib/types";

/** Catálogos para el formulario de órdenes. */
export async function cargarCatalogos(supabase: SupabaseClient) {
  const [cl, eq, ct, us] = await Promise.all([
    supabase.from("clientes").select("id, razon_social, direccion, comuna, email").eq("activo", true).order("razon_social"),
    supabase.from("equipos").select("id, cliente_id, marca, modelo, numero_serie, potencia_kva, tipo").eq("activo", true).order("marca"),
    supabase.from("contactos_cliente").select("id, cliente_id, tratamiento, nombre, email, es_principal").order("nombre"),
    supabase.from("usuarios").select("id, nombre, email, rol").eq("activo", true).eq("rol", "tecnico").order("nombre"),
  ]);
  return {
    clientes: (cl.data ?? []) as Pick<Cliente, "id" | "razon_social" | "direccion" | "comuna" | "email">[],
    equipos: (eq.data ?? []) as Pick<Equipo, "id" | "cliente_id" | "marca" | "modelo" | "numero_serie" | "potencia_kva" | "tipo">[],
    contactos: (ct.data ?? []) as Pick<Contacto, "id" | "cliente_id" | "tratamiento" | "nombre" | "email" | "es_principal">[],
    tecnicos: (us.data ?? []) as Pick<Usuario, "id" | "nombre" | "email">[],
  };
}

/** Diccionario id -> fila para cruzar datos sin depender de embeds ambiguos. */
export async function mapaPorId<T extends { id: string }>(
  supabase: SupabaseClient,
  tabla: string,
  columnas: string,
  ids: (string | null | undefined)[],
): Promise<Record<string, T>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return {};
  const { data } = await supabase.from(tabla).select(columnas).in("id", unicos);
  return Object.fromEntries(((data ?? []) as unknown as T[]).map((r) => [r.id, r]));
}

export function descEquipo(e?: { marca?: string | null; modelo?: string | null; potencia_kva?: number | null } | null) {
  if (!e) return "";
  return [e.marca, e.modelo, e.potencia_kva ? `${e.potencia_kva} kVA` : null].filter(Boolean).join(" ");
}
