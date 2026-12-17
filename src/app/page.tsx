import { redirect } from "next/navigation";
import { getSesion, inicioPorRol } from "@/lib/auth";

export default async function Home() {
  const { user, perfil } = await getSesion();
  if (!user) redirect("/login");
  if (!perfil?.activo) redirect("/pendiente");
  redirect(inicioPorRol(perfil.rol));
}
