import Image from "next/image";
import Link from "next/link";
import { type Perfil, nombrePerfil, perfilDe } from "@/lib/permisos";
import type { Usuario } from "@/lib/types";

const L = {
  informes: { href: "/admin", label: "Informes" },
  ordenes: { href: "/oficina", label: "Órdenes" },
  clientes: { href: "/oficina/clientes", label: "Clientes" },
  usuarios: { href: "/admin/usuarios", label: "Usuarios" },
  firma: { href: "/admin/firma", label: "Firma Gerente" },
  visitas: { href: "/tecnico", label: "Mis visitas" },
};

const NAV: Record<Perfil, { href: string; label: string }[]> = {
  superusuario: [L.informes, L.ordenes, L.clientes, L.usuarios, L.firma],
  jefe_tecnico: [L.informes, L.ordenes, L.clientes],
  administrativo: [L.ordenes, L.clientes, L.informes],
  oficina: [L.ordenes, L.clientes, L.informes],
  tecnico: [L.visitas],
};

export default function AppHeader({ perfil }: { perfil: Usuario }) {
  const p = perfilDe(perfil);
  const links = NAV[p] ?? [];
  return (
    <header className="bg-navy text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-3">
          <span className="rounded-md bg-white px-2 py-1">
            <Image src="/brand/logo-lv.jpg" alt="LV" width={112} height={33} />
          </span>
          <span className="h-display hidden text-xl sm:inline">Informes técnicos</span>
        </Link>
        <nav className="flex flex-1 flex-wrap gap-1">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 font-semibold text-white/85 hover:bg-white/10 hover:text-white">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-white/80">{perfil.nombre || perfil.email} <span className="text-white/55">· {nombrePerfil(p)}</span></span>
          <form action="/auth/salir" method="post">
            <button className="rounded-lg bg-white/10 px-3 py-2 font-semibold hover:bg-white/20">Salir</button>
          </form>
        </div>
      </div>
    </header>
  );
}
