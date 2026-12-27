import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHECKLIST_RESPALDO, LLEVA_BANCO, PCT_CARGA, TIPOS_INFORME } from "@/lib/constantes";
import { hoyChile } from "@/lib/formato";
import type { Equipo, Orden, TipoInforme } from "@/lib/types";

/** Devuelve el id del informe de la orden; si no existe, lo crea en borrador. */
export async function asegurarInforme(supabase: SupabaseClient, userId: string, ordenId: string, marcarEnCurso = true): Promise<string> {
  const { data: existente } = await supabase
    .from("informes_tecnicos")
    .select("id")
    .eq("orden_id", ordenId)
    .neq("estado", "anulado")
    .maybeSingle();
  if (existente) return existente.id;

  const { data: orden } = await supabase.from("ordenes_visita").select("*").eq("id", ordenId).single<Orden>();
  if (!orden) throw new Error("Orden no encontrada");

  let equipo: Equipo | null = null;
  if (orden.equipo_id) {
    const { data } = await supabase.from("equipos").select("*").eq("id", orden.equipo_id).maybeSingle<Equipo>();
    equipo = data;
  }
  const tipo = orden.tipo_servicio as TipoInforme;
  const { data: plantilla } = await supabase.from("plantillas_checklist").select("item").eq("tipo", tipo).eq("activo", true).order("orden");
  const items = plantilla?.length ? plantilla.map((p) => p.item) : CHECKLIST_RESPALDO[tipo] ?? [];

  const refEquipo = equipo ? [equipo.marca, equipo.potencia_kva ? `${equipo.potencia_kva}KVA` : null].filter(Boolean).join(" ") : "";
  const referencia = `${TIPOS_INFORME[tipo]}${refEquipo ? ` Gen. ${refEquipo}` : ""}`;
  const mediciones = LLEVA_BANCO.includes(tipo)
    ? { banco_carga: { fecha: hoyChile(), filas: PCT_CARGA.map((p) => ({ carga_pct: p })), referencia: { factor_a_kva: 1.5, pct_banco: 80 } } }
    : {};

  const { data: nuevo, error } = await supabase
    .from("informes_tecnicos")
    .insert({
      tipo,
      estado: "borrador",
      orden_id: orden.id,
      cliente_id: orden.cliente_id,
      equipo_id: orden.equipo_id,
      contacto_id: orden.contacto_id,
      atencion_email: orden.email_cliente,
      tecnico_id: orden.tecnico_id ?? userId,
      referencia,
      fecha_ejecucion: hoyChile(),
      horometro: null,
      trabajos_realizados: items.map((item) => ({ item, realizado: false })),
      mediciones,
    })
    .select("id")
    .single();
  if (error) throw new Error(`No se pudo crear el informe: ${error.message}`);

  if (marcarEnCurso) {
    await supabase
      .from("ordenes_visita")
      .update({ estado: "en_curso", fecha_inicio_real: new Date().toISOString() })
      .eq("id", orden.id)
      .eq("estado", "programada");
  }
  return nuevo.id;
}
