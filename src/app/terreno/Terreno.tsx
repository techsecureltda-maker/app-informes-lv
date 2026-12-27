"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import InformeForm, { type AdaptadorOffline, type FotoUI } from "@/app/tecnico/informe/[id]/InformeForm";
import Escaner, { type AdaptadorEscaner } from "@/app/escanear/Escaner";
import type { InfoCodigo, ItemLote } from "@/app/escanear/actions";
import { TIPOS_INFORME } from "@/lib/constantes";
import { fechaCorta, fechaHora, numeroOrden } from "@/lib/formato";
import {
  Almacen, MAX_INTENTOS, VIGENCIA_HORAS, borrarTodo, crearAlmacen, desbloquear, leerMeta, pinValido, type Meta,
} from "@/lib/terreno/almacen";
import { contarPendientes, sincronizar } from "@/lib/terreno/sincronizar";
import type { BorradorLocal, Paquete } from "@/lib/terreno/tipos";
import type { Informe } from "@/lib/types";

type Vista = { tipo: "lista" } | { tipo: "informe"; ordenId: string } | { tipo: "escaner"; ordenId: string; modo: "salida" | "retorno" };
type Cuenta = "ok" | "sin_sesion" | "desactivado" | "sin_red" | "cargando";

/** Minutos en segundo plano tras los que se vuelve a pedir el PIN. */
const BLOQUEO_MIN = 5;

export default function Terreno() {
  const [meta, setMeta] = useState<Meta | null | undefined>(undefined);
  const [cuenta, setCuenta] = useState<Cuenta>("cargando");
  const [userId, setUserId] = useState<string | null>(null);
  const [almacen, setAlmacen] = useState<Almacen | null>(null);
  const [paquete, setPaquete] = useState<Paquete | null>(null);
  const [borradores, setBorradores] = useState<Record<string, BorradorLocal>>({});
  const [pendientes, setPendientes] = useState(0);
  const [rechazados, setRechazados] = useState<(ItemLote & { error?: string })[]>([]);
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  const [online, setOnline] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // ---------- arranque ----------
  const revisar = useCallback(async () => {
    const m = await leerMeta().catch(() => undefined);
    setOnline(navigator.onLine);
    let estado: Cuenta = "sin_red";
    if (navigator.onLine) {
      const r = await fetch("/api/terreno/estado", { cache: "no-store" }).catch(() => null);
      if (r?.status === 401) estado = "sin_sesion";
      else if (r?.status === 403) {
        await borrarTodo();
        setMeta(null);
        setCuenta("desactivado");
        return;
      } else if (r?.ok) {
        const j = (await r.json()) as { userId: string };
        estado = "ok";
        setUserId(j.userId);
        if (m && m.userId !== j.userId) {
          // Otro usuario en este teléfono: no se mezclan datos.
          await borrarTodo();
          setMeta(null);
          setCuenta("ok");
          return;
        }
      }
    }
    setMeta(m ?? null);
    setCuenta(estado);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(revisar, 0);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [revisar]);

  // Bloqueo automático tras unos minutos en segundo plano.
  const oculto = useRef<number | null>(null);
  useEffect(() => {
    const fn = () => {
      if (document.visibilityState === "hidden") oculto.current = Date.now();
      else if (oculto.current && Date.now() - oculto.current > BLOQUEO_MIN * 60_000) {
        setAlmacen(null);
        setPaquete(null);
        setVista({ tipo: "lista" });
      }
    };
    document.addEventListener("visibilitychange", fn);
    return () => document.removeEventListener("visibilitychange", fn);
  }, []);

  // ---------- datos locales ----------
  const recargarLocal = useCallback(async (a: Almacen) => {
    const m = await a.meta();
    setMeta(m);
    if (m.vence && Date.now() > m.vence) {
      await a.olvidarPaquete();
      setPaquete(null);
      setAviso(`Las órdenes guardadas vencieron (${VIGENCIA_HORAS} h sin actualizar) y se borraron del teléfono. Conéctate para descargarlas de nuevo.`);
    } else setPaquete(await a.leer<Paquete>("paquete"));
    const bs: Record<string, BorradorLocal> = {};
    for (const k of await a.claves("borrador:")) {
      const b = await a.leer<BorradorLocal>(k);
      if (b) bs[b.informeId] = b;
    }
    setBorradores(bs);
    setRechazados((await a.leer<(ItemLote & { error?: string })[]>("rechazados")) ?? []);
    setPendientes(await contarPendientes(a));
  }, []);

  const descargar = useCallback(async (a: Almacen) => {
    setOcupado("Descargando tus órdenes…");
    try {
      const r = await fetch("/api/terreno/paquete", { cache: "no-store" });
      if (r.status === 403) {
        await borrarTodo();
        setAlmacen(null);
        setMeta(null);
        setCuenta("desactivado");
        return;
      }
      if (!r.ok) throw new Error(r.status === 401 ? "Tu sesión venció: inicia sesión de nuevo." : `Error ${r.status}`);
      const p = (await r.json()) as Paquete;
      await a.escribir("paquete", p);
      await a.marcarDescarga();
      // Deja el lector de QR guardado para usarlo sin señal.
      import("qr-scanner").then((m) => m.default.createQrEngine().then((e) => (e instanceof Worker ? e.terminate() : null))).catch(() => {});
      await recargarLocal(a);
      setAviso(`Listo: ${p.ordenes.length} orden(es) guardadas en el teléfono por ${VIGENCIA_HORAS} h.`);
    } catch (e) {
      setAviso(`No se pudo descargar: ${(e as Error).message}`);
    } finally {
      setOcupado(null);
    }
  }, [recargarLocal]);

  const sync = useCallback(async (a: Almacen, despuesDescargar = true) => {
    setOcupado("Sincronizando…");
    try {
      const r = await sincronizar(a);
      if (r.borrado) {
        setAlmacen(null);
        setMeta(null);
        setCuenta("desactivado");
        return;
      }
      setAviso(r.mensaje);
      await recargarLocal(a);
      if (r.ok && despuesDescargar) await descargar(a);
    } finally {
      setOcupado(null);
    }
  }, [descargar, recargarLocal]);

  // Sincroniza solo al volver la señal.
  useEffect(() => {
    if (!online || !almacen || !pendientes) return;
    const t = window.setTimeout(() => sync(almacen), 1500);
    return () => window.clearTimeout(t);
  }, [online, almacen, pendientes, sync]);

  // ---------- pantallas de acceso ----------
  if (meta === undefined || cuenta === "cargando") return <Marco><p className="text-center text-mut">Cargando…</p></Marco>;

  if (cuenta === "desactivado") {
    return (
      <Marco>
        <h1 className="h-display text-3xl">Cuenta desactivada</h1>
        <p className="mt-2">Se borraron los datos guardados en este teléfono. Habla con la oficina.</p>
      </Marco>
    );
  }

  if (!almacen) {
    if (!meta) {
      if (cuenta !== "ok" || !userId) {
        return (
          <Marco>
            <h1 className="h-display text-3xl">Modo sin señal</h1>
            <p className="mt-2">Para activarlo necesitas conexión y haber iniciado sesión.</p>
            <a className="btn mt-4 w-full" href="/login?next=/terreno">Iniciar sesión</a>
          </Marco>
        );
      }
      return <CrearPin onListo={async (pin) => { const a = await crearAlmacen(userId, pin); setAlmacen(a); await descargar(a); }} />;
    }
    return (
      <Desbloquear
        meta={meta}
        onListo={async (a) => {
          setAlmacen(a);
          await recargarLocal(a);
          if (navigator.onLine && cuenta === "ok") {
            const m = await a.meta();
            if (!m.vence || m.vence - Date.now() < (VIGENCIA_HORAS - 1) * 3600_000) {
              if ((await contarPendientes(a)) > 0) await sync(a);
              else await descargar(a);
            }
          }
        }}
        onBorrado={() => setMeta(null)}
      />
    );
  }

  // ---------- trabajo ----------
  const entrada = vista.tipo !== "lista" ? paquete?.ordenes.find((o) => o.orden.id === vista.ordenId) : undefined;

  if (vista.tipo === "informe" && entrada?.informe) {
    return (
      <InformeOffline
        key={entrada.informe.id}
        almacen={almacen}
        entrada={entrada}
        plantillas={paquete!.plantillas}
        borrador={borradores[entrada.informe.id]}
        onSalir={async (msg) => {
          await recargarLocal(almacen);
          setVista({ tipo: "lista" });
          if (msg) setAviso(msg);
        }}
      />
    );
  }

  if (vista.tipo === "escaner" && entrada && paquete) {
    return (
      <div className="mx-auto max-w-xl px-3 py-4">
        <button className="text-sm font-bold text-navy underline" onClick={async () => { await recargarLocal(almacen); setVista({ tipo: "lista" }); }}>← Volver</button>
        <h1 className="h-display mt-2 text-3xl">{vista.modo === "salida" ? "Salida a faena" : "Retorno a bodega"}</h1>
        <p className="mb-3 text-mut">{numeroOrden(entrada.orden.numero)} · <b>{entrada.cliente.razon_social}</b>{online ? "" : " · sin señal"}</p>
        <Escaner ordenId={entrada.orden.id} modo={vista.modo} enOrden={entrada.activosAfuera} adaptador={adaptadorEscaner(almacen, paquete, () => contarPendientes(almacen).then(setPendientes))} />
      </div>
    );
  }

  const vence = meta?.vence ? new Date(meta.vence) : null;
  return (
    <div className="mx-auto max-w-xl px-3 py-4">
      <header className="mb-4 flex items-center justify-between gap-2">
        <Image src="/brand/logo-lv.jpg" alt="LV" width={96} height={28} className="rounded bg-white" />
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${online ? "bg-emerald-50 text-ok" : "bg-amber-100 text-amber-900"}`}>{online ? "Con señal" : "Sin señal"}</span>
        <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => { setAlmacen(null); setPaquete(null); }}>Bloquear</button>
      </header>

      {ocupado && <p className="mb-3 rounded-xl bg-navy-50 px-4 py-3 font-semibold text-navy" role="status">{ocupado}</p>}
      {aviso && <p className="mb-3 whitespace-pre-line rounded-xl bg-white px-4 py-3 text-sm shadow-sm" role="status">{aviso}</p>}

      <section className="card mb-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <b className="text-lg">{pendientes ? `${pendientes} pendiente(s) de sincronizar` : "Nada pendiente"}</b>
            <div className="text-sm text-mut">{vence ? `Órdenes guardadas hasta ${fechaHora(vence.toISOString())}` : "Sin órdenes guardadas"}</div>
          </div>
          <span className={`grid size-10 place-items-center rounded-full text-lg font-bold ${pendientes ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-ok"}`}>{pendientes}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="btn" disabled={!online || !!ocupado} onClick={() => sync(almacen)}>Sincronizar</button>
          <button className="btn-ghost" disabled={!online || !!ocupado} onClick={() => descargar(almacen)}>Actualizar órdenes</button>
        </div>
        {!online && <p className="mt-2 text-sm text-mut">Cuando vuelva la señal se sincroniza solo si esta pantalla está abierta.</p>}
        {cuenta === "sin_sesion" && online && <a className="mt-2 block font-bold text-navy underline" href="/login?next=/terreno">Inicia sesión para sincronizar</a>}
      </section>

      {rechazados.length > 0 && (
        <section className="card mb-4 border-rojo/50">
          <h2 className="font-bold text-rojo">Escaneos que el sistema no aceptó</h2>
          <ul className="mt-1 text-sm">{rechazados.map((r) => <li key={r.id}><b className="font-mono">{r.codigo}</b>: {r.error}</li>)}</ul>
          <button className="btn-ghost mt-2 min-h-10 text-sm" onClick={async () => { await almacen.borrar("rechazados"); setRechazados([]); }}>Entendido, avisaré a bodega</button>
        </section>
      )}

      <h1 className="h-display mb-2 text-3xl">Mis órdenes</h1>
      {(paquete?.ordenes ?? []).map(({ orden: o, cliente, informe }) => {
        const b = informe ? borradores[informe.id] : undefined;
        return (
          <article key={o.id} className="card mb-3">
            <div className="flex items-center justify-between gap-2 text-sm text-mut">
              <span>{numeroOrden(o.numero)} · {fechaCorta(o.fecha_programada)} {o.hora_programada?.slice(0, 5)}</span>
              {b && <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${b.error ? "bg-red-50 text-rojo" : "bg-amber-100 text-amber-900"}`}>{b.error ? "Error al subir" : b.enviar ? "Terminado · por subir" : "Borrador en el teléfono"}</span>}
            </div>
            <h2 className="h-display mt-1 text-2xl">{cliente.razon_social}</h2>
            <p className="font-semibold">{TIPOS_INFORME[o.tipo_servicio]}</p>
            {o.direccion_visita && <p className="text-sm">{o.direccion_visita}</p>}
            {o.descripcion && <p className="mt-1 text-sm">{o.descripcion}</p>}
            {o.notas_oficina && <p className="mt-2 rounded-xl bg-navy-50 p-2 text-sm"><b>Oficina:</b> {o.notas_oficina}</p>}
            {b?.error && <p className="mt-2 text-sm font-semibold text-rojo">{b.error}</p>}
            {informe ? (
              <button className="btn mt-3 w-full" onClick={() => setVista({ tipo: "informe", ordenId: o.id })}>{b ? "Continuar informe" : "Llenar informe"}</button>
            ) : (
              <p className="mt-3 text-sm text-mut">El informe de esta orden ya fue enviado.</p>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button className="btn-ghost text-sm" onClick={() => setVista({ tipo: "escaner", ordenId: o.id, modo: "salida" })}>QR: salida</button>
              <button className="btn-ghost text-sm" onClick={() => setVista({ tipo: "escaner", ordenId: o.id, modo: "retorno" })}>QR: retorno</button>
            </div>
          </article>
        );
      })}
      {paquete && !paquete.ordenes.length && <p className="card text-center text-mut">No tienes órdenes abiertas asignadas.</p>}
      {!paquete && <p className="card text-center text-mut">No hay órdenes guardadas. {online ? "Presiona «Actualizar órdenes»." : "Conéctate para descargarlas."}</p>}

      <p className="mt-6 text-center text-xs text-mut">
        Los datos se guardan cifrados con tu PIN y se borran al sincronizar, al cerrar sesión o a las {VIGENCIA_HORAS} h.
        {online && <> · <a className="underline" href="/tecnico">Abrir la app completa</a></>}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-navy px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <Image src="/brand/logo-lv.jpg" alt="Lucio Vicencio" width={220} height={64} className="mx-auto mb-4" />
        {children}
      </div>
    </main>
  );
}

function CampoPin({ valor, onChange, autoFocus, etiqueta }: { valor: string; onChange: (v: string) => void; autoFocus?: boolean; etiqueta: string }) {
  return (
    <label className="block">
      <span className="lbl">{etiqueta}</span>
      <input className="inp text-center font-mono text-2xl tracking-[0.5em]" type="password" inputMode="numeric" autoComplete="off"
        maxLength={6} value={valor} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
    </label>
  );
}

function CrearPin({ onListo }: { onListo: (pin: string) => Promise<void> }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <Marco>
      <h1 className="h-display text-3xl">Activar modo sin señal</h1>
      <p className="mt-2 text-sm">Elige un PIN de 6 dígitos. Con él se cifran en este teléfono tus órdenes, informes, fotos y firmas. Si lo ingresas mal {MAX_INTENTOS} veces, se borra todo.</p>
      <form
        className="mt-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pinValido(a)) return setErr("El PIN debe tener 6 dígitos.");
          if (/^(\d)\1{5}$/.test(a) || a === "123456" || a === "654321") return setErr("Elige un PIN menos obvio.");
          if (a !== b) return setErr("Los PIN no coinciden.");
          setOcupado(true);
          try {
            await onListo(a);
          } catch (x) {
            setErr((x as Error).message);
            setOcupado(false);
          }
        }}
      >
        <CampoPin etiqueta="PIN" valor={a} onChange={setA} autoFocus />
        <CampoPin etiqueta="Repite el PIN" valor={b} onChange={setB} />
        {err && <p className="mt-2 font-semibold text-rojo" role="alert">{err}</p>}
        <button className="btn mt-4 w-full" disabled={ocupado}>{ocupado ? "Preparando…" : "Activar y descargar mis órdenes"}</button>
      </form>
    </Marco>
  );
}

function Desbloquear({ meta, onListo, onBorrado }: { meta: Meta; onListo: (a: Almacen) => Promise<void>; onBorrado: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(meta.intentos ? `Intentos fallidos: ${meta.intentos} de ${MAX_INTENTOS}.` : null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <Marco>
      <h1 className="h-display text-3xl">Ingresa tu PIN</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          const r = await desbloquear(pin);
          setPin("");
          if (r instanceof Almacen) return onListo(r);
          setOcupado(false);
          setErr(r.error);
          if (r.borrado) window.setTimeout(onBorrado, 2500);
        }}
      >
        <CampoPin etiqueta="PIN de 6 dígitos" valor={pin} onChange={setPin} autoFocus />
        {err && <p className="mt-2 font-semibold text-rojo" role="alert">{err}</p>}
        <button className="btn mt-4 w-full" disabled={ocupado || pin.length !== 6}>{ocupado ? "Abriendo…" : "Desbloquear"}</button>
      </form>
      <button
        className="mt-4 w-full text-sm text-mut underline"
        onClick={async () => {
          if (!window.confirm("Se borrará todo lo guardado en este teléfono, también lo que no se ha sincronizado. ¿Continuar?")) return;
          await borrarTodo();
          onBorrado();
        }}
      >
        Olvidé el PIN: borrar datos del teléfono
      </button>
    </Marco>
  );
}

function adaptadorEscaner(a: Almacen, p: Paquete, alCambiar: () => void): AdaptadorEscaner {
  const porCodigo = new Map(p.activos.map((x) => [x.codigo, x]));
  const prods = new Map(p.productos.map((x) => [x.codigo, x]));
  const juegos = new Map(p.juegos.map((j) => [j.codigo, j]));
  return {
    enCola: true,
    async buscar(codigo): Promise<InfoCodigo> {
      const x = porCodigo.get(codigo);
      if (x) {
        const j = x.juego ? juegos.get(x.juego) : undefined;
        return {
          clase: "activo", id: codigo, codigo, nombre: x.nombre, estado: x.estado, orden_id: null,
          juego: j ? { codigo: j.codigo, nombre: j.nombre, miembros: p.activos.filter((y) => y.juego === j.codigo).map((y) => y.codigo) } : null,
        };
      }
      const pr = prods.get(codigo);
      if (pr) return { clase: "producto", id: codigo, codigo, nombre: pr.nombre, stock: NaN, unidad: pr.unidad };
      return { clase: "desconocido", codigo };
    },
    async registrar(items) {
      const cola = (await a.leer<ItemLote[]>("cola")) ?? [];
      const ids = new Set(cola.map((c) => c.id));
      await a.escribir("cola", [...cola, ...items.filter((i) => !ids.has(i.id))]);
      alCambiar();
      return { resultados: items.map((i) => ({ id: i.id, ok: true })) };
    },
  };
}

function InformeOffline({
  almacen, entrada, plantillas, borrador, onSalir,
}: {
  almacen: Almacen;
  entrada: Paquete["ordenes"][number];
  plantillas: Paquete["plantillas"];
  borrador?: BorradorLocal;
  onSalir: (msg?: string) => void;
}) {
  const base = entrada.informe!;
  const [listo, setListo] = useState<{ informe: Informe; fotos: FotoUI[]; firmaTec: string | null; firmaCli: string | null } | null>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const url = (b: Blob | null) => {
        if (!b) return null;
        const u = URL.createObjectURL(b);
        urls.current.push(u);
        return u;
      };
      const fotos: FotoUI[] = [];
      for (const f of borrador?.fotos ?? []) {
        const u = url(await almacen.leerBlob(f.blob));
        if (u) fotos.push({ id: f.id, storage_path: "local", url: u, momento: f.momento, descripcion: f.descripcion });
      }
      const firmaTec = borrador?.firmaTecnico ? url(await almacen.leerBlob(borrador.firmaTecnico)) : null;
      const firmaCli = borrador?.firmaCliente ? url(await almacen.leerBlob(borrador.firmaCliente)) : null;
      const informe = { ...base, ...(borrador?.payload ?? {}) } as Informe;
      // Sin señal no se ven firmas que ya están en el servidor; si existían, siguen allá.
      if (firmaTec) informe.firma_tecnico_path = "local";
      if (firmaCli) informe.firma_cliente_path = "local";
      if (vivo) setListo({ informe, fotos, firmaTec, firmaCli });
    })();
    const lista = urls.current;
    return () => {
      vivo = false;
      lista.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [almacen, base, borrador]);

  const clave = `borrador:${base.id}`;
  const actual = useCallback(async (): Promise<BorradorLocal> => {
    return (await almacen.leer<BorradorLocal>(clave)) ?? {
      informeId: base.id, ordenId: base.orden_id, payload: {}, enviar: false, firmaTecnico: null, firmaCliente: null, fotos: [], actualizado: Date.now(),
    };
  }, [almacen, base, clave]);

  const adaptador: AdaptadorOffline = useMemo(() => ({
    fotosEnServidor: entrada.fotosEnServidor,
    async guardarFoto(blob, momento) {
      const id = crypto.randomUUID();
      await almacen.guardarBlob(`foto:${id}`, blob);
      const b = await actual();
      await almacen.escribir(clave, { ...b, fotos: [...b.fotos, { id, blob: `foto:${id}`, momento, descripcion: "" }], actualizado: Date.now(), error: undefined });
      const u = URL.createObjectURL(blob);
      urls.current.push(u);
      return { id, storage_path: "local", url: u, momento, descripcion: "" };
    },
    async quitarFoto(f) {
      const b = await actual();
      await almacen.borrarBlob(`foto:${f.id}`);
      await almacen.escribir(clave, { ...b, fotos: b.fotos.filter((x) => x.id !== f.id), actualizado: Date.now() });
    },
    async editarFoto(f, cambios) {
      const b = await actual();
      await almacen.escribir(clave, { ...b, fotos: b.fotos.map((x) => (x.id === f.id ? { ...x, ...cambios } : x)), actualizado: Date.now() });
    },
    async guardar({ payload, firmaTecnico, firmaCliente, borrarFirmaTecnico, borrarFirmaCliente, enviar }) {
      const b = await actual();
      let ft = b.firmaTecnico;
      let fc = b.firmaCliente;
      if (firmaTecnico) { ft = `firma-tec:${base.id}`; await almacen.guardarBlob(ft, firmaTecnico); }
      if (firmaCliente) { fc = `firma-cli:${base.id}`; await almacen.guardarBlob(fc, firmaCliente); }
      const p = { ...payload };
      if (borrarFirmaTecnico) { p.firma_tecnico_path = null; if (ft) await almacen.borrarBlob(ft); ft = null; }
      if (borrarFirmaCliente) { p.firma_cliente_path = null; if (fc) await almacen.borrarBlob(fc); fc = null; }
      await almacen.escribir(clave, { ...b, payload: p, firmaTecnico: ft, firmaCliente: fc, enviar, actualizado: Date.now(), error: undefined });
    },
    onEnviado() {
      onSalir("Informe terminado y guardado en el teléfono. Se enviará a aprobación al sincronizar.");
    },
  }), [almacen, actual, clave, base.id, entrada.fotosEnServidor, onSalir]);

  if (!listo) return <p className="p-6 text-center text-mut">Abriendo…</p>;
  return (
    <div>
      <div className="mx-auto max-w-xl px-3 pt-3">
        <button className="text-sm font-bold text-navy underline" onClick={() => onSalir()}>← Volver a mis órdenes</button>
      </div>
      <InformeForm
        informe={listo.informe}
        cliente={entrada.cliente}
        ordenLabel={`Orden ${numeroOrden(entrada.orden.numero)}`}
        plantillas={plantillas}
        fotosIniciales={listo.fotos}
        firmaTecnicoUrl={listo.firmaTec}
        firmaClienteUrl={listo.firmaCli}
        offline={adaptador}
      />
    </div>
  );
}
