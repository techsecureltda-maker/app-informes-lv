"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertRol } from "@/lib/auth";
import { listaCorreos, num } from "@/lib/formato";

const s = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

export type EstadoForm = { error?: string; ok?: string } | null;

/** Crea o actualiza una orden de visita. Puede crear cliente, equipo y contacto en el mismo paso. */
export async function guardarOrden(_prev: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertRol(["oficina", "admin"]);
  const ordenId = s(f, "orden_id");

  // --- Cliente ---
  let clienteId = s(f, "cliente_id");
  if (s(f, "cliente_modo") === "nuevo") {
    const razon = s(f, "nc_razon_social");
    if (!razon) return { error: "Falta la razón social del cliente nuevo." };
    const { data, error } = await supabase
      .from("clientes")
      .insert({
        razon_social: razon.toUpperCase(),
        rut: s(f, "nc_rut"),
        direccion: s(f, "nc_direccion"),
        comuna: s(f, "nc_comuna"),
        telefono: s(f, "nc_telefono"),
        email: s(f, "nc_email"),
      })
      .select("id")
      .single();
    if (error) return { error: `No se pudo crear el cliente: ${error.message}` };
    clienteId = data.id;
  }
  if (!clienteId) return { error: "Selecciona o crea un cliente." };

  // --- Equipo ---
  let equipoId = s(f, "equipo_id");
  if (s(f, "equipo_modo") === "nuevo") {
    const { data, error } = await supabase
      .from("equipos")
      .insert({
        cliente_id: clienteId,
        tipo: s(f, "ne_tipo") ?? "grupo_electrogeno",
        marca: s(f, "ne_marca"),
        modelo: s(f, "ne_modelo"),
        numero_serie: s(f, "ne_serie"),
        potencia_kva: num(f.get("ne_kva")),
        ubicacion: s(f, "ne_ubicacion"),
        descripcion: s(f, "ne_descripcion"),
      })
      .select("id")
      .single();
    if (error) return { error: `No se pudo crear el equipo: ${error.message}` };
    equipoId = data.id;
  }

  // --- Contacto (AT.) ---
  let contactoId = s(f, "contacto_id");
  if (s(f, "contacto_modo") === "nuevo") {
    const nombre = s(f, "nk_nombre");
    if (nombre) {
      const { data, error } = await supabase
        .from("contactos_cliente")
        .insert({
          cliente_id: clienteId,
          tratamiento: s(f, "nk_tratamiento"),
          nombre,
          telefono: s(f, "nk_telefono"),
          email: s(f, "nk_email") ?? s(f, "email_cliente"),
        })
        .select("id")
        .single();
      if (error) return { error: `No se pudo crear el contacto: ${error.message}` };
      contactoId = data.id;
    } else contactoId = null;
  }

  const correos = listaCorreos(s(f, "email_cliente"));
  if (!correos.length) return { error: "Registra al menos un correo válido del cliente." };
  const fecha = s(f, "fecha_programada");
  if (!fecha) return { error: "Indica la fecha de la visita." };

  const fila = {
    cliente_id: clienteId,
    equipo_id: equipoId,
    contacto_id: contactoId,
    tipo_servicio: s(f, "tipo_servicio") ?? "mantencion_mecanica",
    descripcion: s(f, "descripcion"),
    direccion_visita: s(f, "direccion_visita"),
    fecha_programada: fecha,
    hora_programada: s(f, "hora_programada"),
    tecnico_id: s(f, "tecnico_id"),
    notas_oficina: s(f, "notas_oficina"),
    email_cliente: correos.join(", "),
  };

  if (ordenId) {
    const { error } = await supabase.from("ordenes_visita").update(fila).eq("id", ordenId);
    if (error) return { error: error.message };
    // Si el informe aún está con el técnico, actualiza también el correo de destino.
    // (En revisión lo corrige quien aprueba, desde la pantalla de revisión.)
    await supabase
      .from("informes_tecnicos")
      .update({ atencion_email: fila.email_cliente })
      .eq("orden_id", ordenId)
      .in("estado", ["borrador", "observado"]);
  } else {
    const { error } = await supabase.from("ordenes_visita").insert(fila);
    if (error) return { error: error.message };
  }
  revalidatePath("/oficina");
  redirect("/oficina?ok=1");
}

export async function cancelarOrden(f: FormData) {
  const { supabase } = await assertRol(["oficina", "admin"]);
  const id = String(f.get("orden_id"));
  await supabase.from("ordenes_visita").update({ estado: "cancelada" }).eq("id", id);
  revalidatePath("/oficina");
  redirect("/oficina");
}

export async function guardarCliente(_prev: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertRol(["oficina", "admin"]);
  const id = s(f, "id");
  const razon = s(f, "razon_social");
  if (!razon) return { error: "La razón social es obligatoria." };
  const fila = {
    razon_social: razon.toUpperCase(),
    rut: s(f, "rut"),
    nombre_fantasia: s(f, "nombre_fantasia"),
    giro: s(f, "giro"),
    direccion: s(f, "direccion"),
    comuna: s(f, "comuna"),
    ciudad: s(f, "ciudad") ?? "Santiago",
    telefono: s(f, "telefono"),
    email: s(f, "email"),
    notas: s(f, "notas"),
  };
  if (id) {
    const { error } = await supabase.from("clientes").update(fila).eq("id", id);
    if (error) return { error: error.message };
    revalidatePath(`/oficina/clientes/${id}`);
    return { ok: "Cliente guardado." };
  }
  const { data, error } = await supabase.from("clientes").insert(fila).select("id").single();
  if (error) return { error: error.message.includes("duplicate") ? "Ya existe un cliente con ese RUT." : error.message };
  redirect(`/oficina/clientes/${data.id}`);
}

export async function agregarEquipo(_prev: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertRol(["oficina", "admin"]);
  const clienteId = String(f.get("cliente_id"));
  const { error } = await supabase.from("equipos").insert({
    cliente_id: clienteId,
    tipo: s(f, "tipo") ?? "grupo_electrogeno",
    marca: s(f, "marca"),
    modelo: s(f, "modelo"),
    numero_serie: s(f, "numero_serie"),
    potencia_kva: num(f.get("potencia_kva")),
    tension_v: num(f.get("tension_v")),
    ubicacion: s(f, "ubicacion"),
    descripcion: s(f, "descripcion"),
  });
  if (error) return { error: error.message };
  revalidatePath(`/oficina/clientes/${clienteId}`);
  return { ok: "Equipo agregado." };
}

export async function agregarContacto(_prev: EstadoForm, f: FormData): Promise<EstadoForm> {
  const { supabase } = await assertRol(["oficina", "admin"]);
  const clienteId = String(f.get("cliente_id"));
  const nombre = s(f, "nombre");
  if (!nombre) return { error: "Falta el nombre del contacto." };
  const { error } = await supabase.from("contactos_cliente").insert({
    cliente_id: clienteId,
    tratamiento: s(f, "tratamiento"),
    nombre,
    cargo: s(f, "cargo"),
    telefono: s(f, "telefono"),
    email: s(f, "email"),
    es_principal: f.get("es_principal") === "on",
  });
  if (error) return { error: error.message };
  revalidatePath(`/oficina/clientes/${clienteId}`);
  return { ok: "Contacto agregado." };
}
