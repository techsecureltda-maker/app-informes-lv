import { NextResponse, type NextRequest } from "next/server";
import { getSesion } from "@/lib/auth";
import { cargarDatosPDF, nombreArchivo, renderPDF } from "@/lib/pdf/generar";

/**
 * GET /api/informes/:id/pdf
 *   - Informe ya emitido: entrega el PDF oficial guardado en Storage.
 *   - Si no: genera la vista previa al vuelo (con marca "VISTA PREVIA").
 *   - ?preview=1 fuerza la vista previa aunque exista el PDF oficial.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { supabase, user, perfil } = await getSesion();
  if (!user || !perfil?.activo) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: inf } = await supabase.from("informes_tecnicos").select("id, estado, pdf_path, numero, anio").eq("id", id).maybeSingle();
  if (!inf) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const preview = request.nextUrl.searchParams.get("preview") === "1";
  if (inf.pdf_path && !preview) {
    const { data } = await supabase.storage.from("informes-pdf").download(inf.pdf_path);
    if (data) {
      return new NextResponse(Buffer.from(await data.arrayBuffer()), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${inf.pdf_path.split("/").pop()}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
  }

  try {
    const datos = await cargarDatosPDF(supabase, id, {
      borrador: !["aprobado", "emitido"].includes(inf.estado),
    });
    const pdf = await renderPDF(datos);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${nombreArchivo(inf, datos.cliente.razon_social)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
