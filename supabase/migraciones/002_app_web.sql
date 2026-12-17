-- =====================================================================
--  SISTEMA DE INFORMES TÉCNICOS LV · Migración 002 (app web)
--  Ejecutar DESPUÉS de 001_esquema_informes_tecnicos.sql
--  Supabase > SQL Editor > New query > pegar todo > Run.  Se puede re-ejecutar.
--
--  Cambios:
--   1. ordenes_visita.email_cliente: correo al que se envía el informe
--      (lo registra Oficina al crear la orden).
--   2. informes_tecnicos: columnas para registrar el envío por Resend.
--   3. El número "INF. TEC. NNN/AAAA" se asigna al APROBAR (no al crear el
--      borrador), así no quedan saltos por borradores eliminados.
--      Tabla correlativos_informe: arranca 2026 en 158 => el próximo es 159.
--   4. Estado 'en_revision' se muestra en la app como "Pendiente de Aprobación"
--      (no se renombra el enum para no romper las funciones del esquema 001).
-- =====================================================================

-- 1. Correo del cliente en la orden ------------------------------------
alter table public.ordenes_visita add column if not exists email_cliente text;

create or replace function public.proteger_ordenes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_staff() then
    if (new.cliente_id, new.equipo_id, new.contacto_id, new.tipo_servicio, new.descripcion,
        new.direccion_visita, new.fecha_programada, new.hora_programada, new.tecnico_id,
        new.tecnicos_apoyo, new.notas_oficina, new.creado_por, new.email_cliente)
       is distinct from
       (old.cliente_id, old.equipo_id, old.contacto_id, old.tipo_servicio, old.descripcion,
        old.direccion_visita, old.fecha_programada, old.hora_programada, old.tecnico_id,
        old.tecnicos_apoyo, old.notas_oficina, old.creado_por, old.email_cliente) then
      raise exception 'El técnico solo puede actualizar estado, fechas reales y notas_tecnico';
    end if;
    if new.estado = 'cancelada' and old.estado <> 'cancelada' then
      raise exception 'Solo oficina/admin pueden cancelar una orden';
    end if;
  end if;
  return new;
end $$;

-- 2. Registro del envío por correo -------------------------------------
alter table public.informes_tecnicos
  add column if not exists email_para       text[],
  add column if not exists email_cc         text[],
  add column if not exists email_id         text,      -- id devuelto por Resend
  add column if not exists email_error      text,
  add column if not exists email_enviado_en timestamptz;

-- 3. Correlativo anual: número al aprobar ------------------------------
create table if not exists public.correlativos_informe (
  anio   integer primary key,
  ultimo integer not null default 0
);
-- Último informe emitido a mano en 2026: 158  => la app emite desde el 159.
insert into public.correlativos_informe (anio, ultimo) values (2026, 158)
on conflict (anio) do nothing;

alter table public.correlativos_informe enable row level security;
drop policy if exists correlativos_select on public.correlativos_informe;
create policy correlativos_select on public.correlativos_informe for select to authenticated
  using (public.es_staff());
drop policy if exists correlativos_admin on public.correlativos_informe;
create policy correlativos_admin on public.correlativos_informe for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

create or replace function public.siguiente_numero_informe(p_anio integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_num integer;
begin
  perform pg_advisory_xact_lock(hashtext('informes_numero_' || p_anio));
  insert into public.correlativos_informe (anio, ultimo) values (p_anio, 0)
  on conflict (anio) do nothing;
  select greatest(c.ultimo,
                  coalesce((select max(i.numero) from public.informes_tecnicos i where i.anio = p_anio), 0)) + 1
    into v_num
    from public.correlativos_informe c where c.anio = p_anio;
  update public.correlativos_informe set ultimo = v_num where anio = p_anio;
  return v_num;
end $$;
revoke all on function public.siguiente_numero_informe(integer) from public, anon, authenticated;

-- Al insertar: ya NO se asigna número (salvo que venga explícito, p.ej. carga histórica).
-- Copia equipo, contacto y correo de la orden.
create or replace function public.informes_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.equipo_id is not null and new.equipo_snapshot = '{}'::jsonb then
    select to_jsonb(e) - 'datos_extra' - 'created_at' - 'updated_at'
      into new.equipo_snapshot from public.equipos e where e.id = new.equipo_id;
  end if;
  if new.contacto_id is not null and new.atencion_nombre is null then
    select c.tratamiento, c.nombre, c.telefono, c.email
      into new.atencion_tratamiento, new.atencion_nombre, new.atencion_telefono, new.atencion_email
      from public.contactos_cliente c where c.id = new.contacto_id;
  end if;
  if new.orden_id is not null then
    select coalesce(new.atencion_email, o.email_cliente)
      into new.atencion_email
      from public.ordenes_visita o where o.id = new.orden_id;
  end if;
  return new;
end $$;

-- Al aprobar/emitir sin número: asigna el siguiente del año de aprobación.
create or replace function public.informes_asignar_numero()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.numero is null and new.estado in ('aprobado','emitido') then
    new.anio   := extract(year from (now() at time zone 'America/Santiago'))::int;
    new.numero := public.siguiente_numero_informe(new.anio);
  end if;
  return new;
end $$;
drop trigger if exists trg_informes_numero on public.informes_tecnicos;
create trigger trg_informes_numero before update on public.informes_tecnicos
  for each row execute function public.informes_asignar_numero();

-- 4. Vista de apoyo (etiqueta de estado en español) --------------------
create or replace function public.etiqueta_estado_informe(e public.estado_informe)
returns text language sql immutable as $$
  select case e
    when 'borrador'    then 'Borrador'
    when 'en_revision' then 'Pendiente de Aprobación'
    when 'observado'   then 'Devuelto al técnico'
    when 'aprobado'    then 'Aprobado (envío pendiente)'
    when 'emitido'     then 'Enviado al cliente'
    when 'anulado'     then 'Anulado'
  end
$$;
