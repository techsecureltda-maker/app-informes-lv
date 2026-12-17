import { ESTADOS_INFORME, ESTADOS_ORDEN } from "@/lib/constantes";
import type { EstadoInforme, EstadoOrden } from "@/lib/types";

export function BadgeInforme({ estado }: { estado: EstadoInforme }) {
  const e = ESTADOS_INFORME[estado];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${e.clase}`}>{e.label}</span>;
}

export function BadgeOrden({ estado }: { estado: EstadoOrden }) {
  const e = ESTADOS_ORDEN[estado];
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${e.clase}`}>{e.label}</span>;
}
