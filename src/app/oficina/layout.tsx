import AppHeader from "@/components/AppHeader";
import { requireRol } from "@/lib/auth";

export default async function OficinaLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireRol(["oficina", "admin"]);
  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
