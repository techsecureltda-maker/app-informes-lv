import Link from "next/link";
import AppHeader from "@/components/AppHeader";
import { requireArea } from "@/lib/auth";

export default async function InventarioLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireArea("inventario");
  const tabs = [
    { href: "/inventario", label: "Equipos y cables (QR)" },
    { href: "/inventario/productos", label: "Productos y stock" },
    { href: "/inventario/nuevo", label: "+ Nuevo equipo / cable" },
    { href: "/escanear", label: "Escanear" },
  ];
  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-7xl px-4 py-6 print:m-0 print:max-w-none print:p-0">
        <nav className="mb-5 flex flex-wrap gap-2 print:hidden">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} className="btn-ghost min-h-10 px-4 text-sm">{t.label}</Link>
          ))}
        </nav>
        {children}
      </main>
    </>
  );
}
