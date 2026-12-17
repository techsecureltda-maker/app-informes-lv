import Link from "next/link";
import { requireRol } from "@/lib/auth";
import ActionForm from "@/components/ActionForm";
import CamposCliente from "./CamposCliente";
import { guardarCliente } from "../actions";
import type { Cliente } from "@/lib/types";

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase } = await requireRol(["oficina", "admin"]);
  const { q } = await searchParams;
  let query = supabase.from("clientes").select("*").order("razon_social").limit(500);
  if (q) query = query.or(`razon_social.ilike.%${q.replace(/[%,()]/g, "")}%,rut.ilike.%${q.replace(/[%,()]/g, "")}%`);
  const { data } = await query;
  const clientes = (data ?? []) as Cliente[];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
      <div>
        <h1 className="h-display text-4xl">Clientes</h1>
        <form className="mt-4 flex gap-2">
          <input className="inp" name="q" defaultValue={q} placeholder="Buscar por nombre o RUT" />
          <button className="btn-ghost">Buscar</button>
        </form>
        <div className="card mt-4 overflow-x-auto p-0">
          <table className="tabla">
            <thead><tr><th>Cliente</th><th>RUT</th><th>Comuna</th><th>Correo</th></tr></thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/oficina/clientes/${c.id}`} className="font-bold text-navy hover:underline">{c.razon_social}</Link></td>
                  <td>{c.rut}</td><td>{c.comuna}</td><td className="break-all">{c.email}</td>
                </tr>
              ))}
              {!clientes.length && <tr><td colSpan={4} className="py-8 text-center text-mut">Sin clientes.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <aside className="card h-fit">
        <h2 className="h-display text-2xl">Nuevo cliente</h2>
        <ActionForm action={guardarCliente} submit="Crear cliente">
          <CamposCliente />
        </ActionForm>
      </aside>
    </div>
  );
}
