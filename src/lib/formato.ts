const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** "2026-12-09" -> "9 de diciembre de 2026" */
export function fechaLarga(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return `${d} de ${MESES[m - 1]} de ${y}`;
}

/** "2026-12-09" -> "09-12-2026" */
export function fechaCorta(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}

/** Fecha de hoy en Chile, formato ISO (yyyy-mm-dd). */
export function hoyChile(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function fmtNum(n: number | null | undefined, dec = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return n.toLocaleString("es-CL", { maximumFractionDigits: dec });
}

export function numeroInforme(numero: number | null, anio: number): string {
  return numero ? `${String(numero).padStart(3, "0")}/${anio}` : `(por asignar)/${anio}`;
}

export function numeroOrden(n: number): string {
  return `OV-${String(n).padStart(4, "0")}`;
}

/** Separa una lista de correos escrita a mano. */
export function listaCorreos(s: string | null | undefined): string[] {
  return (s ?? "")
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
}

/** Timestamp -> "17-12-2026 17:28" en hora de Chile. */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("es-CL", {
      timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}
