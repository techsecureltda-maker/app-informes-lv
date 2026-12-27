import type { Cliente, Informe, Orden, TipoInforme } from "@/lib/types";
import type { EstadoActivo } from "@/lib/inventario";

/** Lo mínimo que el técnico necesita sin señal. Se guarda cifrado. */
export type Paquete = {
  generado: string;
  usuario: { id: string; nombre: string };
  ordenes: {
    orden: Pick<Orden, "id" | "numero" | "cliente_id" | "tipo_servicio" | "descripcion" | "direccion_visita" | "fecha_programada" | "hora_programada" | "estado" | "notas_oficina">;
    cliente: Pick<Cliente, "id" | "razon_social" | "telefono">;
    informe: Informe | null;
    fotosEnServidor: number;
    activosAfuera: { codigo: string; nombre: string; estado: EstadoActivo }[];
  }[];
  plantillas: Partial<Record<TipoInforme, string[]>>;
  /** Catálogo para reconocer QR sin señal (sin datos de clientes). */
  activos: { codigo: string; nombre: string; estado: EstadoActivo; juego: string | null }[];
  juegos: { codigo: string; nombre: string }[];
  productos: { codigo: string; nombre: string; unidad: string }[];
};

export type FotoLocal = { id: string; blob: string; momento: "antes" | "durante" | "despues" | "placa" | "otro"; descripcion: string };

/** Informe llenado sin señal, pendiente de subir. */
export type BorradorLocal = {
  informeId: string;
  ordenId: string | null;
  payload: Record<string, unknown>;
  enviar: boolean;
  firmaTecnico: string | null; // clave del blob
  firmaCliente: string | null;
  fotos: FotoLocal[];
  actualizado: number;
  error?: string;
};
