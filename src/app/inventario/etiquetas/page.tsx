import { requireArea } from "@/lib/auth";
import { qrSvg } from "@/lib/qr";
import { resumenFicha, type Activo, type Producto } from "@/lib/inventario";
import Etiquetas, { type ItemEtiqueta } from "./Etiquetas";

const lista = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => x.split(",")).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300);

export default async function PaginaEtiquetas({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase } = await requireArea("inventario");
  const sp = await searchParams;
  const idsActivos = [...lista(sp.id), ...lista(sp.ids)];
  const idsProductos = lista(sp.producto);

  const [a, p] = await Promise.all([
    idsActivos.length ? supabase.from("activos").select("id, codigo, nombre, ficha, categoria").in("id", idsActivos).order("codigo") : Promise.resolve({ data: [] }),
    idsProductos.length ? supabase.from("productos").select("id, codigo, nombre, marca, numero_parte").in("id", idsProductos).order("codigo") : Promise.resolve({ data: [] }),
  ]);
  const base = [
    ...((a.data ?? []) as Pick<Activo, "id" | "codigo" | "nombre" | "ficha" | "categoria">[]).map((x) => ({
      id: x.id, codigo: x.codigo, nombre: x.nombre, detalle: resumenFicha(x.ficha), cable: x.categoria === "cable",
    })),
    ...((p.data ?? []) as Pick<Producto, "id" | "codigo" | "nombre" | "marca" | "numero_parte">[]).map((x) => ({
      id: x.id, codigo: x.codigo, nombre: x.nombre, detalle: [x.marca, x.numero_parte ? `N/P ${x.numero_parte}` : null].filter(Boolean).join(" · "), cable: false,
    })),
  ];
  const items: ItemEtiqueta[] = await Promise.all(base.map(async (x) => ({ ...x, svg: await qrSvg(x.codigo) })));

  if (!items.length) {
    return <p className="card text-mut">No hay nada seleccionado. Marca equipos o productos en la lista y presiona «Imprimir etiquetas QR».</p>;
  }
  return <Etiquetas items={items} inicial={typeof sp.formato === "string" ? sp.formato : undefined} />;
}
