import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";
import { EMPRESA } from "@/lib/constantes";

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function enviarInformePorCorreo(p: {
  para: string[];
  cc: string[];
  codigo: string;
  referencia: string;
  cliente: string;
  atencion: string;
  pdf: Buffer;
  archivo: string;
}) {
  const resend = new Resend(env.resendApiKey());
  const saludo = p.atencion ? `Estimado(a) ${escHtml(p.atencion)}:` : "Estimados:";
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#eef0f6;font-family:Arial,Helvetica,sans-serif;color:#10122b">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f6;padding:24px 0"><tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
    <tr><td style="background:#1b1f8f;color:#ffffff;padding:18px 24px;font-size:18px;font-weight:bold">${escHtml(EMPRESA.razonSocial)}</td></tr>
    <tr><td style="padding:24px;font-size:15px;line-height:1.55">
      <p style="margin:0 0 12px">${saludo}</p>
      <p style="margin:0 0 12px">Junto con saludar, adjuntamos el <b>${escHtml(p.codigo)}</b> de <b>${escHtml(p.cliente)}</b>, referente a: ${escHtml(p.referencia)}.</p>
      <p style="margin:0 0 12px">Quedamos atentos a cualquier consulta.</p>
      <p style="margin:18px 0 0">Saludos cordiales,<br><b>${escHtml(EMPRESA.gerente)}</b><br>${escHtml(EMPRESA.gerenteCargo)}<br>${escHtml(EMPRESA.razonSocial)}</p>
    </td></tr>
    <tr><td style="background:#eef0f6;color:#1b1f8f;padding:14px 24px;font-size:12px;line-height:1.5;text-align:center">
      Aviador Zañartu N° 2025 – Conchalí – Santiago · Fonos 22734 52 46 – 22736 41 98<br>Emergencias 24 h: 99 870 93 58 · www.luciovicencio.cl
    </td></tr>
  </table></td></tr></table></body></html>`;

  const { data, error } = await resend.emails.send({
    from: env.emailFrom(),
    to: p.para,
    cc: p.cc.length ? p.cc : undefined,
    replyTo: p.cc[0],
    subject: `${p.codigo} · ${p.referencia}`,
    html,
    text: `${saludo}\n\nAdjuntamos el ${p.codigo} de ${p.cliente}, referente a: ${p.referencia}.\n\nSaludos cordiales,\n${EMPRESA.gerente}\n${EMPRESA.gerenteCargo}\n${EMPRESA.razonSocial}`,
    attachments: [{ filename: p.archivo, content: p.pdf }],
  });
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}
