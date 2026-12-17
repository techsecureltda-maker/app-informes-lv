import type { SupabaseClient } from "@supabase/supabase-js";
import { fechaHora } from "@/lib/formato";
import type { HistorialInforme as Fila } from "@/lib/types";

const ACCIONES: Record<string, [string, string]> = {
  creado: ["Creó el informe", "bg-slate-400"],
  enviado_revision: ["Envió a aprobación", "bg-blue-500"],
  devuelto: ["Devolvió al técnico", "bg-orange-500"],
  corregido: ["Corrigió", "bg-amber-500"],
  aprobado: ["Aprobó", "bg-emerald-600"],
  enviado_cliente: ["Envió al cliente", "bg-emerald-700"],
  reenviado: ["Reenvió el correo", "bg-teal-600"],
  error_envio: ["Falló el envío del correo", "bg-red-600"],
  anulado: ["Anuló", "bg-red-700"],
  reabierto: ["Reabrió como borrador", "bg-slate-500"],
  retirado: ["Retiró para editar", "bg-slate-500"],
};

const CAMPOS: Record<string, string> = {
  atencion_tratamiento: "tratamiento", atencion_nombre: "atención", atencion_telefono: "teléfono", atencion_email: "correo del cliente",
  referencia: "referencia", fecha_ejecucion: "fecha de ejecución", horometro: "horómetro", introduccion: "introducción",
  trabajos_realizados: "trabajos", desarrollo: "desarrollo", observaciones: "observaciones", notas: "notas",
  recomendaciones: "recomendaciones", resultado: "resultado", firma_cliente_nombre: "nombre de quien recibe", mediciones: "mediciones",
};

function detalle(f: Fila) {
  if (!f.detalle) return null;
  if (f.accion === "corregido") return f.detalle.split(", ").map((c) => CAMPOS[c] ?? c.replaceAll("_", " ")).join(", ");
  if (f.accion === "devuelto") return `“${f.detalle}”`;
  return f.detalle;
}

/** Registro de quién hizo cada acción sobre el informe (lo escribe la base de datos). */
export default async function HistorialInforme({ supabase, informeId }: { supabase: SupabaseClient; informeId: string }) {
  const { data, error } = await supabase
    .from("informe_historial").select("*").eq("informe_id", informeId).order("created_at").order("id");
  return (
    <section className="card mt-8">
      <h2 className="h-display text-2xl">Historial</h2>
      {error ? (
        <p className="mt-2 text-mut">El historial no está disponible. Falta ejecutar la migración 004 en Supabase.</p>
      ) : !data?.length ? (
        <p className="mt-2 text-mut">Sin movimientos registrados.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {(data as Fila[]).map((f) => {
            const [label, color] = ACCIONES[f.accion] ?? [f.accion, "bg-slate-400"];
            const d = detalle(f);
            return (
              <li key={f.id} className="flex gap-3">
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${color}`} />
                <div>
                  <p><b>{label}</b> · {f.usuario_nombre || "—"} <span className="text-sm text-mut">· {fechaHora(f.created_at)}</span></p>
                  {d && <p className="text-sm text-mut">{d}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
