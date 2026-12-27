import { NextResponse } from "next/server";
import { getSesion } from "@/lib/auth";

const SIN_CACHE = { "Cache-Control": "no-store, private" };

/**
 * Estado de la cuenta para el modo terreno.
 * 401: sin sesión (pedir login, conservar pendientes) · 403: cuenta desactivada (borrar todo).
 */
export async function GET() {
  const { user, perfil } = await getSesion();
  if (!user) return NextResponse.json({ ok: false, motivo: "sin_sesion" }, { status: 401, headers: SIN_CACHE });
  if (!perfil?.activo) return NextResponse.json({ ok: false, motivo: "desactivado" }, { status: 403, headers: SIN_CACHE });
  return NextResponse.json({ ok: true, userId: user.id, nombre: perfil.nombre }, { headers: SIN_CACHE });
}
