import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mapaPorId, descEquipo } from "@/lib/datos";
import { fechaCorta, numeroInforme } from "@/lib/formato";
import { TIPOS_INFORME } from "@/lib/constantes";
import { BadgeInforme } from "@/components/Badge";
import type { Cliente, EstadoInforme, Informe, Usuario } from "@/lib/types";

export const FILTROS_INFORME: [string, string, EstadoInforme[] | null][] = [
  ["pendientes", "Pendientes de aprobación", ["en_revision", "aprobado"]],
  ["enviados", "Enviados", ["emitido"]],
  ["devueltos", "Devueltos", ["observado"]],
  ["borradores", "En terreno (borrador)", ["borrador"]],
  ["todos", "Todos", null],
];

export async function contarPorFiltro(supabase: SupabaseClient) {
  const { data } = await supabase.from("informes_tecnicos").select("estado");
  const c: Record<string, number> = {};
  for (const [k, , est] of FILTROS_INFORME) c[k] = (data ?? []).filter((r) => !est || est.includes(r.estado)).length;
  return c;
}

export default async function InformesTabla({
  supabase,
  filtro,
  hrefBase,
  hrefFn,
}: {
  supabase: SupabaseClient;
  filtro: string;
  hrefBase: string;
  hrefFn: (id: string) => string;
}) {
  const est = FILTROS_INFORME.find((f) => f[0] === filtro)?.[2] ?? null;
  let q = supabase
    .from("informes_tecnicos")
    .select("id, numero, anio, tipo, estado, referencia, cliente_id, tecnico_id, fecha_ejecucion, equipo_snapshot, updated_at, email_error")
    .order("updated_at", { ascending: false })
    .limit(300);
  if (est) q = q.in("estado", est);
  const { data } = await q;
  const informes = (data ?? []) as Informe[];
  const [clientes, tecnicos, cuenta] = await Promise.all([
    mapaPorId<Cliente>(supabase, "clientes", "id, razon_social", informes.map((i) => i.cliente_id)),
    mapaPorId<Usuario>(supabase, "usuarios", "id, nombre, email", informes.map((i) => i.tecnico_id)),
    contarPorFiltro(supabase),
  ]);

  return (
    <>
      <div className="mt-5 flex flex-wrap gap-2">
        {FILTROS_INFORME.map(([v, l]) => (
          <Link key={v} href={`${hrefBase}?f=${v}`}
            className={`rounded-full px-4 py-2 text-sm font-bold ${filtro === v ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line"}`}>
            {l} <span className="opacity-70">({cuenta[v] ?? 0})</span>
          </Link>
        ))}
      </div>
      <div className="card mt-4 overflow-x-auto p-0">
        <table className="tabla">
          <thead><tr><th>Informe</th><th>Ejecución</th><th>Cliente</th><th>Referencia</th><th>Técnico</th><th>Estado</th></tr></thead>
          <tbody>
            {informes.map((i) => (
              <tr key={i.id} className="hover:bg-navy-50/50">
                <td className="whitespace-nowrap"><Link href={hrefFn(i.id)} className="font-bold text-navy hover:underline">INF. TEC. {numeroInforme(i.numero, i.anio)}</Link></td>
                <td className="whitespace-nowrap">{fechaCorta(i.fecha_ejecucion)}</td>
                <td className="font-semibold">{clientes[i.cliente_id]?.razon_social}</td>
                <td>{i.referencia}<div className="text-xs text-mut">{TIPOS_INFORME[i.tipo]} · {descEquipo(i.equipo_snapshot)}</div></td>
                <td>{(i.tecnico_id && (tecnicos[i.tecnico_id]?.nombre || tecnicos[i.tecnico_id]?.email)) || "—"}</td>
                <td><BadgeInforme estado={i.estado} />{i.email_error && <div className="mt-1 text-xs font-semibold text-rojo">Error de envío</div>}</td>
              </tr>
            ))}
            {!informes.length && <tr><td colSpan={6} className="py-10 text-center text-mut">No hay informes en esta vista.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
