import Link from "next/link";
import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { perfilDe } from "@/lib/permisos";
import { numeroOrden } from "@/lib/formato";
import { BadgeInforme } from "@/components/Badge";
import InformeForm, { type FotoUI } from "./InformeForm";
import type { Cliente, Foto, Informe, Orden, TipoInforme } from "@/lib/types";

export default async function InformeTecnico({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, perfil } = await requireArea("redactar");
  const volver = perfilDe(perfil) === "tecnico" ? "/tecnico" : "/oficina";
  const { data: informe } = await supabase.from("informes_tecnicos").select("*").eq("id", id).maybeSingle<Informe>();
  if (!informe) notFound();

  if (!["borrador", "observado"].includes(informe.estado)) {
    return (
      <main className="mx-auto max-w-xl px-3 py-8">
        <div className="card text-center">
          <BadgeInforme estado={informe.estado} />
          <h1 className="h-display mt-3 text-3xl">Este informe ya fue enviado</h1>
          <p className="mt-2 text-mut">Ya no se puede editar desde el celular.</p>
          <Link className="btn mt-5" href={volver}>Volver</Link>
        </div>
      </main>
    );
  }

  const [ordenRes, clienteRes, plantRes, fotosRes] = await Promise.all([
    informe.orden_id ? supabase.from("ordenes_visita").select("*").eq("id", informe.orden_id).maybeSingle<Orden>() : Promise.resolve({ data: null }),
    supabase.from("clientes").select("id, razon_social, telefono").eq("id", informe.cliente_id).single<Cliente>(),
    supabase.from("plantillas_checklist").select("tipo, item, orden").eq("activo", true).order("orden"),
    supabase.from("informe_fotos").select("*").eq("informe_id", id).order("orden"),
  ]);

  const fotosDb = (fotosRes.data ?? []) as Foto[];
  const firmados = await Promise.all(
    fotosDb.map((f) => supabase.storage.from("fotos-informes").createSignedUrl(f.storage_path, 3600)),
  );
  const fotos: FotoUI[] = fotosDb.map((f, i) => ({
    id: f.id, storage_path: f.storage_path, url: firmados[i].data?.signedUrl ?? "", momento: f.momento ?? "otro", descripcion: f.descripcion ?? "",
  }));
  const firmaUrl = async (p: string | null) =>
    p ? (await supabase.storage.from("firmas").createSignedUrl(p, 3600)).data?.signedUrl ?? null : null;

  const plantillas: Partial<Record<TipoInforme, string[]>> = {};
  for (const p of (plantRes.data ?? []) as { tipo: TipoInforme; item: string }[]) (plantillas[p.tipo] ??= []).push(p.item);

  const orden = ordenRes.data as Orden | null;
  return (
    <InformeForm
      volver={volver}
      informe={informe}
      cliente={clienteRes.data!}
      ordenLabel={orden ? `Orden ${numeroOrden(orden.numero)}` : "Informe"}
      plantillas={plantillas}
      fotosIniciales={fotos}
      firmaTecnicoUrl={await firmaUrl(informe.firma_tecnico_path)}
      firmaClienteUrl={await firmaUrl(informe.firma_cliente_path)}
    />
  );
}
