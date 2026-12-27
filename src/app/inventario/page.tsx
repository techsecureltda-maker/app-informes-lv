import Link from "next/link";
import { requireArea } from "@/lib/auth";
import { mapaPorId } from "@/lib/datos";
import { fechaHora, numeroOrden } from "@/lib/formato";
import { CATEGORIAS_ACTIVO, ESTADOS_ACTIVO, MODOS_SALIDA, resumenFicha, type Activo, type EstadoActivo, type Juego } from "@/lib/inventario";
import { BadgeActivo } from "@/components/BadgeActivo";
import type { Cliente, Orden, Usuario } from "@/lib/types";

type SP = { estado?: string; categoria?: string; q?: string; cliente?: string };

export default async function Inventario({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase } = await requireArea("inventario");
  const sp = await searchParams;

  let query = supabase.from("activos").select("*").order("codigo").limit(1000);
  if (sp.estado) query = query.eq("estado", sp.estado);
  else query = query.neq("estado", "baja");
  if (sp.categoria) query = query.eq("categoria", sp.categoria);
  if (sp.cliente) query = query.eq("cliente_id", sp.cliente);
  if (sp.q) {
    const q = sp.q.replace(/[%,()]/g, " ").trim();
    query = query.or(`codigo.ilike.%${q}%,nombre.ilike.%${q}%`);
  }
  const [{ data }, conteo] = await Promise.all([query, supabase.from("activos").select("estado")]);
  const activos = (data ?? []) as Activo[];
  const cuenta: Partial<Record<EstadoActivo, number>> = {};
  for (const r of (conteo.data ?? []) as { estado: EstadoActivo }[]) cuenta[r.estado] = (cuenta[r.estado] ?? 0) + 1;

  const [clientes, ordenes, usuarios, juegos] = await Promise.all([
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", activos.map((a) => a.cliente_id)),
    mapaPorId<Orden>(supabase, "ordenes_visita", "id, numero", activos.map((a) => a.orden_id)),
    mapaPorId<Usuario>(supabase, "usuarios", "id, nombre", activos.map((a) => a.responsable_id)),
    mapaPorId<Juego>(supabase, "juegos_activos", "id, codigo, nombre", activos.map((a) => a.juego_id)),
  ]);

  const filtro = (k: keyof SP, v?: string) => {
    const p = new URLSearchParams(Object.entries({ ...sp, [k]: v }).filter(([, x]) => x) as [string, string][]);
    const qs = p.toString();
    return `/inventario${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <h1 className="h-display mb-4 text-4xl">Equipos y cables</h1>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href={filtro("estado")} className={`card px-4 py-2 ${!sp.estado ? "ring-2 ring-navy" : ""}`}>Todos activos</Link>
        {(Object.keys(ESTADOS_ACTIVO) as EstadoActivo[]).map((e) => (
          <Link key={e} href={filtro("estado", e)} className={`card flex items-center gap-2 px-4 py-2 ${sp.estado === e ? "ring-2 ring-navy" : ""}`}>
            <span className={`h-3 w-3 rounded-full ${ESTADOS_ACTIVO[e].punto}`} />
            {ESTADOS_ACTIVO[e].label} <b>{cuenta[e] ?? 0}</b>
          </Link>
        ))}
      </div>

      <form className="card mb-4 flex flex-wrap items-end gap-3" action="/inventario">
        {sp.estado && <input type="hidden" name="estado" value={sp.estado} />}
        <div className="min-w-48 flex-1"><label className="lbl mt-0">Buscar código o nombre</label><input className="inp" name="q" defaultValue={sp.q} placeholder="CAB-250, banco…" /></div>
        <div><label className="lbl mt-0">Categoría</label>
          <select className="inp" name="categoria" defaultValue={sp.categoria ?? ""}>
            <option value="">Todas</option>
            {Object.entries(CATEGORIAS_ACTIVO).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
          </select>
        </div>
        <button className="btn">Filtrar</button>
      </form>

      <form action="/inventario/etiquetas" className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <b>{activos.length} equipos</b>
          <span className="text-sm text-mut">Marca los que quieras imprimir:</span>
          <button className="btn min-h-10 text-sm">Imprimir etiquetas QR</button>
        </div>
        <table className="tabla">
          <thead>
            <tr><th></th><th>Código</th><th>Equipo</th><th>Estado</th><th>Dónde está</th><th>Desde</th></tr>
          </thead>
          <tbody>
            {activos.map((a) => (
              <tr key={a.id}>
                <td><input type="checkbox" name="id" value={a.id} className="h-5 w-5" aria-label={`Imprimir ${a.codigo}`} /></td>
                <td className="whitespace-nowrap font-mono font-bold"><Link className="text-navy underline" href={`/a/${a.codigo}`}>{a.codigo}</Link></td>
                <td>
                  <b>{a.nombre}</b>
                  <div className="text-sm text-mut">{CATEGORIAS_ACTIVO[a.categoria]?.label}{resumenFicha(a.ficha) ? ` · ${resumenFicha(a.ficha)}` : ""}</div>
                  {a.juego_id && juegos[a.juego_id] && <div className="text-sm text-mut">Juego {juegos[a.juego_id].codigo}</div>}
                </td>
                <td><BadgeActivo estado={a.estado} /></td>
                <td className="text-sm">
                  {a.cliente_id ? (
                    <>
                      <Link className="font-semibold text-navy underline" href={filtro("cliente", a.cliente_id)}>{clientes[a.cliente_id]?.razon_social}</Link>
                      {a.orden_id && ordenes[a.orden_id] && <> · <Link className="underline" href={`/oficina/ordenes/${a.orden_id}`}>{numeroOrden(ordenes[a.orden_id].numero)}</Link></>}
                      {a.modo_salida && <div className="text-mut">{MODOS_SALIDA[a.modo_salida]}</div>}
                      {a.responsable_id && <div className="text-mut">Retiró: {usuarios[a.responsable_id]?.nombre}</div>}
                    </>
                  ) : a.estado === "disponible" ? <span className="text-mut">Bodega</span> : ""}
                </td>
                <td className="whitespace-nowrap text-sm text-mut">{fechaHora(a.estado_desde)}</td>
              </tr>
            ))}
            {!activos.length && <tr><td colSpan={6} className="py-6 text-center text-mut">No hay equipos con ese filtro. <Link className="text-navy underline" href="/inventario/nuevo">Crear el primero</Link></td></tr>}
          </tbody>
        </table>
      </form>
    </>
  );
}
