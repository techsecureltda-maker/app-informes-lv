import { requireRol } from "@/lib/auth";
import InformesTabla from "@/components/InformesTabla";

export default async function InformesOficina({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { supabase, perfil } = await requireRol(["oficina", "admin"]);
  const { f = "todos" } = await searchParams;
  return (
    <>
      <h1 className="h-display text-4xl">Informes técnicos</h1>
      <p className="text-mut">Consulta el estado de cada informe. La aprobación y el envío los hace la administración.</p>
      <InformesTabla supabase={supabase} filtro={f} hrefBase="/oficina/informes"
        hrefFn={(id) => (perfil.rol === "admin" ? `/admin/informes/${id}` : `/api/informes/${id}/pdf`)} />
    </>
  );
}
