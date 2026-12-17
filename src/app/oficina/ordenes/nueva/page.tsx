import { requireRol } from "@/lib/auth";
import { cargarCatalogos } from "@/lib/datos";
import OrdenForm from "../OrdenForm";

export default async function NuevaOrden() {
  const { supabase } = await requireRol(["oficina", "admin"]);
  const cat = await cargarCatalogos(supabase);
  return (
    <>
      <h1 className="h-display mb-4 text-4xl">Nueva orden de visita</h1>
      {!cat.tecnicos.length && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">
          No hay técnicos activos. La administración debe crear y activar técnicos en <b>Usuarios</b>.
        </p>
      )}
      <OrdenForm {...cat} />
    </>
  );
}
