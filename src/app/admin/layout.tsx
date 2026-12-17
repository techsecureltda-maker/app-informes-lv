import AppHeader from "@/components/AppHeader";
import { requireArea } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireArea("informes");
  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </>
  );
}
