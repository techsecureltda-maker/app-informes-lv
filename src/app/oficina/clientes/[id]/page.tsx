import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import ActionForm from "@/components/ActionForm";
import CamposCliente from "../CamposCliente";
import { agregarContacto, agregarEquipo, guardarCliente } from "../../actions";
import { TIPOS_EQUIPO } from "@/lib/constantes";
import { fechaHora, fmtNum } from "@/lib/formato";
import Link from "next/link";
import type { Cliente, Contacto, Equipo } from "@/lib/types";

export default async function ClienteDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireArea("ordenes");
  const [c, eq, ct] = await Promise.all([
    supabase.from("clientes").select("*").eq("id", id).maybeSingle<Cliente>(),
    supabase.from("equipos").select("*").eq("cliente_id", id).order("marca"),
    supabase.from("contactos_cliente").select("*").eq("cliente_id", id).order("nombre"),
  ]);
  if (!c.data) notFound();
  const { data: enFaena } = await supabase.from("activos").select("id, codigo, nombre, estado, modo_salida, estado_desde").eq("cliente_id", id).order("codigo");
  const equipos = (eq.data ?? []) as Equipo[];
  const contactos = (ct.data ?? []) as Contacto[];

  return (
    <>
      <h1 className="h-display mb-4 text-4xl">{c.data.razon_social}</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h-display text-2xl">Datos del cliente</h2>
          <ActionForm action={guardarCliente} submit="Guardar"><CamposCliente c={c.data} /></ActionForm>
        </section>

        <div className="space-y-6">
          <section className="card">
            <h2 className="h-display text-2xl">Equipos LV en terreno</h2>
            <ul className="mt-2 divide-y divide-line">
              {((enFaena ?? []) as { id: string; codigo: string; nombre: string; estado: string; modo_salida: string | null; estado_desde: string }[]).map((a) => (
                <li key={a.id} className="py-2">
                  <Link className="font-mono font-bold text-navy underline" href={`/a/${a.codigo}`}>{a.codigo}</Link> · {a.nombre}
                  <div className="text-sm text-mut">{a.estado === "extraviado" ? "Extraviado" : a.modo_salida === "instalado" ? "Instalado" : "Arriendo"} · desde {fechaHora(a.estado_desde)}</div>
                </li>
              ))}
              {!(enFaena ?? []).length && <li className="py-2 text-mut">Ninguno.</li>}
            </ul>
          </section>
          <section className="card">
            <h2 className="h-display text-2xl">Equipos</h2>
            <ul className="mt-2 divide-y divide-line">
              {equipos.map((e) => (
                <li key={e.id} className="py-2">
                  <b>{[e.marca, e.modelo].filter(Boolean).join(" ") || TIPOS_EQUIPO[e.tipo]}</b>
                  {e.potencia_kva ? ` · ${fmtNum(e.potencia_kva)} kVA` : ""}
                  <div className="text-sm text-mut">
                    {TIPOS_EQUIPO[e.tipo]}{e.numero_serie ? ` · S/N ${e.numero_serie}` : ""}{e.ubicacion ? ` · ${e.ubicacion}` : ""}
                    {e.horometro_actual ? ` · ${fmtNum(e.horometro_actual)} h` : ""}
                  </div>
                </li>
              ))}
              {!equipos.length && <li className="py-2 text-mut">Sin equipos.</li>}
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer font-bold text-navy">+ Agregar equipo</summary>
              <ActionForm action={agregarEquipo} submit="Agregar equipo" resetOnOk>
                <input type="hidden" name="cliente_id" value={id} />
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <div><label className="lbl">Tipo</label><select className="inp" name="tipo">{Object.entries(TIPOS_EQUIPO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
                  <div><label className="lbl">Marca</label><input className="inp" name="marca" /></div>
                  <div><label className="lbl">Modelo</label><input className="inp" name="modelo" /></div>
                  <div><label className="lbl">N° de serie</label><input className="inp" name="numero_serie" /></div>
                  <div><label className="lbl">Potencia kVA</label><input className="inp" name="potencia_kva" inputMode="decimal" /></div>
                  <div><label className="lbl">Tensión V</label><input className="inp" name="tension_v" inputMode="decimal" /></div>
                  <div><label className="lbl">Ubicación</label><input className="inp" name="ubicacion" /></div>
                  <div><label className="lbl">Descripción</label><input className="inp" name="descripcion" /></div>
                </div>
              </ActionForm>
            </details>
          </section>

          <section className="card">
            <h2 className="h-display text-2xl">Contactos (AT.)</h2>
            <ul className="mt-2 divide-y divide-line">
              {contactos.map((k) => (
                <li key={k.id} className="py-2">
                  <b>{[k.tratamiento, k.nombre].filter(Boolean).join(" ")}</b>{k.es_principal ? " · principal" : ""}
                  <div className="text-sm text-mut">{[k.cargo, k.telefono, k.email].filter(Boolean).join(" · ")}</div>
                </li>
              ))}
              {!contactos.length && <li className="py-2 text-mut">Sin contactos.</li>}
            </ul>
            <details className="mt-3">
              <summary className="cursor-pointer font-bold text-navy">+ Agregar contacto</summary>
              <ActionForm action={agregarContacto} submit="Agregar contacto" resetOnOk>
                <input type="hidden" name="cliente_id" value={id} />
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <div><label className="lbl">Tratamiento</label><select className="inp" name="tratamiento"><option>Sr.</option><option>Sra.</option><option>Srta.</option></select></div>
                  <div><label className="lbl">Nombre *</label><input className="inp" name="nombre" required /></div>
                  <div><label className="lbl">Cargo</label><input className="inp" name="cargo" /></div>
                  <div><label className="lbl">Teléfono</label><input className="inp" name="telefono" /></div>
                  <div className="sm:col-span-2"><label className="lbl">Correo</label><input className="inp" type="email" name="email" /></div>
                  <label className="mt-3 flex items-center gap-2 font-semibold"><input type="checkbox" name="es_principal" className="size-5" /> Contacto principal</label>
                </div>
              </ActionForm>
            </details>
          </section>
        </div>
      </div>
    </>
  );
}
