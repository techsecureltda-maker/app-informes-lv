import { NextResponse } from "next/server";
import { getSesion } from "@/lib/auth";
import { mapaPorId } from "@/lib/datos";
import { asegurarInforme } from "@/lib/informes";
import type { EstadoActivo } from "@/lib/inventario";
import type { Paquete } from "@/lib/terreno/tipos";
import type { Cliente, Informe, Orden, TipoInforme } from "@/lib/types";

const SIN_CACHE = { "Cache-Control": "no-store, private" };

/** Fecha ISO de hoy ± días, en Chile. */
const dia = (delta: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date(Date.now() + delta * 86400_000));

/**
 * Paquete para trabajar sin señal: SOLO las órdenes abiertas asignadas al
 * usuario (de 14 días atrás a 7 adelante), su informe en borrador y el
 * catálogo de códigos QR. Nada de otros clientes ni de otros técnicos.
 */
export async function GET() {
  const { supabase, user, perfil } = await getSesion();
  if (!user) return NextResponse.json({ error: "sin_sesion" }, { status: 401, headers: SIN_CACHE });
  if (!perfil?.activo) return NextResponse.json({ error: "desactivado" }, { status: 403, headers: SIN_CACHE });

  const { data: ords, error } = await supabase
    .from("ordenes_visita")
    .select("id, numero, cliente_id, tipo_servicio, descripcion, direccion_visita, fecha_programada, hora_programada, estado, notas_oficina")
    .or(`tecnico_id.eq.${user.id},tecnicos_apoyo.cs.{${user.id}}`)
    .in("estado", ["programada", "en_curso"])
    .gte("fecha_programada", dia(-14))
    .lte("fecha_programada", dia(7))
    .order("fecha_programada")
    .limit(30);
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: SIN_CACHE });
  const ordenes = (ords ?? []) as Paquete["ordenes"][number]["orden"][];

  // Cada orden lleva su informe en borrador (se crea si no existe, sin cambiar el estado de la orden).
  const informeIds: Record<string, string | null> = {};
  for (const o of ordenes) {
    try {
      informeIds[o.id] = await asegurarInforme(supabase, user.id, o.id, false);
    } catch {
      informeIds[o.id] = null;
    }
  }
  const ids = Object.values(informeIds).filter((x): x is string => !!x);
  const [infRes, fotosRes, actRes, plantRes, catRes, juegosRes, prodRes, clientes] = await Promise.all([
    ids.length ? supabase.from("informes_tecnicos").select("*").in("id", ids).in("estado", ["borrador", "observado"]) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("informe_fotos").select("informe_id").in("informe_id", ids) : Promise.resolve({ data: [] }),
    ordenes.length ? supabase.from("activos").select("codigo, nombre, estado, orden_id").in("orden_id", ordenes.map((o) => o.id)) : Promise.resolve({ data: [] }),
    supabase.from("plantillas_checklist").select("tipo, item, orden").eq("activo", true).order("orden"),
    supabase.from("activos").select("codigo, nombre, estado, juego_id").neq("estado", "baja").limit(5000),
    supabase.from("juegos_activos").select("id, codigo, nombre").eq("activo", true),
    supabase.from("productos").select("codigo, nombre, unidad").eq("activo", true).limit(5000),
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social, telefono", ordenes.map((o) => o.cliente_id)),
  ]);

  const informes = Object.fromEntries(((infRes.data ?? []) as Informe[]).map((i) => [i.id, i]));
  const nFotos: Record<string, number> = {};
  for (const f of (fotosRes.data ?? []) as { informe_id: string }[]) nFotos[f.informe_id] = (nFotos[f.informe_id] ?? 0) + 1;
  const plantillas: Partial<Record<TipoInforme, string[]>> = {};
  for (const p of (plantRes.data ?? []) as { tipo: TipoInforme; item: string }[]) (plantillas[p.tipo] ??= []).push(p.item);
  const juegos = (juegosRes.data ?? []) as { id: string; codigo: string; nombre: string }[];
  const juegoPorId = Object.fromEntries(juegos.map((j) => [j.id, j.codigo]));
  const afuera = (actRes.data ?? []) as { codigo: string; nombre: string; estado: EstadoActivo; orden_id: string }[];

  const paquete: Paquete = {
    generado: new Date().toISOString(),
    usuario: { id: user.id, nombre: perfil.nombre },
    ordenes: ordenes.map((o) => {
      const iid = informeIds[o.id];
      return {
        orden: o as Orden,
        cliente: clientes[o.cliente_id] ?? { id: o.cliente_id, razon_social: "", telefono: null },
        informe: iid ? informes[iid] ?? null : null,
        fotosEnServidor: iid ? nFotos[iid] ?? 0 : 0,
        activosAfuera: afuera.filter((a) => a.orden_id === o.id).map(({ codigo, nombre, estado }) => ({ codigo, nombre, estado })),
      };
    }),
    plantillas,
    activos: ((catRes.data ?? []) as { codigo: string; nombre: string; estado: EstadoActivo; juego_id: string | null }[]).map((a) => ({
      codigo: a.codigo, nombre: a.nombre, estado: a.estado, juego: a.juego_id ? juegoPorId[a.juego_id] ?? null : null,
    })),
    juegos: juegos.map(({ codigo, nombre }) => ({ codigo, nombre })),
    productos: (prodRes.data ?? []) as Paquete["productos"],
  };
  return NextResponse.json(paquete, { headers: SIN_CACHE });
}
