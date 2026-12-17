-- =====================================================================
--  SISTEMA DE INFORMES TÉCNICOS LV · Migración 003
--  Ejecutar DESPUÉS de 001 y 002. Se puede re-ejecutar.
--
--  1. Permisos (GRANT) del schema public para los roles de Supabase.
--     En proyectos nuevos de Supabase pueden faltar y la app queda en
--     "Cuenta pendiente de activación". La seguridad real la dan las RLS.
--  2. Firmante oficial: un solo usuario (Don Lucio, Gerente General) firma
--     TODOS los PDF, apruebe quien apruebe. Quién aprobó queda en
--     informes_tecnicos.aprobado_por.
-- =====================================================================

-- 1. Permisos ----------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables    in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- El correlativo solo se toma desde el trigger al aprobar, nunca directo.
revoke all on function public.siguiente_numero_informe(integer) from public, anon, authenticated;

-- 2. Firmante oficial --------------------------------------------------
alter table public.usuarios add column if not exists es_firmante boolean not null default false;
create unique index if not exists usuarios_un_solo_firmante
  on public.usuarios (es_firmante) where es_firmante;

-- Solo un admin puede cambiar rol, estado o firmante
create or replace function public.proteger_usuarios()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    if new.rol is distinct from old.rol or new.activo is distinct from old.activo
       or new.id is distinct from old.id or new.es_firmante is distinct from old.es_firmante then
      raise exception 'Solo un administrador puede cambiar rol, estado o firmante de un usuario';
    end if;
  end if;
  return new;
end $$;

-- Si aún no hay firmante, se toma al usuario con cargo de Gerente General.
update public.usuarios set es_firmante = true
 where id = (select id from public.usuarios
              where cargo ilike '%gerente general%' and activo
              order by created_at limit 1)
   and not exists (select 1 from public.usuarios where es_firmante);

-- Para designarlo a mano (cambia el correo):
--   update public.usuarios set es_firmante = false where es_firmante;
--   update public.usuarios set es_firmante = true, nombre = 'Lucio Vicencio Urrutia',
--          cargo = 'GERENTE GENERAL',
--          titulo = 'Ingeniero en Automatización y Control Industrial'
--    where email = 'CORREO_DE_DON_LUCIO';
