import AppHeader from "@/components/AppHeader";
import { requireArea } from "@/lib/auth";

export default async function EscanearLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireArea("escanear");
  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-xl px-3 py-5">{children}</main>
    </>
  );
}
