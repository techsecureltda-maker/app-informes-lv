import Link from "next/link";
import { requireArea } from "@/lib/auth";
import { mapaPorId } from "@/lib/datos";
import { fechaCorta, numeroOrden } from "@/lib/formato";
import { puedeEntrar } from "@/lib/permisos";
import type { Activo } from "@/lib/inventario";
import type { Cliente, Orden } from "@/lib/types";
import Escaner from "./Escaner";

export default async function Escanear({ searchParams }: { searchParams: Promise<{ orden?: string; modo?: string }> }) {
  const { supabase, user, perfil } = await requireArea("escanear");
  const sp = await searchParams;
  const staff = puedeEntrar(perfil, "inventario");

  let q = supabase.from("ordenes_visita").select("id, numero, cliente_id, fecha_programada, estado, tecnico_id").in("estado", ["programada", "en_curso"]).order("fecha_programada").limit(100);
  if (!staff) q = q.or(`tecnico_id.eq.${user.id},tecnicos_apoyo.cs.{${user.id}}`);
  const { data: ords } = await q;
  const ordenes = (ords ?? []) as Pick<Orden, "id" | "numero" | "cliente_id" | "fecha_programada" | "estado">[];
  const clientes = await mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", ordenes.map((o) => o.cliente_id));
  const orden = sp.orden ? ordenes.find((o) => o.id === sp.orden) : undefined;
  const modo = sp.modo === "retorno" ? "retorno" : "salida";

  if (!orden) {
    return (
      <>
        <h1 className="h-display mb-1 text-3xl">Escanear equipos</h1>
        <p className="mb-4 text-mut">Elige la orden. Todo lo que escanees queda ligado a ella y a tu nombre.</p>
        {ordenes.map((o) => (
          <div key={o.id} className="card mb-3">
            <div className="text-sm text-mut">{numeroOrden(o.numero)} · {fechaCorta(o.fecha_programada)}</div>
            <b className="text-lg">{clientes[o.cliente_id]?.razon_social}</b>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link className="btn" href={`/escanear?orden=${o.id}&modo=salida`}>Salida a faena</Link>
              <Link className="btn-ghost" href={`/escanear?orden=${o.id}&modo=retorno`}>Retorno a bodega</Link>
            </div>
          </div>
        ))}
        {!ordenes.length && <p className="card text-center text-mut">No tienes órdenes abiertas.</p>}
      </>
    );
  }

  const { data: fuera } = await supabase.from("activos").select("codigo, nombre, estado").eq("orden_id", orden.id).order("codigo");

  return (
    <>
      <Link href="/escanear" className="text-sm font-bold text-navy underline">← Cambiar orden</Link>
      <h1 className="h-display mt-2 text-3xl">{modo === "salida" ? "Salida a faena" : "Retorno a bodega"}</h1>
      <p className="mb-3 text-mut">{numeroOrden(orden.numero)} · <b>{clientes[orden.cliente_id]?.razon_social}</b></p>
      <Escaner
        ordenId={orden.id}
        modo={modo}
        enOrden={((fuera ?? []) as Pick<Activo, "codigo" | "nombre" | "estado">[])}
      />
    </>
  );
}
