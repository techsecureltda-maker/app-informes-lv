import { redirect } from "next/navigation";
import { getSesion } from "@/lib/auth";
import { inicioPorPerfil } from "@/lib/permisos";

export default async function Pendiente() {
  const { user, perfil } = await getSesion();
  if (!user) redirect("/login");
  if (perfil?.activo) redirect(inicioPorPerfil(perfil));
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="card max-w-md text-center">
        <h1 className="h-display text-3xl">Cuenta pendiente de activación</h1>
        <p className="mt-3 text-mut">
          Tu usuario ({user.email}) existe, pero la administración aún no lo activa ni le asigna un rol.
        </p>
        <form action="/auth/salir" method="post" className="mt-5">
          <button className="btn-ghost">Cerrar sesión</button>
        </form>
      </div>
    </main>
  );
}
