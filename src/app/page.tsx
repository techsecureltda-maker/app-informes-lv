import { redirect } from "next/navigation";
import { getSesion } from "@/lib/auth";
import { inicioPorPerfil } from "@/lib/permisos";

export default async function Home() {
  const { user, perfil } = await getSesion();
  if (!user) redirect("/login");
  if (!perfil?.activo) redirect("/pendiente");
  redirect(inicioPorPerfil(perfil));
}
