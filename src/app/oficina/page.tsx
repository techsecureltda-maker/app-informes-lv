import Link from "next/link";
import { requireRol } from "@/lib/auth";
import { descEquipo, mapaPorId } from "@/lib/datos";
import { fechaCorta, numeroOrden } from "@/lib/formato";
import { TIPOS_INFORME } from "@/lib/constantes";
import { BadgeInforme, BadgeOrden } from "@/components/Badge";
import type { Cliente, Equipo, EstadoInforme, Orden, Usuario } from "@/lib/types";

const FILTROS = [
  ["activas", "Pendientes"],
  ["completada", "Completadas"],
  ["cancelada", "Canceladas"],
  ["todas", "Todas"],
] as const;

export default async function OrdenesPage({ searchParams }: { searchParams: Promise<{ f?: string; ok?: string }> }) {
  const { supabase } = await requireRol(["oficina", "admin"]);
  const { f = "activas", ok } = await searchParams;

  let q = supabase.from("ordenes_visita").select("*").order("fecha_programada", { ascending: f === "activas" }).limit(300);
  if (f === "activas") q = q.in("estado", ["programada", "en_curso"]);
  else if (f !== "todas") q = q.eq("estado", f);
  const { data } = await q;
  const ordenes = (data ?? []) as Orden[];

  const [clientes, equipos, tecnicos, informesRes] = await Promise.all([
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", ordenes.map((o) => o.cliente_id)),
    mapaPorId<Equipo>(supabase, "equipos", "id, marca, modelo, potencia_kva", ordenes.map((o) => o.equipo_id)),
    mapaPorId<Usuario>(supabase, "usuarios", "id, nombre, email", ordenes.map((o) => o.tecnico_id)),
    ordenes.length
      ? supabase.from("informes_tecnicos").select("id, orden_id, estado").in("orden_id", ordenes.map((o) => o.id)).neq("estado", "anulado")
      : Promise.resolve({ data: [] }),
  ]);
  const informePorOrden = Object.fromEntries(
    ((informesRes.data ?? []) as { id: string; orden_id: string; estado: EstadoInforme }[]).map((i) => [i.orden_id, i]),
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-4xl">Órdenes de visita</h1>
          <p className="text-mut">Crea la visita, asigna el técnico y registra el correo del cliente.</p>
        </div>
        <Link href="/oficina/ordenes/nueva" className="btn">+ Nueva orden</Link>
      </div>
      {ok && <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 font-semibold text-ok">Orden guardada. El técnico ya la ve en su celular.</p>}

      <div className="mt-5 flex flex-wrap gap-2">
        {FILTROS.map(([v, l]) => (
          <Link key={v} href={`/oficina?f=${v}`} className={`rounded-full px-4 py-2 text-sm font-bold ${f === v ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line"}`}>{l}</Link>
        ))}
      </div>

      <div className="card mt-4 overflow-x-auto p-0">
        <table className="tabla">
          <thead><tr><th>N°</th><th>Fecha</th><th>Cliente</th><th>Equipo / servicio</th><th>Técnico</th><th>Orden</th><th>Informe</th></tr></thead>
          <tbody>
            {ordenes.map((o) => {
              const inf = informePorOrden[o.id];
              const t = o.tecnico_id ? tecnicos[o.tecnico_id] : null;
              return (
                <tr key={o.id} className="hover:bg-navy-50/50">
                  <td><Link className="font-bold text-navy underline-offset-2 hover:underline" href={`/oficina/ordenes/${o.id}`}>{numeroOrden(o.numero)}</Link></td>
                  <td className="whitespace-nowrap">{fechaCorta(o.fecha_programada)} {o.hora_programada?.slice(0, 5)}</td>
                  <td className="font-semibold">{clientes[o.cliente_id]?.razon_social}</td>
                  <td>{descEquipo(o.equipo_id ? equipos[o.equipo_id] : null) || "—"}<div className="text-xs text-mut">{TIPOS_INFORME[o.tipo_servicio]}</div></td>
                  <td>{t?.nombre || t?.email || <span className="text-rojo">Sin asignar</span>}</td>
                  <td><BadgeOrden estado={o.estado} /></td>
                  <td>{inf ? <BadgeInforme estado={inf.estado} /> : <span className="text-xs text-mut">Sin informe</span>}</td>
                </tr>
              );
            })}
            {!ordenes.length && <tr><td colSpan={7} className="py-10 text-center text-mut">No hay órdenes en esta vista.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
