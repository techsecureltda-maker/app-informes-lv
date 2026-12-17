import Link from "next/link";
import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { BadgeInforme } from "@/components/Badge";
import { fechaCorta, numeroInforme } from "@/lib/formato";
import { TIPOS_INFORME } from "@/lib/constantes";
import { introPorDefecto } from "@/lib/pdf/InformePDF";
import RevisionForm from "./RevisionForm";
import HistorialInforme from "@/components/HistorialInforme";
import { anularInforme, reenviarCorreo } from "../../actions";
import ActionForm from "@/components/ActionForm";
import { env } from "@/lib/env";
import { puedeAprobar, puedeReenviar } from "@/lib/permisos";
import type { Cliente, Informe, Usuario } from "@/lib/types";

export default async function RevisarInforme({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, perfil } = await requireArea("informes");
  const puede = puedeAprobar(perfil);
  const reenvia = puedeReenviar(perfil);
  const { data: informe } = await supabase.from("informes_tecnicos").select("*").eq("id", id).maybeSingle<Informe>();
  if (!informe) notFound();
  const [cli, tec] = await Promise.all([
    supabase.from("clientes").select("razon_social").eq("id", informe.cliente_id).single<Cliente>(),
    informe.tecnico_id ? supabase.from("usuarios").select("nombre, email").eq("id", informe.tecnico_id).maybeSingle<Usuario>() : Promise.resolve({ data: null }),
  ]);
  const editable = puede && ["en_revision", "aprobado", "observado", "borrador"].includes(informe.estado);
  const aprobable = puede && ["en_revision", "aprobado"].includes(informe.estado);
  const tecnico = tec.data as Usuario | null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/admin" className="font-semibold text-navy">← Informes</Link>
        <h1 className="h-display text-3xl">INF. TEC. {numeroInforme(informe.numero, informe.anio)}</h1>
        <BadgeInforme estado={informe.estado} />
        <span className="text-mut">
          {cli.data?.razon_social} · {TIPOS_INFORME[informe.tipo]} · {fechaCorta(informe.fecha_ejecucion)} · Técnico: {tecnico?.nombre || tecnico?.email || "—"}
        </span>
      </div>

      {!puede && !["emitido", "anulado"].includes(informe.estado) && (
        <p className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-blue-900">Solo lectura. Corregir, devolver y aprobar lo hacen los usuarios con permiso <b>Puede aprobar informes</b> (jefes técnicos o el aprobador de respaldo).</p>
      )}
      {informe.email_error && informe.estado === "aprobado" && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 font-semibold text-rojo">Último intento de envío falló: {informe.email_error}</p>
      )}
      {informe.estado === "emitido" && (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-ok">
          <b>Enviado</b> el {fechaCorta(informe.email_enviado_en)} a {(informe.email_para ?? []).join(", ")}
          {informe.email_cc?.length ? ` con copia a ${informe.email_cc.join(", ")}` : ""}.{" "}
          <a className="font-bold underline" href={`/api/informes/${id}/pdf`} target="_blank">Abrir PDF oficial</a>
        </p>
      )}
      {informe.estado === "borrador" && (
        <p className="mb-4 rounded-xl bg-slate-100 px-4 py-3 text-slate-700">El técnico aún no envía este informe. Puedes verlo, pero se aprueba cuando quede Pendiente de Aprobación.</p>
      )}

      <RevisionForm
        informe={informe}
        introSugerida={introPorDefecto(informe)}
        editable={editable}
        aprobable={aprobable}
      />

      {reenvia && informe.estado === "emitido" && (
        <details className="card mb-6" open={!!informe.email_error}>
          <summary className="cursor-pointer font-bold text-navy">Reenviar correo</summary>
          {informe.email_error && <p className="mt-2 font-semibold text-rojo">Último reenvío falló: {informe.email_error}</p>}
          <p className="mt-2 text-sm text-mut">Se envía de nuevo el mismo PDF oficial. Puedes cambiar los correos; separa varios con coma.</p>
          <ActionForm action={reenviarCorreo} submit="Reenviar correo" pendiente="Enviando…">
            <input type="hidden" name="id" value={id} />
            <label className="lbl">Para</label>
            <input className="inp" name="para" defaultValue={(informe.email_para?.length ? informe.email_para : [informe.atencion_email ?? ""]).join(", ")} />
            <label className="lbl">Con copia a</label>
            <input className="inp" name="cc" defaultValue={(informe.email_cc?.length ? informe.email_cc : env.emailOficina()).join(", ")} />
          </ActionForm>
        </details>
      )}

      <HistorialInforme supabase={supabase} informeId={id} />

      {puede && informe.estado !== "anulado" && informe.estado !== "emitido" && (
        <form action={anularInforme} className="mt-8 border-t border-line pt-4">
          <input type="hidden" name="id" value={id} />
          <button className="btn-danger">Anular informe</button>
        </form>
      )}
    </>
  );
}
