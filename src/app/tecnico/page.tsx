import Link from "next/link";
import { requireArea } from "@/lib/auth";
import { descEquipo, mapaPorId } from "@/lib/datos";
import { fechaCorta, hoyChile, numeroOrden } from "@/lib/formato";
import { TIPOS_INFORME } from "@/lib/constantes";
import { BadgeInforme, BadgeOrden } from "@/components/Badge";
import { iniciarInforme } from "./actions";
import type { Cliente, Equipo, EstadoInforme, Informe, Orden } from "@/lib/types";

export default async function MisVisitas({ searchParams }: { searchParams: Promise<{ enviado?: string }> }) {
  const { supabase, user } = await requireArea("redactar");
  const { enviado } = await searchParams;

  const [ordRes, devRes, envRes] = await Promise.all([
    supabase.from("ordenes_visita").select("*").eq("tecnico_id", user.id).in("estado", ["programada", "en_curso"]).order("fecha_programada").order("hora_programada"),
    supabase.from("informes_tecnicos").select("id, referencia, cliente_id, estado, comentario_revision, orden_id").eq("tecnico_id", user.id).eq("estado", "observado"),
    supabase.from("informes_tecnicos").select("id, referencia, cliente_id, estado, numero, anio, updated_at").eq("tecnico_id", user.id).in("estado", ["en_revision", "aprobado", "emitido"]).order("updated_at", { ascending: false }).limit(8),
  ]);
  const ordenes = (ordRes.data ?? []) as Orden[];
  const devueltos = (devRes.data ?? []) as Informe[];
  const enviados = (envRes.data ?? []) as Informe[];
  const [clientes, equipos, infRes] = await Promise.all([
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", [...ordenes, ...devueltos, ...enviados].map((o) => o.cliente_id)),
    mapaPorId<Equipo>(supabase, "equipos", "id, marca, modelo, potencia_kva", ordenes.map((o) => o.equipo_id)),
    ordenes.length
      ? supabase.from("informes_tecnicos").select("id, orden_id, estado").in("orden_id", ordenes.map((o) => o.id)).neq("estado", "anulado")
      : Promise.resolve({ data: [] }),
  ]);
  const infPorOrden = Object.fromEntries(((infRes.data ?? []) as { id: string; orden_id: string; estado: EstadoInforme }[]).map((i) => [i.orden_id, i]));
  const hoy = hoyChile();

  return (
    <main className="mx-auto max-w-xl px-3 py-5">
      {enviado && (
        <p className="mb-4 rounded-2xl bg-emerald-50 px-4 py-3 text-lg font-semibold text-ok">
          Informe enviado. Quedó <b>Pendiente de Aprobación</b>.
        </p>
      )}
      {devueltos.length > 0 && (
        <section className="mb-6">
          <h2 className="h-display mb-2 text-2xl text-orange-700">Devueltos para corregir</h2>
          {devueltos.map((i) => (
            <Link key={i.id} href={`/tecnico/informe/${i.id}`} className="card mb-3 block border-orange-300">
              <div className="flex items-center justify-between gap-2"><b className="text-lg">{clientes[i.cliente_id]?.razon_social}</b><BadgeInforme estado={i.estado} /></div>
              <div className="text-mut">{i.referencia}</div>
              {i.comentario_revision && <p className="mt-2 rounded-xl bg-orange-50 p-3 text-orange-900"><b>Comentario:</b> {i.comentario_revision}</p>}
            </Link>
          ))}
        </section>
      )}

      <h1 className="h-display mb-3 text-3xl">Mis visitas pendientes</h1>
      {ordenes.map((o) => {
        const inf = infPorOrden[o.id];
        const atrasada = o.fecha_programada < hoy;
        return (
          <article key={o.id} className="card mb-3">
            <div className="flex items-center justify-between gap-2 text-sm text-mut">
              <span>{numeroOrden(o.numero)} · <b className={atrasada ? "text-rojo" : o.fecha_programada === hoy ? "text-navy" : ""}>{o.fecha_programada === hoy ? "Hoy" : fechaCorta(o.fecha_programada)}</b> {o.hora_programada?.slice(0, 5)}</span>
              {inf ? <BadgeInforme estado={inf.estado} /> : <BadgeOrden estado={o.estado} />}
            </div>
            <h2 className="h-display mt-1 text-2xl">{clientes[o.cliente_id]?.razon_social}</h2>
            <p className="font-semibold">{TIPOS_INFORME[o.tipo_servicio]}{o.equipo_id ? ` · ${descEquipo(equipos[o.equipo_id])}` : ""}</p>
            {o.direccion_visita && (
              <a className="mt-1 block text-navy underline" target="_blank" rel="noreferrer"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.direccion_visita)}`}>{o.direccion_visita}</a>
            )}
            {o.descripcion && <p className="mt-2">{o.descripcion}</p>}
            {o.notas_oficina && <p className="mt-2 rounded-xl bg-navy-50 p-3 text-sm"><b>Oficina:</b> {o.notas_oficina}</p>}
            <form action={iniciarInforme} className="mt-3">
              <input type="hidden" name="orden_id" value={o.id} />
              <button className="btn w-full text-lg">{inf ? "Continuar informe" : "Iniciar informe"}</button>
            </form>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Link className="btn-ghost text-sm" href={`/escanear?orden=${o.id}&modo=salida`}>QR: salida equipos</Link>
              <Link className="btn-ghost text-sm" href={`/escanear?orden=${o.id}&modo=retorno`}>QR: retorno</Link>
            </div>
          </article>
        );
      })}
      {!ordenes.length && <p className="card text-center text-mut">No tienes visitas pendientes.</p>}

      {enviados.length > 0 && (
        <section className="mt-8">
          <h2 className="h-display mb-2 text-xl text-mut">Enviados recientemente</h2>
          <ul className="card divide-y divide-line p-0">
            {enviados.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-3">
                <Link href={`/tecnico/informe/${i.id}`}><b>{clientes[i.cliente_id]?.razon_social}</b><br /><span className="text-sm text-mut">{i.referencia}</span></Link>
                <span className="flex flex-col items-end gap-1">
                  <BadgeInforme estado={i.estado} />
                  {i.estado === "en_revision" && <Link className="text-sm font-bold text-navy underline" href={`/tecnico/informe/${i.id}`}>Revisar o retirar</Link>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
