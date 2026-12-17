"use client";
import { useActionState, useEffect, useRef } from "react";

type Estado = { error?: string; ok?: string } | null;

/** Formulario genérico para server actions con mensaje de error/éxito. */
export default function ActionForm({
  action,
  children,
  submit,
  className,
  resetOnOk = false,
  pendiente = "Guardando…",
}: {
  action: (prev: Estado, f: FormData) => Promise<Estado>;
  children: React.ReactNode;
  submit: string;
  className?: string;
  resetOnOk?: boolean;
  pendiente?: string;
}) {
  const [estado, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && resetOnOk) ref.current?.reset();
  }, [estado, resetOnOk]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? pendiente : submit}</button>
        {estado?.error && <span className="font-semibold text-rojo" role="alert">{estado.error}</span>}
        {estado?.ok && <span className="font-semibold text-ok">{estado.ok}</span>}
      </div>
    </form>
  );
}
