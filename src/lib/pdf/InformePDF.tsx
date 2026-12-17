/* eslint-disable jsx-a11y/alt-text -- <Image> de react-pdf no tiene atributo alt */
/* PDF oficial LV en hoja OFICIO (8,5 × 13 pulgadas = 612 × 936 pt).
   Replica el diseño aprobado: membrete con logo y dibujo motor/alternador,
   pie azul con la dirección y tres firmas (técnico, Gerente General, cliente). */
import { Document, Font, Image, Page, Polyline, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { LOGO_LV_JPG, MOTOR_ALTERNADOR_PNG } from "./assets";
import { COLS_BANCO, EMPRESA, MOMENTOS_FOTO, PCT_CARGA, RESULTADOS, TIPOS_INFORME } from "@/lib/constantes";
import { referenciaBanco } from "@/lib/calculos";
import { fechaLarga, fmtNum, numeroInforme } from "@/lib/formato";
import type { Cliente, FilaBanco, Informe } from "@/lib/types";

export const OFICIO: [number, number] = [612, 936];

// Sin guiones de corte de palabra (el informe original no los usa).
Font.registerHyphenationCallback((word) => [word]);
const NAVY = "#1b1f8f";

export interface DatosPDF {
  informe: Informe;
  cliente: Pick<Cliente, "razon_social" | "telefono" | "email" | "direccion" | "comuna">;
  tecnico: { nombre: string; cargo: string | null } | null;
  firmante: { nombre: string; titulo: string; cargo: string };
  fotos: { src: string; momento: string | null; descripcion: string | null }[];
  firmaTecnico: string | null;
  firmaCliente: string | null;
  firmaGerente: string | null;
  fechaCarta: string; // ISO
  borrador: boolean; // marca de agua "VISTA PREVIA"
}

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingHorizontal: 46, paddingBottom: 86, fontFamily: "Helvetica", fontSize: 9.6, color: "#111", lineHeight: 1.35 },
  lh: { flexDirection: "row", borderBottomWidth: 1.1, borderBottomColor: "#000", paddingBottom: 6, marginBottom: 4 },
  lhL: { width: "50%" },
  lhR: { width: "50%", alignItems: "center" },
  em: { color: NAVY, fontFamily: "Helvetica-Bold", fontSize: 8.4, marginTop: 4, marginLeft: 13, lineHeight: 1.2 },
  web: { color: NAVY, fontFamily: "Helvetica-Bold", fontSize: 11.5, marginTop: 3 },
  lhTxt: { color: NAVY, fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "center", lineHeight: 1.3 },
  num: { textAlign: "right", marginTop: 8, marginBottom: 7, fontSize: 10.5 },
  dest: { flexDirection: "row", fontSize: 9.6 },
  b: { fontFamily: "Helvetica-Bold" },
  u: { textDecoration: "underline" },
  intro: { textIndent: 30, marginTop: 10, marginBottom: 4, textAlign: "justify" },
  st: { fontFamily: "Helvetica-Bold", borderBottomWidth: 0.8, borderBottomColor: "#000", marginTop: 10, marginBottom: 5, paddingBottom: 1.5, fontSize: 9.6 },
  row: { flexDirection: "row" },
  th: { backgroundColor: "#c6c9d6", fontFamily: "Helvetica-Bold", borderWidth: 0.6, borderColor: "#555", paddingVertical: 2.5, paddingHorizontal: 1.5, textAlign: "center", fontSize: 7.6, lineHeight: 1.1 },
  td: { borderWidth: 0.6, borderColor: "#555", paddingVertical: 2, paddingHorizontal: 2, textAlign: "center", fontSize: 8.6 },
  eqL: { backgroundColor: "#eef0f6", fontFamily: "Helvetica-Bold", borderWidth: 0.6, borderColor: "#555", padding: 3, width: "17%", fontSize: 8.8 },
  eqV: { borderWidth: 0.6, borderColor: "#555", padding: 3, width: "33%", fontSize: 8.8 },
  ckItem: { flexDirection: "row", marginBottom: 1.5, paddingRight: 8 },
  refn: { fontSize: 7.8, marginTop: 3, color: "#333" },
  res: { borderWidth: 1.1, borderColor: NAVY, color: NAVY, fontFamily: "Helvetica-Bold", paddingVertical: 2, paddingHorizontal: 7, fontSize: 8.6, marginRight: 8, borderRadius: 2 },
  resNo: { borderColor: "#d23a2c", color: "#d23a2c" },
  fotos: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  foto: { width: "49%", borderWidth: 0.7, borderColor: "#999", marginBottom: 7 },
  fotoImg: { width: "100%", height: 150, objectFit: "cover" },
  fotoCap: { fontSize: 7.8, paddingVertical: 2, paddingHorizontal: 4, borderTopWidth: 0.7, borderTopColor: "#999" },
  sigs: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 },
  sig: { width: "31%", alignItems: "center", textAlign: "center", fontSize: 8.4, lineHeight: 1.3 },
  sigIm: { height: 56, justifyContent: "flex-end", alignItems: "center", width: "100%" },
  sigLn: { borderTopWidth: 0.8, borderTopColor: "#000", paddingTop: 3, width: "100%", textAlign: "center" },
  pf: { position: "absolute", left: 46, right: 46, bottom: 22, borderTopWidth: 1.1, borderTopColor: "#000", paddingTop: 4, color: NAVY, fontFamily: "Times-Bold", fontSize: 8.2, textAlign: "center", lineHeight: 1.3 },
  pg: { position: "absolute", right: 46, bottom: 60, fontSize: 7.4, color: "#666" },
  marca: { position: "absolute", top: 420, left: 0, right: 0, textAlign: "center", fontSize: 64, color: "#e9ebf5", fontFamily: "Helvetica-Bold", transform: "rotate(-30deg)" },
});

function Check() {
  return (
    <Svg width={8} height={8} viewBox="0 0 10 10" style={{ marginRight: 4, marginTop: 1.5 }}>
      <Polyline points="1.5,5.5 4,8 8.5,2" stroke={NAVY} strokeWidth={1.8} fill="none" />
    </Svg>
  );
}

function Membrete() {
  return (
    <View style={s.lh} fixed>
      <View style={s.lhL}>
        <Image src={LOGO_LV_JPG} style={{ width: 172 }} />
        <View style={{ marginLeft: 13, marginTop: 4 }}>
          <Text style={[s.em, { marginLeft: 0, marginTop: 0 }]}>FONOS EMERGENCIA</Text>
          <View style={{ flexDirection: "row" }}>
            <Text style={[s.em, { marginLeft: 0, marginTop: 0 }]}>LAS 24 HORAS:  </Text>
            <Text style={[s.em, { marginLeft: 0, marginTop: 0 }]}>99 870 93 58{"\n"}99 818 21 67</Text>
          </View>
        </View>
        <Text style={s.web}>www.luciovicencio.cl</Text>
      </View>
      <View style={s.lhR}>
        <Text style={s.lhTxt}>ELECTROMECANICA INDUSTRIAL{"\n"}SERVICIO INTEGRAL GRUPOS ELECTROGENOS</Text>
        <View style={{ position: "relative", width: 188, marginTop: 5 }}>
            <Image src={MOTOR_ALTERNADOR_PNG} style={{ width: 188 }} />
          <Text style={{ position: "absolute", left: 95, top: 28, color: "#fff", fontSize: 5.6, fontFamily: "Helvetica-Bold", lineHeight: 1.1 }}>MOTOR{"\n"}DIESEL</Text>
          <Text style={{ position: "absolute", left: 134, top: 32, color: "#fff", fontSize: 5.6, fontFamily: "Helvetica-Bold" }}>ALTERNADOR</Text>
        </View>
      </View>
    </View>
  );
}

function Pie() {
  return (
    <>
      <Text style={s.pg} fixed render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
      <View style={s.pf} fixed>
        <Text>Fabricación – Representación – Asesorías en Electricidad y Electrónica Industrial</Text>
        <Text>AVIADOR ZAÑARTU N° 2025 – CONCHALI – SANTIAGO</Text>
        <Text>FONOS: 22734 52 46 – 22736 41 98</Text>
        <Text>E-Mail: luciovicencioltda@gmail.com</Text>
      </View>
    </>
  );
}

const v = (x: unknown) => (x === null || x === undefined || x === "" ? "—" : String(x));

export function introPorDefecto(i: Informe): string {
  const e = i.equipo_snapshot ?? {};
  const equipo = [e.marca, e.potencia_kva ? `de ${fmtNum(Number(e.potencia_kva))}KVA` : null].filter(Boolean).join(" ");
  const fecha = fechaLarga(i.fecha_ejecucion);
  return `Por intermedio de la presente me es muy grato hacer llegar a Ud., INFORME TÉCNICO correspondiente a ${TIPOS_INFORME[i.tipo].toLowerCase()}${equipo ? ` de equipo ${equipo}` : ""}${fecha ? `, realizada el ${fecha}` : ""}.`;
}

export default function InformePDF({ d }: { d: DatosPDF }) {
  const i = d.informe;
  const e = i.equipo_snapshot ?? {};
  const trabajos = (i.trabajos_realizados ?? []).filter((t) => t.realizado);
  const mitad = Math.ceil(trabajos.length / 2);
  const banco = i.mediciones?.banco_carga;
  const filasBanco = banco?.filas?.filter((f) => COLS_BANCO.some(([k]) => f[k] !== null && f[k] !== undefined)) ?? [];
  const ref = banco ? referenciaBanco(Number(e.potencia_kva) || null, banco.referencia?.factor_a_kva, banco.referencia?.pct_banco) : null;
  const ais = i.mediciones?.aislacion;
  const recs = i.recomendaciones ?? [];
  let n = 0;
  const sec = (t: string) => `${++n}.- ${t}`;

  return (
    <Document title={`INF. TEC. ${numeroInforme(i.numero, i.anio)} ${d.cliente.razon_social}`} author={EMPRESA.razonSocial} language="es">
      <Page size={OFICIO} style={s.page}>
        <Membrete />
        {d.borrador && <Text style={s.marca} fixed>VISTA PREVIA</Text>}

        <Text style={s.num}>INFORME TÉCNICO <Text style={s.b}>{numeroInforme(i.numero, i.anio)}</Text></Text>

        <View style={s.dest}>
          <View style={{ width: "50%", paddingRight: 8 }}>
            <Text>SEÑORES</Text>
            <Text style={s.b}>{d.cliente.razon_social}</Text>
            <Text>FONO: {v(i.atencion_telefono || d.cliente.telefono)}</Text>
            <Text>E-MAIL: <Text style={s.u}>{v(i.atencion_email || d.cliente.email)}</Text></Text>
          </View>
          <View style={{ width: "50%", paddingTop: 20 }}>
            <Text style={{ marginBottom: 4 }}><Text style={s.b}>AT. :</Text> {[i.atencion_tratamiento, i.atencion_nombre].filter(Boolean).join(" ") || "—"}</Text>
            <Text style={{ marginBottom: 4 }}><Text style={s.b}>REF :</Text> <Text style={s.u}>{i.referencia}.-</Text></Text>
            <Text>{(i.ciudad_emision || EMPRESA.ciudad).toUpperCase()}, {fechaLarga(d.fechaCarta)}</Text>
          </View>
        </View>

        <Text style={s.intro}>{i.introduccion || introPorDefecto(i)}</Text>

        <Text style={s.st}>{sec("DATOS DEL EQUIPO")}</Text>
        <View style={s.row}>
          <Text style={s.eqL}>Marca</Text><Text style={s.eqV}>{v(e.marca)}</Text>
          <Text style={s.eqL}>Modelo</Text><Text style={s.eqV}>{v(e.modelo)}</Text>
        </View>
        <View style={s.row}>
          <Text style={s.eqL}>Serie</Text><Text style={s.eqV}>{v(e.numero_serie)}</Text>
          <Text style={s.eqL}>Potencia</Text><Text style={s.eqV}>{e.potencia_kva ? `${fmtNum(Number(e.potencia_kva))} kVA` : "—"}</Text>
        </View>
        <View style={s.row}>
          <Text style={s.eqL}>Horómetro</Text><Text style={s.eqV}>{i.horometro !== null ? `${fmtNum(i.horometro)} h` : "—"}</Text>
          <Text style={s.eqL}>Fecha ejecución</Text>
          <Text style={s.eqV}>{fechaLarga(i.fecha_ejecucion) || "—"}{i.fecha_ejecucion_fin ? ` al ${fechaLarga(i.fecha_ejecucion_fin)}` : ""}</Text>
        </View>

        {trabajos.length > 0 && (
          <>
            <Text style={s.st}>{sec("TRABAJOS REALIZADOS")}</Text>
            <View style={s.row}>
              {[trabajos.slice(0, mitad), trabajos.slice(mitad)].map((col, ci) => (
                <View key={ci} style={{ width: "50%" }}>
                  {col.map((t, k) => (
                    <View key={k} style={s.ckItem} wrap={false}>
                      <Check />
                      <Text style={{ flex: 1, fontSize: 9.2 }}>{t.item}{t.observacion ? ` (${t.observacion})` : ""}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </>
        )}

        {filasBanco.length > 0 && (
          <View wrap={false}>
            <Text style={s.st}>{sec(i.tipo === "prueba_banco_carga" ? "PRUEBAS CON BANCO DE CARGA" : "PRUEBAS CON CARGA")}</Text>
            <View style={s.row}>
              {COLS_BANCO.map(([k, l]) => <Text key={k} style={[s.th, { flex: 1 }]}>{l}</Text>)}
              {ref && <Text style={[s.th, { flex: 1.1 }]}>I ref. A</Text>}
              {ref && <Text style={[s.th, { flex: 1.1 }]}>kW ref.</Text>}
              <Text style={[s.th, { flex: 1 }]}>% CARGA</Text>
            </View>
            {filasBanco.map((f: FilaBanco) => {
              const idx = PCT_CARGA.indexOf(f.carga_pct);
              const esc = ref && idx >= 0 ? ref.escalones[idx] : null;
              return (
                <View key={f.carga_pct} style={s.row}>
                  {COLS_BANCO.map(([k]) => (
                    <Text key={k} style={[s.td, { flex: 1 }]}>{f[k] !== null && f[k] !== undefined ? `${fmtNum(f[k], 2)}${k === "temp_c" ? "°" : ""}` : ""}</Text>
                  ))}
                  {ref && <Text style={[s.td, { flex: 1.1 }]}>{esc ? fmtNum(esc.a) : ""}</Text>}
                  {ref && <Text style={[s.td, { flex: 1.1 }]}>{esc ? fmtNum(esc.kw) : ""}</Text>}
                  <Text style={[s.td, s.b, { flex: 1 }]}>{f.carga_pct}</Text>
                </View>
              );
            })}
            {ref && (
              <Text style={s.refn}>
                Referencia: {fmtNum(ref.kva)} kVA × {fmtNum(ref.factorAKva)} = {fmtNum(ref.inom)} A nominal. El 100 % de la prueba corresponde al {fmtNum(ref.pctBanco)} % del equipo ({fmtNum(ref.i100)} A · {fmtNum(ref.kw100)} kW con banco resistivo).
              </Text>
            )}
          </View>
        )}

        {ais && ais.fases?.some((f) => f.resistencia_gohm !== null) && (
          <View wrap={false}>
            <Text style={s.st}>{sec("MEDICIÓN DE AISLACIÓN")}</Text>
            {ais.tension_prueba_v ? <Text style={{ marginBottom: 3 }}>Tensión de prueba: {fmtNum(ais.tension_prueba_v)} V</Text> : null}
            <View style={s.row}>
              {["FASE", "RESISTENCIA GOhm", "CORRIENTE FUGA mA", "DAR 15", "DAR 30"].map((h) => <Text key={h} style={[s.th, { flex: 1 }]}>{h}</Text>)}
            </View>
            {ais.fases.map((f, k) => (
              <View key={k} style={s.row}>
                <Text style={[s.td, s.b, { flex: 1 }]}>{f.fase}</Text>
                <Text style={[s.td, { flex: 1 }]}>{fmtNum(f.resistencia_gohm, 2)}</Text>
                <Text style={[s.td, { flex: 1 }]}>{fmtNum(f.corriente_fuga_ma, 2)}</Text>
                <Text style={[s.td, { flex: 1 }]}>{fmtNum(f.dar_15, 2)}</Text>
                <Text style={[s.td, { flex: 1 }]}>{fmtNum(f.dar_30, 2)}</Text>
              </View>
            ))}
          </View>
        )}

        {i.desarrollo && (
          <>
            <Text style={s.st}>{sec("DESARROLLO")}</Text>
            <Text style={{ textAlign: "justify" }}>{i.desarrollo}</Text>
          </>
        )}

        <View wrap={false}>
          <Text style={s.st}>{sec("OBSERVACIONES")}</Text>
          <Text style={{ textAlign: "justify" }}>{i.observaciones || "—"}</Text>
          {i.notas ? <Text style={{ marginTop: 4 }}><Text style={s.b}>NOTA: </Text>{i.notas}</Text> : null}
        </View>

        {recs.length > 0 && (
          <View wrap={false}>
            <Text style={s.st}>{sec("RECOMENDACIONES")}</Text>
            {recs.map((r, k) => (
              <View key={k} style={{ flexDirection: "row", marginBottom: 1.5 }}>
                <Text style={{ width: 12 }}>•</Text><Text style={{ flex: 1 }}>{r}</Text>
              </View>
            ))}
          </View>
        )}

        {(i.resultado || i.equipo_operativo !== null) && (
          <View style={{ flexDirection: "row", marginTop: 8 }}>
            {i.resultado && <Text style={[s.res, i.resultado === "no_conforme" ? s.resNo : {}]}>{RESULTADOS[i.resultado].toUpperCase()}</Text>}
            {i.equipo_operativo !== null && (
              <Text style={[s.res, i.equipo_operativo ? {} : s.resNo]}>EQUIPO {i.equipo_operativo ? "OPERATIVO" : "NO OPERATIVO"}</Text>
            )}
          </View>
        )}

        {d.fotos.length > 0 && (
          <>
            <Text style={s.st} minPresenceAhead={170}>{sec("REGISTRO FOTOGRÁFICO")}</Text>
            <View style={s.fotos}>
              {d.fotos.map((f, k) => (
                <View key={k} style={s.foto} wrap={false}>
                            <Image src={f.src} style={s.fotoImg} />
                  <Text style={s.fotoCap}>
                    Foto {k + 1}{f.momento ? ` · ${MOMENTOS_FOTO[f.momento as keyof typeof MOMENTOS_FOTO] ?? f.momento}` : ""}{f.descripcion ? ` · ${f.descripcion}` : ""}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}

        <View wrap={false} style={{ marginTop: 10 }}>
          <Text style={{ textAlign: "center" }}>Sin otro particular, le saluda muy atentamente a Ud.,</Text>
          <View style={s.sigs}>
            <View style={s.sig}>
              <View style={s.sigIm}>{d.firmaTecnico && <Image src={d.firmaTecnico} style={{ maxHeight: 56, maxWidth: 150, objectFit: "contain" }} />}</View>
              <Text style={s.sigLn}>{d.tecnico?.nombre ? `${d.tecnico.nombre}\n` : ""}{d.tecnico?.cargo || "Técnico responsable"}{"\n"}{EMPRESA.razonSocial}</Text>
            </View>
            <View style={s.sig}>
              <View style={s.sigIm}>{d.firmaGerente && <Image src={d.firmaGerente} style={{ maxHeight: 56, maxWidth: 150, objectFit: "contain" }} />}</View>
              <Text style={s.sigLn}><Text style={s.b}>{d.firmante.nombre}</Text>{"\n"}{d.firmante.titulo}{"\n"}{d.firmante.cargo}</Text>
            </View>
            <View style={s.sig}>
              <View style={s.sigIm}>{d.firmaCliente && <Image src={d.firmaCliente} style={{ maxHeight: 56, maxWidth: 150, objectFit: "contain" }} />}</View>
              <Text style={s.sigLn}>Recibe conforme{"\n"}{i.firma_cliente_nombre || [i.atencion_tratamiento, i.atencion_nombre].filter(Boolean).join(" ") || d.cliente.razon_social}{i.firma_cliente_rut ? `\nRUT ${i.firma_cliente_rut}` : ""}</Text>
            </View>
          </View>
        </View>

        <Pie />
      </Page>
    </Document>
  );
}
