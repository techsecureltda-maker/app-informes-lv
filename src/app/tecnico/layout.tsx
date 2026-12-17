import AppHeader from "@/components/AppHeader";
import { requireRol } from "@/lib/auth";

export default async function TecnicoLayout({ children }: { children: React.ReactNode }) {
  const { perfil } = await requireRol(["tecnico", "admin"]);
  return (
    <>
      <AppHeader perfil={perfil} />
      {children}
    </>
  );
}
