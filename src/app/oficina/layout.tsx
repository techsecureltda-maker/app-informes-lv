import AppHeader from "@/components/AppHeader";
import { requireArea } from "@/lib/auth";

export default async function OficinaLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireArea("ordenes");
  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </>
  );
}
