import Link from "next/link";
import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { cargarCatalogos } from "@/lib/datos";
import { numeroOrden } from "@/lib/formato";
import { BadgeInforme, BadgeOrden } from "@/components/Badge";
import OrdenForm from "../OrdenForm";
import InventarioOrden from "@/components/InventarioOrden";
import { puedeEntrar } from "@/lib/permisos";
import { cancelarOrden } from "../../actions";
import { iniciarInforme } from "@/app/tecnico/actions";
import type { EstadoInforme, Orden } from "@/lib/types";

export default async function OrdenDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, perfil } = await requireArea("ordenes");
  const { data } = await supabase.from("ordenes_visita").select("*").eq("id", id).maybeSingle<Orden>();
  if (!data) notFound();
  const [cat, inf] = await Promise.all([
    cargarCatalogos(supabase),
    supabase.from("informes_tecnicos").select("id, estado, codigo").eq("orden_id", id).neq("estado", "anulado").maybeSingle<{ id: string; estado: EstadoInforme; codigo: string | null }>(),
  ]);
  const editable = data.estado === "programada" || data.estado === "en_curso";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="h-display text-4xl">Orden {numeroOrden(data.numero)}</h1>
        <BadgeOrden estado={data.estado} />
        {inf.data && (
          <span className="flex flex-wrap items-center gap-3">
            <BadgeInforme estado={inf.data.estado} />
            <Link className="font-bold text-navy underline" href={`/admin/informes/${inf.data.id}`}>Ver informe</Link>
            {["borrador", "observado"].includes(inf.data.estado) && (
              <Link className="font-bold text-navy underline" href={`/tecnico/informe/${inf.data.id}`}>Llenar informe</Link>
            )}
          </span>
        )}
        {!inf.data && data.estado !== "cancelada" && (
          <form action={iniciarInforme}>
            <input type="hidden" name="orden_id" value={data.id} />
            <button className="btn">Crear informe</button>
          </form>
        )}
      </div>
      {data.notas_tecnico && <p className="card mb-4"><b>Nota del técnico:</b> {data.notas_tecnico}</p>}
      {editable ? (
        <>
          <OrdenForm {...cat} orden={data} />
          <form action={cancelarOrden} className="mt-6">
            <input type="hidden" name="orden_id" value={data.id} />
            <button className="btn-danger">Cancelar esta orden</button>
          </form>
        </>
      ) : (
        <p className="card text-mut">Esta orden ya está {data.estado === "cancelada" ? "cancelada" : "completada"} y no se puede editar.</p>
      )}
      {puedeEntrar(perfil, "inventario") && <InventarioOrden supabase={supabase} ordenId={data.id} abierta={editable} />}
    </>
  );
}
