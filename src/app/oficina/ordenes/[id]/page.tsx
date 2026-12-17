import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol } from "@/lib/auth";
import { cargarCatalogos } from "@/lib/datos";
import { numeroOrden } from "@/lib/formato";
import { BadgeInforme, BadgeOrden } from "@/components/Badge";
import OrdenForm from "../OrdenForm";
import { cancelarOrden } from "../../actions";
import type { EstadoInforme, Orden } from "@/lib/types";

export default async function OrdenDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, perfil } = await requireRol(["oficina", "admin"]);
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
          <span className="flex items-center gap-2">
            <BadgeInforme estado={inf.data.estado} />
            {perfil.rol === "admin" ? (
              <Link className="font-bold text-navy underline" href={`/admin/informes/${inf.data.id}`}>Abrir informe</Link>
            ) : (
              <a className="font-bold text-navy underline" href={`/api/informes/${inf.data.id}/pdf`} target="_blank">Ver PDF</a>
            )}
          </span>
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
    </>
  );
}
