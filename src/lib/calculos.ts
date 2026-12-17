import { PCT_CARGA } from "./constantes";

/**
 * Regla de Miguel (confirmada 14-dic-2026):
 *  A nominal = kVA × 1,5 (380 V)
 *  100 % de la prueba con banco = 80 % del equipo
 *  A esperado por escalón = A100 × %
 *  kW esperado = kVA × 0,8 × %   (banco resistivo, fp 1)
 * Los factores son editables y se guardan en mediciones.banco_carga.referencia.
 */
export function referenciaBanco(
  kva: number | null,
  factorAKva = 1.5,
  pctBanco = 80,
) {
  if (!kva || !Number.isFinite(kva)) return null;
  const pb = pctBanco / 100;
  const inom = kva * factorAKva;
  const i100 = inom * pb;
  const kw100 = kva * pb;
  return {
    kva,
    factorAKva,
    pctBanco,
    inom,
    i100,
    kw100,
    escalones: PCT_CARGA.map((p) => ({ pct: p, a: (i100 * p) / 100, kw: (kw100 * p) / 100 })),
  };
}
