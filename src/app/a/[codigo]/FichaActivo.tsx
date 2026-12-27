import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import { BadgeActivo } from "@/components/BadgeActivo";
import { getSesion } from "@/lib/auth";
import { mapaPorId } from "@/lib/datos";
import { fechaHora, numeroOrden } from "@/lib/formato";
import { puedeReenviar } from "@/lib/permisos";
import { qrSvg } from "@/lib/qr";
import {
  CATEGORIAS_ACTIVO, MODOS_SALIDA, TIPOS_MOV_ACTIVO, resumenFicha, type Activo, type Juego, type MovActivo,
} from "@/lib/inventario";
import { editarActivo, moverActivo } from "@/app/inventario/actions";
import type { Cliente, Orden, Usuario } from "@/lib/types";

export default async function FichaActivo({ activo: a, gestiona }: { activo: Activo; gestiona: boolean }) {
  const { supabase, perfil } = await getSesion();
  const [movs, hermanos, juegos, svg] = await Promise.all([
    supabase.from("movimientos_activos").select("*").eq("activo_id", a.id).order("fecha", { ascending: false }).limit(100),
    a.juego_id ? supabase.from("activos").select("id, codigo, estado").eq("juego_id", a.juego_id).order("codigo") : Promise.resolve({ data: [] }),
    gestiona ? supabase.from("juegos_activos").select("id, codigo, nombre").eq("activo", true).order("codigo") : Promise.resolve({ data: [] }),
    qrSvg(a.codigo),
  ]);
  const historial = (movs.data ?? []) as MovActivo[];
  const delJuego = (hermanos.data ?? []) as Pick<Activo, "id" | "codigo" | "estado">[];
  const listaJuegos = (juegos.data ?? []) as Juego[];
  const [clientes, ordenes, usuarios, juego] = await Promise.all([
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", [a.cliente_id, ...historial.map((m) => m.cliente_id)]),
    mapaPorId<Orden>(supabase, "ordenes_visita", "id, numero", [a.orden_id, ...historial.map((m) => m.orden_id)]),
    mapaPorId<Usuario>(supabase, "usuarios", "id, nombre", [a.responsable_id]),
    a.juego_id ? mapaPorId<Juego>(supabase, "juegos_activos", "id, codigo, nombre", [a.juego_id]) : Promise.resolve({} as Record<string, Juego>),
  ]);
  const f = a.ficha ?? {};
  const daBaja = perfil ? puedeReenviar(perfil) : false;

  return (
    <>
      <div className="card flex flex-wrap items-start gap-5">
        <div className="h-28 w-28 shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-lg font-bold">{a.codigo}</p>
          <h1 className="h-display text-3xl">{a.nombre}</h1>
          <p className="text-mut">{CATEGORIAS_ACTIVO[a.categoria]?.label}{resumenFicha(f) ? ` · ${resumenFicha(f)}` : ""}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2"><BadgeActivo estado={a.estado} /><span className="text-sm text-mut">desde {fechaHora(a.estado_desde)}</span></div>
          {a.cliente_id && (
            <p className="mt-2">
              <b>{clientes[a.cliente_id]?.razon_social}</b>
              {a.orden_id && ordenes[a.orden_id] && <> · {gestiona ? <Link className="text-navy underline" href={`/oficina/ordenes/${a.orden_id}`}>{numeroOrden(ordenes[a.orden_id].numero)}</Link> : numeroOrden(ordenes[a.orden_id].numero)}</>}
              {a.modo_salida && <> · {MODOS_SALIDA[a.modo_salida]}</>}
              {a.responsable_id && <><br /><span className="text-sm text-mut">Retiró: {usuarios[a.responsable_id]?.nombre}</span></>}
            </p>
          )}
          {a.juego_id && juego[a.juego_id] && (
            <p className="mt-2 text-sm">
              <b>Juego {juego[a.juego_id].codigo}</b> ({juego[a.juego_id].nombre}):{" "}
              {delJuego.map((h) => <Link key={h.id} href={`/a/${h.codigo}`} className={`mr-2 font-mono ${h.id === a.id ? "font-bold" : "text-navy underline"}`}>{h.codigo}</Link>)}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Link className="btn" href="/escanear">Escanear en una orden</Link>
          {gestiona && <Link className="btn-ghost" href={`/inventario/etiquetas?id=${a.id}`}>Imprimir etiqueta</Link>}
        </div>
      </div>

      {gestiona && a.estado !== "baja" && (
        <section className="card mt-4">
          <h2 className="h-display text-2xl">Cambiar estado</h2>
          <p className="text-sm text-mut">La salida a faena se registra escaneando desde la orden. Aquí se registran los demás cambios; todo queda en el historial.</p>
          <ActionForm action={moverActivo} submit="Registrar" resetOnOk>
            <input type="hidden" name="codigo" value={a.codigo} />
            <div className="grid gap-x-3 sm:grid-cols-2">
              <div>
                <label className="lbl">Movimiento</label>
                <select className="inp" name="tipo" required defaultValue="">
                  <option value="" disabled>Elige…</option>
                  {(a.estado === "en_faena" || a.estado === "extraviado") && <option value="retorno">Retorno a bodega</option>}
                  {a.estado === "en_faena" && <option value="extraviado">Marcar extraviado / faltante</option>}
                  {a.estado !== "en_faena" && a.estado !== "taller" && <option value="taller">Enviar a taller (dañado / revisión)</option>}
                  {a.estado === "taller" && <option value="reparado">Reparado: vuelve a bodega</option>}
                  {daBaja && <option value="baja">Dar de baja (definitivo)</option>}
                </select>
              </div>
              {(a.estado === "en_faena" || a.estado === "extraviado") && (
                <div>
                  <label className="lbl">Si es retorno, ¿cómo vuelve?</label>
                  <select className="inp" name="condicion" defaultValue="ok">
                    <option value="ok">Bien → bodega</option>
                    <option value="danado">Dañado → taller</option>
                  </select>
                </div>
              )}
              <div className="sm:col-span-2"><label className="lbl">Observaciones (obligatorio para baja)</label><input className="inp" name="observaciones" placeholder="Ej. punta quemada, aislación cortada a 3 m" /></div>
            </div>
          </ActionForm>
        </section>
      )}

      <section className="card mt-4">
        <h2 className="h-display text-2xl">Historial</h2>
        <ul className="mt-2 divide-y divide-line">
          {historial.map((m) => (
            <li key={m.id} className="py-2">
              <div className="flex flex-wrap justify-between gap-2">
                <b>{TIPOS_MOV_ACTIVO[m.tipo]}{m.tipo === "retorno" && m.condicion === "danado" ? " (dañado)" : ""}{m.modo_salida ? ` · ${MODOS_SALIDA[m.modo_salida]}` : ""}</b>
                <span className="text-sm text-mut">{fechaHora(m.fecha)}</span>
              </div>
              <div className="text-sm text-mut">
                {m.usuario_nombre}
                {m.cliente_id && clientes[m.cliente_id] ? ` · ${clientes[m.cliente_id].razon_social}` : ""}
                {m.orden_id && ordenes[m.orden_id] ? ` · ${numeroOrden(ordenes[m.orden_id].numero)}` : ""}
              </div>
              {m.observaciones && <p className="text-sm">{m.observaciones}</p>}
            </li>
          ))}
          {!historial.length && <li className="py-2 text-mut">Sin movimientos visibles.</li>}
        </ul>
      </section>

      {gestiona && (
        <details className="card mt-4">
          <summary className="cursor-pointer font-bold text-navy">Editar datos del equipo</summary>
          <ActionForm action={editarActivo} submit="Guardar">
            <input type="hidden" name="id" value={a.id} />
            <div className="grid gap-x-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="lbl">Nombre</label><input className="inp" name="nombre" defaultValue={a.nombre} required /></div>
              <div><label className="lbl">Calibre</label><input className="inp" name="f_calibre" defaultValue={String(f.calibre ?? "")} /></div>
              <div><label className="lbl">Largo (m)</label><input className="inp" name="f_largo_m" defaultValue={String(f.largo_m ?? "")} inputMode="decimal" /></div>
              <div><label className="lbl">Conector</label><input className="inp" name="f_conector" defaultValue={String(f.conector ?? "")} /></div>
              <div><label className="lbl">Marca</label><input className="inp" name="f_marca" defaultValue={String(f.marca ?? "")} /></div>
              <div><label className="lbl">Modelo</label><input className="inp" name="f_modelo" defaultValue={String(f.modelo ?? "")} /></div>
              <div><label className="lbl">N° de serie</label><input className="inp" name="f_serie" defaultValue={String(f.serie ?? "")} /></div>
              <div><label className="lbl">Potencia kVA</label><input className="inp" name="f_potencia_kva" defaultValue={String(f.potencia_kva ?? "")} inputMode="decimal" /></div>
              <div><label className="lbl">Potencia kW</label><input className="inp" name="f_potencia_kw" defaultValue={String(f.potencia_kw ?? "")} inputMode="decimal" /></div>
              <div><label className="lbl">Amperes</label><input className="inp" name="f_amperes" defaultValue={String(f.amperes ?? "")} inputMode="decimal" /></div>
              <div>
                <label className="lbl">Juego</label>
                <select className="inp" name="juego_id" defaultValue={a.juego_id ?? ""}>
                  <option value="">Sin juego</option>
                  {listaJuegos.map((j) => <option key={j.id} value={j.id}>{j.codigo} · {j.nombre}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2"><label className="lbl">Descripción</label><textarea className="inp" name="descripcion" defaultValue={a.descripcion ?? ""} /></div>
              <div className="sm:col-span-2"><label className="lbl">Notas internas</label><textarea className="inp" name="notas" defaultValue={a.notas ?? ""} /></div>
            </div>
          </ActionForm>
        </details>
      )}
    </>
  );
}
