-- =====================================================================
--  SISTEMA DE INFORMES TÉCNICOS LV · Migración 004
--  Ejecutar DESPUÉS de 001, 002 y 003. Se puede re-ejecutar.
--
--  1. usuarios.puede_aprobar: solo quienes tengan esta marca (Don Lucio,
--     Roberto González y, como respaldo, Enrique) pueden corregir, devolver
--     al técnico y aprobar/enviar informes. La base de datos lo exige.
--  2. informe_historial: registro automático (no editable) de cada acción
--     sobre un informe, con quién y cuándo.
-- =====================================================================

-- 1. Permiso de aprobación --------------------------------------------
alter table public.usuarios add column if not exists puede_aprobar boolean not null default false;

create or replace function public.puede_aprobar()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select u.puede_aprobar from public.usuarios u
                    where u.id = auth.uid() and u.activo), false)
$$;

-- Solo un admin puede cambiar rol, estado, firmante o permiso de aprobar
create or replace function public.proteger_usuarios()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol or new.activo is distinct from old.activo
       or new.id is distinct from old.id or new.es_firmante is distinct from old.es_firmante
       or new.puede_aprobar is distinct from old.puede_aprobar then
      raise exception 'Solo un administrador puede cambiar rol, estado, firmante o permiso de aprobar';
    end if;
  end if;
  return new;
end $$;

-- Devolver, aprobar, enviar y anular: solo aprobadores.
-- Corregir un informe ya enviado a revisión, aprobado o emitido: solo aprobadores.
create or replace function public.informes_control_aprobacion()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;   -- service role / tareas internas
  if new.estado is distinct from old.estado
     and new.estado in ('observado','aprobado','emitido','anulado')
     and not public.puede_aprobar() then
    raise exception 'Solo los usuarios con permiso de aprobar pueden devolver, aprobar, enviar o anular informes';
  end if;
  if old.estado in ('en_revision','aprobado','emitido','anulado') and new.estado = old.estado
     and not public.puede_aprobar() then
    raise exception 'Solo los usuarios con permiso de aprobar pueden corregir un informe en revisión o ya aprobado';
  end if;
  return new;
end $$;
drop trigger if exists trg_informes_aprobacion on public.informes_tecnicos;
create trigger trg_informes_aprobacion before update on public.informes_tecnicos
  for each row execute function public.informes_control_aprobacion();

-- 2. Historial de acciones ---------------------------------------------
create table if not exists public.informe_historial (
  id              bigint generated always as identity primary key,
  informe_id      uuid not null references public.informes_tecnicos(id) on delete cascade,
  usuario_id      uuid references public.usuarios(id) on delete set null,
  usuario_nombre  text,                 -- copia del nombre al momento de la acción
  accion          text not null,        -- creado, enviado_revision, devuelto, corregido, aprobado, enviado_cliente, error_envio, anulado, reabierto
  estado_anterior public.estado_informe,
  estado_nuevo    public.estado_informe,
  detalle         text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_historial_informe on public.informe_historial(informe_id, created_at);

alter table public.informe_historial enable row level security;
drop policy if exists historial_select on public.informe_historial;
create policy historial_select on public.informe_historial for select to authenticated
  using (public.puede_ver_informe(informe_id));
-- Sin políticas de insert/update/delete: solo el trigger escribe y nadie puede borrar.
grant select on public.informe_historial to authenticated;
revoke insert, update, delete on public.informe_historial from anon, authenticated;

create or replace function public.informes_registrar_historial()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_nombre text;
  v_accion text;
  v_det    text;
  v_campos text[];
  v_ignorar text[] := array['updated_at','pdf_path','email_para','email_cc','email_id','email_error',
    'email_enviado_en','aprobado_por','aprobado_en','emitido_en','numero','anio','codigo','firmante_id',
    'revisado_por','estado','fecha_emision','comentario_revision'];
begin
  select coalesce(nullif(u.nombre,''), u.email) into v_nombre from public.usuarios u where u.id = v_uid;
  if v_uid is null then v_nombre := 'Sistema'; end if;

  if tg_op = 'INSERT' then
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_nuevo)
    values (new.id, v_uid, v_nombre, 'creado', new.estado);
    return new;
  end if;

  -- Cambio de estado
  if new.estado is distinct from old.estado then
    v_accion := case new.estado
      when 'en_revision' then 'enviado_revision'
      when 'observado'   then 'devuelto'
      when 'aprobado'    then 'aprobado'
      when 'emitido'     then 'enviado_cliente'
      when 'anulado'     then 'anulado'
      when 'borrador'    then 'reabierto'
    end;
    v_det := case new.estado
      when 'observado' then new.comentario_revision
      when 'aprobado'  then coalesce(new.codigo, '')
      when 'emitido'   then 'Para: ' || coalesce(array_to_string(new.email_para, ', '), '—')
                            || coalesce(' · CC: ' || nullif(array_to_string(new.email_cc, ', '), ''), '')
    end;
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
    values (new.id, v_uid, v_nombre, v_accion, old.estado, new.estado, v_det);
  end if;

  -- Error de correo
  if new.email_error is not null and new.email_error is distinct from old.email_error then
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
    values (new.id, v_uid, v_nombre, 'error_envio', old.estado, new.estado, new.email_error);
  end if;

  -- Correcciones de contenido (no se registran los guardados del técnico en borrador)
  if old.estado not in ('borrador','observado') then
    select array_agg(n.key order by n.key) into v_campos
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where n.value is distinct from o.value and not (n.key = any(v_ignorar));
    if v_campos is not null then
      insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
      values (new.id, v_uid, v_nombre, 'corregido', old.estado, new.estado, array_to_string(v_campos, ', '));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_informes_historial on public.informes_tecnicos;
create trigger trg_informes_historial after insert or update on public.informes_tecnicos
  for each row execute function public.informes_registrar_historial();

-- Informes ya existentes: deja constancia de su creación
insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_nuevo, detalle, created_at)
select i.id, i.tecnico_id, coalesce(nullif(u.nombre,''), u.email), 'creado', i.estado, 'Registro previo al historial', i.created_at
  from public.informes_tecnicos i
  left join public.usuarios u on u.id = i.tecnico_id
 where not exists (select 1 from public.informe_historial h where h.informe_id = i.id);

-- Para dar el permiso a mano (cambia los correos):
--   update public.usuarios set puede_aprobar = true
--    where email in ('CORREO_DON_LUCIO', 'CORREO_ROBERTO', 'CORREO_ENRIQUE');
