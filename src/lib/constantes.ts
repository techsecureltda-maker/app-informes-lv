import type { EstadoInforme, EstadoOrden, Resultado, TipoEquipo, TipoInforme } from "./types";

export const EMPRESA = {
  razonSocial: "Lucio Vicencio y Cía. Ltda.",
  gerente: "LUCIO VICENCIO URRUTIA",
  gerenteTitulo: "Ingeniero en Automatización y Control Industrial",
  gerenteCargo: "GERENTE GENERAL",
  ciudad: "Santiago",
};

export const TIPOS_INFORME: Record<TipoInforme, string> = {
  mantencion_mecanica: "Mantención mecánica",
  prueba_banco_carga: "Pruebas con banco de carga",
  medicion_aislacion: "Medición de aislación",
  reparacion_diagnostico: "Reparación / diagnóstico",
  revision_red_incendio: "Revisión red de incendio",
  automatizacion_asesoria: "Automatización / asesoría",
  otro: "Otro servicio",
};

export const TIPOS_EQUIPO: Record<TipoEquipo, string> = {
  grupo_electrogeno: "Grupo electrógeno",
  motor_electrico: "Motor eléctrico",
  transferencia_tta: "Transferencia (TTA)",
  tablero_electrico: "Tablero eléctrico",
  rectificador: "Rectificador",
  red_incendio: "Red de incendio",
  compresor: "Compresor",
  otro: "Otro",
};

/** 'en_revision' es el estado "Pendiente de Aprobación" que pidió Miguel. */
export const ESTADOS_INFORME: Record<EstadoInforme, { label: string; clase: string }> = {
  borrador: { label: "Borrador", clase: "bg-slate-100 text-slate-700 ring-slate-300" },
  en_revision: { label: "Pendiente de Aprobación", clase: "bg-amber-50 text-amber-800 ring-amber-300" },
  observado: { label: "Devuelto al técnico", clase: "bg-orange-50 text-orange-800 ring-orange-300" },
  aprobado: { label: "Aprobado · envío pendiente", clase: "bg-sky-50 text-sky-800 ring-sky-300" },
  emitido: { label: "Enviado al cliente", clase: "bg-emerald-50 text-emerald-800 ring-emerald-300" },
  anulado: { label: "Anulado", clase: "bg-red-50 text-red-700 ring-red-300" },
};

export const ESTADOS_ORDEN: Record<EstadoOrden, { label: string; clase: string }> = {
  programada: { label: "Programada", clase: "bg-indigo-50 text-indigo-800 ring-indigo-300" },
  en_curso: { label: "En curso", clase: "bg-amber-50 text-amber-800 ring-amber-300" },
  completada: { label: "Completada", clase: "bg-emerald-50 text-emerald-800 ring-emerald-300" },
  cancelada: { label: "Cancelada", clase: "bg-red-50 text-red-700 ring-red-300" },
};

export const RESULTADOS: Record<Resultado, string> = {
  conforme: "Conforme",
  conforme_con_observaciones: "Conforme con observaciones",
  no_conforme: "No conforme",
};

export const MOMENTOS_FOTO = {
  antes: "Antes",
  durante: "Durante",
  despues: "Después",
  placa: "Placa",
  otro: "Otro",
} as const;

/** Columnas de la tabla de pruebas con carga (orden del informe original). */
export const COLS_BANCO = [
  ["vl1", "VL1"],
  ["vl2", "VL2"],
  ["vl3", "VL3"],
  ["i1", "I1"],
  ["i2", "I2"],
  ["i3", "I3"],
  ["hz", "Hz"],
  ["kw", "kW"],
  ["presion_aceite_bar", "Aceite bar"],
  ["temp_c", "T° °C"],
  ["bateria_v", "Bat V"],
] as const;

export const PCT_CARGA = [0, 25, 50, 75, 100];

/** Tipos que llevan tabla de pruebas con carga. */
export const LLEVA_BANCO: TipoInforme[] = ["mantencion_mecanica", "prueba_banco_carga"];
export const LLEVA_AISLACION: TipoInforme[] = ["medicion_aislacion"];

/** Checklist por defecto si la tabla plantillas_checklist está vacía para el tipo. */
export const CHECKLIST_RESPALDO: Partial<Record<TipoInforme, string[]>> = {
  reparacion_diagnostico: [
    "Evaluación y diagnóstico de la falla",
    "Reparación de circuito de potencia",
    "Reparación de circuito de control",
    "Pruebas de funcionamiento",
  ],
  automatizacion_asesoria: [
    "Levantamiento en terreno",
    "Configuración de módulo de control",
    "Pruebas de transferencia",
  ],
};
