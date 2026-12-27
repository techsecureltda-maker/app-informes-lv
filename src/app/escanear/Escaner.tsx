"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type QrScannerT from "qr-scanner";
import { buscarCodigo, registrarLote, type InfoCodigo, type ItemLote, type ResultadoLote } from "./actions";
import { ESTADOS_ACTIVO, codigoDesdeLectura, type EstadoActivo } from "@/lib/inventario";

type Fila = {
  id: string;
  codigo: string;
  info: InfoCodigo | null; // null = buscando o sin conexión
  modo_salida: "arriendo" | "instalado";
  condicion: "ok" | "danado";
  cantidad: number;
  observaciones: string;
  fecha: string;
  error?: string;
};

function pitido(ok = true) {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = ok ? 1250 : 320;
    g.gain.value = 0.15;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + (ok ? 0.09 : 0.3));
    o.onended = () => ctx.close();
  } catch {}
  navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
}

/** Para el modo terreno: busca en el catálogo guardado y deja los escaneos en cola. */
export type AdaptadorEscaner = {
  buscar(codigo: string): Promise<InfoCodigo>;
  registrar(items: ItemLote[]): Promise<{ resultados: ResultadoLote[]; error?: string }>;
  enCola: boolean;
};

export default function Escaner({
  ordenId,
  modo,
  enOrden,
  adaptador,
}: {
  ordenId: string;
  modo: "salida" | "retorno";
  enOrden: { codigo: string; nombre: string; estado: EstadoActivo }[];
  adaptador?: AdaptadorEscaner;
}) {
  const buscar = adaptador?.buscar ?? buscarCodigo;
  const registrar = adaptador?.registrar ?? registrarLote;
  const video = useRef<HTMLVideoElement>(null);
  const scanner = useRef<QrScannerT | null>(null);
  const ultimo = useRef<{ c: string; t: number }>({ c: "", t: 0 });
  const [camara, setCamara] = useState(false);
  const [errCam, setErrCam] = useState<string | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [manual, setManual] = useState("");
  const [modoSalida, setModoSalida] = useState<"arriendo" | "instalado">("arriendo");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [hechos, setHechos] = useState<string[]>([]);

  const agregar = useCallback(
    (texto: string) => {
      const codigo = codigoDesdeLectura(texto);
      if (!codigo) {
        pitido(false);
        setAviso(`Lectura no reconocida: ${texto.slice(0, 40)}`);
        return;
      }
      const ahora = Date.now();
      if (ultimo.current.c === codigo && ahora - ultimo.current.t < 2500) return;
      ultimo.current = { c: codigo, t: ahora };
      let repetido = false;
      setFilas((fs) => {
        if (fs.some((f) => f.codigo === codigo && f.info?.clase !== "producto")) {
          repetido = true;
          return fs;
        }
        const existente = fs.find((f) => f.codigo === codigo);
        if (existente) return fs.map((f) => (f === existente ? { ...f, cantidad: f.cantidad + 1 } : f));
        return [
          { id: crypto.randomUUID(), codigo, info: null, modo_salida: modoSalida, condicion: "ok", cantidad: 1, observaciones: "", fecha: new Date().toISOString() },
          ...fs,
        ];
      });
      if (repetido) {
        setAviso(`${codigo} ya está en la lista`);
        return;
      }
      pitido(true);
      setAviso(null);
      buscar(codigo)
        .then((info) => setFilas((fs) => fs.map((f) => (f.codigo === codigo ? { ...f, info } : f))))
        .catch(() => {
          /* sin conexión: se valida al enviar */
        });
    },
    [modoSalida, buscar],
  );

  useEffect(() => {
    if (!camara || !video.current) return;
    let cancelado = false;
    (async () => {
      try {
        const QrScanner = (await import("qr-scanner")).default;
        if (cancelado || !video.current) return;
        const s = new QrScanner(video.current, (r) => agregar(r.data), {
          returnDetailedScanResult: true,
          highlightScanRegion: true,
          highlightCodeOutline: true,
          maxScansPerSecond: 8,
          preferredCamera: "environment",
        });
        scanner.current = s;
        await s.start();
      } catch (e) {
        setErrCam(e instanceof Error ? e.message : "No se pudo abrir la cámara. Revisa el permiso de cámara del navegador.");
        setCamara(false);
      }
    })();
    return () => {
      cancelado = true;
      scanner.current?.stop();
      scanner.current?.destroy();
      scanner.current = null;
    };
  }, [camara, agregar]);

  const actualizar = (id: string, cambio: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, ...cambio } : f)));
  const quitar = (id: string) => setFilas((fs) => fs.filter((f) => f.id !== id));

  async function confirmar() {
    if (!filas.length) return;
    setEnviando(true);
    setAviso(null);
    const items: ItemLote[] = filas.map((f) => ({
      id: f.id,
      clase: f.info?.clase === "producto" ? "producto" : "activo",
      codigo: f.codigo,
      tipo: modo,
      orden_id: ordenId,
      modo_salida: modo === "salida" ? f.modo_salida : null,
      condicion: modo === "retorno" ? f.condicion : null,
      cantidad: f.info?.clase === "producto" ? f.cantidad : null,
      fecha: f.fecha,
      observaciones: f.observaciones || null,
    }));
    try {
      const { resultados, error } = await registrar(items);
      if (error) {
        setAviso(error);
        return;
      }
      const porId = new Map<string, ResultadoLote>(resultados.map((r) => [r.id, r]));
      const ok = filas.filter((f) => porId.get(f.id)?.ok);
      setHechos((h) => [...ok.map((f) => f.codigo), ...h]);
      setFilas((fs) => fs.filter((f) => !porId.get(f.id)?.ok).map((f) => ({ ...f, error: porId.get(f.id)?.error ?? "Sin respuesta" })));
      const malos = resultados.filter((r) => !r.ok).length;
      setAviso(
        adaptador?.enCola
          ? `${ok.length} guardados en el teléfono. Se registran al sincronizar.`
          : malos ? `${ok.length} registrados. ${malos} con problema: revísalos abajo.` : `${ok.length} registrados correctamente.`,
      );
      pitido(!malos);
    } catch {
      setAviso("Sin conexión. Los escaneos siguen en la lista; vuelve a confirmar cuando tengas señal.");
    } finally {
      setEnviando(false);
    }
  }

  // Juegos incompletos en la lista
  const juegos = new Map<string, { nombre: string; miembros: string[] }>();
  for (const f of filas) if (f.info?.clase === "activo" && f.info.juego) juegos.set(f.info.juego.codigo, f.info.juego);
  const escaneados = new Set([...filas.map((f) => f.codigo), ...hechos]);
  const pendientesRetorno = modo === "retorno" ? enOrden.filter((a) => !escaneados.has(a.codigo)) : [];

  return (
    <div>
      <div className="card p-3">
        {camara ? (
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
          </div>
        ) : (
          <button type="button" className="btn w-full text-lg" onClick={() => { setErrCam(null); setCamara(true); }}>Abrir cámara y escanear</button>
        )}
        {camara && <button type="button" className="btn-ghost mt-2 w-full" onClick={() => setCamara(false)}>Cerrar cámara</button>}
        {errCam && <p className="mt-2 font-semibold text-rojo">{errCam}</p>}
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) agregar(manual);
            setManual("");
          }}
        >
          <input className="inp font-mono uppercase" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Código a mano o pistola lectora" aria-label="Código" />
          <button className="btn-ghost">Agregar</button>
        </form>
        {modo === "salida" && (
          <div className="mt-3 flex gap-2 text-sm">
            {(["arriendo", "instalado"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setModoSalida(m)} className={`flex-1 rounded-xl border-2 px-3 py-2 font-semibold ${modoSalida === m ? "border-navy bg-navy-50 text-navy" : "border-line"}`}>
                {m === "arriendo" ? "Arriendo (vuelve)" : "Queda instalado"}
              </button>
            ))}
          </div>
        )}
      </div>

      {aviso && <p className="mt-3 rounded-xl bg-navy-50 px-4 py-3 font-semibold text-navy" role="status">{aviso}</p>}

      {[...juegos.entries()].map(([cod, j]) => {
        const faltan = j.miembros.filter((m) => !escaneados.has(m));
        return (
          <p key={cod} className={`mt-3 rounded-xl px-4 py-3 text-sm ${faltan.length ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-ok"}`}>
            <b>Juego {cod}</b>: {j.miembros.length - faltan.length} de {j.miembros.length} escaneados
            {faltan.length ? <> · falta <span className="font-mono">{faltan.join(", ")}</span></> : " ✓"}
          </p>
        );
      })}

      <h2 className="h-display mt-5 text-2xl">Escaneados ({filas.length})</h2>
      <ul className="mt-2 space-y-2">
        {filas.map((f) => {
          const i = f.info;
          const estado = i?.clase === "activo" ? i.estado : null;
          const alerta =
            i?.clase === "desconocido" ? "Código no registrado"
            : modo === "salida" && estado && estado !== "disponible" ? `No está en bodega (${ESTADOS_ACTIVO[estado].label})`
            : modo === "retorno" && estado === "disponible" ? "Ya figura en bodega"
            : null;
          return (
            <li key={f.id} className={`card p-3 ${f.error || alerta ? "border-rojo/50" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <b className="font-mono">{f.codigo}</b>
                  <div className="text-sm">{i ? (i.clase === "desconocido" ? "—" : i.nombre) : <span className="text-mut">Buscando… (sin señal se valida al confirmar)</span>}</div>
                  {i?.clase === "producto" && Number.isFinite(i.stock) && <div className="text-xs text-mut">Stock: {i.stock} {i.unidad}</div>}
                  {alerta && <div className="text-sm font-semibold text-rojo">{alerta}</div>}
                  {f.error && <div className="text-sm font-semibold text-rojo">{f.error}</div>}
                </div>
                <button type="button" className="text-sm font-bold text-rojo" onClick={() => quitar(f.id)} aria-label={`Quitar ${f.codigo}`}>Quitar</button>
              </div>
              {i?.clase === "producto" ? (
                <label className="mt-2 flex items-center gap-2 text-sm">Cantidad
                  <input className="inp w-24 min-h-10" type="number" min={1} step="any" value={f.cantidad} onChange={(e) => actualizar(f.id, { cantidad: Math.max(0, +e.target.value) })} />
                  {i.unidad}
                </label>
              ) : modo === "salida" ? (
                <select className="inp mt-2 min-h-10 text-sm" value={f.modo_salida} onChange={(e) => actualizar(f.id, { modo_salida: e.target.value as Fila["modo_salida"] })}>
                  <option value="arriendo">Arriendo (vuelve)</option>
                  <option value="instalado">Queda instalado en el trabajo</option>
                </select>
              ) : (
                <div className="mt-2 flex gap-2 text-sm">
                  {(["ok", "danado"] as const).map((c) => (
                    <button key={c} type="button" onClick={() => actualizar(f.id, { condicion: c })} className={`flex-1 rounded-xl border-2 px-3 py-2 font-semibold ${f.condicion === c ? (c === "ok" ? "border-ok bg-emerald-50 text-ok" : "border-rojo bg-red-50 text-rojo") : "border-line"}`}>
                      {c === "ok" ? "Vuelve bien" : "Vuelve dañado"}
                    </button>
                  ))}
                </div>
              )}
              {(f.condicion === "danado" || f.observaciones) && (
                <input className="inp mt-2 min-h-10 text-sm" placeholder="¿Qué daño tiene?" value={f.observaciones} onChange={(e) => actualizar(f.id, { observaciones: e.target.value })} />
              )}
            </li>
          );
        })}
        {!filas.length && <li className="card text-center text-mut">Escanea los QR de los equipos, cables y productos.</li>}
      </ul>

      {filas.length > 0 && (
        <button type="button" className="btn mt-4 w-full text-lg" disabled={enviando} onClick={confirmar}>
          {enviando ? "Registrando…" : `Confirmar ${modo === "salida" ? "salida" : "retorno"} de ${filas.length}`}
        </button>
      )}

      {modo === "retorno" && enOrden.length > 0 && (
        <section className="card mt-5">
          <h2 className="h-display text-xl">En esta orden ({enOrden.length})</h2>
          <p className="text-sm text-mut">Lo que falta por escanear. Si algo queda instalado o se perdió, avisa a bodega u oficina.</p>
          <ul className="mt-2 text-sm">
            {enOrden.map((a) => (
              <li key={a.codigo} className={pendientesRetorno.some((p) => p.codigo === a.codigo) ? "" : "text-ok line-through"}>
                <span className="font-mono font-bold">{a.codigo}</span> · {a.nombre}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hechos.length > 0 && (
        <p className="mt-4 text-sm text-ok">Registrados en esta sesión: <span className="font-mono">{hechos.join(", ")}</span></p>
      )}
    </div>
  );
}
