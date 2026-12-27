/** Inventario (migración 007): activos con QR por unidad y productos por cantidad. */

export type CategoriaActivo = "generador" | "banco_carga" | "cable" | "tta" | "caja_paso" | "tablero" | "herramienta" | "otro";
export type EstadoActivo = "disponible" | "en_faena" | "taller" | "extraviado" | "baja";
export type ModoSalida = "arriendo" | "instalado";
export type TipoMovActivo = "alta" | "salida" | "retorno" | "taller" | "reparado" | "extraviado" | "baja";
export type CategoriaProducto = "filtro" | "modulo" | "pantalla_hmi" | "repuesto" | "insumo" | "otro";
export type TipoMovStock = "entrada" | "salida" | "devolucion" | "ajuste";

export interface Activo {
  id: string;
  codigo: string;
  categoria: CategoriaActivo;
  nombre: string;
  descripcion: string | null;
  ficha: Record<string, string | number | null>;
  juego_id: string | null;
  estado: EstadoActivo;
  modo_salida: ModoSalida | null;
  orden_id: string | null;
  cliente_id: string | null;
  responsable_id: string | null;
  estado_desde: string;
  notas: string | null;
}

export interface Juego {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
}

export interface MovActivo {
  id: string;
  activo_id: string;
  tipo: TipoMovActivo;
  modo_salida: ModoSalida | null;
  condicion: "ok" | "danado" | null;
  orden_id: string | null;
  cliente_id: string | null;
  usuario_nombre: string | null;
  fecha: string;
  estado_anterior: EstadoActivo | null;
  estado_nuevo: EstadoActivo | null;
  observaciones: string | null;
}

export interface Producto {
  id: string;
  codigo: string;
  categoria: CategoriaProducto;
  nombre: string;
  marca: string | null;
  numero_parte: string | null;
  unidad: string;
  stock_actual: number;
  stock_minimo: number;
  ubicacion: string | null;
  notas: string | null;
  activo: boolean;
}

export interface MovStock {
  id: string;
  producto_id: string;
  tipo: TipoMovStock;
  cantidad: number;
  orden_id: string | null;
  usuario_nombre: string | null;
  fecha: string;
  stock_resultante: number | null;
  documento: string | null;
  observaciones: string | null;
}

export const CATEGORIAS_ACTIVO: Record<CategoriaActivo, { label: string; prefijo: string }> = {
  generador: { label: "Generador", prefijo: "GEN" },
  banco_carga: { label: "Banco de carga", prefijo: "BC" },
  cable: { label: "Cable (tramo)", prefijo: "CAB" },
  tta: { label: "Tablero TTA", prefijo: "TTA" },
  caja_paso: { label: "Caja de paso", prefijo: "CP" },
  tablero: { label: "Tablero", prefijo: "TAB" },
  herramienta: { label: "Herramienta / instrumento", prefijo: "HER" },
  otro: { label: "Otro", prefijo: "ACT" },
};

export const CATEGORIAS_PRODUCTO: Record<CategoriaProducto, string> = {
  filtro: "Filtro",
  modulo: "Módulo de control",
  pantalla_hmi: "Pantalla / HMI",
  repuesto: "Repuesto",
  insumo: "Insumo",
  otro: "Otro",
};

/** Semáforo pedido por Miguel: gris bodega, azul faena, rojo taller. */
export const ESTADOS_ACTIVO: Record<EstadoActivo, { label: string; clase: string; punto: string }> = {
  disponible: { label: "En bodega", clase: "bg-slate-100 text-slate-700 ring-slate-300", punto: "bg-slate-400" },
  en_faena: { label: "En faena", clase: "bg-blue-50 text-blue-800 ring-blue-300", punto: "bg-blue-600" },
  taller: { label: "En taller / dañado", clase: "bg-red-50 text-red-700 ring-red-300", punto: "bg-red-600" },
  extraviado: { label: "Extraviado", clase: "bg-amber-50 text-amber-800 ring-amber-400", punto: "bg-amber-500" },
  baja: { label: "De baja", clase: "bg-zinc-100 text-zinc-500 ring-zinc-300 line-through", punto: "bg-zinc-300" },
};

export const MODOS_SALIDA: Record<ModoSalida, string> = {
  arriendo: "Arriendo (vuelve)",
  instalado: "Queda instalado en el trabajo",
};

export const TIPOS_MOV_ACTIVO: Record<TipoMovActivo, string> = {
  alta: "Alta en inventario",
  salida: "Salida a faena",
  retorno: "Retorno a bodega",
  taller: "Enviado a taller",
  reparado: "Reparado, vuelve a bodega",
  extraviado: "Marcado extraviado",
  baja: "Dado de baja",
};

export const TIPOS_MOV_STOCK: Record<TipoMovStock, string> = {
  entrada: "Entrada (compra)",
  salida: "Salida a orden",
  devolucion: "Devolución desde orden",
  ajuste: "Ajuste de inventario",
};

/** Formato de código impreso en el QR. */
export const RE_CODIGO = /^[A-Z0-9][A-Z0-9-]{1,39}$/;

/** Normaliza un prefijo escrito a mano: "cab 250" -> "CAB-250". */
export function normalizarPrefijo(s: string): string {
  return s.toUpperCase().trim().replace(/\s+/g, "-").replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Extrae el código desde lo que lee la cámara o la pistola:
 * "https://app/a/CAB-250-07" -> "CAB-250-07"; "cab-250-07" -> "CAB-250-07".
 */
export function codigoDesdeLectura(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/\/a\/([A-Za-z0-9-]{2,40})\/?(?:[?#].*)?$/);
  const c = (m ? m[1] : t).toUpperCase();
  return RE_CODIGO.test(c) ? c : null;
}

/** Texto corto de la ficha técnica para etiquetas y listas. */
export function resumenFicha(f: Activo["ficha"] | null | undefined): string {
  if (!f) return "";
  const partes = [
    f.calibre,
    f.largo_m ? `${f.largo_m} m` : null,
    f.conector,
    f.potencia_kw ? `${f.potencia_kw} kW` : null,
    f.potencia_kva ? `${f.potencia_kva} kVA` : null,
    f.marca,
    f.modelo,
    f.serie ? `S/N ${f.serie}` : null,
  ];
  return partes.filter(Boolean).join(" · ");
}
