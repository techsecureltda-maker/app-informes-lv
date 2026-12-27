import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import AppHeader from "@/components/AppHeader";
import { getSesion } from "@/lib/auth";
import { EMPRESA } from "@/lib/constantes";
import { puedeEntrar } from "@/lib/permisos";
import { RE_CODIGO, type Activo, type Producto } from "@/lib/inventario";
import FichaActivo from "./FichaActivo";
import FichaProducto from "./FichaProducto";

export const metadata: Metadata = { title: "Equipo · Lucio Vicencio", robots: { index: false, follow: false } };

export default async function PaginaQR({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = decodeURIComponent((await params).codigo).toUpperCase();
  const valido = RE_CODIGO.test(codigo);
  const { supabase, user, perfil } = await getSesion();

  // Sin sesión (o usuario desactivado): solo nombre y propiedad.
  if (!user || !perfil?.activo) {
    const { data } = valido ? await supabase.rpc("activo_publico", { p_codigo: codigo }) : { data: null };
    const fila = (data as { codigo: string; nombre: string }[] | null)?.[0];
    return (
      <main className="grid min-h-screen place-items-center bg-navy px-4 py-10">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
          <Image src="/brand/logo-lv.jpg" alt={EMPRESA.razonSocial} width={240} height={70} className="mx-auto" />
          {fila ? (
            <>
              <p className="mt-5 font-mono text-lg font-bold">{fila.codigo}</p>
              <h1 className="h-display mt-1 text-3xl">{fila.nombre}</h1>
              <p className="mt-4 rounded-xl bg-navy-50 p-3 font-semibold text-navy">Propiedad de {EMPRESA.razonSocial}</p>
            </>
          ) : (
            <p className="mt-5 text-mut">Código no registrado.</p>
          )}
          <Link href={`/login?next=/a/${encodeURIComponent(codigo)}`} className="btn mt-5 w-full">Personal LV: iniciar sesión</Link>
        </div>
      </main>
    );
  }

  const [a, p] = valido
    ? await Promise.all([
        supabase.from("activos").select("*").eq("codigo", codigo).maybeSingle<Activo>(),
        supabase.from("productos").select("*").eq("codigo", codigo).maybeSingle<Producto>(),
      ])
    : [{ data: null }, { data: null }];
  const gestiona = puedeEntrar(perfil, "inventario");

  return (
    <>
      <AppHeader perfil={perfil} />
      <main className="mx-auto max-w-4xl px-3 py-5">
        {a.data ? (
          <FichaActivo activo={a.data} gestiona={gestiona} />
        ) : p.data ? (
          <FichaProducto producto={p.data} gestiona={gestiona} />
        ) : (
          <div className="card text-center">
            <p className="font-mono text-xl font-bold">{codigo}</p>
            <p className="mt-2 text-mut">Este código no está registrado en el inventario.</p>
            {gestiona && <Link className="btn mt-4" href="/inventario/nuevo">Crear equipo</Link>}
          </div>
        )}
      </main>
    </>
  );
}
