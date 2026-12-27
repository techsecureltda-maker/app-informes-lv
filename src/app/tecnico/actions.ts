"use server";
import { redirect } from "next/navigation";
import { assertArea } from "@/lib/auth";
import { asegurarInforme } from "@/lib/informes";

/** Abre (o crea) el informe en borrador de una orden y lleva al formulario. */
export async function iniciarInforme(f: FormData) {
  const { supabase, user } = await assertArea("redactar");
  const id = await asegurarInforme(supabase, user.id, String(f.get("orden_id")));
  redirect(`/tecnico/informe/${id}`);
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
