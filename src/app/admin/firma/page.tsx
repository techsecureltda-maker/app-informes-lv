import Link from "next/link";
import { requireRol } from "@/lib/auth";
import FirmaGerente from "./FirmaGerente";
import type { Usuario } from "@/lib/types";

/** Firma del firmante oficial (Don Lucio). Cualquier admin puede cargarla. */
export default async function FirmaGerentePage() {
  const { supabase } = await requireRol(["admin"]);
  const { data } = await supabase.from("usuarios").select("*").eq("es_firmante", true).limit(1).maybeSingle<Usuario>();
  if (!data) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="h-display text-4xl">Firma del Gerente</h1>
        <p className="card mt-4">
          Primero marca quién firma los informes en <Link className="font-bold text-navy underline" href="/admin/usuarios">Usuarios</Link> (casilla &quot;Firma todos los informes&quot;).
        </p>
      </div>
    );
  }
  const url = data.firma_path
    ? (await supabase.storage.from("firmas").createSignedUrl(data.firma_path, 3600)).data?.signedUrl ?? null
    : null;
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="h-display text-4xl">Firma del Gerente</h1>
      <p className="text-mut">
        Esta firma aparece sobre &quot;{(data.nombre || "LUCIO VICENCIO URRUTIA").toUpperCase()} · {data.cargo || "GERENTE GENERAL"}&quot; en todos los informes,
        apruebe quien apruebe. Firma con el dedo o el mouse, o sube la firma escaneada (PNG o JPG, idealmente con fondo blanco o transparente).
      </p>
      <FirmaGerente userId={data.id} firmaUrl={url} />
    </div>
  );
}
