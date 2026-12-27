-- =====================================================================
--  006 · El técnico puede retirar su informe para editarlo
--  Mientras un informe está "Pendiente de Aprobación" y nadie lo ha
--  aprobado, su técnico (o la oficina) puede retirarlo: vuelve a borrador,
--  la orden vuelve a "en curso" y queda "retirado" en el historial.
--  Requiere 001 a 005. Se puede ejecutar más de una vez.
-- =====================================================================

-- Control de estados del técnico (de 001), con la excepción para retirar.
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
      -- Excepción: retirar_informe() devuelve a borrador un informe pendiente de aprobación.
      if old.estado = 'en_revision' and new.estado = 'borrador'
         and current_setting('lv.retirando', true) = new.id::text then
        return new;
      end if;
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

create or replace function public.retirar_informe(p_informe uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_inf public.informes_tecnicos%rowtype;
begin
  if auth.uid() is null or not public.es_activo() then
    raise exception 'No autorizado';
  end if;
  select * into v_inf from public.informes_tecnicos where id = p_informe for update;
  if not found then raise exception 'Informe no encontrado'; end if;
  if not (public.es_staff() or v_inf.tecnico_id = auth.uid()
          or (v_inf.orden_id is not null and public.es_tecnico_de_orden(v_inf.orden_id))) then
    raise exception 'Solo el técnico del informe o la oficina pueden retirarlo';
  end if;
  if v_inf.estado <> 'en_revision' then
    raise exception 'Solo se puede retirar un informe pendiente de aprobación (este ya fue revisado o aprobado)';
  end if;

  -- Marca (solo para esta transacción) que el cambio viene de esta función.
  perform set_config('lv.retirando', p_informe::text, true);
  update public.informes_tecnicos set estado = 'borrador' where id = p_informe;
  perform set_config('lv.retirando', '', true);
  if v_inf.orden_id is not null then
    update public.ordenes_visita set estado = 'en_curso'
     where id = v_inf.orden_id and estado = 'completada';
  end if;
end $$;

revoke all on function public.retirar_informe(uuid) from public, anon;
grant execute on function public.retirar_informe(uuid) to authenticated, service_role;

-- Historial: registra "retirado" (reemplaza la función de 005).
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
      when 'borrador'    then case when old.estado = 'en_revision' then 'retirado' else 'reabierto' end
      else 'reabierto' end;
    v_det := case new.estado
      when 'observado' then new.comentario_revision
      when 'aprobado'  then new.codigo
      when 'borrador'  then case when old.estado = 'en_revision' then 'Retirado para editar antes de la aprobación' end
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
