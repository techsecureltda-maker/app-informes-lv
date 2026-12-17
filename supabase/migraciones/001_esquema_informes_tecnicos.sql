-- =====================================================================
--  SISTEMA DE INFORMES TÉCNICOS LV  ·  Esquema Supabase
--  Pegar completo en: Supabase > SQL Editor > New query > Run
--  Probado en PostgreSQL 16. Idempotente en lo posible (se puede re-ejecutar
--  sobre una base vacía; para re-ejecutar sobre datos existentes revisar DROPs).
--
--  SUPUESTOS (revisar):
--   S1. Los usuarios se crean en Supabase Auth (invitación o dashboard). Al
--       crearse, se genera su perfil en public.usuarios con rol 'tecnico' y
--       activo = false. Un admin debe activarlo y asignarle el rol.
--       -> Recomendado: desactivar "Allow new users to sign up" en Auth.
--   S2. El PRIMER admin se asigna a mano (ver final del archivo).
--   S3. Numeración de informes correlativa por año (ej. 158/2026). Si no se
--       indica número, se asigna el siguiente automáticamente.
--   S4. Técnicos ven todos los clientes y equipos (los necesitan en terreno),
--       pero solo las órdenes asignadas a ellos y sus propios informes.
--   S5. Flujo de estados del informe:
--       borrador -> en_revision -> (observado -> en_revision) -> aprobado -> emitido
--       Solo oficina/admin aprueban y emiten. 'anulado' solo admin/oficina.
--   S6. Buckets privados. Rutas:
--       fotos-informes/{informe_id}/{archivo}
--       firmas/usuarios/{user_id}/{archivo}      (firma del técnico)
--       firmas/informes/{informe_id}/{archivo}   (firma del cliente)
--       informes-pdf/{informe_id}/{archivo}      (PDF final, opcional)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. TIPOS
-- ---------------------------------------------------------------------
do $$ begin
  create type public.rol_usuario as enum ('admin','oficina','tecnico');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_equipo as enum (
    'grupo_electrogeno','motor_electrico','transferencia_tta','tablero_electrico',
    'rectificador','red_incendio','compresor','otro');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_informe as enum (
    'mantencion_mecanica',        -- INF 0142, 149, 158
    'prueba_banco_carga',         -- INF 155, 157 (y 158 como prueba con carga)
    'medicion_aislacion',         -- INF 144
    'reparacion_diagnostico',     -- INF 148
    'revision_red_incendio',      -- INF 150
    'automatizacion_asesoria',    -- INF 089
    'otro');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.estado_orden as enum ('programada','en_curso','completada','cancelada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.estado_informe as enum ('borrador','en_revision','observado','aprobado','emitido','anulado');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- 2. UTILIDAD: updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. USUARIOS (perfil 1:1 con auth.users)
-- ---------------------------------------------------------------------
create table if not exists public.usuarios (
  id            uuid primary key references auth.users(id) on delete cascade,
  nombre        text not null default '',
  email         text,
  telefono      text,
  rol           public.rol_usuario not null default 'tecnico',
  cargo         text,                 -- ej. 'GERENTE GENERAL', 'Técnico electromecánico'
  titulo        text,                 -- ej. 'Ingeniero en Automatización y Control Industrial'
  firma_path    text,                 -- ruta en bucket 'firmas' (usuarios/{id}/firma.png)
  activo        boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists trg_usuarios_updated on public.usuarios;
create trigger trg_usuarios_updated before update on public.usuarios
  for each row execute function public.set_updated_at();

-- Crear perfil automáticamente al crear el usuario en Auth
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.usuarios (id, email, nombre)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'nombre', new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helpers de rol (security definer => no hay recursión de RLS)
create or replace function public.rol_actual()
returns public.rol_usuario language sql stable security definer set search_path = '' as $$
  select u.rol from public.usuarios u where u.id = auth.uid() and u.activo
$$;

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.rol_actual() = 'admin', false)
$$;

create or replace function public.es_staff()          -- oficina o admin
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.rol_actual() in ('admin','oficina'), false)
$$;

create or replace function public.es_activo()         -- cualquier usuario activo
returns boolean language sql stable security definer set search_path = '' as $$
  select public.rol_actual() is not null
$$;

-- Un usuario no-admin no puede cambiarse rol ni activarse a sí mismo
create or replace function public.proteger_usuarios()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol or new.activo is distinct from old.activo
       or new.id is distinct from old.id then
      raise exception 'Solo un administrador puede cambiar rol o estado de un usuario';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_usuarios_proteger on public.usuarios;
create trigger trg_usuarios_proteger before update on public.usuarios
  for each row execute function public.proteger_usuarios();

-- ---------------------------------------------------------------------
-- 4. CLIENTES y CONTACTOS
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id              uuid primary key default gen_random_uuid(),
  rut             text unique,
  razon_social    text not null,               -- ej. 'FINNING', 'EDIFICIO TERRAZA TOESCA'
  nombre_fantasia text,
  giro            text,
  direccion       text,
  comuna          text,
  ciudad          text default 'Santiago',
  telefono        text,
  email           text,
  notas           text,
  activo          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
drop trigger if exists trg_clientes_updated on public.clientes;
create trigger trg_clientes_updated before update on public.clientes
  for each row execute function public.set_updated_at();

-- Persona a la que va dirigido el informe ("AT.: Sr. Pablo Córdova")
create table if not exists public.contactos_cliente (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references public.clientes(id) on delete cascade,
  tratamiento  text,                -- 'Sr.', 'Sra.', 'Srta.'
  nombre       text not null,
  cargo        text,
  telefono     text,
  email        text,
  es_principal boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists idx_contactos_cliente on public.contactos_cliente(cliente_id);
drop trigger if exists trg_contactos_updated on public.contactos_cliente;
create trigger trg_contactos_updated before update on public.contactos_cliente
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 5. EQUIPOS
-- ---------------------------------------------------------------------
create table if not exists public.equipos (
  id                uuid primary key default gen_random_uuid(),
  cliente_id        uuid not null references public.clientes(id) on delete restrict,
  tipo              public.tipo_equipo not null default 'grupo_electrogeno',
  descripcion       text,               -- ej. 'Generador respaldo edificio'
  marca             text,               -- Cummins, Doosan, Caterpillar, Deutz...
  modelo            text,               -- 4BT 3.9, S300-125, DE110E3
  numero_serie      text,               -- CAT00C44CECK00299
  -- Placa / datos nominales
  potencia_kva      numeric(10,2),
  potencia_kw       numeric(10,2),
  potencia_hp       numeric(10,2),
  tension_v         numeric(10,2),      -- 380, 4100
  corriente_a       numeric(10,2),      -- 324, 250 (TTA)
  frecuencia_hz     numeric(5,2) default 50,
  rpm               integer,
  -- Sub-componentes (grupos electrógenos)
  motor_marca       text,
  motor_modelo      text,
  motor_serie       text,
  alternador_marca  text,
  alternador_modelo text,
  alternador_serie  text,
  modulo_control    text,               -- ej. 'Datakom D500'
  ubicacion         text,               -- planta / sala / dirección
  horometro_actual  numeric(10,1),      -- se actualiza desde el último informe
  datos_extra       jsonb not null default '{}'::jsonb,   -- placa con campos no previstos
  activo            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint equipos_datos_extra_obj check (jsonb_typeof(datos_extra) = 'object')
);
create index if not exists idx_equipos_cliente on public.equipos(cliente_id);
create index if not exists idx_equipos_serie   on public.equipos(numero_serie);
drop trigger if exists trg_equipos_updated on public.equipos;
create trigger trg_equipos_updated before update on public.equipos
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 6. ÓRDENES DE VISITA
-- ---------------------------------------------------------------------
create table if not exists public.ordenes_visita (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint generated always as identity unique,
  cliente_id            uuid not null references public.clientes(id) on delete restrict,
  equipo_id             uuid references public.equipos(id) on delete set null, -- opcional: una visita puede cubrir varios equipos
  contacto_id           uuid references public.contactos_cliente(id) on delete set null,
  tipo_servicio         public.tipo_informe not null default 'mantencion_mecanica',
  descripcion           text,                   -- qué hay que hacer
  direccion_visita      text,
  fecha_programada      date not null,
  hora_programada       time,
  tecnico_id            uuid references public.usuarios(id) on delete set null,  -- responsable
  tecnicos_apoyo        uuid[] not null default '{}',                            -- ayudantes
  estado                public.estado_orden not null default 'programada',
  fecha_inicio_real     timestamptz,
  fecha_termino_real    timestamptz,
  notas_oficina         text,
  notas_tecnico         text,
  creado_por            uuid references public.usuarios(id) default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists idx_ordenes_tecnico on public.ordenes_visita(tecnico_id);
create index if not exists idx_ordenes_fecha   on public.ordenes_visita(fecha_programada);
create index if not exists idx_ordenes_cliente on public.ordenes_visita(cliente_id);
drop trigger if exists trg_ordenes_updated on public.ordenes_visita;
create trigger trg_ordenes_updated before update on public.ordenes_visita
  for each row execute function public.set_updated_at();

create or replace function public.es_tecnico_de_orden(p_orden uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ordenes_visita o
    where o.id = p_orden
      and (o.tecnico_id = auth.uid() or auth.uid() = any(o.tecnicos_apoyo)))
$$;

-- El técnico solo puede tocar estado, fechas reales y sus notas
create or replace function public.proteger_ordenes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_staff() then
    if (new.cliente_id, new.equipo_id, new.contacto_id, new.tipo_servicio, new.descripcion,
        new.direccion_visita, new.fecha_programada, new.hora_programada, new.tecnico_id,
        new.tecnicos_apoyo, new.notas_oficina, new.creado_por)
       is distinct from
       (old.cliente_id, old.equipo_id, old.contacto_id, old.tipo_servicio, old.descripcion,
        old.direccion_visita, old.fecha_programada, old.hora_programada, old.tecnico_id,
        old.tecnicos_apoyo, old.notas_oficina, old.creado_por) then
      raise exception 'El técnico solo puede actualizar estado, fechas reales y notas_tecnico';
    end if;
    if new.estado = 'cancelada' and old.estado <> 'cancelada' then
      raise exception 'Solo oficina/admin pueden cancelar una orden';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_ordenes_proteger on public.ordenes_visita;
create trigger trg_ordenes_proteger before update on public.ordenes_visita
  for each row execute function public.proteger_ordenes();

-- ---------------------------------------------------------------------
-- 7. INFORMES TÉCNICOS
-- ---------------------------------------------------------------------
create table if not exists public.informes_tecnicos (
  id                   uuid primary key default gen_random_uuid(),
  -- Encabezado
  numero               integer,                       -- 158
  anio                 integer not null default extract(year from now())::int,
  codigo               text generated always as
                         ('INF. TEC. ' || lpad(numero::text, 3, '0') || '/' || anio) stored,
  tipo                 public.tipo_informe not null,
  estado               public.estado_informe not null default 'borrador',
  orden_id             uuid references public.ordenes_visita(id) on delete set null,
  cliente_id           uuid not null references public.clientes(id) on delete restrict,
  equipo_id            uuid references public.equipos(id) on delete set null,
  contacto_id          uuid references public.contactos_cliente(id) on delete set null,
  -- Copia "congelada" del destinatario (por si después cambia el contacto)
  atencion_tratamiento text,                          -- Sr. / Srta.
  atencion_nombre      text,
  atencion_telefono    text,
  atencion_email       text,
  referencia           text not null,                 -- "REF: Mantención mecánica Gen. Doosan 125KVA"
  ciudad_emision       text not null default 'Santiago',
  fecha_emision        date,                          -- fecha de la carta
  fecha_ejecucion      date,                          -- "Mantención realizada el ..."
  fecha_ejecucion_fin  date,                          -- trabajos de varios días (INF 148)
  introduccion         text,                          -- "Por intermedio de la presente..."
  -- Equipo al momento del informe
  equipo_snapshot      jsonb not null default '{}'::jsonb,   -- marca/modelo/serie/potencia copiados
  horometro            numeric(10,1),                 -- horas al momento del servicio
  -- Cuerpo
  trabajos_realizados  jsonb not null default '[]'::jsonb,   -- checklist (ver formato abajo)
  desarrollo           text,                          -- relato libre (diagnósticos, reparaciones)
  mediciones           jsonb not null default '{}'::jsonb,   -- según tipo (ver formato abajo)
  notas                text,                          -- "NOTA: ..."
  observaciones        text,                          -- hallazgos / resultado
  recomendaciones      jsonb not null default '[]'::jsonb,   -- lista de acciones sugeridas
  resultado            text check (resultado in ('conforme','conforme_con_observaciones','no_conforme')),
  equipo_operativo     boolean,                       -- ¿quedó funcionando?
  -- Firmas y responsables
  tecnico_id           uuid references public.usuarios(id) on delete set null default auth.uid(),
  firmante_id          uuid references public.usuarios(id) on delete set null,   -- quien firma la carta (Gerente)
  firma_tecnico_path   text,
  firma_cliente_path   text,
  firma_cliente_nombre text,
  firma_cliente_rut    text,
  firmado_cliente_en   timestamptz,
  revisado_por         uuid references public.usuarios(id) on delete set null,
  comentario_revision  text,
  aprobado_por         uuid references public.usuarios(id) on delete set null,
  aprobado_en          timestamptz,
  emitido_en           timestamptz,
  pdf_path             text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint informes_numero_unico unique (anio, numero),
  constraint informes_trabajos_arr   check (jsonb_typeof(trabajos_realizados) = 'array'),
  constraint informes_recom_arr      check (jsonb_typeof(recomendaciones) = 'array'),
  constraint informes_mediciones_obj check (jsonb_typeof(mediciones) = 'object'),
  constraint informes_snapshot_obj   check (jsonb_typeof(equipo_snapshot) = 'object')
);
create index if not exists idx_informes_cliente on public.informes_tecnicos(cliente_id);
create index if not exists idx_informes_equipo  on public.informes_tecnicos(equipo_id);
create index if not exists idx_informes_tecnico on public.informes_tecnicos(tecnico_id);
create index if not exists idx_informes_orden   on public.informes_tecnicos(orden_id);
create index if not exists idx_informes_estado  on public.informes_tecnicos(estado);
create index if not exists idx_informes_mediciones on public.informes_tecnicos using gin (mediciones);

comment on column public.informes_tecnicos.trabajos_realizados is
$c$Checklist. Arreglo de objetos:
[{"item":"Cambio de filtro de aceite motor","realizado":true,"observacion":null}, ...]$c$;

comment on column public.informes_tecnicos.mediciones is
$c$Estructura según tipo de informe. Formatos acordados:
-- prueba_banco_carga / prueba con carga en mantención:
{"banco_carga":{"fecha":"2026-11-18","filas":[
  {"carga_pct":0,"vl1":391,"vl2":391,"vl3":391,"i1":0,"i2":0,"i3":0,"hz":50,"kw":0,
   "presion_aceite_bar":4.92,"temp_c":35,"bateria_v":13.9}, ... 25/50/75/100]}}
-- medicion_aislacion (megger):
{"aislacion":{"tension_prueba_v":null,
   "fases":[{"fase":"T1","resistencia_gohm":44.6,"corriente_fuga_ma":10,"dar_15":2.67,"dar_30":1.60}, ...],
   "criterios":{"corriente_fuga_max_ma":1,"dar_ref":"1,4 a 1,6 excelente"}}}
-- cualquier tipo: lecturas sueltas
{"lecturas":[{"parametro":"Nivel refrigerante","valor":"OK","unidad":null}]}$c$;

drop trigger if exists trg_informes_updated on public.informes_tecnicos;
create trigger trg_informes_updated before update on public.informes_tecnicos
  for each row execute function public.set_updated_at();

-- Numeración correlativa por año + datos derivados
create or replace function public.informes_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.numero is null then
    perform pg_advisory_xact_lock(hashtext('informes_numero_' || new.anio));
    select coalesce(max(numero), 0) + 1 into new.numero
      from public.informes_tecnicos where anio = new.anio;
  end if;
  -- copia datos del equipo si no vienen
  if new.equipo_id is not null and new.equipo_snapshot = '{}'::jsonb then
    select to_jsonb(e) - 'datos_extra' - 'created_at' - 'updated_at'
      into new.equipo_snapshot from public.equipos e where e.id = new.equipo_id;
  end if;
  -- copia contacto si no viene
  if new.contacto_id is not null and new.atencion_nombre is null then
    select c.tratamiento, c.nombre, c.telefono, c.email
      into new.atencion_tratamiento, new.atencion_nombre, new.atencion_telefono, new.atencion_email
      from public.contactos_cliente c where c.id = new.contacto_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_informes_bi on public.informes_tecnicos;
create trigger trg_informes_bi before insert on public.informes_tecnicos
  for each row execute function public.informes_before_insert();

-- Reglas de flujo para técnicos y sellos de aprobación
create or replace function public.informes_control_estado()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_staff boolean := public.es_staff();
begin
  if auth.uid() is not null and not v_staff then
    if tg_op = 'INSERT' then
      if new.estado not in ('borrador','en_revision') then
        raise exception 'Un técnico solo puede crear informes en borrador o en revisión';
      end if;
      if new.tecnico_id is distinct from auth.uid() then
        raise exception 'El técnico debe ser el autor del informe';
      end if;
    else
      if old.estado not in ('borrador','observado') then
        raise exception 'El informe ya fue enviado a revisión y no puede editarse';
      end if;
      if new.estado not in ('borrador','observado','en_revision') then
        raise exception 'Solo oficina/admin pueden aprobar, emitir o anular';
      end if;
      if new.tecnico_id is distinct from old.tecnico_id
         or new.numero is distinct from old.numero or new.anio is distinct from old.anio
         or new.aprobado_por is distinct from old.aprobado_por
         or new.revisado_por is distinct from old.revisado_por then
        raise exception 'Campo no editable por técnico';
      end if;
    end if;
  end if;

  if tg_op = 'UPDATE' and new.estado is distinct from old.estado then
    if new.estado = 'aprobado' then
      new.aprobado_por := coalesce(new.aprobado_por, auth.uid());
      new.aprobado_en  := coalesce(new.aprobado_en, now());
    elsif new.estado = 'emitido' then
      new.emitido_en   := coalesce(new.emitido_en, now());
      if new.fecha_emision is null then new.fecha_emision := current_date; end if;
    elsif new.estado = 'observado' then
      new.revisado_por := coalesce(auth.uid(), new.revisado_por);
    end if;
  end if;

  -- al emitir, actualizar horómetro del equipo
  if new.estado = 'emitido' and new.equipo_id is not null and new.horometro is not null then
    update public.equipos set horometro_actual = new.horometro
     where id = new.equipo_id
       and (horometro_actual is null or horometro_actual < new.horometro);
  end if;
  return new;
end $$;
drop trigger if exists trg_informes_estado on public.informes_tecnicos;
create trigger trg_informes_estado before insert or update on public.informes_tecnicos
  for each row execute function public.informes_control_estado();

create or replace function public.puede_ver_informe(p_informe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.es_staff() or exists (
    select 1 from public.informes_tecnicos i
    where i.id = p_informe and public.es_activo()
      and (i.tecnico_id = auth.uid()
           or (i.orden_id is not null and public.es_tecnico_de_orden(i.orden_id))))
$$;

create or replace function public.puede_editar_informe(p_informe uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.es_staff() or exists (
    select 1 from public.informes_tecnicos i
    where i.id = p_informe and public.es_activo()
      and i.estado in ('borrador','observado')
      and (i.tecnico_id = auth.uid()
           or (i.orden_id is not null and public.es_tecnico_de_orden(i.orden_id))))
$$;

-- Fotos del informe (metadatos; el archivo va en Storage)
create table if not exists public.informe_fotos (
  id            uuid primary key default gen_random_uuid(),
  informe_id    uuid not null references public.informes_tecnicos(id) on delete cascade,
  storage_path  text not null unique,          -- '{informe_id}/foto1.jpg' dentro de fotos-informes
  descripcion   text,
  momento       text check (momento in ('antes','durante','despues','placa','otro')),
  orden         integer not null default 0,
  subido_por    uuid references public.usuarios(id) default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists idx_fotos_informe on public.informe_fotos(informe_id);

-- Plantillas de checklist por tipo de informe (para precargar el formulario)
create table if not exists public.plantillas_checklist (
  id         uuid primary key default gen_random_uuid(),
  tipo       public.tipo_informe not null,
  item       text not null,
  orden      integer not null default 0,
  activo     boolean not null default true,
  unique (tipo, item)
);

-- ---------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.usuarios             enable row level security;
alter table public.clientes             enable row level security;
alter table public.contactos_cliente    enable row level security;
alter table public.equipos              enable row level security;
alter table public.ordenes_visita       enable row level security;
alter table public.informes_tecnicos    enable row level security;
alter table public.informe_fotos        enable row level security;
alter table public.plantillas_checklist enable row level security;

-- USUARIOS
drop policy if exists usuarios_select on public.usuarios;
create policy usuarios_select on public.usuarios for select to authenticated
  using (id = auth.uid() or public.es_activo());
drop policy if exists usuarios_update_propio on public.usuarios;
create policy usuarios_update_propio on public.usuarios for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());     -- rol/activo protegidos por trigger
drop policy if exists usuarios_admin_all on public.usuarios;
create policy usuarios_admin_all on public.usuarios for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

-- CLIENTES
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes for select to authenticated
  using (public.es_activo());
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes for insert to authenticated
  with check (public.es_staff());
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes for update to authenticated
  using (public.es_staff()) with check (public.es_staff());
drop policy if exists clientes_delete on public.clientes;
create policy clientes_delete on public.clientes for delete to authenticated
  using (public.es_admin());

-- CONTACTOS
drop policy if exists contactos_select on public.contactos_cliente;
create policy contactos_select on public.contactos_cliente for select to authenticated
  using (public.es_activo());
drop policy if exists contactos_write on public.contactos_cliente;
create policy contactos_write on public.contactos_cliente for all to authenticated
  using (public.es_staff()) with check (public.es_staff());

-- EQUIPOS (técnico puede crear/corregir datos de placa en terreno, no borrar)
drop policy if exists equipos_select on public.equipos;
create policy equipos_select on public.equipos for select to authenticated
  using (public.es_activo());
drop policy if exists equipos_insert on public.equipos;
create policy equipos_insert on public.equipos for insert to authenticated
  with check (public.es_activo());
drop policy if exists equipos_update on public.equipos;
create policy equipos_update on public.equipos for update to authenticated
  using (public.es_activo()) with check (public.es_activo());
drop policy if exists equipos_delete on public.equipos;
create policy equipos_delete on public.equipos for delete to authenticated
  using (public.es_admin());

-- ÓRDENES DE VISITA
drop policy if exists ordenes_select on public.ordenes_visita;
create policy ordenes_select on public.ordenes_visita for select to authenticated
  using (public.es_staff()
         or (public.es_activo() and (tecnico_id = auth.uid() or auth.uid() = any(tecnicos_apoyo))));
drop policy if exists ordenes_insert on public.ordenes_visita;
create policy ordenes_insert on public.ordenes_visita for insert to authenticated
  with check (public.es_staff());
drop policy if exists ordenes_update on public.ordenes_visita;
create policy ordenes_update on public.ordenes_visita for update to authenticated
  using (public.es_staff()
         or (public.es_activo() and (tecnico_id = auth.uid() or auth.uid() = any(tecnicos_apoyo))))
  with check (public.es_staff()
         or (public.es_activo() and (tecnico_id = auth.uid() or auth.uid() = any(tecnicos_apoyo))));
drop policy if exists ordenes_delete on public.ordenes_visita;
create policy ordenes_delete on public.ordenes_visita for delete to authenticated
  using (public.es_admin());

-- INFORMES
drop policy if exists informes_select on public.informes_tecnicos;
create policy informes_select on public.informes_tecnicos for select to authenticated
  using (public.es_staff()
         or (public.es_activo() and (tecnico_id = auth.uid()
             or (orden_id is not null and public.es_tecnico_de_orden(orden_id)))));
drop policy if exists informes_insert on public.informes_tecnicos;
create policy informes_insert on public.informes_tecnicos for insert to authenticated
  with check (public.es_staff()
         or (public.es_activo() and tecnico_id = auth.uid()
             and (orden_id is null or public.es_tecnico_de_orden(orden_id))));
drop policy if exists informes_update on public.informes_tecnicos;
create policy informes_update on public.informes_tecnicos for update to authenticated
  using (public.es_staff()
         or (public.es_activo() and estado in ('borrador','observado')
             and (tecnico_id = auth.uid()
                  or (orden_id is not null and public.es_tecnico_de_orden(orden_id)))))
  with check (public.es_staff() or public.es_activo());     -- detalle de estados en trigger
drop policy if exists informes_delete on public.informes_tecnicos;
create policy informes_delete on public.informes_tecnicos for delete to authenticated
  using (public.es_admin()
         or (public.es_activo() and tecnico_id = auth.uid() and estado = 'borrador'));

-- FOTOS (metadatos)
drop policy if exists fotos_select on public.informe_fotos;
create policy fotos_select on public.informe_fotos for select to authenticated
  using (public.puede_ver_informe(informe_id));
drop policy if exists fotos_insert on public.informe_fotos;
create policy fotos_insert on public.informe_fotos for insert to authenticated
  with check (public.puede_editar_informe(informe_id));
drop policy if exists fotos_update on public.informe_fotos;
create policy fotos_update on public.informe_fotos for update to authenticated
  using (public.puede_editar_informe(informe_id)) with check (public.puede_editar_informe(informe_id));
drop policy if exists fotos_delete on public.informe_fotos;
create policy fotos_delete on public.informe_fotos for delete to authenticated
  using (public.puede_editar_informe(informe_id));

-- PLANTILLAS
drop policy if exists plantillas_select on public.plantillas_checklist;
create policy plantillas_select on public.plantillas_checklist for select to authenticated
  using (public.es_activo());
drop policy if exists plantillas_write on public.plantillas_checklist;
create policy plantillas_write on public.plantillas_checklist for all to authenticated
  using (public.es_staff()) with check (public.es_staff());

-- ---------------------------------------------------------------------
-- 9. STORAGE: buckets y políticas
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotos-informes', 'fotos-informes', false, 10485760,  -- 10 MB
     array['image/jpeg','image/png','image/webp','image/heic']),
  ('firmas',         'firmas',         false, 1048576,   -- 1 MB
     array['image/png','image/svg+xml','image/jpeg']),
  ('informes-pdf',   'informes-pdf',   false, 20971520,  -- 20 MB (opcional)
     array['application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Convierte texto a uuid sin lanzar error (rutas mal formadas => null => sin acceso)
create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- fotos-informes/{informe_id}/...
drop policy if exists "fotos: ver" on storage.objects;
create policy "fotos: ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-informes'
         and public.puede_ver_informe(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists "fotos: subir" on storage.objects;
create policy "fotos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-informes'
         and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists "fotos: modificar" on storage.objects;
create policy "fotos: modificar" on storage.objects for update to authenticated
  using (bucket_id = 'fotos-informes'
         and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[1])))
  with check (bucket_id = 'fotos-informes'
         and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists "fotos: borrar" on storage.objects;
create policy "fotos: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-informes'
         and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[1])));

-- firmas/usuarios/{user_id}/...   y   firmas/informes/{informe_id}/...
drop policy if exists "firmas: ver" on storage.objects;
create policy "firmas: ver" on storage.objects for select to authenticated
  using (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios' and public.es_activo())
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_ver_informe(public.try_uuid((storage.foldername(name))[2])))));
drop policy if exists "firmas: subir" on storage.objects;
create policy "firmas: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_admin()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));
drop policy if exists "firmas: modificar" on storage.objects;
create policy "firmas: modificar" on storage.objects for update to authenticated
  using (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_admin()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));
drop policy if exists "firmas: borrar" on storage.objects;
create policy "firmas: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_admin()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));

-- informes-pdf/{informe_id}/...  (lo genera/sube oficina; técnicos solo leen los suyos)
drop policy if exists "pdf: ver" on storage.objects;
create policy "pdf: ver" on storage.objects for select to authenticated
  using (bucket_id = 'informes-pdf'
         and public.puede_ver_informe(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists "pdf: escribir" on storage.objects;
create policy "pdf: escribir" on storage.objects for all to authenticated
  using (bucket_id = 'informes-pdf' and public.es_staff())
  with check (bucket_id = 'informes-pdf' and public.es_staff());

-- ---------------------------------------------------------------------
-- 10. DATOS INICIALES: checklists observados en los informes
-- ---------------------------------------------------------------------
insert into public.plantillas_checklist (tipo, item, orden) values
  ('mantencion_mecanica','Cambio de aceite motor',1),
  ('mantencion_mecanica','Cambio de filtro de aceite',2),
  ('mantencion_mecanica','Cambio de filtro de aire',3),
  ('mantencion_mecanica','Cambio de filtro(s) de combustible',4),
  ('mantencion_mecanica','Revisión / relleno de nivel de refrigerante (coolant)',5),
  ('mantencion_mecanica','Revisión de fugas de aceite y refrigerante',6),
  ('mantencion_mecanica','Revisión de mangueras y abrazaderas',7),
  ('mantencion_mecanica','Revisión de correas y cañerías',8),
  ('mantencion_mecanica','Revisión de batería y bornes',9),
  ('mantencion_mecanica','Revisión de alternador de baterías y motor de arranque',10),
  ('mantencion_mecanica','Revisión de calefactor, mangueras y abrazaderas',11),
  ('mantencion_mecanica','Limpieza / lavado de radiador con desengrasante mecánico',12),
  ('mantencion_mecanica','Lavado de motor con desengrasante',13),
  ('mantencion_mecanica','Limpieza de tablero de control',14),
  ('mantencion_mecanica','Limpieza y sopleteo de partes eléctricas y electrónicas',15),
  ('mantencion_mecanica','Lavado de caseta y superficie de estanque',16),
  ('mantencion_mecanica','Limpieza general del equipo',17),
  ('mantencion_mecanica','Pruebas en vacío',18),
  ('mantencion_mecanica','Pruebas con carga',19),
  ('revision_red_incendio','Revisión grupo electrógeno',1),
  ('revision_red_incendio','Revisión alarmas generador',2),
  ('revision_red_incendio','Puesta en marcha en vacío del generador',3),
  ('revision_red_incendio','Puesta en marcha del generador desde la TTA principal',4),
  ('revision_red_incendio','Revisión funcionamiento módulo de control (D-500)',5),
  ('revision_red_incendio','Revisión funcionamiento PLC',6),
  ('revision_red_incendio','Revisión TTA red húmeda',7),
  ('revision_red_incendio','Revisión tablero línea de presurización (sensor 4-20 mA)',8),
  ('revision_red_incendio','Apertura de grifo y partida secuencial según lógica PLC',9),
  ('revision_red_incendio','Segundo grifo operativo',10),
  ('revision_red_incendio','Parada secuencial según pauta de mantenimiento',11),
  ('medicion_aislacion','Medición de aislación fase-tierra (T1, T2, T3)',1),
  ('medicion_aislacion','Medición de corriente de fuga',2),
  ('medicion_aislacion','Índice DAR 15 y 30 minutos',3),
  ('prueba_banco_carga','Prueba en vacío (0%)',1),
  ('prueba_banco_carga','Prueba al 25%, 50%, 75% y 100% de carga',2),
  ('prueba_banco_carga','Registro de tensión, corriente, frecuencia, kW, presión aceite, temperatura y batería',3)
on conflict (tipo, item) do nothing;

-- ---------------------------------------------------------------------
-- 11. PRIMER ADMIN (ejecutar después de crear tu usuario en Auth)
-- ---------------------------------------------------------------------
-- update public.usuarios
--    set rol = 'admin', activo = true, nombre = 'Lucio Vicencio Urrutia',
--        cargo = 'GERENTE GENERAL',
--        titulo = 'Ingeniero en Automatización y Control Industrial'
--  where email = 'CORREO_DEL_ADMIN';
