import type { Perfil } from "@/lib/permisos";

export type Rol = "admin" | "oficina" | "tecnico";

export type TipoInforme =
  | "mantencion_mecanica"
  | "prueba_banco_carga"
  | "medicion_aislacion"
  | "reparacion_diagnostico"
  | "revision_red_incendio"
  | "automatizacion_asesoria"
  | "otro";

export type TipoEquipo =
  | "grupo_electrogeno"
  | "motor_electrico"
  | "transferencia_tta"
  | "tablero_electrico"
  | "rectificador"
  | "red_incendio"
  | "compresor"
  | "otro";

export type EstadoOrden = "programada" | "en_curso" | "completada" | "cancelada";
export type EstadoInforme =
  | "borrador"
  | "en_revision"
  | "observado"
  | "aprobado"
  | "emitido"
  | "anulado";
export type Resultado = "conforme" | "conforme_con_observaciones" | "no_conforme";

export interface Usuario {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  rol: Rol;
  cargo: string | null;
  titulo: string | null;
  firma_path: string | null;
  activo: boolean;
  es_firmante?: boolean;
  puede_aprobar?: boolean;
  /** Migración 005. */
  perfil?: Perfil;
}

export interface HistorialInforme {
  id: number;
  informe_id: string;
  usuario_id: string | null;
  usuario_nombre: string | null;
  accion: string;
  estado_anterior: EstadoInforme | null;
  estado_nuevo: EstadoInforme | null;
  detalle: string | null;
  created_at: string;
}

export interface Cliente {
  id: string;
  rut: string | null;
  razon_social: string;
  nombre_fantasia: string | null;
  giro: string | null;
  direccion: string | null;
  comuna: string | null;
  ciudad: string | null;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  activo: boolean;
}

export interface Contacto {
  id: string;
  cliente_id: string;
  tratamiento: string | null;
  nombre: string;
  cargo: string | null;
  telefono: string | null;
  email: string | null;
  es_principal: boolean;
}

export interface Equipo {
  id: string;
  cliente_id: string;
  tipo: TipoEquipo;
  descripcion: string | null;
  marca: string | null;
  modelo: string | null;
  numero_serie: string | null;
  potencia_kva: number | null;
  potencia_kw: number | null;
  tension_v: number | null;
  ubicacion: string | null;
  horometro_actual: number | null;
  activo: boolean;
}

export interface Orden {
  id: string;
  numero: number;
  cliente_id: string;
  equipo_id: string | null;
  contacto_id: string | null;
  tipo_servicio: TipoInforme;
  descripcion: string | null;
  direccion_visita: string | null;
  fecha_programada: string;
  hora_programada: string | null;
  tecnico_id: string | null;
  estado: EstadoOrden;
  notas_oficina: string | null;
  notas_tecnico: string | null;
  email_cliente: string | null;
  created_at: string;
}

export interface ItemTrabajo {
  item: string;
  realizado: boolean;
  observacion?: string | null;
}

export interface FilaBanco {
  carga_pct: number;
  vl1: number | null;
  vl2: number | null;
  vl3: number | null;
  i1: number | null;
  i2: number | null;
  i3: number | null;
  hz: number | null;
  kw: number | null;
  presion_aceite_bar: number | null;
  temp_c: number | null;
  bateria_v: number | null;
}

export interface FaseAislacion {
  fase: string;
  resistencia_gohm: number | null;
  corriente_fuga_ma: number | null;
  dar_15: number | null;
  dar_30: number | null;
}

export interface Mediciones {
  banco_carga?: {
    fecha?: string | null;
    filas: FilaBanco[];
    referencia?: { factor_a_kva: number; pct_banco: number };
  };
  aislacion?: {
    tension_prueba_v: number | null;
    fases: FaseAislacion[];
  };
  lecturas?: { parametro: string; valor: string; unidad?: string | null }[];
}

export interface EquipoSnapshot {
  marca?: string | null;
  modelo?: string | null;
  numero_serie?: string | null;
  potencia_kva?: number | null;
  descripcion?: string | null;
  tipo?: TipoEquipo | null;
  [k: string]: unknown;
}

export interface Informe {
  id: string;
  numero: number | null;
  anio: number;
  codigo: string | null;
  tipo: TipoInforme;
  estado: EstadoInforme;
  orden_id: string | null;
  cliente_id: string;
  equipo_id: string | null;
  contacto_id: string | null;
  atencion_tratamiento: string | null;
  atencion_nombre: string | null;
  atencion_telefono: string | null;
  atencion_email: string | null;
  referencia: string;
  ciudad_emision: string;
  fecha_emision: string | null;
  fecha_ejecucion: string | null;
  fecha_ejecucion_fin: string | null;
  introduccion: string | null;
  equipo_snapshot: EquipoSnapshot;
  horometro: number | null;
  trabajos_realizados: ItemTrabajo[];
  desarrollo: string | null;
  mediciones: Mediciones;
  notas: string | null;
  observaciones: string | null;
  recomendaciones: string[];
  resultado: Resultado | null;
  equipo_operativo: boolean | null;
  tecnico_id: string | null;
  firmante_id: string | null;
  firma_tecnico_path: string | null;
  firma_cliente_path: string | null;
  firma_cliente_nombre: string | null;
  firma_cliente_rut: string | null;
  firmado_cliente_en: string | null;
  comentario_revision: string | null;
  aprobado_por: string | null;
  aprobado_en: string | null;
  emitido_en: string | null;
  pdf_path: string | null;
  email_para: string[] | null;
  email_cc: string[] | null;
  email_id: string | null;
  email_error: string | null;
  email_enviado_en: string | null;
  created_at: string;
  updated_at: string;
}

export interface Foto {
  id: string;
  informe_id: string;
  storage_path: string;
  descripcion: string | null;
  momento: "antes" | "durante" | "despues" | "placa" | "otro" | null;
  orden: number;
}
