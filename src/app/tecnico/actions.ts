"use server";
import { redirect } from "next/navigation";
import { assertArea } from "@/lib/auth";
import { CHECKLIST_RESPALDO, LLEVA_BANCO, PCT_CARGA, TIPOS_INFORME } from "@/lib/constantes";
import { hoyChile } from "@/lib/formato";
import type { Equipo, Orden, TipoInforme } from "@/lib/types";

/** Abre (o crea) el informe en borrador de una orden y lleva al formulario. */
export async function iniciarInforme(f: FormData) {
  const { supabase, user } = await assertArea("redactar");
  const ordenId = String(f.get("orden_id"));

  const { data: existente } = await supabase
    .from("informes_tecnicos")
    .select("id")
    .eq("orden_id", ordenId)
    .neq("estado", "anulado")
    .maybeSingle();
  if (existente) redirect(`/tecnico/informe/${existente.id}`);

  const { data: orden } = await supabase.from("ordenes_visita").select("*").eq("id", ordenId).single<Orden>();
  if (!orden) throw new Error("Orden no encontrada");

  let equipo: Equipo | null = null;
  if (orden.equipo_id) {
    const { data } = await supabase.from("equipos").select("*").eq("id", orden.equipo_id).maybeSingle<Equipo>();
    equipo = data;
  }
  const tipo = orden.tipo_servicio as TipoInforme;
  const { data: plantilla } = await supabase
    .from("plantillas_checklist")
    .select("item")
    .eq("tipo", tipo)
    .eq("activo", true)
    .order("orden");
  const items = plantilla?.length ? plantilla.map((p) => p.item) : CHECKLIST_RESPALDO[tipo] ?? [];

  const refEquipo = equipo
    ? [equipo.marca, equipo.potencia_kva ? `${equipo.potencia_kva}KVA` : null].filter(Boolean).join(" ")
    : "";
  const referencia = `${TIPOS_INFORME[tipo]}${refEquipo ? ` Gen. ${refEquipo}` : ""}`;

  const mediciones = LLEVA_BANCO.includes(tipo)
    ? {
        banco_carga: {
          fecha: hoyChile(),
          filas: PCT_CARGA.map((p) => ({ carga_pct: p })),
          referencia: { factor_a_kva: 1.5, pct_banco: 80 },
        },
      }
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
      tecnico_id: orden.tecnico_id ?? user.id,
      referencia,
      fecha_ejecucion: hoyChile(),
      horometro: null,
      trabajos_realizados: items.map((item) => ({ item, realizado: false })),
      mediciones,
    })
    .select("id")
    .single();
  if (error) throw new Error(`No se pudo crear el informe: ${error.message}`);

  await supabase
    .from("ordenes_visita")
    .update({ estado: "en_curso", fecha_inicio_real: new Date().toISOString() })
    .eq("id", orden.id)
    .eq("estado", "programada");

  redirect(`/tecnico/informe/${nuevo.id}`);
}

/** Retira un informe "Pendiente de Aprobación" (aún no revisado) para volver a editarlo. */
export async function retirarInforme(f: FormData) {
  const { supabase } = await assertArea("redactar");
  const id = String(f.get("informe_id"));
  const { error } = await supabase.rpc("retirar_informe", { p_informe: id });
  if (error) {
    const msg = error.message.includes("retirar_informe") ? "Falta ejecutar la migración 006 en Supabase." : error.message;
    redirect(`/tecnico/informe/${id}?error=${encodeURIComponent(msg)}`);
  }
  redirect(`/tecnico/informe/${id}`);
}
