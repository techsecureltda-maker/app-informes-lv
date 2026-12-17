-- =====================================================================
--  005 · Perfiles de usuario y reenvío de correos
--  Requiere 001 a 004. Se puede ejecutar más de una vez.
--
--  Perfiles (columna usuarios.perfil):
--    superusuario   Todo. Único que gestiona usuarios, permisos y firma.
--    jefe_tecnico   Revisa, corrige, devuelve, aprueba y reenvía. Ve todo.
--    administrativo Clientes, órdenes, informes, reenvía. Aprueba solo si
--                   tiene "Aprobador de respaldo" (usuarios.puede_aprobar).
--    oficina        Clientes, órdenes e informes nuevos. No aprueba.
--    tecnico        Sus visitas y sus informes.
--
--  La columna rol (admin/oficina/tecnico) se mantiene para las políticas
--  existentes y ahora se calcula sola a partir del perfil.
-- =====================================================================

alter table public.usuarios add column if not exists puede_aprobar boolean not null default false;
alter table public.usuarios add column if not exists perfil text;

-- Usuarios actuales: admin -> superusuario (el firmante -> jefe técnico),
-- oficina -> oficina, técnico -> técnico. Después se ajustan en la app.
update public.usuarios set perfil = case
    when rol = 'admin' and es_firmante then 'jefe_tecnico'
    when rol = 'admin' then 'superusuario'
    when rol = 'oficina' then 'oficina'
    else 'tecnico' end
 where perfil is null;

alter table public.usuarios alter column perfil set default 'tecnico';
alter table public.usuarios alter column perfil set not null;
alter table public.usuarios drop constraint if exists usuarios_perfil_check;
alter table public.usuarios add constraint usuarios_perfil_check
  check (perfil in ('superusuario','jefe_tecnico','administrativo','oficina','tecnico'));

-- ---------------------------------------------------------------------
-- Helpers de permisos
-- ---------------------------------------------------------------------
create or replace function public.perfil_actual()
returns text language sql stable security definer set search_path = '' as $$
  select u.perfil from public.usuarios u where u.id = auth.uid() and u.activo
$$;

create or replace function public.es_superusuario()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.perfil_actual() = 'superusuario', false)
$$;

create or replace function public.puede_aprobar()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.usuarios u
     where u.id = auth.uid() and u.activo
       and (u.perfil in ('superusuario','jefe_tecnico')
            or (u.perfil = 'administrativo' and u.puede_aprobar)))
$$;

create or replace function public.puede_reenviar()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.perfil_actual() in ('superusuario','jefe_tecnico','administrativo'), false)
$$;

-- ---------------------------------------------------------------------
-- Usuarios: el rol se deriva del perfil; solo el superusuario cambia
-- perfil, estado, firmante y aprobador de respaldo.
-- ---------------------------------------------------------------------
create or replace function public.usuarios_rol_desde_perfil()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.rol := case new.perfil
    when 'superusuario' then 'admin'
    when 'jefe_tecnico' then 'admin'
    when 'administrativo' then 'oficina'
    when 'oficina' then 'oficina'
    else 'tecnico' end::public.rol_usuario;
  -- El respaldo de aprobación solo aplica al perfil administrativo.
  if new.perfil <> 'administrativo' then new.puede_aprobar := false; end if;
  return new;
end $$;
drop trigger if exists trg_usuarios_rol_perfil on public.usuarios;
create trigger trg_usuarios_rol_perfil before insert or update on public.usuarios
  for each row execute function public.usuarios_rol_desde_perfil();

create or replace function public.proteger_usuarios()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_superusuario() then
    if new.perfil is distinct from old.perfil or new.rol is distinct from old.rol
       or new.activo is distinct from old.activo or new.id is distinct from old.id
       or new.es_firmante is distinct from old.es_firmante
       or new.puede_aprobar is distinct from old.puede_aprobar then
      raise exception 'Solo el superusuario puede cambiar perfil, estado, firmante o aprobación de un usuario';
    end if;
  end if;
  return new;
end $$;

-- Gestionar usuarios (crear, editar a otros, borrar): solo superusuario.
drop policy if exists usuarios_admin_all on public.usuarios;
drop policy if exists usuarios_superusuario_all on public.usuarios;
create policy usuarios_superusuario_all on public.usuarios for all to authenticated
  using (public.es_superusuario()) with check (public.es_superusuario());

-- Firmas de usuarios: cada uno la suya, o el superusuario.
drop policy if exists "firmas: subir" on storage.objects;
create policy "firmas: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_superusuario()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));
drop policy if exists "firmas: modificar" on storage.objects;
create policy "firmas: modificar" on storage.objects for update to authenticated
  using (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_superusuario()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));
drop policy if exists "firmas: borrar" on storage.objects;
create policy "firmas: borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'firmas' and (
           ((storage.foldername(name))[1] = 'usuarios'
            and ((storage.foldername(name))[2] = auth.uid()::text or public.es_superusuario()))
        or ((storage.foldername(name))[1] = 'informes'
            and public.puede_editar_informe(public.try_uuid((storage.foldername(name))[2])))));

-- ---------------------------------------------------------------------
-- Informes: control de aprobación (reemplaza el de 004).
-- Un informe enviado al cliente puede reenviarse (solo cambian los
-- campos de correo) por quien tenga permiso de reenviar.
-- ---------------------------------------------------------------------
create or replace function public.informes_control_aprobacion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- codigo es columna generada: en un trigger BEFORE viene vacía.
  v_correo text[] := array['email_para','email_cc','email_id','email_error','email_enviado_en','updated_at','codigo'];
  v_otros boolean;
begin
  if auth.uid() is null then return new; end if;   -- service role / tareas internas
  if new.estado is distinct from old.estado
     and new.estado in ('observado','aprobado','emitido','anulado')
     and not public.puede_aprobar() then
    raise exception 'Solo los usuarios con permiso de aprobar pueden devolver, aprobar, enviar o anular informes';
  end if;
  if old.estado in ('en_revision','aprobado','emitido','anulado') and new.estado = old.estado
     and not public.puede_aprobar() then
    select exists (
      select 1 from jsonb_each(to_jsonb(new)) n
        join jsonb_each(to_jsonb(old)) o on o.key = n.key
       where n.value is distinct from o.value and not (n.key = any(v_correo))) into v_otros;
    if v_otros or old.estado <> 'emitido' or not public.puede_reenviar() then
      raise exception 'Solo los usuarios con permiso de aprobar pueden corregir un informe en revisión o ya aprobado';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Historial: agrega "reenviado" (reemplaza la función de 004).
-- ---------------------------------------------------------------------
create or replace function public.informes_registrar_historial()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_nombre text;
  v_accion text;
  v_det text;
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

  if new.estado is distinct from old.estado then
    v_accion := case new.estado
      when 'en_revision' then 'enviado_revision'
      when 'observado'   then 'devuelto'
      when 'aprobado'    then 'aprobado'
      when 'emitido'     then 'enviado_cliente'
      when 'anulado'     then 'anulado'
      else 'reabierto' end;
    v_det := case new.estado
      when 'observado' then new.comentario_revision
      when 'aprobado'  then new.codigo
      when 'emitido'   then 'Para: ' || coalesce(array_to_string(new.email_para, ', '), '')
                            || coalesce(' · CC: ' || nullif(array_to_string(new.email_cc, ', '), ''), '')
      else null end;
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
    values (new.id, v_uid, v_nombre, v_accion, old.estado, new.estado, v_det);
  elsif old.estado = 'emitido' and new.email_enviado_en is distinct from old.email_enviado_en then
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
    values (new.id, v_uid, v_nombre, 'reenviado', old.estado, new.estado,
            'Para: ' || coalesce(array_to_string(new.email_para, ', '), '')
            || coalesce(' · CC: ' || nullif(array_to_string(new.email_cc, ', '), ''), ''));
  end if;

  if new.email_error is not null and new.email_error is distinct from old.email_error then
    insert into public.informe_historial (informe_id, usuario_id, usuario_nombre, accion, estado_anterior, estado_nuevo, detalle)
    values (new.id, v_uid, v_nombre, 'error_envio', old.estado, new.estado, new.email_error);
  end if;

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

grant execute on function public.perfil_actual(), public.es_superusuario(), public.puede_aprobar(), public.puede_reenviar()
  to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Ajuste manual (opcional, con los correos reales):
--   update public.usuarios set perfil = 'superusuario' where email = 'CORREO_MIGUEL';
--   update public.usuarios set perfil = 'jefe_tecnico' where email in ('CORREO_LUCIO','CORREO_ROBERTO');
--   update public.usuarios set perfil = 'administrativo', puede_aprobar = true where email = 'CORREO_ENRIQUE';
-- ---------------------------------------------------------------------
