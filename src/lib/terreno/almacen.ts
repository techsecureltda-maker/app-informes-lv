"use client";
/**
 * Almacén local del modo terreno (sin señal).
 *
 * Seguridad:
 *  - Todo lo que tiene datos (órdenes, informes, fotos, firmas, escaneos) se
 *    guarda CIFRADO con AES-GCM 256. La clave se deriva del PIN de 6 dígitos
 *    del técnico (PBKDF2-SHA256, 310.000 iteraciones) y solo vive en memoria
 *    mientras la pantalla está abierta y desbloqueada.
 *  - 5 PIN incorrectos seguidos => se borra todo.
 *  - Las órdenes descargadas vencen a las VIGENCIA_HORAS sin conexión: se
 *    borran (el trabajo pendiente de sincronizar se conserva cifrado).
 *  - Cerrar sesión, cambiar de usuario o una cuenta desactivada => se borra todo.
 */

export const DB_NOMBRE = "lv-terreno";
export const VIGENCIA_HORAS = 72;
export const MAX_INTENTOS = 5;
const ITERACIONES = 310_000;

type Cifrado = { iv: Uint8Array; ct: ArrayBuffer; tipo?: string };

export type Meta = {
  userId: string;
  salt: Uint8Array;
  verificador: Cifrado;
  intentos: number;
  /** Última descarga de órdenes (ms). */
  descargado: number | null;
  /** Vencimiento de las órdenes descargadas (ms). */
  vence: number | null;
};

function abrir(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NOMBRE, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const s of ["meta", "datos", "blobs"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function op<T>(store: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((res, rej) => {
      const tx = db.transaction(store, modo);
      const req = fn(tx.objectStore(store));
      tx.oncomplete = () => res(req.result);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
  } finally {
    db.close();
  }
}

const idbGet = <T>(store: string, key: string) => op<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
const idbPut = (store: string, key: string, v: unknown) => op(store, "readwrite", (s) => s.put(v, key));
const idbDel = (store: string, key: string) => op(store, "readwrite", (s) => s.delete(key));
const idbKeys = (store: string) => op<IDBValidKey[]>(store, "readonly", (s) => s.getAllKeys());

/** Borra TODO lo guardado en el teléfono por el modo terreno. */
export async function borrarTodo() {
  await new Promise<void>((res) => {
    const r = indexedDB.deleteDatabase(DB_NOMBRE);
    r.onsuccess = r.onerror = r.onblocked = () => res();
  });
}

export const leerMeta = () => idbGet<Meta>("meta", "meta");
const guardarMeta = (m: Meta) => idbPut("meta", "meta", m);

// ---------- cripto ----------
const enc = new TextEncoder();
const dec = new TextDecoder();
const VERIFICADOR = "LV-TERRENO-OK";

async function derivar(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: ITERACIONES, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function cifrar(clave: CryptoKey, datos: ArrayBuffer | Uint8Array, tipo?: string): Promise<Cifrado> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, clave, datos as BufferSource);
  return { iv, ct, tipo };
}
const descifrar = (clave: CryptoKey, c: Cifrado) => crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv as BufferSource }, clave, c.ct);

export const pinValido = (pin: string) => /^\d{6}$/.test(pin);

/** Primera vez (o tras un borrado): crea el almacén con el PIN elegido. */
export async function crearAlmacen(userId: string, pin: string): Promise<Almacen> {
  if (!pinValido(pin)) throw new Error("El PIN debe tener 6 dígitos.");
  await borrarTodo();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const clave = await derivar(pin, salt);
  const verificador = await cifrar(clave, enc.encode(VERIFICADOR));
  await guardarMeta({ userId, salt, verificador, intentos: 0, descargado: null, vence: null });
  return new Almacen(clave, userId);
}

/** Desbloquea con el PIN. Tras MAX_INTENTOS fallidos borra todo. */
export async function desbloquear(pin: string): Promise<Almacen | { error: string; borrado?: boolean }> {
  const m = await leerMeta();
  if (!m) return { error: "No hay datos guardados.", borrado: true };
  try {
    const clave = await derivar(pin, m.salt);
    const v = dec.decode(await descifrar(clave, m.verificador));
    if (v !== VERIFICADOR) throw new Error();
    await guardarMeta({ ...m, intentos: 0 });
    return new Almacen(clave, m.userId);
  } catch {
    const intentos = m.intentos + 1;
    if (intentos >= MAX_INTENTOS) {
      await borrarTodo();
      return { error: `PIN incorrecto ${MAX_INTENTOS} veces: se borraron los datos del teléfono.`, borrado: true };
    }
    await guardarMeta({ ...m, intentos });
    return { error: `PIN incorrecto. Te quedan ${MAX_INTENTOS - intentos} intento(s) antes de que se borre todo.` };
  }
}

/** Acceso a los datos ya desbloqueados (la clave no sale de este objeto). */
export class Almacen {
  constructor(private clave: CryptoKey, readonly userId: string) {}

  async leer<T>(key: string): Promise<T | null> {
    const c = await idbGet<Cifrado>("datos", key);
    if (!c) return null;
    return JSON.parse(dec.decode(await descifrar(this.clave, c))) as T;
  }
  async escribir(key: string, valor: unknown) {
    await idbPut("datos", key, await cifrar(this.clave, enc.encode(JSON.stringify(valor))));
  }
  borrar = (key: string) => idbDel("datos", key);
  async claves(prefijo = ""): Promise<string[]> {
    return (await idbKeys("datos")).map(String).filter((k) => k.startsWith(prefijo));
  }

  async guardarBlob(key: string, blob: Blob) {
    await idbPut("blobs", key, await cifrar(this.clave, await blob.arrayBuffer(), blob.type));
  }
  async leerBlob(key: string): Promise<Blob | null> {
    const c = await idbGet<Cifrado>("blobs", key);
    if (!c) return null;
    return new Blob([await descifrar(this.clave, c)], { type: c.tipo || "application/octet-stream" });
  }
  borrarBlob = (key: string) => idbDel("blobs", key);

  async meta() {
    return (await leerMeta())!;
  }
  async marcarDescarga() {
    const m = await this.meta();
    const ahora = Date.now();
    await guardarMeta({ ...m, descargado: ahora, vence: ahora + VIGENCIA_HORAS * 3600_000 });
  }
  /** Borra las órdenes descargadas (deja el trabajo pendiente de sincronizar). */
  async olvidarPaquete() {
    await this.borrar("paquete");
    const m = await this.meta();
    await guardarMeta({ ...m, descargado: null, vence: null });
  }
}
