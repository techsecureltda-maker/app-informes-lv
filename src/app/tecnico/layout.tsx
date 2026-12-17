import AppHeader from "@/components/AppHeader";
import { requireArea } from "@/lib/auth";

export default async function TecnicoLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireArea("redactar");
  return (
    <>
      <AppHeader perfil={perfil} />
      {children}
    </>
  );
}
