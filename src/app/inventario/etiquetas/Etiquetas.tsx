"use client";
import { useEffect, useMemo, useState } from "react";
import { dibujarEtiqueta, type CintaBrother } from "./dibujo";

export type ItemEtiqueta = { id: string; codigo: string; nombre: string; detalle: string; cable: boolean; svg: string };

type Formato = "hoja" | "hoja_grande" | "dk62" | "dk29";

const FORMATOS: Record<Formato, { nombre: string; desc: string }> = {
  hoja: {
    nombre: "Hoja carta · 15 etiquetas (63 × 50 mm)",
    desc: "Impresora láser. Cortar por la línea punteada, plastificar dejando 3 mm de borde sellado y perforar para la brida. Para cajas de paso, TTA, cajas de productos y estantes.",
  },
  hoja_grande: {
    nombre: "Hoja carta · 6 etiquetas grandes (95 × 85 mm)",
    desc: "Impresora láser. QR grande que se lee de lejos. Para generadores y bancos de carga: pegar o remachar en una zona fría del gabinete, lejos del escape.",
  },
  dk62: {
    nombre: "Brother QL-800 · DK 62 mm grande (62 × 100 mm)",
    desc: "Rollo continuo de 62 mm (DK-2251 negro/rojo, DK-22205 papel o DK-22212 film). QR de 50 mm, impreso cruzado a lo largo de la cinta. En el diálogo de impresión: la Brother, papel 62 mm, orientación vertical, márgenes «Ninguno» y escala 100 %.",
  },
  dk29: {
    nombre: "Brother QL-800 · DK 29 mm bandera para cable",
    desc: "Solo con el rollo de 29 mm puesto (DK-22211, film blanco). Se imprime el QR dos veces: el centro envuelve el cable y las puntas se pegan entre sí formando una bandera, así se lee por ambos lados. Cubrir la zona del cable con termocontraíble transparente. Orientación vertical, márgenes «Ninguno» y escala 100 %.",
  },
};

const LARGO_DK62 = 100; // mm: el largo que trae por defecto el controlador de la QL-800 en 62 mm

export default function Etiquetas({ items, inicial }: { items: ItemEtiqueta[]; inicial?: string }) {
  const hayCables = items.some((i) => i.cable);
  const [formato, setFormato] = useState<Formato>(
    inicial && inicial in FORMATOS ? (inicial as Formato) : hayCables && items.every((i) => i.cable) ? "dk62" : "hoja",
  );
  const [copias, setCopias] = useState(1);
  const [envolver, setEnvolver] = useState(70); // mm alrededor del cable (≈ π × diámetro)
  const [saltar, setSaltar] = useState(0); // etiquetas ya usadas en la hoja

  const lista = useMemo(() => items.flatMap((i) => Array.from({ length: copias }, () => i)), [items, copias]);
  const largoDk29 = 2 * 32 + envolver;

  const css = {
    hoja: `@page{size:letter;margin:12mm 13mm}`,
    hoja_grande: `@page{size:letter;margin:10mm 12mm}`,
    // Siempre en vertical (ancho = cinta): si la página es apaisada, la Brother la achica o la corta.
    dk62: `@page{size:62mm ${LARGO_DK62}mm;margin:0}`,
    dk29: `@page{size:29mm ${largoDk29}mm;margin:0}`,
  }[formato];

  const porHoja = formato === "hoja" ? 15 : formato === "hoja_grande" ? 6 : 1;
  const conHuecos: (ItemEtiqueta | null)[] = porHoja > 1 ? [...Array(Math.min(saltar, porHoja - 1)).fill(null), ...lista] : lista;
  const paginas: (ItemEtiqueta | null)[][] = [];
  for (let i = 0; i < conHuecos.length; i += porHoja) paginas.push(conHuecos.slice(i, i + porHoja));

  return (
    <>
      <style>{`${css}
        .qr svg{width:100%;height:100%;display:block}
        @media print{ body{background:#fff!important} .pagina{box-shadow:none!important;margin:0!important;break-after:page} .pagina:last-child{break-after:auto} }
      `}</style>

      <section className="card mb-5 print:hidden">
        <h1 className="h-display text-3xl">Imprimir etiquetas QR</h1>
        <p className="text-mut">{items.length} código(s) · {lista.length} etiqueta(s)</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(Object.keys(FORMATOS) as Formato[]).map((f) => (
            <label key={f} className={`cursor-pointer rounded-xl border-2 p-3 ${formato === f ? "border-navy bg-navy-50" : "border-line"}`}>
              <input type="radio" name="formato" className="mr-2" checked={formato === f} onChange={() => setFormato(f)} />
              <b>{FORMATOS[f].nombre}</b>
              <p className="mt-1 text-sm text-mut">{FORMATOS[f].desc}</p>
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <div><label className="lbl">Copias de cada una</label><input className="inp w-28" type="number" min={1} max={10} value={copias} onChange={(e) => setCopias(Math.max(1, Math.min(10, +e.target.value || 1)))} /></div>
          {porHoja > 1 && (
            <div><label className="lbl">Saltar etiquetas ya usadas</label><input className="inp w-28" type="number" min={0} max={porHoja - 1} value={saltar} onChange={(e) => setSaltar(Math.max(0, Math.min(porHoja - 1, +e.target.value || 0)))} /></div>
          )}
          {formato === "dk29" && (
            <div>
              <label className="lbl">Largo que envuelve el cable (mm)</label>
              <input className="inp w-28" type="number" min={30} max={200} value={envolver} onChange={(e) => setEnvolver(Math.max(30, Math.min(200, +e.target.value || 70)))} />
              <p className="mt-1 text-xs text-mut">≈ 3,2 × diámetro exterior del cable. Total: {largoDk29} mm.</p>
            </div>
          )}
          <button type="button" className="btn" onClick={() => window.print()}>Imprimir</button>
        </div>
        {hayCables && formato !== "dk29" && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Hay cables en la selección: para tramos de cable no envuelvas el QR en el cable, porque curvado no se lee. Cuelga la etiqueta plastificada con una brida cerca del terminal o, si tienes el rollo de 29 mm, usa la bandera.</p>
        )}
      </section>

      <div className="flex flex-col items-center gap-6 print:block">
        {paginas.map((pag, n) => (
          <div key={n} className="pagina bg-white shadow-lg" style={estiloPagina(formato, largoDk29)}>
            {formato === "hoja" && (
              <div className="grid grid-cols-3" style={{ gridTemplateRows: "repeat(5, 50mm)", gridTemplateColumns: "repeat(3, 63mm)" }}>
                {pag.map((it, i) => <Celda key={i} it={it} qr={28} ancho={63} alto={50} />)}
              </div>
            )}
            {formato === "hoja_grande" && (
              <div className="grid" style={{ gridTemplateRows: "repeat(3, 85mm)", gridTemplateColumns: "repeat(2, 95mm)" }}>
                {pag.map((it, i) => <Celda key={i} it={it} qr={54} ancho={95} alto={85} grande />)}
              </div>
            )}
            {formato === "dk62" && pag[0] && <EtiquetaBrother it={pag[0]} cinta="dk62" largo={LARGO_DK62} envolver={0} />}
            {formato === "dk29" && pag[0] && <EtiquetaBrother it={pag[0]} cinta="dk29" largo={largoDk29} envolver={envolver} />}
          </div>
        ))}
      </div>
    </>
  );
}

function estiloPagina(f: Formato, largo: number): React.CSSProperties {
  if (f === "dk62") return { width: "62mm", height: `${LARGO_DK62}mm`, overflow: "hidden" };
  if (f === "dk29") return { width: "29mm", height: `${largo}mm`, overflow: "hidden" };
  return { width: f === "hoja" ? "189mm" : "190mm", minHeight: f === "hoja" ? "250mm" : "255mm" };
}

const clamp = (lineas: number): React.CSSProperties => ({
  display: "-webkit-box", WebkitLineClamp: lineas, WebkitBoxOrient: "vertical", overflow: "hidden",
});

function Qr({ svg, mm }: { svg: string; mm: number }) {
  return <div className="qr shrink-0" style={{ width: `${mm}mm`, height: `${mm}mm` }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Celda({ it, qr, ancho, alto, grande }: { it: ItemEtiqueta | null; qr: number; ancho: number; alto: number; grande?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center text-center text-black" style={{ width: `${ancho}mm`, height: `${alto}mm`, outline: "0.2mm dashed #999", padding: "2.5mm" }}>
      {it && (
        <>
          <div style={{ fontSize: grande ? "3.2mm" : "2.4mm", fontWeight: 700, letterSpacing: "0.3mm" }}>LUCIO VICENCIO Y CÍA. LTDA.</div>
          <div style={{ padding: "1.5mm" }}><Qr svg={it.svg} mm={qr} /></div>
          <div className="font-mono" style={{ fontSize: grande ? "7mm" : `${Math.min(4.6, 50 / (it.codigo.length * 0.6))}mm`, fontWeight: 800, lineHeight: 1, whiteSpace: "nowrap" }}>{it.codigo}</div>
          <div style={{ ...clamp(2), fontSize: grande ? "3.6mm" : "2.7mm", lineHeight: 1.15, marginTop: "0.8mm" }}>{it.nombre}</div>
        </>
      )}
    </div>
  );
}

/**
 * Las etiquetas Brother se imprimen como una sola imagen ya girada: el texto en HTML girado
 * se perdía al imprimir y los bordes suavizados salían rojos en la cinta negro/rojo.
 */
function EtiquetaBrother({ it, cinta, largo, envolver }: { it: ItemEtiqueta; cinta: CintaBrother; largo: number; envolver: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vigente = true;
    dibujarEtiqueta(it, cinta, largo, envolver).then(
      (url) => { if (vigente) { setSrc(url); setError(false); } },
      () => { if (vigente) setError(true); },
    );
    return () => { vigente = false; };
  }, [it, cinta, largo, envolver]);

  if (error) return <p className="p-2 text-sm text-rojo">No se pudo dibujar la etiqueta {it.codigo}. Recarga la página.</p>;
  if (!src) return <p className="p-2 text-sm text-mut">Preparando…</p>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={`Etiqueta ${it.codigo}`} style={{ display: "block", width: "100%", height: "100%", imageRendering: "pixelated" }} />;
}
