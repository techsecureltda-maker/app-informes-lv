"use client";
import { useActionState, useRef, useState } from "react";
import { guardarRevision } from "../../actions";
import { RESULTADOS } from "@/lib/constantes";
import type { Informe } from "@/lib/types";

export default function RevisionForm({
  informe, introSugerida, editable, aprobable,
}: { informe: Informe; introSugerida: string; editable: boolean; aprobable: boolean }) {
  const [estado, action, pending] = useActionState(guardarRevision, null);
  const [version, setVersion] = useState(0);
  const [devolver, setDevolver] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const trabajos = (informe.trabajos_realizados ?? []).filter((t) => t.realizado).map((t) => t.item).join("\n");
  const recs = (informe.recomendaciones ?? []).join("\n");
  const v = `${version}-${estado?.t ?? 0}`;
  const pdfUrl = `/api/informes/${informe.id}/pdf?preview=1&v=${v}`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form ref={formRef} action={action} className="card space-y-1">
        <input type="hidden" name="id" value={informe.id} />
        <fieldset disabled={!editable || pending} className="space-y-1">
          <h2 className="h-display text-2xl">Corregir textos</h2>
          <div className="grid gap-x-3 sm:grid-cols-[100px_1fr_1fr]">
            <div><label className="lbl">AT.</label>
              <select className="inp" name="atencion_tratamiento" defaultValue={informe.atencion_tratamiento ?? "Sr."}><option>Sr.</option><option>Sra.</option><option>Srta.</option></select></div>
            <div><label className="lbl">Nombre</label><input className="inp" name="atencion_nombre" defaultValue={informe.atencion_nombre ?? ""} /></div>
            <div><label className="lbl">Teléfono</label><input className="inp" name="atencion_telefono" defaultValue={informe.atencion_telefono ?? ""} /></div>
          </div>
          <label className="lbl">Correo del cliente (para el envío)</label>
          <input className="inp" name="atencion_email" defaultValue={informe.atencion_email ?? ""} placeholder="cliente@empresa.cl, otro@empresa.cl" />
          <label className="lbl">REF</label><input className="inp" name="referencia" defaultValue={informe.referencia} />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <div><label className="lbl">Fecha de ejecución</label><input className="inp" type="date" name="fecha_ejecucion" defaultValue={informe.fecha_ejecucion ?? ""} /></div>
            <div><label className="lbl">Horómetro (h)</label><input className="inp" name="horometro" inputMode="decimal" defaultValue={informe.horometro ?? ""} /></div>
          </div>
          <label className="lbl">Introducción</label>
          <textarea className="inp" name="introduccion" defaultValue={informe.introduccion ?? introSugerida} />
          <label className="lbl">Trabajos realizados (uno por línea)</label>
          <textarea className="inp min-h-40" name="trabajos" defaultValue={trabajos} />
          <label className="lbl">Desarrollo</label>
          <textarea className="inp" name="desarrollo" defaultValue={informe.desarrollo ?? ""} />
          <label className="lbl">Observaciones</label>
          <textarea className="inp" name="observaciones" defaultValue={informe.observaciones ?? ""} />
          <label className="lbl">Nota</label>
          <textarea className="inp min-h-16" name="notas" defaultValue={informe.notas ?? ""} />
          <label className="lbl">Recomendaciones (una por línea)</label>
          <textarea className="inp" name="recomendaciones" defaultValue={recs} />
          <div className="grid gap-x-3 sm:grid-cols-2">
            <div><label className="lbl">Resultado</label>
              <select className="inp" name="resultado" defaultValue={informe.resultado ?? ""}>
                <option value="">—</option>
                {Object.entries(RESULTADOS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></div>
            <div><label className="lbl">Nombre de quien recibe</label><input className="inp" name="firma_cliente_nombre" defaultValue={informe.firma_cliente_nombre ?? ""} /></div>
          </div>
          <p className="pt-2 text-sm text-mut">Las mediciones, fotos y firmas se muestran tal como las registró el técnico. Si algo de eso está mal, devuélvelo al técnico.</p>

          {devolver && (
            <div className="mt-3 rounded-xl bg-orange-50 p-3">
              <label className="lbl mt-0 text-orange-900">¿Qué debe corregir el técnico?</label>
              <textarea className="inp" name="comentario_revision" defaultValue={informe.comentario_revision ?? ""} autoFocus />
              <button name="intent" value="devolver" className="btn mt-3 bg-orange-600 hover:bg-orange-700">Devolver al técnico</button>
            </div>
          )}
        </fieldset>

        {editable && (
          <div className="sticky bottom-0 -mx-4 mt-4 flex flex-wrap items-center gap-2 border-t border-line bg-white px-4 py-3">
            <button name="intent" value="guardar" className="btn-ghost" disabled={pending}>Guardar y actualizar vista previa</button>
            {aprobable && !devolver && (
              <button type="button" className="btn-ghost text-orange-700" onClick={() => setDevolver(true)} disabled={pending}>Devolver…</button>
            )}
            {aprobable && (
              <button
                name="intent" value="aprobar" className="btn ml-auto bg-ok hover:bg-emerald-800" disabled={pending}
                onClick={(e) => {
                  const correo = (formRef.current?.elements.namedItem("atencion_email") as HTMLInputElement | null)?.value;
                  if (!window.confirm(`Se generará el PDF oficial con número correlativo y se enviará a ${correo || "(sin correo)"} con copia a la oficina. ¿Continuar?`)) e.preventDefault();
                }}
              >
                {pending ? "Procesando…" : "Aprobar y Enviar al Cliente"}
              </button>
            )}
          </div>
        )}
        {estado?.error && <p className="font-semibold text-rojo" role="alert">{estado.error}</p>}
        {estado?.ok && <p className="font-semibold text-ok">{estado.ok}</p>}
      </form>

      <section className="card flex min-h-[80vh] flex-col p-2">
        <div className="flex items-center justify-between px-2 pb-2">
          <h2 className="h-display text-2xl">Vista previa del PDF</h2>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost min-h-10 px-3 text-sm" onClick={() => setVersion((v) => v + 1)}>Recargar</button>
            <a className="btn-ghost min-h-10 px-3 text-sm" href={pdfUrl} target="_blank">Abrir en pestaña</a>
          </div>
        </div>
        <iframe key={v} src={pdfUrl} title="Vista previa del informe" className="w-full flex-1 rounded-xl border border-line bg-white" />
        <p className="px-2 pt-2 text-xs text-mut">Hoja oficio (21,6 × 33 cm). La marca &quot;VISTA PREVIA&quot; y el &quot;(por asignar)&quot; desaparecen al aprobar.</p>
      </section>
    </div>
  );
}
