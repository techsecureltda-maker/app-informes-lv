"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

export interface SignaturePadHandle {
  /** PNG en blob, o null si está vacía. */
  toBlob(): Promise<Blob | null>;
  isEmpty(): boolean;
  clear(): void;
}

/** Firma con el dedo (o mouse). Dibuja en un canvas con trazo azul LV. */
const SignaturePad = forwardRef<SignaturePadHandle, {
  initialUrl?: string | null;
  onChange?: (vacia: boolean) => void;
  label?: string;
}>(function SignaturePad({ initialUrl, onChange, label = "Firme aquí con el dedo" }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [vacia, setVacia] = useState(!initialUrl);
  const drawing = useRef(false);
  const last = useRef<[number, number] | null>(null);
  const dirty = useRef(false);

  const setup = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (!r.width) return;
    const prev = dirty.current ? c.toDataURL() : null;
    const d = window.devicePixelRatio || 1;
    c.width = r.width * d;
    c.height = r.height * d;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = "#0d1460";
    const src = prev ?? (initialUrl || null);
    if (src) {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => ctx.drawImage(im, 0, 0, r.width, r.height);
      im.src = src;
    }
  }, [initialUrl]);

  useEffect(() => {
    setup();
    const c = canvasRef.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setup());
    ro.observe(c);
    return () => ro.disconnect();
  }, [setup]);

  const pt = (e: React.PointerEvent): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  useImperativeHandle(ref, () => ({
    isEmpty: () => !dirty.current,
    clear() {
      const c = canvasRef.current!;
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      dirty.current = false;
      setVacia(true);
      onChange?.(true);
    },
    toBlob() {
      return new Promise((resolve) => {
        if (!dirty.current) return resolve(null);
        canvasRef.current!.toBlob((b) => resolve(b), "image/png");
      });
    },
  }));

  return (
    <div className="relative h-44 touch-none rounded-2xl border-2 border-line bg-white">
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-crosshair rounded-2xl"
        onPointerDown={(e) => {
          drawing.current = true;
          last.current = pt(e);
          canvasRef.current!.setPointerCapture(e.pointerId);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const p = pt(e);
          const ctx = canvasRef.current!.getContext("2d")!;
          ctx.beginPath();
          ctx.moveTo(...last.current);
          ctx.lineTo(...p);
          ctx.stroke();
          last.current = p;
          if (!dirty.current) {
            dirty.current = true;
            setVacia(false);
            onChange?.(false);
          }
        }}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
      />
      <div className="pointer-events-none absolute inset-x-5 bottom-8 border-t-[1.5px] border-[#c9cde0]" />
      {vacia && (
        <div className="pointer-events-none absolute inset-x-0 bottom-10 text-center text-[15px] text-[#9aa0bd]">{label}</div>
      )}
      <button
        type="button"
        className="absolute right-2 top-2 min-h-10 rounded-lg bg-navy-50 px-3 font-bold text-navy"
        onClick={() => {
          const c = canvasRef.current!;
          c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
          dirty.current = false;
          setVacia(true);
          onChange?.(true);
        }}
      >
        Limpiar
      </button>
    </div>
  );
});

export default SignaturePad;
