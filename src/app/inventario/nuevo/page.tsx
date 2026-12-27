import { requireArea } from "@/lib/auth";
import type { Juego } from "@/lib/inventario";
import NuevoActivoForm from "./NuevoActivoForm";

export default async function NuevoActivo() {
  const { supabase } = await requireArea("inventario");
  const { data } = await supabase.from("juegos_activos").select("id, codigo, nombre").eq("activo", true).order("codigo");
  return (
    <>
      <h1 className="h-display mb-2 text-4xl">Nuevo equipo o cable</h1>
      <p className="mb-4 max-w-2xl text-mut">
        Cada unidad recibe su propio código y QR. Para cables, crea todos los tramos de una vez (ej. 4 tramos de 250 MCM × 25 m)
        y agrúpalos en un juego: al escanear, la app avisa si falta algún tramo del juego.
      </p>
      <NuevoActivoForm juegos={(data ?? []) as Juego[]} />
    </>
  );
}
