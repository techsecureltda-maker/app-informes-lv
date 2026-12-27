/**
 * Nombre del sistema. Se usa en el ingreso, el encabezado y el título de la pestaña.
 * Si cambia, hay que cambiarlo también en public/manifest.webmanifest (nombre de la
 * app instalada en el celular) y en public/sw.js (aviso sin conexión), que son
 * archivos estáticos y no pueden leer esta constante.
 */
export const SISTEMA = {
  nombre: "Sistema LV",
  descripcion: "Órdenes de visita, informes técnicos e inventario de Lucio Vicencio y Cía. Ltda.",
};
