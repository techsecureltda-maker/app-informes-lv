import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import ActionForm from "@/components/ActionForm";
import { BadgeActivo } from "@/components/BadgeActivo";
import { fechaCorta, fmtNum, hoyChile } from "@/lib/formato";
import { MODOS_SALIDA, resumenFicha, type Activo } from "@/lib/inventario";
import { registrarGuia } from "@/app/inventario/actions";

/** Equipos, cables y productos ligados a una orden + guías de despacho. */
export default async function InventarioOrden({ supabase, ordenId, abierta }: { supabase: SupabaseClient; ordenId: string; abierta: boolean }) {
  const [act, movA, movS, guias] = await Promise.all([
    supabase.from("activos").select("id, codigo, nombre, ficha, estado, modo_salida").eq("orden_id", ordenId).order("codigo"),
    supabase.from("movimientos_activos").select("activo_id, tipo").eq("orden_id", ordenId),
    supabase.from("movimientos_stock").select("producto_id, tipo, cantidad").eq("orden_id", ordenId),
    supabase.from("guias_despacho").select("id, folio, fecha, motivo").eq("orden_id", ordenId).order("fecha"),
  ]);
  const fuera = (act.data ?? []) as Pick<Activo, "id" | "codigo" | "nombre" | "ficha" | "estado" | "modo_salida">[];
  const devueltosIds = [...new Set(((movA.data ?? []) as { activo_id: string; tipo: string }[]).filter((m) => m.tipo === "retorno").map((m) => m.activo_id))].filter((id) => !fuera.some((f) => f.id === id));

  const neto = new Map<string, number>();
  for (const m of (movS.data ?? []) as { producto_id: string; tipo: string; cantidad: number }[]) {
    neto.set(m.producto_id, (neto.get(m.producto_id) ?? 0) + (m.tipo === "salida" ? Number(m.cantidad) : -Number(m.cantidad)));
  }
  const [{ data: prods }, { data: devueltos }] = await Promise.all([
    neto.size ? supabase.from("productos").select("id, codigo, nombre, unidad").in("id", [...neto.keys()]) : Promise.resolve({ data: [] }),
    devueltosIds.length ? supabase.from("activos").select("id, codigo, nombre").in("id", devueltosIds) : Promise.resolve({ data: [] }),
  ]);
  const productos = ((prods ?? []) as { id: string; codigo: string; nombre: string; unidad: string }[]).filter((p) => (neto.get(p.id) ?? 0) > 0);
  const listaGuia = [
    ...fuera.filter((f) => f.estado === "en_faena").map((f) => `1 un · ${f.nombre}${resumenFicha(f.ficha) ? ` (${resumenFicha(f.ficha)})` : ""} · Cód. ${f.codigo}`),
    ...productos.map((p) => `${fmtNum(neto.get(p.id), 2)} ${p.unidad} · ${p.nombre} · Cód. ${p.codigo}`),
  ].join("\n");

  return (
    <section className="card mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="h-display text-2xl">Equipos, cables y productos</h2>
        {abierta && (
          <span className="flex gap-2">
            <Link className="btn min-h-10 text-sm" href={`/escanear?orden=${ordenId}&modo=salida`}>Escanear salida</Link>
            <Link className="btn-ghost min-h-10 text-sm" href={`/escanear?orden=${ordenId}&modo=retorno`}>Escanear retorno</Link>
          </span>
        )}
      </div>
      <div className="mt-3 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-bold">Afuera con esta orden ({fuera.length})</h3>
          <ul className="mt-1 divide-y divide-line">
            {fuera.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><Link className="font-mono font-bold text-navy underline" href={`/a/${a.codigo}`}>{a.codigo}</Link> · {a.nombre}{a.modo_salida ? <span className="text-sm text-mut"> · {MODOS_SALIDA[a.modo_salida]}</span> : null}</span>
                <BadgeActivo estado={a.estado} />
              </li>
            ))}
            {!fuera.length && <li className="py-2 text-mut">Nada afuera.</li>}
          </ul>
          {((devueltos ?? []) as { id: string; codigo: string; nombre: string }[]).length > 0 && (
            <p className="mt-2 text-sm text-mut">Ya devueltos: {((devueltos ?? []) as { codigo: string }[]).map((d) => d.codigo).join(", ")}</p>
          )}
          <h3 className="mt-4 font-bold">Productos usados</h3>
          <ul className="mt-1 divide-y divide-line">
            {productos.map((p) => (
              <li key={p.id} className="py-2"><Link className="font-mono font-bold text-navy underline" href={`/a/${p.codigo}`}>{p.codigo}</Link> · {p.nombre} · <b>{fmtNum(neto.get(p.id), 2)} {p.unidad}</b></li>
            ))}
            {!productos.length && <li className="py-2 text-mut">Ninguno.</li>}
          </ul>
        </div>
        <div>
          <h3 className="font-bold">Guía de despacho</h3>
          <p className="text-sm text-mut">Emítela en el portal del SII copiando este detalle y luego registra el folio aquí.</p>
          {listaGuia ? (
            <textarea readOnly className="inp mt-2 min-h-32 font-mono text-sm" value={listaGuia} aria-label="Detalle para la guía" />
          ) : (
            <p className="mt-2 text-sm text-mut">Aún no hay nada escaneado para esta orden.</p>
          )}
          <ul className="mt-2">
            {((guias.data ?? []) as { id: string; folio: number; fecha: string; motivo: string }[]).map((g) => (
              <li key={g.id} className="font-semibold">Guía N° {g.folio} · {fechaCorta(g.fecha)} · {g.motivo}</li>
            ))}
          </ul>
          <ActionForm action={registrarGuia} submit="Registrar guía" resetOnOk>
            <input type="hidden" name="orden_id" value={ordenId} />
            <div className="grid grid-cols-3 gap-2">
              <div><label className="lbl">Folio</label><input className="inp" name="folio" inputMode="numeric" required /></div>
              <div><label className="lbl">Fecha</label><input className="inp" name="fecha" type="date" defaultValue={hoyChile()} /></div>
              <div>
                <label className="lbl">Motivo</label>
                <select className="inp" name="motivo" defaultValue="arriendo">
                  <option value="arriendo">Arriendo</option>
                  <option value="traslado">Traslado</option>
                  <option value="venta">Venta</option>
                  <option value="otro">Otro</option>
                </select>
              </div>
            </div>
          </ActionForm>
        </div>
      </div>
    </section>
  );
}
