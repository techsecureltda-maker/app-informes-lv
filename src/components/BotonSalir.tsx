"use client";
import { borrarTodo } from "@/lib/terreno/almacen";

/** Cerrar sesión borra también todo lo guardado en el teléfono (modo terreno). */
export default function BotonSalir() {
  return (
    <form
      action="/auth/salir"
      method="post"
      onSubmit={async (e) => {
        const form = e.currentTarget;
        e.preventDefault();
        try {
          await borrarTodo();
          navigator.serviceWorker?.controller?.postMessage("borrar-cache");
        } finally {
          form.submit();
        }
      }}
    >
      <button className="rounded-lg bg-white/10 px-3 py-2 font-semibold hover:bg-white/20">Salir</button>
    </form>
  );
}
