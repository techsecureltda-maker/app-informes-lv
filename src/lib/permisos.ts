import type { Usuario } from "@/lib/types";

/** Perfiles de usuario (columna usuarios.perfil, migración 005). */
export type Perfil = "superusuario" | "jefe_tecnico" | "administrativo" | "oficina" | "tecnico";

export const PERFILES: { valor: Perfil; nombre: string; desc: string }[] = [
  { valor: "superusuario", nombre: "Superusuario", desc: "Todo: usuarios, permisos, firma del Gerente y todo lo demás." },
  { valor: "jefe_tecnico", nombre: "Jefe técnico", desc: "Revisa, corrige, devuelve y aprueba informes, reenvía correos y ve todo. No gestiona usuarios." },
  { valor: "administrativo", nombre: "Administrativo", desc: "Clientes, órdenes, informes nuevos y reenvío de correos. Aprueba solo como respaldo." },
  { valor: "oficina", nombre: "Oficina", desc: "Clientes, órdenes e informes nuevos. No aprueba ni reenvía." },
  { valor: "tecnico", nombre: "Técnico", desc: "Sus visitas y sus informes." },
];

export const nombrePerfil = (p: Perfil) => PERFILES.find((x) => x.valor === p)?.nombre ?? p;

/** Perfil del usuario. Si aún no se ejecuta la migración 005, se deduce del rol antiguo. */
export function perfilDe(u: Pick<Usuario, "perfil" | "rol">): Perfil {
  if (u.perfil) return u.perfil;
  return u.rol === "admin" ? "superusuario" : u.rol === "oficina" ? "oficina" : "tecnico";
}

/** Secciones de la app y qué perfiles entran a cada una. */
export const AREAS = {
  /** Panel de informes, revisión (solo lectura si no aprueba) e historial. */
  informes: ["superusuario", "jefe_tecnico", "administrativo", "oficina"],
  /** Órdenes y clientes. */
  ordenes: ["superusuario", "jefe_tecnico", "administrativo", "oficina"],
  /** Llenar informes (formulario de terreno). */
  redactar: ["tecnico", "superusuario", "jefe_tecnico", "administrativo", "oficina"],
  /** Inventario: activos con QR, productos, etiquetas y guías. */
  inventario: ["superusuario", "jefe_tecnico", "administrativo", "oficina"],
  /** Escanear QR (salida/retorno en sus órdenes). */
  escanear: ["tecnico", "superusuario", "jefe_tecnico", "administrativo", "oficina"],
  /** Usuarios, permisos y firma del Gerente. */
  usuarios: ["superusuario"],
} satisfies Record<string, Perfil[]>;
export type Area = keyof typeof AREAS;

export const puedeEntrar = (u: Pick<Usuario, "perfil" | "rol">, area: Area) =>
  (AREAS[area] as Perfil[]).includes(perfilDe(u));

/** Revisar, corregir, devolver, aprobar, enviar y anular informes. */
export function puedeAprobar(u: Pick<Usuario, "perfil" | "rol" | "puede_aprobar">) {
  const p = perfilDe(u);
  return p === "superusuario" || p === "jefe_tecnico" || (p === "administrativo" && !!u.puede_aprobar);
}

/** Reenviar por correo un informe ya enviado al cliente. */
export function puedeReenviar(u: Pick<Usuario, "perfil" | "rol">) {
  return ["superusuario", "jefe_tecnico", "administrativo"].includes(perfilDe(u));
}

/** Página de inicio según el perfil. */
export function inicioPorPerfil(u: Pick<Usuario, "perfil" | "rol">): string {
  const p = perfilDe(u);
  if (p === "tecnico") return "/tecnico";
  if (p === "administrativo" || p === "oficina") return "/oficina";
  return "/admin";
}
