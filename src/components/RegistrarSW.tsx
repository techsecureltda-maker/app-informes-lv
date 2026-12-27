"use client";
import { useEffect } from "react";

/** Registra el service worker del modo terreno (solo en producción y HTTPS/localhost). */
export default function RegistrarSW() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      if (location.pathname === "/terreno") reg.active?.postMessage("actualizar-terreno");
    }).catch(() => {});
  }, []);
  return null;
}
