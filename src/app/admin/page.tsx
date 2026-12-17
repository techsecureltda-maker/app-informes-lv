import { requireRol } from "@/lib/auth";
import InformesTabla from "@/components/InformesTabla";

export default async function PanelAdmin({ searchParams }: { searchParams: Promise<{ f?: string; ok?: string }> }) {
  const { supabase } = await requireRol(["admin"]);
  const { f = "pendientes", ok } = await searchParams;
  return (
    <>
      <h1 className="h-display text-4xl">Panel de informes</h1>
      <p className="text-mut">Abre un informe pendiente, corrige si hace falta, revisa el PDF y apruébalo para enviarlo al cliente. Aprobar solo lo pueden hacer los usuarios con permiso de aprobar; cada acción queda registrada en el historial del informe.</p>
      {ok === "enviado" && <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 font-semibold text-ok">Informe aprobado y enviado al cliente con copia a la oficina.</p>}
      {ok === "devuelto" && <p className="mt-4 rounded-xl bg-orange-50 px-4 py-3 font-semibold text-orange-800">Informe devuelto al técnico con tu comentario.</p>}
      <InformesTabla supabase={supabase} filtro={f} hrefBase="/admin" hrefFn={(id) => `/admin/informes/${id}`} />
    </>
  );
}
