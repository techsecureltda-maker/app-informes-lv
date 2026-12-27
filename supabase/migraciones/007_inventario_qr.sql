-- =====================================================================
--  007 · Inventario: activos con QR, juegos, productos con stock,
--        movimientos ligados a la orden y guías de despacho.
--  Requiere 001 a 006. Se puede ejecutar más de una vez.
--
--  ACTIVOS (una unidad = un QR): generadores, bancos de carga, cada tramo
--    de cable, TTA, cajas de paso, tableros, herramientas.
--    Estados: disponible · en_faena · taller · extraviado · baja.
--    El estado SOLO cambia registrando un movimiento (salida, retorno,
--    taller, reparado, extraviado, baja). Nunca se borra el historial.
--  JUEGOS: agrupan activos (ej. "Juego cables 250 MCM N°1" = 4 tramos).
--    Al escanear un tramo la app recuerda cuántos del juego faltan.
--  PRODUCTOS (por cantidad): filtros, módulos, pantallas, HMI, repuestos.
--    El QR va en la caja o el estante. stock_actual se mueve solo con
--    movimientos_stock (entrada, salida a una orden, devolución, ajuste).
--  GUÍAS DE DESPACHO: se emiten en el portal del SII; aquí se registra
--    folio y fecha ligados a la orden.
--
--  Permisos (RLS):
--    · Ver inventario: cualquier usuario activo.
--    · Crear/editar activos, juegos y productos: oficina, administrativo,
--      jefe técnico, superusuario.
--    · Técnico: registra salida/retorno/extraviado de activos y salida o
--      devolución de productos SOLO en órdenes asignadas a él.
--    · Sin sesión: solo la función activo_publico(codigo) → nombre.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. JUEGOS
-- ---------------------------------------------------------------------
create table if not exists public.juegos_activos (
  id          uuid primary key default gen_random_uuid(),
  codigo      text not null unique,
  nombre      text not null,
  descripcion text,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint juegos_codigo_formato check (codigo ~ '^[A-Z0-9][A-Z0-9-]{1,39}$')
);
drop trigger if exists trg_juegos_updated on public.juegos_activos;
create trigger trg_juegos_updated before update on public.juegos_activos
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 2. ACTIVOS
-- ---------------------------------------------------------------------
create table if not exists public.activos (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null unique,                 -- CAB-250-07 (va en el QR)
  categoria      text not null default 'otro',
  nombre         text not null,                        -- "Cable 250 MCM 25 m"
  descripcion    text,
  ficha          jsonb not null default '{}'::jsonb,   -- calibre, largo_m, conector, kw, marca, modelo, serie
  juego_id       uuid references public.juegos_activos(id) on delete set null,
  estado         text not null default 'disponible',
  modo_salida    text,                                 -- arriendo | instalado (cuando está en faena)
  orden_id       uuid references public.ordenes_visita(id) on delete set null,
  cliente_id     uuid references public.clientes(id) on delete set null,
  responsable_id uuid references public.usuarios(id) on delete set null,
  estado_desde   timestamptz not null default now(),
  notas          text,
  creado_por     uuid references public.usuarios(id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint activos_codigo_formato check (codigo ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  constraint activos_categoria_check check (categoria in
    ('generador','banco_carga','cable','tta','caja_paso','tablero','herramienta','otro')),
  constraint activos_estado_check check (estado in
    ('disponible','en_faena','taller','extraviado','baja')),
  constraint activos_modo_check check (modo_salida is null or modo_salida in ('arriendo','instalado')),
  constraint activos_ficha_obj check (jsonb_typeof(ficha) = 'object')
);
create index if not exists idx_activos_estado  on public.activos(estado);
create index if not exists idx_activos_orden   on public.activos(orden_id);
create index if not exists idx_activos_cliente on public.activos(cliente_id);
create index if not exists idx_activos_juego   on public.activos(juego_id);
drop trigger if exists trg_activos_updated on public.activos;
create trigger trg_activos_updated before update on public.activos
  for each row execute function public.set_updated_at();

-- El estado, la orden, el cliente y el responsable solo los cambia un
-- movimiento (trigger de movimientos_activos marca lv.movimiento = 'on').
create or replace function public.proteger_activos()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('lv.movimiento', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.estado := 'disponible'; new.modo_salida := null; new.orden_id := null;
      new.cliente_id := null; new.responsable_id := null; new.estado_desde := now();
    elsif (new.estado, new.modo_salida, new.orden_id, new.cliente_id, new.responsable_id, new.estado_desde)
          is distinct from
          (old.estado, old.modo_salida, old.orden_id, old.cliente_id, old.responsable_id, old.estado_desde) then
      raise exception 'El estado de un activo solo cambia registrando un movimiento (salida, retorno, taller...)';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.codigo is distinct from old.codigo then
    raise exception 'El código de un activo no se cambia (ya está impreso en su QR). Da de baja y crea otro.';
  end if;
  if tg_op = 'INSERT' and to_regclass('public.productos') is not null
     and exists (select 1 from public.productos p where p.codigo = new.codigo) then
    raise exception 'El código % ya lo usa un producto', new.codigo;
  end if;
  return new;
end $$;
drop trigger if exists trg_activos_proteger on public.activos;
create trigger trg_activos_proteger before insert or update on public.activos
  for each row execute function public.proteger_activos();

-- ---------------------------------------------------------------------
-- 3. MOVIMIENTOS DE ACTIVOS (trazabilidad; solo se insertan)
-- ---------------------------------------------------------------------
create table if not exists public.movimientos_activos (
  id              uuid primary key default gen_random_uuid(),   -- lo puede generar el teléfono (offline)
  activo_id       uuid not null references public.activos(id) on delete restrict,
  tipo            text not null,
  modo_salida     text,                 -- salida: arriendo | instalado
  condicion       text,                 -- retorno: ok | danado
  orden_id        uuid references public.ordenes_visita(id) on delete set null,
  cliente_id      uuid references public.clientes(id) on delete set null,
  usuario_id      uuid references public.usuarios(id) on delete set null default auth.uid(),
  usuario_nombre  text,
  fecha           timestamptz not null default now(),   -- hora del escaneo (puede venir de offline)
  registrado_en   timestamptz not null default now(),   -- hora en que llegó al servidor
  estado_anterior text,
  estado_nuevo    text,
  observaciones   text,
  foto_path       text,                 -- bucket fotos-activos/{activo_id}/...
  constraint mov_tipo_check check (tipo in
    ('alta','salida','retorno','taller','reparado','extraviado','baja')),
  constraint mov_modo_check check (modo_salida is null or modo_salida in ('arriendo','instalado')),
  constraint mov_condicion_check check (condicion is null or condicion in ('ok','danado'))
);
create index if not exists idx_mov_activo on public.movimientos_activos(activo_id, fecha desc);
create index if not exists idx_mov_orden  on public.movimientos_activos(orden_id);

create or replace function public.movimientos_activos_aplicar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a       public.activos%rowtype;
  o       public.ordenes_visita%rowtype;
  staff   boolean := public.es_staff();
  nuevo   text;
begin
  if not public.es_activo() and auth.uid() is not null then
    raise exception 'Usuario no activo';
  end if;
  select * into a from public.activos where id = new.activo_id for update;
  if not found then raise exception 'Activo no encontrado'; end if;

  new.usuario_id := coalesce(auth.uid(), new.usuario_id);
  new.usuario_nombre := (select u.nombre from public.usuarios u where u.id = new.usuario_id);
  new.registrado_en := now();
  -- Hora del escaneo: se acepta la del teléfono si es razonable.
  if new.fecha is null or new.fecha > now() + interval '10 minutes'
     or new.fecha < now() - interval '30 days' then
    new.fecha := now();
  end if;
  new.estado_anterior := a.estado;

  if new.tipo = 'alta' then
    if tg_op = 'INSERT' and coalesce(current_setting('lv.alta', true), '') <> 'on' then
      raise exception 'El alta se registra sola al crear el activo';
    end if;
    new.estado_nuevo := a.estado;
    return new;
  end if;

  if a.estado = 'baja' then
    raise exception '% está dado de baja', a.codigo;
  end if;

  if new.tipo = 'salida' then
    if new.orden_id is null then raise exception 'La salida de % debe ir ligada a una orden', a.codigo; end if;
    if a.estado <> 'disponible' then
      raise exception '% no está disponible (estado: %)', a.codigo, replace(a.estado, '_', ' ');
    end if;
    select * into o from public.ordenes_visita where id = new.orden_id;
    if not found then raise exception 'Orden no encontrada'; end if;
    if o.estado not in ('programada','en_curso') then
      raise exception 'La orden % está %', o.numero, o.estado;
    end if;
    if not staff and not public.es_tecnico_de_orden(o.id) then
      raise exception 'Solo puedes sacar equipos en tus órdenes asignadas';
    end if;
    new.modo_salida := coalesce(new.modo_salida, 'arriendo');
    new.condicion := null;
    new.cliente_id := o.cliente_id;
    nuevo := 'en_faena';

  elsif new.tipo = 'retorno' then
    if a.estado not in ('en_faena','extraviado') then
      raise exception '% ya está en bodega (estado: %)', a.codigo, a.estado;
    end if;
    new.orden_id := coalesce(new.orden_id, a.orden_id);
    if not staff and (a.orden_id is null or not public.es_tecnico_de_orden(a.orden_id)) then
      raise exception '% no salió en una orden tuya; el retorno lo registra bodega u oficina', a.codigo;
    end if;
    new.condicion := coalesce(new.condicion, 'ok');
    new.modo_salida := null;
    new.cliente_id := a.cliente_id;
    nuevo := case when new.condicion = 'danado' then 'taller' else 'disponible' end;

  elsif new.tipo = 'extraviado' then
    if a.estado <> 'en_faena' then raise exception '% no está en faena', a.codigo; end if;
    new.orden_id := coalesce(new.orden_id, a.orden_id);
    if not staff and (a.orden_id is null or not public.es_tecnico_de_orden(a.orden_id)) then
      raise exception 'Solo bodega u oficina pueden marcar % como extraviado', a.codigo;
    end if;
    new.cliente_id := a.cliente_id;
    nuevo := 'extraviado';

  elsif new.tipo = 'taller' then
    if not staff then raise exception 'Solo bodega u oficina envían equipos a taller'; end if;
    if a.estado = 'en_faena' then raise exception '% está en faena: registra primero su retorno', a.codigo; end if;
    nuevo := 'taller';

  elsif new.tipo = 'reparado' then
    if not staff then raise exception 'Solo bodega u oficina liberan equipos reparados'; end if;
    if a.estado <> 'taller' then raise exception '% no está en taller', a.codigo; end if;
    nuevo := 'disponible';

  elsif new.tipo = 'baja' then
    if not public.puede_reenviar() then   -- superusuario, jefe técnico, administrativo
      raise exception 'Solo jefatura o administración dan de baja un activo';
    end if;
    if coalesce(trim(new.observaciones), '') = '' then
      raise exception 'Indica el motivo de la baja de %', a.codigo;
    end if;
    nuevo := 'baja';
  end if;

  new.estado_nuevo := nuevo;
  perform set_config('lv.movimiento', 'on', true);
  update public.activos set
    estado         = nuevo,
    modo_salida    = case when nuevo = 'en_faena' then new.modo_salida else null end,
    orden_id       = case when nuevo in ('en_faena','extraviado') then new.orden_id else null end,
    cliente_id     = case when nuevo in ('en_faena','extraviado') then new.cliente_id else null end,
    responsable_id = case when nuevo = 'en_faena' then new.usuario_id else null end,
    estado_desde   = new.fecha
  where id = a.id;
  perform set_config('lv.movimiento', 'off', true);
  return new;
end $$;
drop trigger if exists trg_mov_activos_aplicar on public.movimientos_activos;
create trigger trg_mov_activos_aplicar before insert on public.movimientos_activos
  for each row execute function public.movimientos_activos_aplicar();

-- Historial inmutable
create or replace function public.movimientos_inmutables()
returns trigger language plpgsql as $$
begin
  raise exception 'El historial de movimientos no se modifica ni se borra';
end $$;
drop trigger if exists trg_mov_activos_inmutable on public.movimientos_activos;
create trigger trg_mov_activos_inmutable before update or delete on public.movimientos_activos
  for each row execute function public.movimientos_inmutables();

-- Alta automática al crear un activo
create or replace function public.activos_registrar_alta()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('lv.alta', 'on', true);
  insert into public.movimientos_activos (activo_id, tipo, observaciones)
  values (new.id, 'alta', 'Activo creado');
  perform set_config('lv.alta', 'off', true);
  return new;
end $$;
drop trigger if exists trg_activos_alta on public.activos;
create trigger trg_activos_alta after insert on public.activos
  for each row execute function public.activos_registrar_alta();

-- ---------------------------------------------------------------------
-- 4. PRODUCTOS POR CANTIDAD Y SU STOCK
-- ---------------------------------------------------------------------
create table if not exists public.productos (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique,          -- FIL-ACE-LF3000 (va en el QR de la caja/estante)
  categoria     text not null default 'repuesto',
  nombre        text not null,                 -- "Filtro de aceite Fleetguard LF3000"
  marca         text,
  numero_parte  text,
  unidad        text not null default 'un',    -- un, lt, m, kit
  stock_actual  numeric(12,2) not null default 0,
  stock_minimo  numeric(12,2) not null default 0,
  ubicacion     text,                          -- estante / bodega
  notas         text,
  activo        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint productos_codigo_formato check (codigo ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  constraint productos_categoria_check check (categoria in
    ('filtro','modulo','pantalla_hmi','repuesto','insumo','otro')),
  constraint productos_stock_no_negativo check (stock_actual >= 0)
);
drop trigger if exists trg_productos_updated on public.productos;
create trigger trg_productos_updated before update on public.productos
  for each row execute function public.set_updated_at();

create or replace function public.proteger_productos()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('lv.movimiento', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.stock_actual := 0;   -- el stock inicial entra como movimiento 'entrada'
    elsif new.stock_actual is distinct from old.stock_actual then
      raise exception 'El stock solo cambia registrando una entrada, salida o ajuste';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.codigo is distinct from old.codigo then
    raise exception 'El código de un producto no se cambia (ya está impreso en su QR)';
  end if;
  if tg_op = 'INSERT' and exists (select 1 from public.activos a where a.codigo = new.codigo) then
    raise exception 'El código % ya lo usa un activo', new.codigo;
  end if;
  return new;
end $$;
drop trigger if exists trg_productos_proteger on public.productos;
create trigger trg_productos_proteger before insert or update on public.productos
  for each row execute function public.proteger_productos();

create table if not exists public.movimientos_stock (
  id             uuid primary key default gen_random_uuid(),
  producto_id    uuid not null references public.productos(id) on delete restrict,
  tipo           text not null,            -- entrada | salida | devolucion | ajuste
  cantidad       numeric(12,2) not null,   -- siempre positiva salvo en ajuste (+/-)
  orden_id       uuid references public.ordenes_visita(id) on delete set null,
  cliente_id     uuid references public.clientes(id) on delete set null,
  usuario_id     uuid references public.usuarios(id) on delete set null default auth.uid(),
  usuario_nombre text,
  fecha          timestamptz not null default now(),
  registrado_en  timestamptz not null default now(),
  stock_resultante numeric(12,2),
  documento      text,                     -- factura de compra, guía, etc.
  observaciones  text,
  constraint movstock_tipo_check check (tipo in ('entrada','salida','devolucion','ajuste')),
  constraint movstock_cantidad_check check (cantidad <> 0 and (tipo = 'ajuste' or cantidad > 0))
);
create index if not exists idx_movstock_producto on public.movimientos_stock(producto_id, fecha desc);
create index if not exists idx_movstock_orden    on public.movimientos_stock(orden_id);

create or replace function public.movimientos_stock_aplicar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p     public.productos%rowtype;
  o     public.ordenes_visita%rowtype;
  staff boolean := public.es_staff();
  delta numeric;
  usado numeric;
begin
  if not public.es_activo() and auth.uid() is not null then raise exception 'Usuario no activo'; end if;
  select * into p from public.productos where id = new.producto_id for update;
  if not found then raise exception 'Producto no encontrado'; end if;

  new.usuario_id := coalesce(auth.uid(), new.usuario_id);
  new.usuario_nombre := (select u.nombre from public.usuarios u where u.id = new.usuario_id);
  new.registrado_en := now();
  if new.fecha is null or new.fecha > now() + interval '10 minutes'
     or new.fecha < now() - interval '30 days' then
    new.fecha := now();
  end if;

  if new.tipo in ('salida','devolucion') then
    if new.orden_id is null then raise exception 'La % de % debe ir ligada a una orden', new.tipo, p.codigo; end if;
    select * into o from public.ordenes_visita where id = new.orden_id;
    if not found then raise exception 'Orden no encontrada'; end if;
    if not staff and not public.es_tecnico_de_orden(o.id) then
      raise exception 'Solo puedes retirar productos en tus órdenes asignadas';
    end if;
    if new.tipo = 'salida' and o.estado not in ('programada','en_curso') then
      raise exception 'La orden % está %', o.numero, o.estado;
    end if;
    new.cliente_id := o.cliente_id;
  elsif not staff then
    raise exception 'Solo bodega u oficina registran entradas y ajustes de stock';
  end if;

  if new.tipo = 'ajuste' and coalesce(trim(new.observaciones), '') = '' then
    raise exception 'Indica el motivo del ajuste de %', p.codigo;
  end if;

  if new.tipo = 'devolucion' then
    select coalesce(sum(case when tipo = 'salida' then cantidad else -cantidad end), 0) into usado
      from public.movimientos_stock
     where producto_id = p.id and orden_id = new.orden_id and tipo in ('salida','devolucion');
    if new.cantidad > usado then
      raise exception 'No puedes devolver más de lo que salió en esta orden (% %)', usado, p.unidad;
    end if;
  end if;

  delta := case new.tipo when 'salida' then -new.cantidad else new.cantidad end;
  if p.stock_actual + delta < 0 then
    raise exception 'Stock insuficiente de % (hay % %)', p.codigo, p.stock_actual, p.unidad;
  end if;
  new.stock_resultante := p.stock_actual + delta;

  perform set_config('lv.movimiento', 'on', true);
  update public.productos set stock_actual = new.stock_resultante where id = p.id;
  perform set_config('lv.movimiento', 'off', true);
  return new;
end $$;
drop trigger if exists trg_movstock_aplicar on public.movimientos_stock;
create trigger trg_movstock_aplicar before insert on public.movimientos_stock
  for each row execute function public.movimientos_stock_aplicar();

drop trigger if exists trg_movstock_inmutable on public.movimientos_stock;
create trigger trg_movstock_inmutable before update or delete on public.movimientos_stock
  for each row execute function public.movimientos_inmutables();

-- ---------------------------------------------------------------------
-- 5. GUÍAS DE DESPACHO (emitidas en el portal del SII)
-- ---------------------------------------------------------------------
create table if not exists public.guias_despacho (
  id          uuid primary key default gen_random_uuid(),
  orden_id    uuid not null references public.ordenes_visita(id) on delete restrict,
  folio       integer not null unique,
  fecha       date not null default (now() at time zone 'America/Santiago')::date,
  motivo      text not null default 'arriendo',    -- arriendo | traslado | venta | otro
  pdf_path    text,                                -- futuro: PDF descargado del SII
  notas       text,
  creado_por  uuid references public.usuarios(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint guias_folio_pos check (folio > 0)
);
create index if not exists idx_guias_orden on public.guias_despacho(orden_id);

-- ---------------------------------------------------------------------
-- 6. CÓDIGOS AUTOMÁTICOS Y ALTA MASIVA (ej. 4 tramos de cable)
-- ---------------------------------------------------------------------
create or replace function public.siguiente_codigo(p_prefijo text, p_tabla text default 'activos')
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  pref text := upper(regexp_replace(coalesce(p_prefijo, ''), '[^A-Za-z0-9-]', '', 'g'));
  n    integer;
begin
  pref := trim(both '-' from pref);
  if pref = '' then raise exception 'Prefijo vacío'; end if;
  if p_tabla = 'productos' then
    select coalesce(max((regexp_match(codigo, '-(\d+)$'))[1]::int), 0) into n
      from public.productos where codigo ~ ('^' || pref || '-\d+$');
  else
    select coalesce(max((regexp_match(codigo, '-(\d+)$'))[1]::int), 0) into n
      from public.activos where codigo ~ ('^' || pref || '-\d+$');
  end if;
  return pref || '-' || lpad((n + 1)::text, 2, '0');
end $$;

-- Crea N activos iguales con códigos correlativos (PREFIJO-01, -02...).
-- Respeta RLS (security invoker): solo staff puede insertar.
create or replace function public.crear_activos(
  p_prefijo text, p_cantidad integer, p_categoria text, p_nombre text,
  p_descripcion text default null, p_ficha jsonb default '{}'::jsonb,
  p_juego_id uuid default null, p_notas text default null)
returns setof public.activos language plpgsql set search_path = '' as $$
declare
  i   integer;
  cod text;
begin
  if not public.es_staff() then raise exception 'No autorizado'; end if;
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > 100 then
    raise exception 'Cantidad entre 1 y 100';
  end if;
  perform pg_advisory_xact_lock(hashtext('lv.codigos.activos'));
  for i in 1..p_cantidad loop
    cod := public.siguiente_codigo(p_prefijo, 'activos');
    return query insert into public.activos (codigo, categoria, nombre, descripcion, ficha, juego_id, notas)
      values (cod, p_categoria, p_nombre, p_descripcion, coalesce(p_ficha, '{}'::jsonb), p_juego_id, p_notas)
      returning *;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 7. REGISTRO EN LOTE (escaneo en ráfaga y sincronización offline)
--    Recibe un arreglo JSON; cada ítem se procesa por separado y devuelve
--    ok / error. Si el id ya existe (reintento), responde 'duplicado'.
--    Security invoker: respeta RLS y los triggers de arriba.
-- ---------------------------------------------------------------------
create or replace function public.registrar_movimientos(p_items jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  it   jsonb;
  res  jsonb := '[]'::jsonb;
  mid  uuid;
  aid  uuid;
  pid  uuid;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'Lote inválido (máximo 300 ítems)';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    begin
      mid := coalesce(public.try_uuid(it->>'id'), gen_random_uuid());
      if it->>'clase' = 'producto' then
        if exists (select 1 from public.movimientos_stock where id = mid) then
          res := res || jsonb_build_object('id', mid, 'ok', true, 'duplicado', true); continue;
        end if;
        select id into pid from public.productos where codigo = upper(it->>'codigo') or id = public.try_uuid(it->>'producto_id') limit 1;
        if pid is null then raise exception 'Producto % no existe', it->>'codigo'; end if;
        insert into public.movimientos_stock (id, producto_id, tipo, cantidad, orden_id, fecha, observaciones)
        values (mid, pid, it->>'tipo', (it->>'cantidad')::numeric, public.try_uuid(it->>'orden_id'),
                nullif(it->>'fecha', '')::timestamptz, nullif(it->>'observaciones', ''));
      else
        if exists (select 1 from public.movimientos_activos where id = mid) then
          res := res || jsonb_build_object('id', mid, 'ok', true, 'duplicado', true); continue;
        end if;
        select id into aid from public.activos where codigo = upper(it->>'codigo') or id = public.try_uuid(it->>'activo_id') limit 1;
        if aid is null then raise exception 'Código % no existe', it->>'codigo'; end if;
        insert into public.movimientos_activos (id, activo_id, tipo, modo_salida, condicion, orden_id, fecha, observaciones, foto_path)
        values (mid, aid, it->>'tipo', nullif(it->>'modo_salida', ''), nullif(it->>'condicion', ''),
                public.try_uuid(it->>'orden_id'), nullif(it->>'fecha', '')::timestamptz,
                nullif(it->>'observaciones', ''), nullif(it->>'foto_path', ''));
      end if;
      res := res || jsonb_build_object('id', mid, 'ok', true);
    exception when others then
      res := res || jsonb_build_object('id', mid, 'ok', false, 'codigo', it->>'codigo', 'error', sqlerrm);
    end;
  end loop;
  return res;
end $$;

-- ---------------------------------------------------------------------
-- 8. VISTA PÚBLICA DEL QR (sin sesión): solo el nombre
-- ---------------------------------------------------------------------
create or replace function public.activo_publico(p_codigo text)
returns table (codigo text, nombre text) language sql stable security definer set search_path = '' as $$
  select a.codigo, a.nombre from public.activos a where a.codigo = upper(p_codigo)
  union all
  select p.codigo, p.nombre from public.productos p where p.codigo = upper(p_codigo)
  limit 1
$$;

-- ---------------------------------------------------------------------
-- 9. RLS
-- ---------------------------------------------------------------------
alter table public.juegos_activos      enable row level security;
alter table public.activos             enable row level security;
alter table public.movimientos_activos enable row level security;
alter table public.productos           enable row level security;
alter table public.movimientos_stock   enable row level security;
alter table public.guias_despacho      enable row level security;

drop policy if exists juegos_select on public.juegos_activos;
create policy juegos_select on public.juegos_activos for select to authenticated using (public.es_activo());
drop policy if exists juegos_write on public.juegos_activos;
create policy juegos_write on public.juegos_activos for all to authenticated
  using (public.es_staff()) with check (public.es_staff());

drop policy if exists activos_select on public.activos;
create policy activos_select on public.activos for select to authenticated using (public.es_activo());
drop policy if exists activos_insert on public.activos;
create policy activos_insert on public.activos for insert to authenticated with check (public.es_staff());
drop policy if exists activos_update on public.activos;
create policy activos_update on public.activos for update to authenticated
  using (public.es_staff()) with check (public.es_staff());
-- Sin política de borrado: un activo se da de baja, no se borra.

drop policy if exists movact_select on public.movimientos_activos;
create policy movact_select on public.movimientos_activos for select to authenticated
  using (public.es_staff()
         or (public.es_activo() and (usuario_id = auth.uid()
             or (orden_id is not null and public.es_tecnico_de_orden(orden_id)))));
drop policy if exists movact_insert on public.movimientos_activos;
create policy movact_insert on public.movimientos_activos for insert to authenticated
  with check (public.es_activo());   -- reglas finas en el trigger

drop policy if exists productos_select on public.productos;
create policy productos_select on public.productos for select to authenticated using (public.es_activo());
drop policy if exists productos_insert on public.productos;
create policy productos_insert on public.productos for insert to authenticated with check (public.es_staff());
drop policy if exists productos_update on public.productos;
create policy productos_update on public.productos for update to authenticated
  using (public.es_staff()) with check (public.es_staff());

drop policy if exists movstock_select on public.movimientos_stock;
create policy movstock_select on public.movimientos_stock for select to authenticated
  using (public.es_staff()
         or (public.es_activo() and (usuario_id = auth.uid()
             or (orden_id is not null and public.es_tecnico_de_orden(orden_id)))));
drop policy if exists movstock_insert on public.movimientos_stock;
create policy movstock_insert on public.movimientos_stock for insert to authenticated
  with check (public.es_activo());

drop policy if exists guias_select on public.guias_despacho;
create policy guias_select on public.guias_despacho for select to authenticated
  using (public.es_staff() or (public.es_activo() and public.es_tecnico_de_orden(orden_id)));
drop policy if exists guias_write on public.guias_despacho;
create policy guias_write on public.guias_despacho for all to authenticated
  using (public.es_staff()) with check (public.es_staff());

-- Permisos de tablas/funciones: anon solo puede llamar activo_publico.
grant select, insert, update on public.juegos_activos, public.activos, public.productos,
  public.guias_despacho to authenticated;
grant select, insert on public.movimientos_activos, public.movimientos_stock to authenticated;
revoke all on public.juegos_activos, public.activos, public.movimientos_activos, public.productos,
  public.movimientos_stock, public.guias_despacho from anon;
grant all on public.juegos_activos, public.activos, public.movimientos_activos, public.productos,
  public.movimientos_stock, public.guias_despacho to service_role;
revoke execute on function public.crear_activos(text, integer, text, text, text, jsonb, uuid, text) from anon, public;
revoke execute on function public.registrar_movimientos(jsonb) from anon, public;
revoke execute on function public.siguiente_codigo(text, text) from anon, public;
grant execute on function public.crear_activos(text, integer, text, text, text, jsonb, uuid, text) to authenticated;
grant execute on function public.registrar_movimientos(jsonb) to authenticated;
grant execute on function public.siguiente_codigo(text, text) to authenticated;
grant execute on function public.activo_publico(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 10. STORAGE: fotos de respaldo de activos (daños, estado de puntas)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotos-activos', 'fotos-activos', false, 10485760,
     array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "fotos-activos: ver" on storage.objects;
create policy "fotos-activos: ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-activos' and public.es_activo());
drop policy if exists "fotos-activos: subir" on storage.objects;
create policy "fotos-activos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-activos' and public.es_activo()
              and exists (select 1 from public.activos a
                           where a.id = public.try_uuid((storage.foldername(name))[1])));
