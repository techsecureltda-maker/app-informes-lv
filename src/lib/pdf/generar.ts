import "server-only";
import { renderToBuffer } from "@react-pdf/renderer";
import type { SupabaseClient } from "@supabase/supabase-js";
import InformePDF, { type DatosPDF } from "./InformePDF";
import { EMPRESA } from "@/lib/constantes";
import { hoyChile } from "@/lib/formato";
import type { Cliente, Foto, Informe, Usuario } from "@/lib/types";

/** Descarga una imagen de Storage como data URI (solo JPG/PNG, lo que soporta el PDF). */
async function imagen(supabase: SupabaseClient, bucket: string, path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error || !data) return null;
  const buf = Buffer.from(await data.arrayBuffer());
  const esJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const esPng = buf[0] === 0x89 && buf[1] === 0x50;
  if (!esJpg && !esPng) return null;
  return `data:image/${esJpg ? "jpeg" : "png"};base64,${buf.toString("base64")}`;
}

/**
 * Reúne todo lo necesario para el PDF usando la sesión del usuario (RLS).
 * El PDF lo firma SIEMPRE el firmante oficial (usuarios.es_firmante, Don Lucio),
 * apruebe quien apruebe.
 */
export async function cargarDatosPDF(
  supabase: SupabaseClient,
  informeId: string,
  opciones: { borrador?: boolean } = {},
): Promise<DatosPDF> {
  const { data: informe, error } = await supabase.from("informes_tecnicos").select("*").eq("id", informeId).single<Informe>();
  if (error || !informe) throw new Error("Informe no encontrado");

  const [cli, tec, fir, fotosRes] = await Promise.all([
    supabase.from("clientes").select("razon_social, telefono, email, direccion, comuna").eq("id", informe.cliente_id).single<Cliente>(),
    informe.tecnico_id ? supabase.from("usuarios").select("nombre, cargo").eq("id", informe.tecnico_id).maybeSingle<Usuario>() : Promise.resolve({ data: null }),
    supabase.from("usuarios").select("nombre, cargo, titulo, firma_path").eq("es_firmante", true).limit(1).maybeSingle<Usuario>(),
    supabase.from("informe_fotos").select("*").eq("informe_id", informeId).order("orden"),
  ]);

  const fotosDb = (fotosRes.data ?? []) as Foto[];
  const fotos = (
    await Promise.all(
      fotosDb.map(async (f) => ({ src: await imagen(supabase, "fotos-informes", f.storage_path), momento: f.momento, descripcion: f.descripcion })),
    )
  ).filter((f): f is { src: string; momento: Foto["momento"]; descripcion: string | null } => !!f.src);

  const firmante = fir.data as Usuario | null;
  const tecnico = tec.data as Usuario | null;
  return {
    informe,
    cliente: cli.data as Cliente,
    tecnico: tecnico ? { nombre: tecnico.nombre, cargo: tecnico.cargo } : null,
    firmante: {
      nombre: (firmante?.nombre || EMPRESA.gerente).toUpperCase(),
      titulo: firmante?.titulo || EMPRESA.gerenteTitulo,
      cargo: (firmante?.cargo || EMPRESA.gerenteCargo).toUpperCase(),
    },
    fotos,
    firmaTecnico: await imagen(supabase, "firmas", informe.firma_tecnico_path),
    firmaCliente: await imagen(supabase, "firmas", informe.firma_cliente_path),
    firmaGerente: await imagen(supabase, "firmas", firmante?.firma_path ?? null),
    fechaCarta: informe.fecha_emision ?? hoyChile(),
    borrador: opciones.borrador ?? false,
  };
}

export async function renderPDF(datos: DatosPDF): Promise<Buffer> {
  return renderToBuffer(InformePDF({ d: datos }));
}

export function nombreArchivo(i: Pick<Informe, "numero" | "anio">, cliente: string): string {
  const n = i.numero ? String(i.numero).padStart(3, "0") : "BORRADOR";
  const c = cliente.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `INF_TEC_${n}_${i.anio}_${c}.pdf`;
}
