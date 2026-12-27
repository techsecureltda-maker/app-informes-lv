"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertArea } from "@/lib/auth";
import { num } from "@/lib/formato";
import { CATEGORIAS_ACTIVO, RE_CODIGO, normalizarPrefijo, type CategoriaActivo } from "@/lib/inventario";

export type EstadoForm = { error?: string; ok?: string } | null;

const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

function fichaDesde(f: FormData) {
  const ficha: Record<string, string | number> = {};
  for (const k of ["calibre", "conector", "marca", "modelo", "serie"]) {
    const v = s(f, `f_${k}`);
    if (v) ficha[k] = v;
  }
  for (const k of ["largo_m", "potencia_kw", "potencia_kva", "amperes"]) {
    const v = num(f.get(`f_${k}`));
    if (v !== null) ficha[k] = v;
  }
  return ficha;
}

/** Crea uno o varios activos iguales (ej. 4 tramos de cable) con códigos correlativos. */
export async function crearActivos(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const categoria = (s(f, "categoria") ?? "otro") as CategoriaActivo;
  if (!(categoria in CATEGORIAS_ACTIVO)) return { error: "Categoría no válida." };
  const nombre = s(f, "nombre");
  if (!nombre) return { error: "Falta el nombre (ej. Cable 250 MCM 25 m)." };
  const prefijo = normalizarPrefijo(s(f, "prefijo") ?? CATEGORIAS_ACTIVO[categoria].prefijo);
  if (!prefijo || !RE_CODIGO.test(`${prefijo}-01`)) return { error: "Prefijo no válido (solo letras, números y guiones)." };
  const cantidad = Math.trunc(num(f.get("cantidad")) ?? 1);
  if (cantidad < 1 || cantidad > 100) return { error: "Cantidad entre 1 y 100." };

  let juegoId = s(f, "juego_id");
  if (juegoId === "nuevo") {
    const jNombre = s(f, "juego_nombre");
    if (!jNombre) return { error: "Falta el nombre del juego nuevo." };
    // Código del juego: JGO-{prefijo}-NN (ej. JGO-CAB-250-01)
    const base = normalizarPrefijo(`JGO-${prefijo}`);
    const { data: existentes } = await supabase.from("juegos_activos").select("codigo").like("codigo", `${base}-%`);
    const max = Math.max(0, ...(existentes ?? []).map((j) => parseInt(j.codigo.split("-").pop() ?? "0", 10) || 0));
    const { data: j, error: je } = await supabase
      .from("juegos_activos")
      .insert({ codigo: `${base}-${String(max + 1).padStart(2, "0")}`, nombre: jNombre })
      .select("id")
      .single();
    if (je) return { error: `No se pudo crear el juego: ${je.message}` };
    juegoId = j.id;
  }

  const { data, error } = await supabase.rpc("crear_activos", {
    p_prefijo: prefijo,
    p_cantidad: cantidad,
    p_categoria: categoria,
    p_nombre: nombre,
    p_descripcion: s(f, "descripcion"),
    p_ficha: fichaDesde(f),
    p_juego_id: juegoId,
    p_notas: s(f, "notas"),
  });
  if (error) return { error: `No se pudo crear: ${error.message}` };
  const creados = (data ?? []) as { id: string; codigo: string }[];
  revalidatePath("/inventario");
  const ids = creados.map((c) => c.id).join(",");
  if (s(f, "imprimir")) redirect(`/inventario/etiquetas?ids=${ids}`);
  return { ok: `Creados: ${creados.map((c) => c.codigo).join(", ")}` };
}

/** Edita nombre, ficha, juego y notas (el código y el estado no se editan). */
export async function editarActivo(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const id = s(f, "id");
  const nombre = s(f, "nombre");
  if (!id || !nombre) return { error: "Falta el nombre." };
  const juego = s(f, "juego_id");
  const { error } = await supabase
    .from("activos")
    .update({ nombre, descripcion: s(f, "descripcion"), ficha: fichaDesde(f), juego_id: juego, notas: s(f, "notas") })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/a/[codigo]", "page");
  return { ok: "Guardado." };
}

/** Movimiento manual desde la ficha del activo (taller, reparado, retorno, extraviado, baja). */
export async function moverActivo(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const codigo = s(f, "codigo");
  const tipo = s(f, "tipo");
  if (!codigo || !tipo) return { error: "Faltan datos." };
  const { data, error } = await supabase.rpc("registrar_movimientos", {
    p_items: [{ id: crypto.randomUUID(), codigo, tipo, condicion: s(f, "condicion"), observaciones: s(f, "observaciones"), orden_id: s(f, "orden_id"), modo_salida: s(f, "modo_salida") }],
  });
  if (error) return { error: error.message };
  const r = (data as { ok: boolean; error?: string }[])[0];
  if (!r?.ok) return { error: r?.error ?? "No se pudo registrar." };
  revalidatePath("/a/[codigo]", "page");
  revalidatePath("/inventario");
  return { ok: "Movimiento registrado." };
}

export async function crearProducto(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const nombre = s(f, "nombre");
  if (!nombre) return { error: "Falta el nombre." };
  let codigo = s(f, "codigo") ? normalizarPrefijo(s(f, "codigo")!) : null;
  if (!codigo) {
    const pref = normalizarPrefijo(s(f, "prefijo") ?? "PRD");
    const { data, error } = await supabase.rpc("siguiente_codigo", { p_prefijo: pref, p_tabla: "productos" });
    if (error) return { error: error.message };
    codigo = data as string;
  }
  if (!RE_CODIGO.test(codigo)) return { error: "Código no válido (solo letras, números y guiones)." };
  const { data: p, error } = await supabase
    .from("productos")
    .insert({
      codigo,
      nombre,
      categoria: s(f, "categoria") ?? "repuesto",
      marca: s(f, "marca"),
      numero_parte: s(f, "numero_parte"),
      unidad: s(f, "unidad") ?? "un",
      stock_minimo: num(f.get("stock_minimo")) ?? 0,
      ubicacion: s(f, "ubicacion"),
      notas: s(f, "notas"),
    })
    .select("id")
    .single();
  if (error) return { error: error.message.includes("duplicate") ? `El código ${codigo} ya existe.` : error.message };
  const inicial = num(f.get("stock_inicial"));
  if (inicial && inicial > 0) {
    await supabase.from("movimientos_stock").insert({ producto_id: p.id, tipo: "entrada", cantidad: inicial, observaciones: "Stock inicial" });
  }
  revalidatePath("/inventario/productos");
  return { ok: `Producto ${codigo} creado.` };
}

export async function editarProducto(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const id = s(f, "id");
  const nombre = s(f, "nombre");
  if (!id || !nombre) return { error: "Falta el nombre." };
  const { error } = await supabase
    .from("productos")
    .update({
      nombre,
      categoria: s(f, "categoria") ?? "repuesto",
      marca: s(f, "marca"),
      numero_parte: s(f, "numero_parte"),
      unidad: s(f, "unidad") ?? "un",
      stock_minimo: num(f.get("stock_minimo")) ?? 0,
      ubicacion: s(f, "ubicacion"),
      notas: s(f, "notas"),
      activo: f.get("activo") === "on",
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/a/[codigo]", "page");
  return { ok: "Guardado." };
}

/** Entrada de compra, ajuste, o salida/devolución a una orden desde la oficina. */
export async function moverStock(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const producto_id = s(f, "producto_id");
  const tipo = s(f, "tipo");
  let cantidad = num(f.get("cantidad"));
  if (!producto_id || !tipo || !cantidad) return { error: "Indica la cantidad." };
  if (tipo === "ajuste" && f.get("signo") === "-") cantidad = -Math.abs(cantidad);
  const { error } = await supabase.from("movimientos_stock").insert({
    producto_id,
    tipo,
    cantidad,
    orden_id: s(f, "orden_id"),
    documento: s(f, "documento"),
    observaciones: s(f, "observaciones"),
  });
  if (error) return { error: error.message };
  revalidatePath("/a/[codigo]", "page");
  revalidatePath("/inventario/productos");
  return { ok: "Stock actualizado." };
}

/** Registra la guía de despacho emitida en el portal del SII. */
export async function registrarGuia(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertArea("inventario");
  const orden_id = s(f, "orden_id");
  const folio = Math.trunc(num(f.get("folio")) ?? 0);
  if (!orden_id || folio <= 0) return { error: "Indica el folio de la guía." };
  const { error } = await supabase.from("guias_despacho").insert({
    orden_id,
    folio,
    fecha: s(f, "fecha") ?? undefined,
    motivo: s(f, "motivo") ?? "arriendo",
    notas: s(f, "notas"),
  });
  if (error) return { error: error.message.includes("duplicate") ? `El folio ${folio} ya está registrado.` : error.message };
  revalidatePath(`/oficina/ordenes/${orden_id}`);
  return { ok: `Guía N° ${folio} registrada.` };
}
