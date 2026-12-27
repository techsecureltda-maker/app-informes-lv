"use client";
import { useActionState, useState } from "react";
import { crearActivos } from "../actions";
import { CATEGORIAS_ACTIVO, normalizarPrefijo, type CategoriaActivo, type Juego } from "@/lib/inventario";

export default function NuevoActivoForm({ juegos }: { juegos: Juego[] }) {
  const [estado, action, pending] = useActionState(crearActivos, null);
  const [cat, setCat] = useState<CategoriaActivo>("cable");
  const [calibre, setCalibre] = useState("");
  const [prefijo, setPrefijo] = useState("");
  const [juego, setJuego] = useState("");
  const sugerido = normalizarPrefijo(
    cat === "cable" && calibre ? `CAB-${calibre.replace(/\s*(mcm|mm2|mm²|awg)\s*/i, "").replace("/", "")}` : CATEGORIAS_ACTIVO[cat].prefijo,
  );
  const esCable = cat === "cable";
  const esEquipo = ["generador", "banco_carga", "tta", "tablero"].includes(cat);

  return (
    <form action={action} className="card max-w-3xl">
      <div className="grid gap-x-4 sm:grid-cols-2">
        <div>
          <label className="lbl">Categoría</label>
          <select className="inp" name="categoria" value={cat} onChange={(e) => setCat(e.target.value as CategoriaActivo)}>
            {Object.entries(CATEGORIAS_ACTIVO).map(([v, c]) => <option key={v} value={v}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="lbl">Nombre (sale en la etiqueta)</label>
          <input className="inp" name="nombre" required placeholder={esCable ? "Cable 250 MCM 25 m" : "Banco de carga 100 kW"} />
        </div>

        {esCable && (
          <>
            <div><label className="lbl">Calibre</label><input className="inp" name="f_calibre" value={calibre} onChange={(e) => setCalibre(e.target.value)} placeholder="250 MCM, 1/0, 4/0, 120 mm²" /></div>
            <div><label className="lbl">Largo (m)</label><input className="inp" name="f_largo_m" inputMode="decimal" placeholder="25" /></div>
            <div><label className="lbl">Conector / terminal</label><input className="inp" name="f_conector" placeholder="Camlock, terminal ojo…" /></div>
          </>
        )}
        {esEquipo && (
          <>
            <div><label className="lbl">Marca</label><input className="inp" name="f_marca" /></div>
            <div><label className="lbl">Modelo</label><input className="inp" name="f_modelo" /></div>
            <div><label className="lbl">N° de serie</label><input className="inp" name="f_serie" /></div>
            {cat === "generador" ? (
              <div><label className="lbl">Potencia kVA</label><input className="inp" name="f_potencia_kva" inputMode="decimal" /></div>
            ) : cat === "banco_carga" ? (
              <div><label className="lbl">Potencia kW</label><input className="inp" name="f_potencia_kw" inputMode="decimal" /></div>
            ) : (
              <div><label className="lbl">Amperes</label><input className="inp" name="f_amperes" inputMode="decimal" /></div>
            )}
          </>
        )}

        <div>
          <label className="lbl">Cantidad de unidades</label>
          <input className="inp" name="cantidad" type="number" min={1} max={100} defaultValue={1} />
        </div>
        <div>
          <label className="lbl">Prefijo del código</label>
          <input className="inp font-mono uppercase" name="prefijo" value={prefijo || sugerido} onChange={(e) => setPrefijo(e.target.value)} />
          <p className="mt-1 text-sm text-mut">Quedarán como <b className="font-mono">{normalizarPrefijo(prefijo || sugerido)}-01</b>, -02… siguiendo los que ya existan.</p>
        </div>

        <div>
          <label className="lbl">Juego (opcional)</label>
          <select className="inp" name="juego_id" value={juego} onChange={(e) => setJuego(e.target.value)}>
            <option value="">Sin juego</option>
            <option value="nuevo">+ Crear juego nuevo</option>
            {juegos.map((j) => <option key={j.id} value={j.id}>{j.codigo} · {j.nombre}</option>)}
          </select>
        </div>
        {juego === "nuevo" && (
          <div><label className="lbl">Nombre del juego</label><input className="inp" name="juego_nombre" placeholder="Juego cables 250 MCM N°1" /></div>
        )}
        <div className="sm:col-span-2"><label className="lbl">Descripción / notas</label><textarea className="inp" name="descripcion" /></div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button className="btn" name="imprimir" value="1" disabled={pending}>{pending ? "Creando…" : "Crear e imprimir etiquetas"}</button>
        <button className="btn-ghost" disabled={pending}>Solo crear</button>
        {estado?.error && <span className="font-semibold text-rojo" role="alert">{estado.error}</span>}
        {estado?.ok && <span className="font-semibold text-ok">{estado.ok}</span>}
      </div>
    </form>
  );
}
