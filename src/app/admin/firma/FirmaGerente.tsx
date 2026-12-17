"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import SignaturePad, { type SignaturePadHandle } from "@/components/SignaturePad";

export default function FirmaGerente({ userId, firmaUrl }: { userId: string; firmaUrl: string | null }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pad = useRef<SignaturePadHandle>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function guardar(blob: Blob | null | undefined, ext: "png" | "jpg") {
    if (!blob) return setMsg("Dibuja tu firma o elige un archivo.");
    setBusy(true);
    const path = `usuarios/${userId}/firma.${ext}`;
    const up = await supabase.storage.from("firmas").upload(path, blob, { upsert: true, contentType: ext === "png" ? "image/png" : "image/jpeg" });
    if (up.error) { setBusy(false); return setMsg(up.error.message); }
    const { error } = await supabase.from("usuarios").update({ firma_path: path }).eq("id", userId);
    setBusy(false);
    setMsg(error ? error.message : "Firma guardada.");
    router.refresh();
  }

  return (
    <div className="card mt-4">
      <SignaturePad ref={pad} initialUrl={firmaUrl} label="Firme aquí" />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn" disabled={busy} onClick={async () => guardar(await pad.current?.toBlob(), "png")}>Guardar firma dibujada</button>
        <label className="btn-ghost cursor-pointer">
          Subir imagen
          <input type="file" accept="image/png,image/jpeg" className="sr-only"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) guardar(f, f.type === "image/png" ? "png" : "jpg"); }} />
        </label>
        {msg && <span className="font-semibold text-navy">{msg}</span>}
      </div>
    </div>
  );
}
