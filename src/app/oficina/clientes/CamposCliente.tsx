import type { Cliente } from "@/lib/types";

export default function CamposCliente({ c }: { c?: Cliente | null }) {
  return (
    <div className="grid gap-x-3 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="sm:col-span-2"><label className="lbl">Razón social *</label><input className="inp" name="razon_social" defaultValue={c?.razon_social ?? ""} required /></div>
      <div><label className="lbl">RUT</label><input className="inp" name="rut" defaultValue={c?.rut ?? ""} /></div>
      <div><label className="lbl">Nombre de fantasía</label><input className="inp" name="nombre_fantasia" defaultValue={c?.nombre_fantasia ?? ""} /></div>
      <div><label className="lbl">Giro</label><input className="inp" name="giro" defaultValue={c?.giro ?? ""} /></div>
      <div><label className="lbl">Teléfono</label><input className="inp" name="telefono" defaultValue={c?.telefono ?? ""} /></div>
      <div><label className="lbl">Dirección</label><input className="inp" name="direccion" defaultValue={c?.direccion ?? ""} /></div>
      <div><label className="lbl">Comuna</label><input className="inp" name="comuna" defaultValue={c?.comuna ?? ""} /></div>
      <div><label className="lbl">Ciudad</label><input className="inp" name="ciudad" defaultValue={c?.ciudad ?? "Santiago"} /></div>
      <div><label className="lbl">Correo general</label><input className="inp" type="email" name="email" defaultValue={c?.email ?? ""} /></div>
      <div className="sm:col-span-2"><label className="lbl">Notas</label><textarea className="inp" name="notas" defaultValue={c?.notas ?? ""} /></div>
    </div>
  );
}
