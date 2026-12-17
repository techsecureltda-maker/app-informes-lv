"use client";
import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { guardarOrden } from "../actions";
import { TIPOS_EQUIPO, TIPOS_INFORME } from "@/lib/constantes";
import type { Cliente, Contacto, Equipo, Orden, Usuario } from "@/lib/types";

type Props = {
  clientes: Pick<Cliente, "id" | "razon_social" | "direccion" | "comuna" | "email">[];
  equipos: Pick<Equipo, "id" | "cliente_id" | "marca" | "modelo" | "numero_serie" | "potencia_kva" | "tipo">[];
  contactos: Pick<Contacto, "id" | "cliente_id" | "tratamiento" | "nombre" | "email" | "es_principal">[];
  tecnicos: Pick<Usuario, "id" | "nombre" | "email">[];
  orden?: Orden | null;
};

function Toggle({ modo, set, labels }: { modo: string; set: (m: "existente" | "nuevo") => void; labels: [string, string] }) {
  return (
    <div className="mt-1 inline-flex rounded-xl bg-navy-50 p-1 text-sm font-bold">
      {(["existente", "nuevo"] as const).map((m, i) => (
        <button key={m} type="button" onClick={() => set(m)}
          className={`rounded-lg px-3 py-1.5 ${modo === m ? "bg-navy text-white" : "text-navy"}`}>{labels[i]}</button>
      ))}
    </div>
  );
}

export default function OrdenForm({ clientes, equipos, contactos, tecnicos, orden }: Props) {
  const [estado, action, pending] = useActionState(guardarOrden, null);
  const [clienteModo, setClienteModo] = useState<"existente" | "nuevo">(clientes.length ? "existente" : "nuevo");
  const [clienteId, setClienteId] = useState(orden?.cliente_id ?? "");
  const [equipoModo, setEquipoModo] = useState<"existente" | "nuevo">("existente");
  const [contactoModo, setContactoModo] = useState<"existente" | "nuevo">("existente");
  const [contactoId, setContactoId] = useState(orden?.contacto_id ?? "");
  const [email, setEmail] = useState(orden?.email_cliente ?? "");
  const [direccion, setDireccion] = useState(orden?.direccion_visita ?? "");

  // Cliente nuevo => su equipo también es nuevo.
  const eqModo = clienteModo === "nuevo" ? "nuevo" : equipoModo;
  const cliente = clientes.find((c) => c.id === clienteId);
  const eqs = useMemo(() => equipos.filter((e) => e.cliente_id === clienteId), [equipos, clienteId]);
  const cts = useMemo(() => contactos.filter((c) => c.cliente_id === clienteId), [contactos, clienteId]);

  function elegirCliente(id: string) {
    setClienteId(id);
    const c = clientes.find((x) => x.id === id);
    const principal = contactos.find((k) => k.cliente_id === id && k.es_principal) ?? contactos.find((k) => k.cliente_id === id);
    setContactoId(principal?.id ?? "");
    if (!orden) {
      setEmail(principal?.email ?? c?.email ?? "");
      setDireccion([c?.direccion, c?.comuna].filter(Boolean).join(", "));
    }
    setEquipoModo(equipos.some((e) => e.cliente_id === id) ? "existente" : "nuevo");
  }

  return (
    <form action={action} className="grid gap-4 lg:grid-cols-2">
      {orden && <input type="hidden" name="orden_id" value={orden.id} />}
      <input type="hidden" name="cliente_modo" value={clienteModo} />
      <input type="hidden" name="equipo_modo" value={eqModo} />
      <input type="hidden" name="contacto_modo" value={clienteModo === "nuevo" ? "nuevo" : contactoModo} />

      <section className="card">
        <h2 className="h-display text-2xl">1 · Cliente</h2>
        {!orden && <Toggle modo={clienteModo} set={setClienteModo} labels={["Cliente existente", "+ Nuevo cliente"]} />}
        {clienteModo === "existente" ? (
          <>
            <label className="lbl" htmlFor="cliente_id">Cliente</label>
            <select className="inp" id="cliente_id" name="cliente_id" value={clienteId} onChange={(e) => elegirCliente(e.target.value)} required>
              <option value="">Selecciona…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.razon_social}</option>)}
            </select>
          </>
        ) : (
          <div className="grid gap-x-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="lbl">Razón social *</label><input className="inp" name="nc_razon_social" required /></div>
            <div><label className="lbl">RUT</label><input className="inp" name="nc_rut" placeholder="76.123.456-7" /></div>
            <div><label className="lbl">Teléfono</label><input className="inp" name="nc_telefono" inputMode="tel" /></div>
            <div><label className="lbl">Dirección</label><input className="inp" name="nc_direccion" onChange={(e) => setDireccion(e.target.value)} /></div>
            <div><label className="lbl">Comuna</label><input className="inp" name="nc_comuna" /></div>
            <div className="sm:col-span-2"><label className="lbl">Correo general</label><input className="inp" name="nc_email" type="email" /></div>
          </div>
        )}

        <h3 className="h-display mt-6 text-xl">Destinatario del informe (AT.)</h3>
        {clienteModo === "existente" && <Toggle modo={contactoModo} set={setContactoModo} labels={["Contacto existente", "+ Nuevo contacto"]} />}
        {clienteModo === "existente" && contactoModo === "existente" ? (
          <>
            <label className="lbl" htmlFor="contacto_id">Contacto</label>
            <select className="inp" id="contacto_id" name="contacto_id" value={contactoId}
              onChange={(e) => { setContactoId(e.target.value); const k = cts.find((x) => x.id === e.target.value); if (k?.email) setEmail(k.email); }}>
              <option value="">Sin contacto</option>
              {cts.map((k) => <option key={k.id} value={k.id}>{[k.tratamiento, k.nombre].filter(Boolean).join(" ")}</option>)}
            </select>
          </>
        ) : (
          <>
            <div className="grid grid-cols-[110px_1fr] gap-x-3">
              <div><label className="lbl">Trat.</label>
                <select className="inp" name="nk_tratamiento"><option>Sr.</option><option>Sra.</option><option>Srta.</option></select></div>
              <div><label className="lbl">Nombre</label><input className="inp" name="nk_nombre" /></div>
            </div>
            <label className="lbl">Teléfono</label><input className="inp" name="nk_telefono" inputMode="tel" />
          </>
        )}
        <label className="lbl" htmlFor="email_cliente">Correo del cliente para enviar el informe *</label>
        <input className="inp" id="email_cliente" name="email_cliente" value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="nombre@cliente.cl, otro@cliente.cl" required />
        <p className="mt-1 text-xs text-mut">Puedes poner varios separados por coma. La oficina va en copia automáticamente.</p>
      </section>

      <section className="card">
        <h2 className="h-display text-2xl">2 · Equipo</h2>
        {clienteModo === "existente" && <Toggle modo={equipoModo} set={setEquipoModo} labels={["Equipo existente", "+ Nuevo equipo"]} />}
        {eqModo === "existente" ? (
          <>
            <label className="lbl" htmlFor="equipo_id">Equipo</label>
            <select className="inp" id="equipo_id" name="equipo_id" defaultValue={orden?.equipo_id ?? ""}>
              <option value="">{clienteId ? (eqs.length ? "Selecciona…" : "Este cliente no tiene equipos") : "Primero elige el cliente"}</option>
              {eqs.map((e) => (
                <option key={e.id} value={e.id}>
                  {[e.marca, e.modelo, e.potencia_kva ? `${e.potencia_kva} kVA` : null, e.numero_serie ? `S/N ${e.numero_serie}` : null].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </>
        ) : (
          <div className="grid gap-x-3 sm:grid-cols-2">
            <div><label className="lbl">Tipo</label>
              <select className="inp" name="ne_tipo">{Object.entries(TIPOS_EQUIPO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div><label className="lbl">Marca</label><input className="inp" name="ne_marca" placeholder="Cummins, Doosan, CAT…" /></div>
            <div><label className="lbl">Modelo</label><input className="inp" name="ne_modelo" /></div>
            <div><label className="lbl">N° de serie</label><input className="inp" name="ne_serie" /></div>
            <div><label className="lbl">Potencia kVA</label><input className="inp" name="ne_kva" inputMode="decimal" /></div>
            <div><label className="lbl">Ubicación</label><input className="inp" name="ne_ubicacion" /></div>
            <div className="sm:col-span-2"><label className="lbl">Descripción</label><input className="inp" name="ne_descripcion" placeholder="Generador respaldo edificio" /></div>
          </div>
        )}

        <h2 className="h-display mt-6 text-2xl">3 · Visita</h2>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="lbl" htmlFor="tipo_servicio">Tipo de servicio</label>
            <select className="inp" id="tipo_servicio" name="tipo_servicio" defaultValue={orden?.tipo_servicio ?? "mantencion_mecanica"}>
              {Object.entries(TIPOS_INFORME).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></div>
          <div><label className="lbl" htmlFor="fecha_programada">Fecha *</label>
            <input className="inp" type="date" id="fecha_programada" name="fecha_programada" defaultValue={orden?.fecha_programada ?? ""} required /></div>
          <div><label className="lbl" htmlFor="hora_programada">Hora</label>
            <input className="inp" type="time" id="hora_programada" name="hora_programada" defaultValue={orden?.hora_programada?.slice(0, 5) ?? ""} /></div>
          <div className="sm:col-span-2"><label className="lbl" htmlFor="tecnico_id">Técnico asignado *</label>
            <select className="inp" id="tecnico_id" name="tecnico_id" defaultValue={orden?.tecnico_id ?? ""} required>
              <option value="">Selecciona…</option>
              {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nombre || t.email}</option>)}
            </select></div>
          <div className="sm:col-span-2"><label className="lbl" htmlFor="direccion_visita">Dirección de la visita</label>
            <input className="inp" id="direccion_visita" name="direccion_visita" value={direccion} onChange={(e) => setDireccion(e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="lbl" htmlFor="descripcion">Trabajo a realizar</label>
            <textarea className="inp" id="descripcion" name="descripcion" defaultValue={orden?.descripcion ?? ""} placeholder="Mantención 250 h, cambio de filtros y prueba con carga" /></div>
          <div className="sm:col-span-2"><label className="lbl" htmlFor="notas_oficina">Notas para el técnico</label>
            <textarea className="inp" id="notas_oficina" name="notas_oficina" defaultValue={orden?.notas_oficina ?? ""} placeholder="Preguntar por conserje. Llevar banco de carga." /></div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
        <button className="btn" disabled={pending}>{pending ? "Guardando…" : orden ? "Guardar cambios" : "Crear orden de visita"}</button>
        <Link href="/oficina" className="btn-ghost">Volver</Link>
        {estado?.error && <p className="font-semibold text-rojo" role="alert">{estado.error}</p>}
        {cliente && <span className="text-sm text-mut">Cliente: {cliente.razon_social}</span>}
      </div>
    </form>
  );
}
