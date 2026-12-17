import { requireArea } from "@/lib/auth";
import ActionForm from "@/components/ActionForm";
import { actualizarUsuario, crearUsuario } from "./actions";
import { PERFILES, nombrePerfil, perfilDe } from "@/lib/permisos";
import type { Usuario } from "@/lib/types";

export default async function Usuarios() {
  const { supabase } = await requireArea("usuarios");
  const { data } = await supabase.from("usuarios").select("*").order("activo", { ascending: false }).order("nombre");
  const usuarios = (data ?? []) as Usuario[];
  const hayServiceRole = !!process.env.SUPABASE_SERVICE_ROLE_KEY;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div>
        <h1 className="h-display text-4xl">Usuarios</h1>
        <p className="text-mut">Activa cuentas, asigna el perfil y cambia contraseñas. Marca a Don Lucio como el que <b>firma los informes</b>: su nombre y firma salen en todos los PDF, apruebe quien apruebe.</p>
        <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          {PERFILES.map((p) => <li key={p.valor}><b>{p.nombre}:</b> <span className="text-mut">{p.desc}</span></li>)}
        </ul>
        {!usuarios.some((u) => u.activo && perfilDe(u) === "jefe_tecnico") && (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 font-semibold text-amber-900">Nadie tiene perfil Jefe técnico: asígnalo a Don Lucio y Roberto.</p>
        )}
        {!usuarios.some((u) => u.es_firmante) && (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 font-semibold text-amber-900">Nadie está marcado como firmante: los PDF saldrán sin firma del Gerente.</p>
        )}
        <div className="mt-4 space-y-3">
          {usuarios.map((u) => (
            <details key={u.id} className="card" open={!u.activo}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                <b className="text-lg">{u.nombre || u.email}</b>
                <span className="text-sm text-mut">{u.email}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${u.activo ? "bg-emerald-50 text-ok ring-emerald-300" : "bg-amber-50 text-amber-800 ring-amber-300"}`}>
                  {u.activo ? nombrePerfil(perfilDe(u)) : "Pendiente de activar"}
                </span>
                {u.puede_aprobar && perfilDe(u) === "administrativo" && <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">Aprobador de respaldo</span>}
                {u.es_firmante && <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-bold text-white">Firma los informes</span>}
              </summary>
              <ActionForm action={actualizarUsuario} submit="Guardar">
                <input type="hidden" name="id" value={u.id} />
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <div><label className="lbl">Nombre</label><input className="inp" name="nombre" defaultValue={u.nombre} /></div>
                  <div><label className="lbl">Perfil</label>
                    <select className="inp" name="perfil" defaultValue={perfilDe(u)}>{PERFILES.map((p) => <option key={p.valor} value={p.valor}>{p.nombre}</option>)}</select></div>
                  <div><label className="lbl">Cargo (sale en el PDF)</label><input className="inp" name="cargo" defaultValue={u.cargo ?? ""} placeholder="Técnico electromecánico / GERENTE GENERAL" /></div>
                  <div><label className="lbl">Título</label><input className="inp" name="titulo" defaultValue={u.titulo ?? ""} /></div>
                  <div><label className="lbl">Teléfono</label><input className="inp" name="telefono" defaultValue={u.telefono ?? ""} /></div>
                  {hayServiceRole && <div><label className="lbl">Nueva contraseña (opcional)</label><input className="inp" name="nueva_password" type="password" autoComplete="new-password" /></div>}
                  <label className="mt-4 flex items-center gap-2 font-semibold"><input type="checkbox" name="activo" defaultChecked={u.activo} className="size-5" /> Cuenta activa</label>
                  <label className="mt-4 flex items-center gap-2 font-semibold sm:col-span-2"><input type="checkbox" name="es_firmante" defaultChecked={!!u.es_firmante} className="size-5" /> Firma todos los informes (Gerente General). Solo puede haber uno.</label>
                  <label className="mt-2 flex items-center gap-2 font-semibold sm:col-span-2"><input type="checkbox" name="puede_aprobar" defaultChecked={!!u.puede_aprobar} className="size-5" /> Aprobador de respaldo (solo perfil Administrativo): puede aprobar cuando los jefes no alcanzan.</label>
                </div>
              </ActionForm>
            </details>
          ))}
        </div>
      </div>
      <aside className="card h-fit">
        <h2 className="h-display text-2xl">Crear usuario</h2>
        {hayServiceRole ? (
          <ActionForm action={crearUsuario} submit="Crear usuario" resetOnOk>
            <label className="lbl">Nombre</label><input className="inp" name="nombre" required />
            <label className="lbl">Correo</label><input className="inp" name="email" type="email" required />
            <label className="lbl">Perfil</label>
            <select className="inp" name="perfil" defaultValue="tecnico">{PERFILES.map((p) => <option key={p.valor} value={p.valor}>{p.nombre}</option>)}</select>
            <label className="lbl">Cargo</label><input className="inp" name="cargo" placeholder="Técnico electromecánico" />
            <label className="lbl">Teléfono</label><input className="inp" name="telefono" />
            <label className="lbl">Contraseña inicial (mín. 8)</label><input className="inp" name="password" type="text" required minLength={8} />
          </ActionForm>
        ) : (
          <p className="mt-2 text-mut">
            Para crear usuarios desde aquí agrega <code>SUPABASE_SERVICE_ROLE_KEY</code> en las variables de entorno. Mientras tanto, créalos en Supabase &gt; Authentication &gt; Users y actívalos en esta página.
          </p>
        )}
      </aside>
    </div>
  );
}
