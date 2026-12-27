import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { requireArea } from "@/lib/auth";
import { fmtNum } from "@/lib/formato";
import { CATEGORIAS_PRODUCTO, type Producto } from "@/lib/inventario";
import { CamposProducto } from "@/app/a/[codigo]/FichaProducto";
import { crearProducto } from "../actions";

export default async function Productos({ searchParams }: { searchParams: Promise<{ q?: string; bajo?: string }> }) {
  const { supabase } = await requireArea("inventario");
  const sp = await searchParams;
  let query = supabase.from("productos").select("*").eq("activo", true).order("nombre").limit(1000);
  if (sp.q) {
    const q = sp.q.replace(/[%,()]/g, " ").trim();
    query = query.or(`codigo.ilike.%${q}%,nombre.ilike.%${q}%,numero_parte.ilike.%${q}%`);
  }
  const { data } = await query;
  let productos = (data ?? []) as Producto[];
  const esBajo = (p: Producto) => Number(p.stock_minimo) > 0 && Number(p.stock_actual) <= Number(p.stock_minimo);
  const nBajo = productos.filter(esBajo).length;
  if (sp.bajo) productos = productos.filter(esBajo);

  return (
    <>
      <h1 className="h-display mb-2 text-4xl">Productos y stock</h1>
      <p className="mb-4 max-w-2xl text-mut">
        Filtros, módulos, pantallas, HMI y repuestos se controlan por cantidad. El QR va en la caja o el estante; al escanearlo en una orden se indica
        cuántos salen y el stock se descuenta solo.
      </p>
      <form className="card mb-4 flex flex-wrap items-end gap-3" action="/inventario/productos">
        <div className="min-w-48 flex-1"><label className="lbl mt-0">Buscar</label><input className="inp" name="q" defaultValue={sp.q} placeholder="Código, nombre o N° de parte" /></div>
        <button className="btn">Buscar</button>
        <Link className={`btn-ghost ${sp.bajo ? "ring-2 ring-rojo" : ""}`} href={sp.bajo ? "/inventario/productos" : "/inventario/productos?bajo=1"}>Bajo mínimo: {nBajo}</Link>
      </form>

      <form action="/inventario/etiquetas" className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <b>{productos.length} productos</b>
          <button className="btn min-h-10 text-sm">Imprimir etiquetas QR de los marcados</button>
        </div>
        <table className="tabla">
          <thead><tr><th></th><th>Código</th><th>Producto</th><th>Ubicación</th><th className="text-right">Stock</th></tr></thead>
          <tbody>
            {productos.map((p) => (
              <tr key={p.id}>
                <td><input type="checkbox" name="producto" value={p.id} className="h-5 w-5" aria-label={`Imprimir ${p.codigo}`} /></td>
                <td className="whitespace-nowrap font-mono font-bold"><Link className="text-navy underline" href={`/a/${p.codigo}`}>{p.codigo}</Link></td>
                <td><b>{p.nombre}</b><div className="text-sm text-mut">{CATEGORIAS_PRODUCTO[p.categoria]}{p.marca ? ` · ${p.marca}` : ""}{p.numero_parte ? ` · N/P ${p.numero_parte}` : ""}</div></td>
                <td className="text-sm">{p.ubicacion}</td>
                <td className={`whitespace-nowrap text-right font-bold ${esBajo(p) ? "text-rojo" : ""}`}>{fmtNum(Number(p.stock_actual), 2)} {p.unidad}<div className="text-xs font-normal text-mut">mín. {fmtNum(Number(p.stock_minimo), 2)}</div></td>
              </tr>
            ))}
            {!productos.length && <tr><td colSpan={5} className="py-6 text-center text-mut">Sin productos.</td></tr>}
          </tbody>
        </table>
      </form>

      <details className="card mt-6 max-w-3xl">
        <summary className="cursor-pointer font-bold text-navy">+ Nuevo producto</summary>
        <ActionForm action={crearProducto} submit="Crear producto" resetOnOk>
          <CamposProducto />
          <div className="grid gap-x-3 sm:grid-cols-3">
            <div><label className="lbl">Código (opcional)</label><input className="inp font-mono uppercase" name="codigo" placeholder="FIL-LF3000" /></div>
            <div><label className="lbl">o prefijo automático</label><input className="inp font-mono uppercase" name="prefijo" placeholder="FIL" /></div>
            <div><label className="lbl">Stock inicial</label><input className="inp" name="stock_inicial" inputMode="decimal" /></div>
          </div>
        </ActionForm>
      </details>
    </>
  );
}
