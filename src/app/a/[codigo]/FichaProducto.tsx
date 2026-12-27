import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { getSesion } from "@/lib/auth";
import { mapaPorId } from "@/lib/datos";
import { fechaHora, fmtNum, numeroOrden } from "@/lib/formato";
import { qrSvg } from "@/lib/qr";
import { CATEGORIAS_PRODUCTO, TIPOS_MOV_STOCK, type MovStock, type Producto } from "@/lib/inventario";
import { editarProducto, moverStock } from "@/app/inventario/actions";
import type { Orden } from "@/lib/types";

export default async function FichaProducto({ producto: p, gestiona }: { producto: Producto; gestiona: boolean }) {
  const { supabase } = await getSesion();
  const [movs, svg] = await Promise.all([
    supabase.from("movimientos_stock").select("*").eq("producto_id", p.id).order("fecha", { ascending: false }).limit(100),
    qrSvg(p.codigo),
  ]);
  const historial = (movs.data ?? []) as MovStock[];
  const ordenes = await mapaPorId<Orden>(supabase, "ordenes_visita", "id, numero", historial.map((m) => m.orden_id));
  const bajo = Number(p.stock_actual) <= Number(p.stock_minimo) && Number(p.stock_minimo) > 0;

  return (
    <>
      <div className="card flex flex-wrap items-start gap-5">
        <div className="h-28 w-28 shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-lg font-bold">{p.codigo}</p>
          <h1 className="h-display text-3xl">{p.nombre}</h1>
          <p className="text-mut">{CATEGORIAS_PRODUCTO[p.categoria]}{p.marca ? ` · ${p.marca}` : ""}{p.numero_parte ? ` · N/P ${p.numero_parte}` : ""}{p.ubicacion ? ` · ${p.ubicacion}` : ""}</p>
          <p className={`mt-2 text-2xl font-bold ${bajo ? "text-rojo" : ""}`}>
            Stock: {fmtNum(Number(p.stock_actual), 2)} {p.unidad}
            <span className="ml-2 text-base font-normal text-mut">(mínimo {fmtNum(Number(p.stock_minimo), 2)})</span>
          </p>
          {bajo && <p className="font-semibold text-rojo">Bajo el stock mínimo: reponer.</p>}
        </div>
        <div className="flex flex-col gap-2">
          <Link className="btn" href="/escanear">Escanear en una orden</Link>
          {gestiona && <Link className="btn-ghost" href={`/inventario/etiquetas?producto=${p.id}`}>Imprimir etiqueta</Link>}
        </div>
      </div>

      {gestiona && (
        <section className="card mt-4">
          <h2 className="h-display text-2xl">Entrada o ajuste de stock</h2>
          <ActionForm action={moverStock} submit="Registrar" resetOnOk>
            <input type="hidden" name="producto_id" value={p.id} />
            <div className="grid gap-x-3 sm:grid-cols-4">
              <div>
                <label className="lbl">Tipo</label>
                <select className="inp" name="tipo" defaultValue="entrada">
                  <option value="entrada">Entrada (compra)</option>
                  <option value="ajuste">Ajuste (conteo)</option>
                </select>
              </div>
              <div>
                <label className="lbl">Ajuste suma o resta</label>
                <select className="inp" name="signo" defaultValue="+"><option value="+">Suma</option><option value="-">Resta</option></select>
              </div>
              <div><label className="lbl">Cantidad ({p.unidad})</label><input className="inp" name="cantidad" inputMode="decimal" required /></div>
              <div><label className="lbl">Documento</label><input className="inp" name="documento" placeholder="Factura N°…" /></div>
              <div className="sm:col-span-4"><label className="lbl">Observaciones (obligatorio en ajuste)</label><input className="inp" name="observaciones" /></div>
            </div>
          </ActionForm>
        </section>
      )}

      <section className="card mt-4">
        <h2 className="h-display text-2xl">Movimientos</h2>
        <table className="tabla mt-2">
          <thead><tr><th>Fecha</th><th>Movimiento</th><th>Cant.</th><th>Saldo</th><th>Quién / orden</th></tr></thead>
          <tbody>
            {historial.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap text-sm">{fechaHora(m.fecha)}</td>
                <td>{TIPOS_MOV_STOCK[m.tipo]}{m.observaciones ? <div className="text-sm text-mut">{m.observaciones}</div> : null}</td>
                <td className="font-bold">{m.tipo === "salida" ? "−" : m.cantidad > 0 ? "+" : ""}{fmtNum(Math.abs(Number(m.cantidad)), 2)}</td>
                <td>{m.stock_resultante !== null ? fmtNum(Number(m.stock_resultante), 2) : ""}</td>
                <td className="text-sm">{m.usuario_nombre}{m.orden_id && ordenes[m.orden_id] ? ` · ${numeroOrden(ordenes[m.orden_id].numero)}` : ""}{m.documento ? ` · ${m.documento}` : ""}</td>
              </tr>
            ))}
            {!historial.length && <tr><td colSpan={5} className="text-mut">Sin movimientos.</td></tr>}
          </tbody>
        </table>
      </section>

      {gestiona && (
        <details className="card mt-4">
          <summary className="cursor-pointer font-bold text-navy">Editar producto</summary>
          <ActionForm action={editarProducto} submit="Guardar">
            <input type="hidden" name="id" value={p.id} />
            <CamposProducto p={p} />
            <label className="mt-3 flex items-center gap-2"><input type="checkbox" name="activo" defaultChecked={p.activo} className="h-5 w-5" /> Producto activo</label>
          </ActionForm>
        </details>
      )}
    </>
  );
}

export function CamposProducto({ p }: { p?: Partial<Producto> }) {
  return (
    <div className="grid gap-x-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><label className="lbl">Nombre</label><input className="inp" name="nombre" defaultValue={p?.nombre ?? ""} required placeholder="Filtro de aceite Fleetguard LF3000" /></div>
      <div>
        <label className="lbl">Categoría</label>
        <select className="inp" name="categoria" defaultValue={p?.categoria ?? "filtro"}>
          {Object.entries(CATEGORIAS_PRODUCTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div><label className="lbl">Marca</label><input className="inp" name="marca" defaultValue={p?.marca ?? ""} /></div>
      <div><label className="lbl">N° de parte</label><input className="inp" name="numero_parte" defaultValue={p?.numero_parte ?? ""} /></div>
      <div><label className="lbl">Unidad</label><input className="inp" name="unidad" defaultValue={p?.unidad ?? "un"} /></div>
      <div><label className="lbl">Stock mínimo</label><input className="inp" name="stock_minimo" inputMode="decimal" defaultValue={p?.stock_minimo ?? ""} /></div>
      <div><label className="lbl">Ubicación (estante)</label><input className="inp" name="ubicacion" defaultValue={p?.ubicacion ?? ""} /></div>
      <div className="sm:col-span-2"><label className="lbl">Notas</label><textarea className="inp" name="notas" defaultValue={p?.notas ?? ""} /></div>
    </div>
  );
}
