import "server-only";
import QRCode from "qrcode";
import { env } from "@/lib/env";

/** URL que va dentro del QR: {sitio}/a/{CODIGO}. No lleva datos del cliente. */
export function urlActivo(codigo: string) {
  return `${env.siteUrl().replace(/\/$/, "")}/a/${encodeURIComponent(codigo)}`;
}

/**
 * QR en SVG (vectorial: se imprime nítido en láser y en la Brother).
 * Corrección de errores "Q" (~25 %): sigue leyéndose con manchas o rayas.
 */
export async function qrSvg(codigo: string): Promise<string> {
  return QRCode.toString(urlActivo(codigo), { type: "svg", errorCorrectionLevel: "Q", margin: 0 });
}
