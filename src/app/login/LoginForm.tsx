"use client";
import { useActionState } from "react";
import { iniciarSesion } from "./actions";

export default function LoginForm({ next }: { next: string }) {
  const [error, action, pending] = useActionState(iniciarSesion, null);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="next" value={next} />
      <label className="lbl" htmlFor="email">Correo</label>
      <input className="inp" id="email" name="email" type="email" autoComplete="email" required />
      <label className="lbl" htmlFor="password">Contraseña</label>
      <input className="inp" id="password" name="password" type="password" autoComplete="current-password" required />
      {error && <p className="pt-2 text-sm font-semibold text-rojo" role="alert">{error}</p>}
      <div className="pt-4">
        <button className="btn w-full" disabled={pending}>{pending ? "Ingresando…" : "Ingresar"}</button>
      </div>
    </form>
  );
}
