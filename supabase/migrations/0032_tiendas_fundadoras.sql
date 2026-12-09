-- ─────────────────────────────────────────────────────────────
-- 0032 · Tiendas Fundadoras (PDF de Ángel "Promociones y planes", aprobado por Riccardo 2026-12-09)
--
-- · El admin elige una tienda y le regala 60 días del plan Profesional (ajustes.dias_fundadora).
-- · Mantiene la comisión del Profesional (10%). No es plata que sale: se deja de cobrar la suscripción.
-- · Una sola vez por tienda; cuenta como su prueba gratis (no puede sumar además los 15 días).
-- · Si ya tenía Profesional vigente, los 60 días se suman al vencimiento.
-- · Al vencer vuelve al plan gratis (Ocasional) salvo que pague: pedidos, datos e historial quedan.
-- · Se muestra el sello "Tienda Fundadora" en su tienda y, en su panel, inicio, vencimiento y ahorro.
--
-- Va después de 0031. Ejecutar en Supabase: SQL Editor > New query > "Run". Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values ('dias_fundadora', 60) on conflict (clave) do nothing;

alter table public.vendedores add column if not exists fundadora_desde timestamptz;
alter table public.vendedores add column if not exists fundadora_hasta timestamptz;

-- El vendedor no puede marcarse como fundadora a sí mismo.
create or replace function public.proteger_fundadora()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('anon', 'authenticated') and not public.es_admin()
     and current_setting('app.sistema', true) is distinct from 'si' then
    if tg_op = 'INSERT' then
      new.fundadora_desde := null;
      new.fundadora_hasta := null;
    elsif new.fundadora_desde is distinct from old.fundadora_desde or new.fundadora_hasta is distinct from old.fundadora_hasta then
      raise exception 'Solo un administrador puede marcar una Tienda Fundadora';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists vendedores_proteger_fundadora on public.vendedores;
create trigger vendedores_proteger_fundadora
  before insert or update on public.vendedores
  for each row execute function public.proteger_fundadora();

create or replace function public.hacer_fundadora(p_vendedor uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_v public.vendedores;
  v_dias int := coalesce((select valor::int from public.ajustes where clave = 'dias_fundadora'), 60);
  v_desde timestamptz;
  v_hasta timestamptz;
begin
  if not public.es_admin() then raise exception 'Solo el admin puede elegir Tiendas Fundadoras'; end if;
  select * into v_v from public.vendedores where perfil_id = p_vendedor for update;
  if not found then raise exception 'La tienda no existe'; end if;
  if v_v.fundadora_desde is not null then raise exception 'Esta tienda ya fue Tienda Fundadora'; end if;
  if v_v.estado_kyc <> 'aprobado' then raise exception 'Primero aprobá los datos del vendedor (cédula y cuenta)'; end if;

  -- Si ya tiene Profesional vigente, se suma al vencimiento
  v_desde := case when public.plan_vigente(v_v.plan, v_v.plan_vence_en) = 'pro' then greatest(now(), v_v.plan_vence_en) else now() end;
  v_hasta := v_desde + make_interval(days => v_dias);

  perform set_config('app.sistema', 'si', true);
  update public.vendedores
  set plan = 'pro', plan_vence_en = v_hasta,
      fundadora_desde = now(), fundadora_hasta = v_hasta,
      prueba_usada_en = coalesce(prueba_usada_en, now())
  where perfil_id = p_vendedor;
  perform set_config('app.sistema', '', true);

  perform public.registrar_auditoria('hacer_fundadora', 'vendedores', p_vendedor::text);
  return v_hasta;
end;
$$;

grant execute on function public.hacer_fundadora(uuid) to authenticated;

-- Sello en la tienda pública (se agrega la columna al final de la vista de 0030)
create or replace view public.tiendas
with (security_invoker = true)
as
select
  v.perfil_id as id,
  v.alias,
  v.ciudad,
  (v.estado_kyc = 'aprobado') as verificada,
  pl.destaca as premium,
  (select count(*) from public.prendas p
    where p.vendedor_id = v.perfil_id and p.estado = 'activa'
      and (not pl.vence_publicacion
           or p.publicada_en > now() - make_interval(days => greatest(pl.dias_publicacion, 1))))::int as prendas_activas,
  v.creado_en,
  v.slug,
  v.descripcion_tienda as descripcion,
  (v.fundadora_desde is not null) as fundadora
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda
  and not public.vendedor_suspendido(v.perfil_id);

grant select on public.tiendas to anon, authenticated;

select set_config('app.sistema', '', false);
