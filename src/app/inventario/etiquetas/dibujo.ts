import type { ItemEtiqueta } from "./Etiquetas";

export type CintaBrother = "dk62" | "dk29";

const PX = 300 / 25.4; // puntos por mm: la QL-800 imprime a 300 ppp
const mm = (v: number) => Math.round(v * PX);
const PROPIEDAD = "PROPIEDAD LUCIO VICENCIO";

type Ctx = CanvasRenderingContext2D;

function lienzo(ancho: number, alto: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = ancho;
  c.height = alto;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas no disponible");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, ancho, alto);
  ctx.fillStyle = "#000";
  return [c, ctx];
}

/** Dibuja el QR con módulos de un número entero de puntos, sin bordes grises. Devuelve su lado en puntos. */
async function dibujarQr(ctx: Ctx, svg: string, x: number, yCentro: number, ladoMax: number) {
  const modulos = Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1]);
  if (!modulos) throw new Error("QR sin viewBox");
  const lado = Math.floor(ladoMax / modulos) * modulos;
  const img = new Image();
  // Firefox no dibuja en canvas un SVG sin width/height.
  img.src = `data:image/svg+xml,${encodeURIComponent(svg.replace("<svg ", `<svg width="${lado}" height="${lado}" `))}`;
  await img.decode();
  ctx.drawImage(img, x, Math.round(yCentro - lado / 2), lado, lado);
  return lado;
}

function fuente(ctx: Ctx, familia: string, alto: number, peso: number) {
  ctx.font = `${peso} ${alto}px ${familia}`;
}

/** Parte el texto en líneas que caben en `ancho`; si sobra, termina en «…». */
function partir(ctx: Ctx, texto: string, ancho: number, max: number): string[] {
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (!actual || ctx.measureText(prueba).width <= ancho) actual = prueba;
    else { lineas.push(actual); actual = palabra; }
  }
  if (actual) lineas.push(actual);
  const visibles = lineas.slice(0, max);
  return visibles.map((l, i) => {
    const cortada = i === max - 1 && lineas.length > max;
    if (!cortada && ctx.measureText(l).width <= ancho) return l;
    let t = l;
    while (t && ctx.measureText(`${t}…`).width > ancho) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  });
}

type Bloque = { texto: string; alto: number; peso: number; familia: string; max: number; antes: number; ajustar?: boolean };

/** Apila bloques de texto centrados en vertical dentro de la caja. */
function dibujarTexto(ctx: Ctx, bloques: Bloque[], x: number, ancho: number, altoCaja: number, centrado: boolean) {
  const filas = bloques.filter((b) => b.texto).map((b, i) => {
    let alto = mm(b.alto);
    fuente(ctx, b.familia, alto, b.peso);
    if (b.ajustar) {
      const w = ctx.measureText(b.texto).width;
      if (w > ancho) alto = Math.floor((alto * ancho) / w);
      fuente(ctx, b.familia, alto, b.peso);
    }
    return { ...b, px: alto, sep: i ? mm(b.antes) : 0, lineas: b.ajustar ? [b.texto] : partir(ctx, b.texto, ancho, b.max) };
  });
  const interlinea = 1.15;
  const total = filas.reduce((n, f) => n + f.sep + f.lineas.length * f.px * interlinea, 0);
  let y = (altoCaja - total) / 2;
  ctx.textBaseline = "middle";
  ctx.textAlign = centrado ? "center" : "left";
  for (const f of filas) {
    y += f.sep;
    fuente(ctx, f.familia, f.px, f.peso);
    for (const l of f.lineas) {
      ctx.fillText(l, centrado ? x + ancho / 2 : x, y + (f.px * interlinea) / 2);
      y += f.px * interlinea;
    }
  }
}

async function dibujarDk62(ctx: Ctx, it: ItemEtiqueta, ancho: number, alto: number, sans: string) {
  const lado = await dibujarQr(ctx, it.svg, mm(5), alto / 2, mm(50));
  const x = mm(5) + lado + mm(5);
  dibujarTexto(ctx, [
    { texto: it.codigo, alto: 8, peso: 800, familia: "monospace", max: 1, antes: 0, ajustar: true },
    { texto: it.nombre, alto: 4.2, peso: 500, familia: sans, max: 4, antes: 2 },
    { texto: it.detalle, alto: 3.4, peso: 500, familia: sans, max: 3, antes: 1.5 },
    { texto: PROPIEDAD, alto: 3, peso: 700, familia: sans, max: 2, antes: 2 },
  ], x, ancho - x - mm(4), alto, false);
}

async function dibujarDk29(ctx: Ctx, it: ItemEtiqueta, ancho: number, alto: number, envolver: number, sans: string) {
  const cara = mm(32);
  for (const x0 of [0, ancho - cara]) {
    const lado = await dibujarQr(ctx, it.svg, x0 + mm(2), alto / 2, mm(22));
    ctx.save();
    ctx.translate(x0 + mm(2) + lado + mm(3), alto / 2);
    ctx.rotate(-Math.PI / 2);
    let px = mm(2.9);
    fuente(ctx, "monospace", px, 800);
    px = Math.min(px, Math.floor((px * mm(25)) / ctx.measureText(it.codigo).width));
    fuente(ctx, "monospace", px, 800);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(it.codigo, 0, 0);
    ctx.restore();
  }
  // Marcas de doblez donde empieza y termina la parte que envuelve el cable.
  for (const x of [cara, ancho - cara]) for (let y = 0; y < alto; y += mm(1.5)) ctx.fillRect(x, y, 2, mm(0.5));
  dibujarTexto(ctx, [
    { texto: it.codigo, alto: 4, peso: 800, familia: "monospace", max: 1, antes: 0, ajustar: true },
    { texto: it.detalle || it.nombre, alto: 2.6, peso: 500, familia: sans, max: 3, antes: 0.8 },
    { texto: PROPIEDAD, alto: 2.3, peso: 700, familia: sans, max: 2, antes: 0.8 },
  ], cara + mm(1), mm(envolver) - mm(2), alto, true);
}

/** Etiqueta Brother completa como PNG en blanco y negro puro, en vertical (ancho = cinta) y ya girada 90°. */
export async function dibujarEtiqueta(it: ItemEtiqueta, cinta: CintaBrother, largoMm: number, envolver: number): Promise<string> {
  const sans = getComputedStyle(document.body).fontFamily;
  // Si la fuente no carga se usa la del sistema: la etiqueta debe salir igual.
  await Promise.allSettled([500, 700].map((p) => document.fonts.load(`${p} 40px ${sans}`)));

  const ancho = mm(largoMm);
  const alto = mm(cinta === "dk62" ? 62 : 29);
  const [apaisada, ctx] = lienzo(ancho, alto);
  if (cinta === "dk62") await dibujarDk62(ctx, it, ancho, alto, sans);
  else await dibujarDk29(ctx, it, ancho, alto, envolver, sans);

  const [vertical, v] = lienzo(alto, ancho);
  v.translate(alto, 0);
  v.rotate(Math.PI / 2);
  v.drawImage(apaisada, 0, 0);

  // Solo blanco o negro: los grises salen como bordes rojos en la cinta negro/rojo.
  const datos = v.getImageData(0, 0, alto, ancho);
  const d = datos.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = d[i] < 140 ? 0 : 255;
  v.putImageData(datos, 0, 0);
  return vertical.toDataURL("image/png");
}
