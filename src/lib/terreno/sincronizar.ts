"use client";
import { createClient } from "@/lib/supabase/client";
import type { ItemLote, ResultadoLote } from "@/app/escanear/actions";
import { borrarTodo, type Almacen } from "./almacen";
import type { BorradorLocal } from "./tipos";

export type ResultadoSync = { ok: boolean; mensaje: string; borrado?: boolean; sinSesion?: boolean; pendientes: number };

/** Revisa la cuenta en el servidor. Si fue desactivada, borra todo lo local. */
export async function verificarCuenta(): Promise<"ok" | "sin_sesion" | "desactivado" | "sin_red"> {
  try {
    const r = await fetch("/api/terreno/estado", { cache: "no-store", credentials: "same-origin" });
    if (r.status === 401) return "sin_sesion";
    if (r.status === 403) {
      await borrarTodo();
      return "desactivado";
    }
    return r.ok ? "ok" : "sin_red";
  } catch {
    return "sin_red";
  }
}

export async function contarPendientes(a: Almacen) {
  const borradores = await a.claves("borrador:");
  const cola = (await a.leer<ItemLote[]>("cola")) ?? [];
  return borradores.length + cola.length;
}

const yaExiste = (msg: string | undefined) => !!msg && /exists|duplicate|already/i.test(msg);

/** Sube un informe llenado sin señal. Si todo sale bien, borra la copia local. */
async function subirBorrador(a: Almacen, b: BorradorLocal): Promise<string | null> {
  const sb = createClient();
  const { data: actual, error: e0 } = await sb.from("informes_tecnicos").select("id, estado").eq("id", b.informeId).maybeSingle();
  if (e0) return e0.message;
  if (!actual) return "El informe ya no existe o no tienes acceso.";
  if (!["borrador", "observado"].includes(actual.estado)) return "El informe ya fue enviado o revisado desde otro equipo; revisa con la oficina.";

  // 1. Fotos (id fijo: si se reintenta no se duplican)
  for (const f of b.fotos) {
    const blob = await a.leerBlob(f.blob);
    if (!blob) continue;
    const path = `${b.informeId}/${f.id}.jpg`;
    const up = await sb.storage.from("fotos-informes").upload(path, blob, { contentType: blob.type || "image/jpeg" });
    if (up.error && !yaExiste(up.error.message)) return `Foto: ${up.error.message}`;
    const ins = await sb.from("informe_fotos").insert({ id: f.id, informe_id: b.informeId, storage_path: path, momento: f.momento, descripcion: f.descripcion || null, orden: Date.now() % 1_000_000_000 });
    if (ins.error && !yaExiste(ins.error.message) && ins.error.code !== "23505") return `Foto: ${ins.error.message}`;
  }
  // 2. Firmas
  const payload: Record<string, unknown> = { ...b.payload };
  for (const [clave, nombre, campo] of [[b.firmaTecnico, "tecnico", "firma_tecnico_path"], [b.firmaCliente, "cliente", "firma_cliente_path"]] as const) {
    if (!clave) continue;
    const blob = await a.leerBlob(clave);
    if (!blob) continue;
    const path = `informes/${b.informeId}/${nombre}.png`;
    const up = await sb.storage.from("firmas").upload(path, blob, { contentType: "image/png", upsert: true });
    if (up.error) return `Firma ${nombre}: ${up.error.message}`;
    payload[campo] = path;
    if (nombre === "cliente") payload.firmado_cliente_en ??= new Date(b.actualizado).toISOString();
  }
  // 3. Datos del informe
  if (b.enviar) payload.estado = "en_revision";
  if (Object.keys(payload).length) {
    const { error } = await sb.from("informes_tecnicos").update(payload).eq("id", b.informeId);
    if (error) return error.message;
  }
  if (b.enviar && b.ordenId) {
    await sb.from("ordenes_visita").update({ estado: "completada", fecha_termino_real: new Date(b.actualizado).toISOString() }).eq("id", b.ordenId);
  }
  // 4. Limpieza local
  for (const f of b.fotos) await a.borrarBlob(f.blob);
  if (b.firmaTecnico) await a.borrarBlob(b.firmaTecnico);
  if (b.firmaCliente) await a.borrarBlob(b.firmaCliente);
  await a.borrar(`borrador:${b.informeId}`);
  return null;
}

/** Sube todo lo pendiente: escaneos de QR e informes. */
export async function sincronizar(a: Almacen): Promise<ResultadoSync> {
  const cuenta = await verificarCuenta();
  if (cuenta === "desactivado") return { ok: false, borrado: true, mensaje: "Tu cuenta está desactivada: se borraron los datos del teléfono.", pendientes: 0 };
  if (cuenta === "sin_sesion") return { ok: false, sinSesion: true, mensaje: "Tu sesión venció. Inicia sesión de nuevo para sincronizar (lo pendiente sigue guardado).", pendientes: await contarPendientes(a) };
  if (cuenta === "sin_red") return { ok: false, mensaje: "Sin conexión. Se sincronizará cuando vuelva la señal.", pendientes: await contarPendientes(a) };

  const errores: string[] = [];
  // Escaneos
  const cola = (await a.leer<ItemLote[]>("cola")) ?? [];
  if (cola.length) {
    const sb = createClient();
    const { data, error } = await sb.rpc("registrar_movimientos", { p_items: cola });
    if (error) errores.push(`Escaneos: ${error.message}`);
    else {
      const res = (data ?? []) as ResultadoLote[];
      const malos = new Map(res.filter((r) => !r.ok).map((r) => [r.id, r.error ?? "error"]));
      // Los rechazados se guardan aparte para mostrarlos; no se reintentan solos.
      const rechazados = cola.filter((c) => malos.has(c.id)).map((c) => ({ ...c, error: malos.get(c.id) }));
      if (rechazados.length) {
        const prev = (await a.leer<(ItemLote & { error?: string })[]>("rechazados")) ?? [];
        await a.escribir("rechazados", [...prev, ...rechazados]);
        errores.push(...rechazados.map((r) => `${r.codigo}: ${r.error}`));
      }
      await a.borrar("cola");
    }
  }
  // Informes
  for (const k of await a.claves("borrador:")) {
    const b = await a.leer<BorradorLocal>(k);
    if (!b) continue;
    const err = await subirBorrador(a, b).catch((e: Error) => e.message);
    if (err) {
      errores.push(`Informe: ${err}`);
      await a.escribir(k, { ...b, error: err });
    }
  }
  const pendientes = await contarPendientes(a);
  return errores.length
    ? { ok: false, mensaje: `Sincronizado con observaciones:\n${errores.join("\n")}`, pendientes }
    : { ok: true, mensaje: "Todo sincronizado. Se borró la copia del teléfono.", pendientes };
}
