import { ESTADOS_ACTIVO, type EstadoActivo } from "@/lib/inventario";

export function BadgeActivo({ estado }: { estado: EstadoActivo }) {
  const e = ESTADOS_ACTIVO[estado];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${e.clase}`}>
      <span className={`h-2 w-2 rounded-full ${e.punto}`} />{e.label}
    </span>
  );
}
