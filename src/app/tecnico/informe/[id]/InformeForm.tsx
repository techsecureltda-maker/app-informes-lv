"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import SignaturePad, { type SignaturePadHandle } from "@/components/SignaturePad";
import {
  CHECKLIST_RESPALDO, COLS_BANCO, LLEVA_AISLACION, LLEVA_BANCO, MOMENTOS_FOTO, PCT_CARGA, RESULTADOS, TIPOS_INFORME,
} from "@/lib/constantes";
import { referenciaBanco } from "@/lib/calculos";
import { fmtNum, num } from "@/lib/formato";
import type { Cliente, FaseAislacion, FilaBanco, Informe, ItemTrabajo, Mediciones, Resultado, TipoInforme } from "@/lib/types";

export type FotoUI = { id: string; storage_path: string; url: string; momento: keyof typeof MOMENTOS_FOTO; descripcion: string };

/** Modo terreno: en vez de subir al servidor, guarda cifrado en el teléfono. */
export type AdaptadorOffline = {
  guardarFoto(blob: Blob, momento: FotoUI["momento"]): Promise<FotoUI>;
  quitarFoto(f: FotoUI): Promise<void>;
  editarFoto(f: FotoUI, cambios: Partial<Pick<FotoUI, "momento" | "descripcion">>): Promise<void>;
  guardar(d: {
    payload: Record<string, unknown>;
    firmaTecnico: Blob | null;
    firmaCliente: Blob | null;
    borrarFirmaTecnico: boolean;
    borrarFirmaCliente: boolean;
    enviar: boolean;
  }): Promise<void>;
  onEnviado(): void;
  /** Fotos que ya están en el servidor (no se ven sin señal). */
  fotosEnServidor: number;
};

type ColBanco = (typeof COLS_BANCO)[number][0];
type FilaUI = Record<ColBanco, string>;
type FaseUI = { fase: string; resistencia_gohm: string; corriente_fuga_ma: string; dar_15: string; dar_30: string };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const FILA_VACIA = (): FilaUI => Object.fromEntries(COLS_BANCO.map(([k]) => [k, ""])) as FilaUI;

/** Reduce la foto a 1600 px y JPEG para que suba rápido con señal móvil. */
async function comprimir(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const max = 1600;
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej()), "image/jpeg", 0.82));
  } catch {
    return file;
  }
}

// Componentes de presentación fuera del formulario (si se definen adentro, React
// los vuelve a montar en cada tecla y el input pierde el foco).
function Sec({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
  <section className="card mb-3 rounded-[18px]" id={`s${n}`}>
    <h3 className="h-display mb-2 flex items-center gap-2 text-[22px]">
      <b className="inline-grid size-7 place-items-center rounded-full bg-navy font-sans text-sm text-white">{n}</b>{titulo}
    </h3>
    {children}
  </section>
  );
}

function Seg<T>({ opciones, valor, onChange }: { opciones: [T, string][]; valor: T | null; onChange: (v: T) => void }) {
  return (
  <div className="flex flex-wrap gap-1.5">
    {opciones.map(([v, l]) => (
      <button key={String(v)} type="button" aria-pressed={valor === v} onClick={() => onChange(v)}
        className={`min-h-12 flex-1 rounded-xl border-[1.5px] px-2 font-bold ${valor === v ? "border-navy bg-navy text-white" : "border-line bg-white"}`}>
        {l}
      </button>
    ))}
  </div>
  );
}

export default function InformeForm({
  informe, cliente, ordenLabel, plantillas, fotosIniciales, firmaTecnicoUrl, firmaClienteUrl, volver = "/tecnico", offline,
}: {
  offline?: AdaptadorOffline;
  /** Adónde ir después de enviar (técnico: sus visitas; oficina: órdenes). */
  volver?: string;
  informe: Informe;
  cliente: Pick<Cliente, "id" | "razon_social" | "telefono">;
  ordenLabel: string;
  plantillas: Partial<Record<TipoInforme, string[]>>;
  fotosIniciales: FotoUI[];
  firmaTecnicoUrl: string | null;
  firmaClienteUrl: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const med = informe.mediciones ?? {};
  const snap = informe.equipo_snapshot ?? {};

  // ---------- estado ----------
  const [tipo, setTipo] = useState<TipoInforme>(informe.tipo);
  const [d, setD] = useState({
    atencion_tratamiento: informe.atencion_tratamiento ?? "Sr.",
    atencion_nombre: informe.atencion_nombre ?? "",
    atencion_telefono: informe.atencion_telefono ?? "",
    atencion_email: informe.atencion_email ?? "",
    referencia: informe.referencia ?? "",
    marca: str(snap.marca),
    modelo: str(snap.modelo),
    numero_serie: str(snap.numero_serie),
    potencia_kva: str(snap.potencia_kva),
    horometro: str(informe.horometro),
    fecha_ejecucion: informe.fecha_ejecucion ?? "",
    desarrollo: informe.desarrollo ?? "",
    notas: informe.notas ?? "",
    observaciones: informe.observaciones ?? "",
    firma_cliente_nombre: informe.firma_cliente_nombre ?? informe.atencion_nombre ?? "",
    firma_cliente_rut: informe.firma_cliente_rut ?? "",
  });
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setD((x) => ({ ...x, [k]: e.target.value }));

  const [trabajos, setTrabajos] = useState<ItemTrabajo[]>(informe.trabajos_realizados ?? []);
  const [nuevoTrabajo, setNuevoTrabajo] = useState("");

  const [bancoActivo, setBancoActivo] = useState(LLEVA_BANCO.includes(informe.tipo) || !!med.banco_carga);
  const [filas, setFilas] = useState<FilaUI[]>(() =>
    PCT_CARGA.map((p) => {
      const f = med.banco_carga?.filas?.find((r) => r.carga_pct === p) as Partial<FilaBanco> | undefined;
      const out = FILA_VACIA();
      if (f) COLS_BANCO.forEach(([k]) => (out[k] = str(f[k])));
      return out;
    }),
  );
  const [factor, setFactor] = useState(str(med.banco_carga?.referencia?.factor_a_kva ?? 1.5));
  const [pctBanco, setPctBanco] = useState(str(med.banco_carga?.referencia?.pct_banco ?? 80));
  const [step, setStep] = useState(0);

  const [tensionPrueba, setTensionPrueba] = useState(str(med.aislacion?.tension_prueba_v));
  const [fases, setFases] = useState<FaseUI[]>(() =>
    (med.aislacion?.fases?.length ? med.aislacion.fases : [{ fase: "T1" }, { fase: "T2" }, { fase: "T3" }]).map((f) => {
      const x = f as Partial<FaseAislacion>;
      return { fase: str(x.fase), resistencia_gohm: str(x.resistencia_gohm), corriente_fuga_ma: str(x.corriente_fuga_ma), dar_15: str(x.dar_15), dar_30: str(x.dar_30) };
    }),
  );

  const [recs, setRecs] = useState<string[]>(informe.recomendaciones ?? []);
  const [nuevaRec, setNuevaRec] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(informe.resultado);
  const [operativo, setOperativo] = useState<boolean | null>(informe.equipo_operativo);

  const [fotos, setFotos] = useState<FotoUI[]>(fotosIniciales);
  const [subiendo, setSubiendo] = useState(0);

  const padTec = useRef<SignaturePadHandle>(null);
  const padCli = useRef<SignaturePadHandle>(null);
  const [firmaTecPath, setFirmaTecPath] = useState(informe.firma_tecnico_path);
  const [firmaCliPath, setFirmaCliPath] = useState(informe.firma_cliente_path);
  const [tecDibujada, setTecDibujada] = useState(false);
  const [cliDibujada, setCliDibujada] = useState(false);

  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const aviso = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 3200);
  };

  // ---------- derivados ----------
  const ref = referenciaBanco(num(d.potencia_kva), num(factor) ?? 1.5, num(pctBanco) ?? 80);
  const esc = ref?.escalones[step];
  const llenos = (f: FilaUI) => COLS_BANCO.filter(([k]) => f[k] !== "").length;
  const desvio = esc && esc.a > 0
    ? (["i1", "i2", "i3"] as const).map((k) => num(filas[step][k])).filter((v): v is number => v !== null && Math.abs(v - esc.a) / esc.a > 0.1)
    : [];
  /** Valor esperado para una columna del escalón actual (solo corrientes y kW). */
  const esperado = (k: string) => (!esc ? null : k.startsWith("i") ? esc.a : k === "kw" ? esc.kw : null);
  const tieneFirmaTec = tecDibujada || !!firmaTecPath;
  const progreso = [
    !!(d.atencion_nombre && d.referencia),
    !!(d.horometro || d.numero_serie),
    trabajos.some((t) => t.realizado) || !!d.desarrollo,
    (bancoActivo && filas.some((f) => llenos(f) > 0)) || fases.some((f) => f.resistencia_gohm) || !!d.desarrollo,
    !!(d.observaciones && resultado),
    fotos.length > 0,
    tieneFirmaTec,
  ];

  // ---------- acciones ----------
  function cambiarTipo(t: TipoInforme) {
    setTipo(t);
    const base = plantillas[t]?.length ? plantillas[t]! : CHECKLIST_RESPALDO[t] ?? [];
    setTrabajos((prev) => {
      const marcados = prev.filter((x) => x.realizado);
      return [...marcados, ...base.filter((b) => !marcados.some((m) => m.item === b)).map((item) => ({ item, realizado: false }))];
    });
    if (LLEVA_BANCO.includes(t)) setBancoActivo(true);
  }

  async function subirFotos(files: FileList | null) {
    if (!files?.length) return;
    const lista = [...files];
    const yaHabia = fotos.length;
    setSubiendo((n) => n + lista.length);
    for (const [idx, file] of lista.entries()) {
      try {
        const blob = await comprimir(file);
        if (offline) {
          const momentoLocal: FotoUI["momento"] = yaHabia + offline.fotosEnServidor + idx === 0 ? "antes" : "despues";
          const fl = await offline.guardarFoto(blob, momentoLocal);
          setFotos((f) => [...f, fl]);
          continue;
        }
        const ext = blob.type === "image/png" ? "png" : "jpg";
        const path = `${informe.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("fotos-informes").upload(path, blob, { contentType: blob.type || "image/jpeg" });
        if (up.error) throw up.error;
        const momento: FotoUI["momento"] = yaHabia + idx === 0 ? "antes" : "despues";
        const { data, error } = await supabase
          .from("informe_fotos")
          .insert({ informe_id: informe.id, storage_path: path, momento, orden: Date.now() % 1_000_000_000 })
          .select("id")
          .single();
        if (error) throw error;
        setFotos((f) => [...f, { id: data.id, storage_path: path, url: URL.createObjectURL(blob), momento, descripcion: "" }]);
      } catch (e) {
        aviso(`No se pudo subir una foto: ${(e as Error).message ?? "error"}`);
      } finally {
        setSubiendo((n) => n - 1);
      }
    }
  }

  async function quitarFoto(f: FotoUI) {
    setFotos((x) => x.filter((y) => y.id !== f.id));
    if (offline) return offline.quitarFoto(f);
    await supabase.from("informe_fotos").delete().eq("id", f.id);
    await supabase.storage.from("fotos-informes").remove([f.storage_path]);
  }

  async function editarFoto(f: FotoUI, cambios: Partial<Pick<FotoUI, "momento" | "descripcion">>) {
    setFotos((x) => x.map((y) => (y.id === f.id ? { ...y, ...cambios } : y)));
    if (offline) return offline.editarFoto(f, cambios);
    await supabase.from("informe_fotos").update(cambios).eq("id", f.id);
  }

  async function subirFirma(pad: SignaturePadHandle | null, nombre: "tecnico" | "cliente") {
    const blob = await pad?.toBlob();
    if (!blob) return undefined; // sin cambios
    const path = `informes/${informe.id}/${nombre}.png`;
    const { error } = await supabase.storage.from("firmas").upload(path, blob, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`Firma ${nombre}: ${error.message}`);
    return path;
  }

  function armarPayload() {
    const mediciones: Mediciones = { ...(informe.mediciones ?? {}) };
    if (bancoActivo) {
      mediciones.banco_carga = {
        fecha: d.fecha_ejecucion || null,
        filas: filas.map((f, i) => {
          const fila = { carga_pct: PCT_CARGA[i] } as FilaBanco;
          COLS_BANCO.forEach(([k]) => (fila[k] = num(f[k])));
          return fila;
        }),
        referencia: { factor_a_kva: num(factor) ?? 1.5, pct_banco: num(pctBanco) ?? 80 },
      };
    } else delete mediciones.banco_carga;
    if (LLEVA_AISLACION.includes(tipo)) {
      mediciones.aislacion = {
        tension_prueba_v: num(tensionPrueba),
        fases: fases.map((f) => ({
          fase: f.fase, resistencia_gohm: num(f.resistencia_gohm), corriente_fuga_ma: num(f.corriente_fuga_ma), dar_15: num(f.dar_15), dar_30: num(f.dar_30),
        })),
      };
    }
    return {
      tipo,
      atencion_tratamiento: d.atencion_tratamiento || null,
      atencion_nombre: d.atencion_nombre || null,
      atencion_telefono: d.atencion_telefono || null,
      atencion_email: d.atencion_email || null,
      referencia: d.referencia.trim() || TIPOS_INFORME[tipo],
      equipo_snapshot: { ...snap, marca: d.marca || null, modelo: d.modelo || null, numero_serie: d.numero_serie || null, potencia_kva: num(d.potencia_kva) },
      horometro: num(d.horometro),
      fecha_ejecucion: d.fecha_ejecucion || null,
      trabajos_realizados: trabajos,
      desarrollo: d.desarrollo || null,
      mediciones,
      notas: d.notas || null,
      observaciones: d.observaciones || null,
      recomendaciones: recs,
      resultado,
      equipo_operativo: operativo,
      firma_cliente_nombre: d.firma_cliente_nombre || null,
      firma_cliente_rut: d.firma_cliente_rut || null,
    };
  }

  /** modo: "borrador" guarda, "vista" guarda y abre el PDF, "enviar" manda a aprobación. */
  async function guardar(modo: "borrador" | "vista" | "enviar") {
    const enviar = modo === "enviar";
    if (enviar) {
      const faltan: string[] = [];
      if (!d.referencia.trim()) faltan.push("REF");
      if (!d.fecha_ejecucion) faltan.push("fecha de ejecución");
      if (!trabajos.some((t) => t.realizado) && !d.desarrollo.trim()) faltan.push("trabajos realizados");
      if (!resultado) faltan.push("resultado");
      if (!tieneFirmaTec) faltan.push("firma del técnico");
      if (subiendo > 0) faltan.push("esperar que terminen de subir las fotos");
      if (faltan.length) return aviso(`Falta completar: ${faltan.join(", ")}.`);
      if (bancoActivo) {
        // Corrientes y kW reales son lo principal de la prueba: se avisa por cada escalón incompleto.
        const incompletos = PCT_CARGA.map((p, i) => {
          const f = filas[i];
          const sin = (["i1", "i2", "i3", "kw"] as const).filter((k) => f[k].trim() === "").map((k) => k.toUpperCase().replace("KW", "kW"));
          return sin.length ? `${p} %: falta ${sin.join(", ")}` : null;
        }).filter(Boolean);
        if (incompletos.length === PCT_CARGA.length) {
          return aviso("Faltan las mediciones del banco de carga. Escribe los valores reales de cada escalón.");
        }
        if (incompletos.length && !window.confirm(`Mediciones del banco de carga incompletas:\n${incompletos.join("\n")}\n\nLo que esté vacío saldrá vacío en el informe. ¿Enviar igual?`)) {
          setStep(PCT_CARGA.findIndex((_, i) => (["i1", "i2", "i3", "kw"] as const).some((k) => filas[i][k].trim() === "")));
          return;
        }
      }
      if (!fotos.length && !offline?.fotosEnServidor && !window.confirm("No hay fotos. ¿Enviar igual?")) return;
    }
    if (offline) {
      setGuardando(true);
      try {
        const firmaTecnico = (await padTec.current?.toBlob()) ?? null;
        const firmaCliente = (await padCli.current?.toBlob()) ?? null;
        const payload: Record<string, unknown> = armarPayload();
        if (firmaCliente) payload.firmado_cliente_en = new Date().toISOString();
        await offline.guardar({
          payload,
          firmaTecnico,
          firmaCliente,
          borrarFirmaTecnico: !firmaTecnico && !tecDibujada && !firmaTecPath,
          borrarFirmaCliente: !firmaCliente && !cliDibujada && !firmaCliPath,
          enviar,
        });
        if (firmaTecnico) setFirmaTecPath("local");
        if (firmaCliente) setFirmaCliPath("local");
        if (enviar) return offline.onEnviado();
        aviso("Guardado en el teléfono (cifrado). Se subirá al sincronizar.");
      } catch (e) {
        aviso(`No se pudo guardar en el teléfono: ${(e as Error).message}`);
      } finally {
        setGuardando(false);
      }
      return;
    }
    // La pestaña se abre antes de guardar para que el celular no la bloquee.
    const ventana = modo === "vista" ? window.open("", "_blank") : null;
    setGuardando(true);
    try {
      const pTec = await subirFirma(padTec.current, "tecnico");
      const pCli = await subirFirma(padCli.current, "cliente");
      const payload: Record<string, unknown> = armarPayload();
      if (pTec !== undefined) payload.firma_tecnico_path = pTec;
      else if (!tecDibujada && !firmaTecPath) payload.firma_tecnico_path = null;
      if (pCli !== undefined) {
        payload.firma_cliente_path = pCli;
        payload.firmado_cliente_en = new Date().toISOString();
      } else if (!cliDibujada && !firmaCliPath) payload.firma_cliente_path = null;
      if (enviar) payload.estado = "en_revision";

      const { error } = await supabase.from("informes_tecnicos").update(payload).eq("id", informe.id);
      if (error) throw error;
      if (pTec) setFirmaTecPath(pTec);
      if (pCli) setFirmaCliPath(pCli);

      if (enviar) {
        if (informe.orden_id) {
          await supabase
            .from("ordenes_visita")
            .update({ estado: "completada", fecha_termino_real: new Date().toISOString() })
            .eq("id", informe.orden_id);
        }
        router.push(`${volver}?enviado=1`);
        router.refresh();
        return;
      }
      if (modo === "vista") {
        const url = `/api/informes/${informe.id}/pdf?preview=1&v=${Date.now()}`;
        if (ventana) ventana.location.href = url;
        else window.open(url, "_blank");
        aviso("Borrador guardado. Abriendo vista previa…");
        return;
      }
      aviso("Borrador guardado.");
    } catch (e) {
      ventana?.close();
      aviso(`No se pudo guardar: ${(e as Error).message}`);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl pb-32">
      <div className="sticky top-0 z-10 bg-navy px-4 pb-3 pt-3 text-white shadow">
        <small className="block text-sm opacity-80">{ordenLabel} · {cliente.razon_social}</small>
        <h2 className="h-display text-[26px]">{TIPOS_INFORME[tipo]}</h2>
        {informe.estado === "observado" && informe.comentario_revision && (
          <p className="mt-2 rounded-lg bg-orange-100 p-2 text-sm text-orange-900"><b>Corregir:</b> {informe.comentario_revision}</p>
        )}
        <div className="mt-2 flex gap-1">
          {progreso.map((ok, i) => (
            <a key={i} href={`#s${i + 1}`} aria-label={`Paso ${i + 1}`} className={`h-1.5 flex-1 rounded ${ok ? "bg-white" : "bg-white/25"}`} />
          ))}
        </div>
      </div>

      <div className="px-3 pt-3">
        <Sec n={1} titulo="Cliente y destinatario">
          <p className="font-semibold">{cliente.razon_social}</p>
          <div className="grid grid-cols-[100px_1fr] gap-x-2">
            <div><label className="lbl">Atención</label>
              <select className="inp" value={d.atencion_tratamiento} onChange={set("atencion_tratamiento")}><option>Sr.</option><option>Sra.</option><option>Srta.</option></select></div>
            <div><label className="lbl">Nombre</label><input className="inp" value={d.atencion_nombre} onChange={set("atencion_nombre")} /></div>
          </div>
          <label className="lbl">Teléfono</label><input className="inp" inputMode="tel" value={d.atencion_telefono} onChange={set("atencion_telefono")} />
          <label className="lbl">E-mail (se envía el informe)</label><input className="inp" type="email" value={d.atencion_email} onChange={set("atencion_email")} />
          <label className="lbl">Tipo de informe</label>
          <select className="inp" value={tipo} onChange={(e) => cambiarTipo(e.target.value as TipoInforme)}>
            {Object.entries(TIPOS_INFORME).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <label className="lbl">REF (asunto)</label><input className="inp" value={d.referencia} onChange={set("referencia")} />
        </Sec>

        <Sec n={2} titulo="Equipo">
          <div className="grid grid-cols-2 gap-x-2">
            <div><label className="lbl">Marca</label><input className="inp" value={d.marca} onChange={set("marca")} /></div>
            <div><label className="lbl">Potencia kVA</label><input className="inp" inputMode="decimal" value={d.potencia_kva} onChange={set("potencia_kva")} /></div>
            <div><label className="lbl">Modelo</label><input className="inp" value={d.modelo} onChange={set("modelo")} /></div>
            <div><label className="lbl">Serie</label><input className="inp" value={d.numero_serie} onChange={set("numero_serie")} /></div>
          </div>
          <label className="lbl">Horómetro (h)</label>
          <input className="inp min-h-16 text-center text-3xl font-bold" inputMode="decimal" value={d.horometro} onChange={set("horometro")} />
          <label className="lbl">Fecha de ejecución</label><input className="inp" type="date" value={d.fecha_ejecucion} onChange={set("fecha_ejecucion")} />
        </Sec>

        <Sec n={3} titulo="Trabajos realizados">
          {trabajos.map((t, i) => (
            <button key={i} type="button" aria-pressed={t.realizado}
              onClick={() => setTrabajos((x) => x.map((y, j) => (j === i ? { ...y, realizado: !y.realizado } : y)))}
              className={`mb-1.5 flex min-h-14 w-full items-center gap-3 rounded-xl border-[1.5px] px-3 py-2 text-left ${t.realizado ? "border-navy bg-navy-50" : "border-line bg-white"}`}>
              <span className={`grid size-8 flex-none place-items-center rounded-lg border-2 font-bold text-white ${t.realizado ? "border-navy bg-navy" : "border-line"}`}>{t.realizado ? "✓" : ""}</span>
              {t.item}
            </button>
          ))}
          <div className="mt-2 flex gap-2">
            <input className="inp" placeholder="Otro trabajo…" value={nuevoTrabajo} onChange={(e) => setNuevoTrabajo(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (nuevoTrabajo.trim()) { setTrabajos((x) => [...x, { item: nuevoTrabajo.trim(), realizado: true }]); setNuevoTrabajo(""); } } }} />
            <button type="button" className="btn" onClick={() => { if (nuevoTrabajo.trim()) { setTrabajos((x) => [...x, { item: nuevoTrabajo.trim(), realizado: true }]); setNuevoTrabajo(""); } }}>Agregar</button>
          </div>
        </Sec>

        <Sec n={4} titulo={bancoActivo ? "Pruebas con carga" : "Mediciones y desarrollo"}>
          {!LLEVA_AISLACION.includes(tipo) && (
            <label className="mb-2 flex items-center gap-3 font-semibold">
              <input type="checkbox" className="size-6" checked={bancoActivo} onChange={(e) => setBancoActivo(e.target.checked)} />
              Se hicieron pruebas con carga
            </label>
          )}
          {bancoActivo && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {PCT_CARGA.map((p, i) => (
                  <button key={p} type="button" aria-pressed={i === step} onClick={() => setStep(i)}
                    className={`min-h-12 flex-1 rounded-xl border-[1.5px] px-1 font-bold ${i === step ? "border-navy bg-navy text-white" : "border-line bg-white"}`}>
                    {p}%<span className="block text-[11px] font-semibold opacity-75">{llenos(filas[i])}/{COLS_BANCO.length}</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 rounded-2xl bg-navy-50 p-3 text-[15px]">
                {ref && esc ? (
                  <>
                    <div>Esperado al {esc.pct} %: <b className="h-display text-2xl text-navy">{fmtNum(esc.a)} A</b> por fase · <b className="h-display text-2xl text-navy">{fmtNum(esc.kw)} kW</b></div>
                    <div className="mt-1 text-sm text-mut">{fmtNum(ref.kva)} kVA × {fmtNum(ref.factorAKva)} = {fmtNum(ref.inom)} A nominal. El 100 % de la prueba es el {fmtNum(ref.pctBanco)} %: {fmtNum(ref.i100)} A.</div>
                  </>
                ) : (
                  <div>Ingresa la potencia en kVA (paso 2) para calcular los amperes y kW esperados.</div>
                )}
                <details className="mt-2">
                  <summary className="min-h-8 cursor-pointer font-semibold text-navy">Ajustar regla de cálculo</summary>
                  <div className="grid grid-cols-2 gap-x-2">
                    <div><label className="lbl">Amperes por kVA</label><input className="inp" inputMode="decimal" value={factor} onChange={(e) => setFactor(e.target.value)} /></div>
                    <div><label className="lbl">100 % prueba = % del equipo</label><input className="inp" inputMode="decimal" value={pctBanco} onChange={(e) => setPctBanco(e.target.value)} /></div>
                  </div>
                  <p className="mt-1 text-sm text-mut">1,5 A por kVA es la regla para 380 V. Los kW se calculan con banco resistivo (fp 1).</p>
                </details>
              </div>
              <p className="mt-2 text-sm text-mut">Escalón {PCT_CARGA[step]} % de carga. Deja vacío lo que no se mida.</p>
              <div className="grid grid-cols-3 gap-x-2">
                {COLS_BANCO.map(([k, l]) => (
                  <div key={k}>
                    <label className="lbl" htmlFor={`m-${k}`}>
                      {l}
                      {esperado(k) !== null && <span className="ml-1 text-xs font-normal text-mut">(esp. {fmtNum(esperado(k))})</span>}
                    </label>
                    <input id={`m-${k}`} className="inp" inputMode="decimal" value={filas[step][k]}
                      onChange={(e) => setFilas((x) => x.map((f, j) => (j === step ? { ...f, [k]: e.target.value } : f)))} />
                  </div>
                ))}
              </div>
              <p className="mt-2 rounded-xl bg-amber-50 p-2 text-sm text-amber-900">Escribe los valores <b>reales</b> que marcó el banco. El &quot;esp.&quot; es solo la referencia calculada (en el PDF sale aparte, en la columna &quot;ref.&quot;): no reemplaza tu medición.</p>
              {desvio.length > 0 && esc && (
                <p className="mt-2 text-sm font-bold text-rojo">Corriente fuera de ±10 % de lo esperado ({fmtNum(esc.a)} A). Revisa la carga del banco.</p>
              )}
            </>
          )}

          {LLEVA_AISLACION.includes(tipo) && (
            <>
              <label className="lbl">Tensión de prueba (V)</label>
              <input className="inp" inputMode="decimal" value={tensionPrueba} onChange={(e) => setTensionPrueba(e.target.value)} />
              {fases.map((f, i) => (
                <div key={i} className="mt-3 rounded-xl border border-line p-2">
                  <b>{f.fase}</b>
                  <div className="grid grid-cols-2 gap-x-2">
                    {([["resistencia_gohm", "Resistencia GΩ"], ["corriente_fuga_ma", "Fuga mA"], ["dar_15", "DAR 15"], ["dar_30", "DAR 30"]] as const).map(([k, l]) => (
                      <div key={k}><label className="lbl">{l}</label>
                        <input className="inp" inputMode="decimal" value={f[k]} onChange={(e) => setFases((x) => x.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)))} /></div>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}

          <label className="lbl">{bancoActivo ? "Comentarios / desarrollo (opcional)" : "Desarrollo del trabajo (qué se encontró y qué se hizo)"}</label>
          <textarea className="inp min-h-32" value={d.desarrollo} onChange={set("desarrollo")} />
        </Sec>

        <Sec n={5} titulo="Observaciones">
          <label className="lbl">Observaciones</label><textarea className="inp" value={d.observaciones} onChange={set("observaciones")} />
          <label className="lbl">Recomendaciones</label>
          {recs.map((r, i) => (
            <button key={i} type="button" title="Quitar" onClick={() => setRecs((x) => x.filter((_, j) => j !== i))}
              className="mb-1.5 flex min-h-12 w-full items-center gap-3 rounded-xl border-[1.5px] border-navy bg-navy-50 px-3 text-left">
              <span className="grid size-7 flex-none place-items-center rounded-lg bg-navy font-bold text-white">×</span>{r}
            </button>
          ))}
          <div className="flex gap-2">
            <input className="inp" placeholder="Nueva recomendación…" value={nuevaRec} onChange={(e) => setNuevaRec(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (nuevaRec.trim()) { setRecs((x) => [...x, nuevaRec.trim()]); setNuevaRec(""); } } }} />
            <button type="button" className="btn" onClick={() => { if (nuevaRec.trim()) { setRecs((x) => [...x, nuevaRec.trim()]); setNuevaRec(""); } }}>Agregar</button>
          </div>
          <label className="lbl">Nota (opcional)</label><textarea className="inp min-h-16" value={d.notas} onChange={set("notas")} />
          <label className="lbl">Resultado</label>
          <Seg<Resultado> valor={resultado} onChange={setResultado}
            opciones={[["conforme", "Conforme"], ["conforme_con_observaciones", "Con observ."], ["no_conforme", "No conforme"]]} />
          <label className="lbl">¿Equipo quedó operativo?</label>
          <Seg<boolean> valor={operativo} onChange={setOperativo} opciones={[[true, "Sí"], [false, "No"]]} />
          {resultado && <p className="sr-only">{RESULTADOS[resultado]}</p>}
        </Sec>

        <Sec n={6} titulo="Fotos">
          {offline && offline.fotosEnServidor > 0 && (
            <p className="mb-2 text-sm text-mut">Este informe ya tiene {offline.fotosEnServidor} foto(s) en el servidor; no se muestran sin señal.</p>
          )}
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-navy bg-navy-50 text-lg font-bold text-navy">
            <svg viewBox="0 0 24 24" className="size-9" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="4" /></svg>
            {subiendo ? `Subiendo ${subiendo} foto(s)…` : "Tomar o subir foto"}
            <input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => { subirFotos(e.target.files); e.target.value = ""; }} />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {fotos.map((f) => (
              <figure key={f.id} className="relative m-0 overflow-hidden rounded-xl bg-navy-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" className="aspect-[4/3] w-full object-cover" />
                <button type="button" aria-label="Quitar foto" onClick={() => quitarFoto(f)}
                  className="absolute right-1.5 top-1.5 size-9 rounded-full bg-black/60 text-xl text-white">×</button>
                <select className="min-h-11 w-full border-0 bg-white px-2 text-[15px]" value={f.momento}
                  onChange={(e) => editarFoto(f, { momento: e.target.value as FotoUI["momento"] })}>
                  {Object.entries(MOMENTOS_FOTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input className="min-h-10 w-full border-0 border-t border-line bg-white px-2 text-sm" placeholder="Descripción (opcional)"
                  defaultValue={f.descripcion} onBlur={(e) => e.target.value !== f.descripcion && editarFoto(f, { descripcion: e.target.value })} />
              </figure>
            ))}
          </div>
        </Sec>

        <Sec n={7} titulo="Firmas">
          <label className="lbl">Firma del técnico *</label>
          <SignaturePad ref={padTec} initialUrl={firmaTecnicoUrl}
            onChange={(vacia) => { setTecDibujada(!vacia); if (vacia) setFirmaTecPath(null); }} />
          <label className="lbl mt-5">Firma del cliente (opcional, en faena)</label>
          <SignaturePad ref={padCli} initialUrl={firmaClienteUrl}
            onChange={(vacia) => { setCliDibujada(!vacia); if (vacia) setFirmaCliPath(null); }} />
          <div className="grid grid-cols-2 gap-x-2">
            <div><label className="lbl">Nombre cliente</label><input className="inp" value={d.firma_cliente_nombre} onChange={set("firma_cliente_nombre")} /></div>
            <div><label className="lbl">RUT</label><input className="inp" value={d.firma_cliente_rut} onChange={set("firma_cliente_rut")} /></div>
          </div>
        </Sec>
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-3 bottom-24 z-20 mx-auto max-w-xl rounded-xl bg-ink px-4 py-3 font-semibold text-white shadow-lg">{toast}</div>
      )}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white px-3 pb-4 pt-3">
        <div className="mx-auto flex max-w-xl gap-2">
          <button type="button" className="btn-ghost flex-1 px-2" disabled={guardando} onClick={() => guardar("borrador")}>Guardar</button>
          {!offline && <button type="button" className="btn-ghost flex-1 px-2" disabled={guardando} onClick={() => guardar("vista")}>Ver PDF</button>}
          <button type="button" className="btn flex-[1.4] px-2" disabled={guardando} onClick={() => guardar("enviar")}>{guardando ? "Guardando…" : offline ? "Terminar (se envía al sincronizar)" : "Enviar a aprobación"}</button>
        </div>
      </div>
    </div>
  );
}
