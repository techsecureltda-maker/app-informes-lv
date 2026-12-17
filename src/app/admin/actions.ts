"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertAprobador, assertReenvio } from "@/lib/auth";
import { env } from "@/lib/env";
import { enviarInformePorCorreo } from "@/lib/email";
import { listaCorreos, num } from "@/lib/formato";
import { cargarDatosPDF, nombreArchivo, renderPDF } from "@/lib/pdf/generar";
import type { Cliente, Informe, ItemTrabajo, Resultado } from "@/lib/types";

export type EstadoRevision = { error?: string; ok?: string; t?: number } | null;

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** Lee los textos corregidos por el administrador. */
function camposEditados(f: FormData) {
  const trabajos: ItemTrabajo[] = String(f.get("trabajos") ?? "")
    .split("\n").map((l) => l.trim()).filter(Boolean)
    .map((item) => ({ item, realizado: true }));
  const recomendaciones = String(f.get("recomendaciones") ?? "")
    .split("\n").map((l) => l.trim()).filter(Boolean);
  return {
    atencion_tratamiento: txt(f, "atencion_tratamiento"),
    atencion_nombre: txt(f, "atencion_nombre"),
    atencion_telefono: txt(f, "atencion_telefono"),
    atencion_email: listaCorreos(txt(f, "atencion_email")).join(", ") || null,
    referencia: txt(f, "referencia") ?? "Informe técnico",
    fecha_ejecucion: txt(f, "fecha_ejecucion"),
    horometro: num(f.get("horometro")),
    introduccion: txt(f, "introduccion"),
    trabajos_realizados: trabajos,
    desarrollo: txt(f, "desarrollo"),
    observaciones: txt(f, "observaciones"),
    notas: txt(f, "notas"),
    recomendaciones,
    resultado: (txt(f, "resultado") as Resultado | null) ?? null,
    firma_cliente_nombre: txt(f, "firma_cliente_nombre"),
  };
}

export async function guardarRevision(_p: EstadoRevision, f: FormData): Promise<EstadoRevision> {
  let supabase;
  try {
    ({ supabase } = await assertAprobador());
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = String(f.get("id"));
  const intent = String(f.get("intent") ?? "guardar");
  const cambios = camposEditados(f);

  // Los trabajos no marcados se conservan (no salen en el PDF) para no perder el checklist.
  const { data: actual } = await supabase.from("informes_tecnicos").select("trabajos_realizados, estado").eq("id", id).single<Pick<Informe, "trabajos_realizados" | "estado">>();
  if (!actual) return { error: "Informe no encontrado." };
  const noMarcados = (actual.trabajos_realizados ?? []).filter((t) => !t.realizado);
  const payload = { ...cambios, trabajos_realizados: [...cambios.trabajos_realizados, ...noMarcados] };

  if (intent === "devolver") {
    const comentario = txt(f, "comentario_revision");
    if (!comentario) return { error: "Escribe qué debe corregir el técnico." };
    const { error } = await supabase.from("informes_tecnicos").update({ ...payload, estado: "observado", comentario_revision: comentario }).eq("id", id);
    if (error) return { error: error.message };
    revalidatePath("/admin");
    redirect("/admin?ok=devuelto");
  }

  const { error } = await supabase.from("informes_tecnicos").update(payload).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/admin/informes/${id}`);

  if (intent === "aprobar") {
    if (!["en_revision", "aprobado"].includes(actual.estado)) return { error: "Este informe no está pendiente de aprobación." };
    if (!payload.atencion_email) return { error: "Falta el correo del cliente." };
    const r = await aprobarYEnviar(id);
    if (r?.error) return r;
    revalidatePath("/admin");
    redirect("/admin?ok=enviado");
  }
  return { ok: "Cambios guardados. La vista previa se actualizó.", t: Date.now() };
}

/**
 * Aprobar y Enviar al Cliente:
 *  1) estado 'aprobado' (la BD asigna el N° correlativo del año)
 *  2) genera el PDF oficial y lo guarda en informes-pdf/{id}/
 *  3) lo envía por Resend al cliente con copia a la oficina
 *  4) estado 'emitido'. Si el correo falla queda 'aprobado' con el error y se puede reintentar.
 */
async function aprobarYEnviar(id: string): Promise<EstadoRevision> {
  const { supabase } = await assertAprobador();

  // aprobado_por (quien aprueba) lo registra la BD; firmante_id es siempre el Gerente.
  const { data: firmante } = await supabase.from("usuarios").select("id").eq("es_firmante", true).limit(1).maybeSingle();
  const ap = await supabase
    .from("informes_tecnicos")
    .update({ estado: "aprobado", firmante_id: firmante?.id ?? null })
    .eq("id", id)
    .in("estado", ["en_revision", "aprobado"])
    .select("id")
    .maybeSingle();
  if (ap.error) return { error: `No se pudo aprobar: ${ap.error.message}` };

  let datos;
  let pdf: Buffer;
  try {
    datos = await cargarDatosPDF(supabase, id);
    pdf = await renderPDF(datos);
  } catch (e) {
    return { error: `No se pudo generar el PDF: ${(e as Error).message}` };
  }
  const i = datos.informe;
  const archivo = nombreArchivo(i, datos.cliente.razon_social);
  const path = `${id}/${archivo}`;
  const up = await supabase.storage.from("informes-pdf").upload(path, pdf, { contentType: "application/pdf", upsert: true });
  if (up.error) return { error: `No se pudo guardar el PDF: ${up.error.message}` };
  await supabase.from("informes_tecnicos").update({ pdf_path: path }).eq("id", id);

  const para = listaCorreos(i.atencion_email);
  const cc = env.emailOficina();
  const codigo = i.codigo ?? `INF. TEC. ${i.numero}/${i.anio}`;
  try {
    const emailId = await enviarInformePorCorreo({
      para, cc, codigo, referencia: i.referencia, cliente: datos.cliente.razon_social,
      atencion: [i.atencion_tratamiento, i.atencion_nombre].filter(Boolean).join(" "), pdf, archivo,
    });
    await supabase.from("informes_tecnicos").update({
      estado: "emitido", email_para: para, email_cc: cc, email_id: emailId, email_error: null, email_enviado_en: new Date().toISOString(),
    }).eq("id", id);
  } catch (e) {
    const msg = (e as Error).message;
    await supabase.from("informes_tecnicos").update({ email_error: msg }).eq("id", id);
    return { error: `${codigo} quedó aprobado y el PDF guardado, pero el correo falló: ${msg}. Revisa la configuración de Resend y presiona de nuevo "Aprobar y Enviar".` };
  }
  return { ok: "Enviado." };
}

export async function anularInforme(f: FormData) {
  const { supabase } = await assertAprobador();
  const id = String(f.get("id"));
  await supabase.from("informes_tecnicos").update({ estado: "anulado" }).eq("id", id);
  revalidatePath("/admin");
  redirect("/admin");
}

/**
 * Reenviar correo: manda de nuevo el PDF oficial ya guardado (mismo número),
 * a los correos que se indiquen. Queda en el historial como "reenviado".
 */
export async function reenviarCorreo(_p: EstadoRevision, f: FormData): Promise<EstadoRevision> {
  let supabase;
  try {
    ({ supabase } = await assertReenvio());
  } catch (e) {
    return { error: (e as Error).message };
  }
  const id = String(f.get("id"));
  const para = listaCorreos(txt(f, "para"));
  const cc = listaCorreos(txt(f, "cc"));
  const malos = [...para, ...cc].filter((c) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c));
  if (!para.length) return { error: "Escribe al menos un correo de destino." };
  if (malos.length) return { error: `Revisa estos correos: ${malos.join(", ")}` };

  const { data: i } = await supabase.from("informes_tecnicos").select("*").eq("id", id).single<Informe>();
  if (!i) return { error: "Informe no encontrado." };
  if (i.estado !== "emitido") return { error: "Solo se pueden reenviar informes ya enviados al cliente." };
  const { data: cli } = await supabase.from("clientes").select("razon_social").eq("id", i.cliente_id).single<Pick<Cliente, "razon_social">>();
  const cliente = cli?.razon_social ?? "";

  let pdf: Buffer;
  let archivo: string;
  if (i.pdf_path) {
    const dl = await supabase.storage.from("informes-pdf").download(i.pdf_path);
    if (dl.error || !dl.data) return { error: `No se pudo leer el PDF guardado: ${dl.error?.message ?? "sin archivo"}` };
    pdf = Buffer.from(await dl.data.arrayBuffer());
    archivo = i.pdf_path.split("/").pop() ?? nombreArchivo(i, cliente);
  } else {
    try {
      pdf = await renderPDF(await cargarDatosPDF(supabase, id));
    } catch (e) {
      return { error: `No se pudo generar el PDF: ${(e as Error).message}` };
    }
    archivo = nombreArchivo(i, cliente);
  }

  const codigo = i.codigo ?? `INF. TEC. ${i.numero}/${i.anio}`;
  try {
    const emailId = await enviarInformePorCorreo({
      para, cc, codigo, referencia: i.referencia, cliente,
      atencion: [i.atencion_tratamiento, i.atencion_nombre].filter(Boolean).join(" "), pdf, archivo,
    });
    const { error } = await supabase.from("informes_tecnicos").update({
      email_para: para, email_cc: cc, email_id: emailId, email_error: null, email_enviado_en: new Date().toISOString(),
    }).eq("id", id);
    if (error) return { error: `El correo salió, pero no se pudo registrar: ${error.message}` };
  } catch (e) {
    const msg = (e as Error).message;
    await supabase.from("informes_tecnicos").update({ email_error: msg }).eq("id", id);
    return { error: `No se pudo reenviar: ${msg}` };
  }
  revalidatePath(`/admin/informes/${id}`);
  return { ok: `Reenviado a ${para.join(", ")}${cc.length ? ` con copia a ${cc.join(", ")}` : ""}.`, t: Date.now() };
}
