import type { Metadata } from "next";
import Terreno from "./Terreno";

export const metadata: Metadata = { title: "Terreno · LV", robots: { index: false, follow: false } };

/**
 * Pantalla del modo sin señal. Es estática (no trae datos del servidor en el
 * HTML) para que el service worker la pueda guardar: los datos vienen del
 * almacén cifrado del teléfono.
 */
export default function PaginaTerreno() {
  return <Terreno />;
}
