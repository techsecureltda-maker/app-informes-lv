import Image from "next/image";
import { SISTEMA } from "@/lib/marca";
import LoginForm from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <Image src="/brand/logo-lv.jpg" alt="Lucio Vicencio y Cía. Ltda." width={280} height={82} className="mx-auto" priority />
        <h1 className="h-display mt-5 text-center text-3xl">{SISTEMA.nombre}</h1>
        <p className="mt-1 text-center text-sm text-mut">Ingresa con la cuenta que te dio la oficina.</p>
        <LoginForm next={next ?? "/"} />
        <p className="mt-5 text-center text-xs text-mut">
          ¿Olvidaste tu contraseña? Pídele a la administración que te asigne una nueva.
        </p>
      </div>
    </main>
  );
}
