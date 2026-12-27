"use server";
import { revalidatePath } from "next/cache";
import { assertArea } from "@/lib/auth";
import { RE_CODIGO, type EstadoActivo } from "@/lib/inventario";

export type InfoCodigo =
  | {
      clase: "activo";
      id: string;
      codigo: string;
      nombre: string;
      estado: EstadoActivo;
      orden_id: string | null;
      juego: { codigo: string; nombre: string; miembros: string[] } | null;
    }
  | { clase: "producto"; id: string; codigo: string; nombre: string; stock: number; unidad: string }
  | { clase: "desconocido"; codigo: string };

/** Datos de un código escaneado (para mostrarlo en la lista antes de confirmar). */
export async function buscarCodigo(codigo: string): Promise<InfoCodigo> {
  const { supabase } = await assertArea("escanear");
  const c = codigo.toUpperCase();
  if (!RE_CODIGO.test(c)) return { clase: "desconocido", codigo: c };
  const { data: a } = await supabase.from("activos").select("id, codigo, nombre, estado, orden_id, juego_id").eq("codigo", c).maybeSingle();
  if (a) {
    let juego: { codigo: string; nombre: string; miembros: string[] } | null = null;
    if (a.juego_id) {
      const [{ data: j }, { data: m }] = await Promise.all([
        supabase.from("juegos_activos").select("codigo, nombre").eq("id", a.juego_id).maybeSingle(),
        supabase.from("activos").select("codigo").eq("juego_id", a.juego_id).neq("estado", "baja").order("codigo"),
      ]);
      if (j) juego = { codigo: j.codigo, nombre: j.nombre, miembros: (m ?? []).map((x) => x.codigo) };
    }
    return { clase: "activo", id: a.id, codigo: a.codigo, nombre: a.nombre, estado: a.estado, orden_id: a.orden_id, juego };
  }
  const { data: p } = await supabase.from("productos").select("id, codigo, nombre, stock_actual, unidad").eq("codigo", c).maybeSingle();
  if (p) return { clase: "producto", id: p.id, codigo: p.codigo, nombre: p.nombre, stock: Number(p.stock_actual), unidad: p.unidad };
  return { clase: "desconocido", codigo: c };
}

export type ItemLote = {
  id: string; // uuid generado en el teléfono: evita duplicados si se reintenta
  clase: "activo" | "producto";
  codigo: string;
  tipo: "salida" | "retorno" | "extraviado" | "devolucion";
  orden_id: string | null;
  modo_salida?: "arriendo" | "instalado" | null;
  condicion?: "ok" | "danado" | null;
  cantidad?: number | null;
  fecha?: string | null; // hora del escaneo
  observaciones?: string | null;
};
export type ResultadoLote = { id: string; ok: boolean; duplicado?: boolean; error?: string; codigo?: string };

/** Registra en el servidor una lista de escaneos (cada uno se valida por separado). */
export async function registrarLote(items: ItemLote[]): Promise<{ resultados: ResultadoLote[]; error?: string }> {
  const { supabase } = await assertArea("escanear");
  if (!Array.isArray(items) || !items.length) return { resultados: [] };
  if (items.length > 300) return { resultados: [], error: "Máximo 300 ítems por envío." };
  const limpios = items.map((it) => ({
    id: String(it.id),
    clase: it.clase === "producto" ? "producto" : "activo",
    codigo: String(it.codigo).toUpperCase().slice(0, 40),
    tipo: it.clase === "producto" ? (it.tipo === "retorno" || it.tipo === "devolucion" ? "devolucion" : "salida") : it.tipo,
    orden_id: it.orden_id,
    modo_salida: it.modo_salida ?? null,
    condicion: it.condicion ?? null,
    cantidad: it.cantidad ?? null,
    fecha: it.fecha ?? null,
    observaciones: it.observaciones ? String(it.observaciones).slice(0, 500) : null,
  }));
  const { data, error } = await supabase.rpc("registrar_movimientos", { p_items: limpios });
  if (error) return { resultados: [], error: error.message };
  revalidatePath("/inventario");
  return { resultados: (data ?? []) as ResultadoLote[] };
}
