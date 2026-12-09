-- ─────────────────────────────────────────────────────────────
-- 0030 · Faltas de vendedores (pedido de Ángel, 2026-12-08)
-- Si un vendedor publica algo que ya no tiene:
--   1 falta  → amonestación (aviso en su panel)
--   2 faltas → suspensión temporal (ajustes.dias_suspension, 7 días)
--   3 faltas → suspensión definitiva
-- Decisiones de Riccardo (2026-12-09): 7 días; las faltas NO vencen (quedan
-- como antecedente); solo el admin las registra.
--
-- Suspendido = sus prendas no se ven ni se pueden comprar, su tienda no aparece
-- y no puede publicar ni republicar. Lo que ya estaba vendido se entrega y su
-- saldo se le paga igual. Puede seguir comprando.
-- El admin puede anular una falta mal cargada (recalcula la sanción) o levantar
-- una suspensión.
--
-- Va después de 0029. Ejecutar en Supabase: SQL Editor > New query > "Run".
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

select set_config('app.sistema', 'si', false);

insert into public.ajustes (clave, valor) values ('dias_suspension', 7) on conflict (clave) do nothing;

alter table public.vendedores add column if not exists suspendido_hasta timestamptz;
alter table public.vendedores add column if not exists suspension_definitiva boolean not null default false;

-- El vendedor puede editar su fila (alias, ciudad…), pero no su suspensión.
create or replace function public.proteger_suspension()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.suspendido_hasta is distinct from old.suspendido_hasta
      or new.suspension_definitiva is distinct from old.suspension_definitiva)
     and current_user in ('anon', 'authenticated')
     and not public.es_admin() then
    raise exception 'No podés cambiar tu suspensión';
  end if;
  return new;
end;
$$;

drop trigger if exists vendedores_proteger_suspension on public.vendedores;
create trigger vendedores_proteger_suspension
  before update on public.vendedores
  for each row execute function public.proteger_suspension();

create or replace function public.vendedor_suspendido(p_vendedor uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.vendedores
    where perfil_id = p_vendedor
      and (suspension_definitiva or (suspendido_hasta is not null and suspendido_hasta > now()))
  );
$$;

grant execute on function public.vendedor_suspendido(uuid) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Faltas
-- ─────────────────────────────────────────────────────────────
create table if not exists public.faltas (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  pedido_id uuid references public.pedidos (id) on delete set null,
  motivo text not null default 'sin_stock' check (motivo in ('sin_stock', 'otro')),
  nota text not null default '' check (char_length(nota) <= 300),
  sancion text not null check (sancion in ('amonestacion', 'suspension_temporal', 'suspension_definitiva')),
  suspendido_hasta timestamptz,
  registrada_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  anulada_en timestamptz,
  anulada_por uuid references public.perfiles (id) on delete set null,
  anulada_motivo text not null default ''
);

create index if not exists faltas_vendedor_idx on public.faltas (vendedor_id, creado_en desc);
create unique index if not exists faltas_pedido_unica on public.faltas (pedido_id) where pedido_id is not null and anulada_en is null;

alter table public.faltas enable row level security;

drop policy if exists faltas_ver on public.faltas;
create policy faltas_ver on public.faltas for select using (vendedor_id = auth.uid() or public.es_admin());
-- Sin insert/update/delete directos: todo pasa por las funciones de abajo.
grant select on public.faltas to authenticated;

-- Aplica la sanción que corresponde a la cantidad de faltas vigentes (no anuladas).
create or replace function public.aplicar_sancion(p_vendedor uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
  v_ultima timestamptz;
  v_dias int := coalesce((select valor::int from public.ajustes where clave = 'dias_suspension'), 7);
begin
  select count(*), max(creado_en) into v_n, v_ultima
  from public.faltas where vendedor_id = p_vendedor and anulada_en is null;

  if v_n >= 3 then
    update public.vendedores set suspension_definitiva = true where perfil_id = p_vendedor;
    return 'suspension_definitiva';
  elsif v_n = 2 then
    update public.vendedores
      set suspension_definitiva = false,
          suspendido_hasta = greatest(coalesce(suspendido_hasta, now()), v_ultima + make_interval(days => v_dias))
      where perfil_id = p_vendedor;
    return 'suspension_temporal';
  else
    update public.vendedores set suspension_definitiva = false, suspendido_hasta = null where perfil_id = p_vendedor;
    return case when v_n = 1 then 'amonestacion' else 'ninguna' end;
  end if;
end;
$$;

revoke execute on function public.aplicar_sancion(uuid) from public, anon, authenticated;

create or replace function public.registrar_falta(p_vendedor uuid, p_pedido uuid default null, p_motivo text default 'sin_stock', p_nota text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
  v_sancion text;
  v_dias int := coalesce((select valor::int from public.ajustes where clave = 'dias_suspension'), 7);
begin
  if not public.es_admin() then raise exception 'Solo el admin puede registrar faltas'; end if;
  if not exists (select 1 from public.vendedores where perfil_id = p_vendedor) then raise exception 'El vendedor no existe'; end if;
  if p_pedido is not null and not exists (select 1 from public.pedidos where id = p_pedido and vendedor_id = p_vendedor) then
    raise exception 'Ese pedido no es de este vendedor';
  end if;

  select count(*) + 1 into v_n from public.faltas where vendedor_id = p_vendedor and anulada_en is null;
  v_sancion := case when v_n >= 3 then 'suspension_definitiva' when v_n = 2 then 'suspension_temporal' else 'amonestacion' end;

  insert into public.faltas (vendedor_id, pedido_id, motivo, nota, sancion, suspendido_hasta, registrada_por)
  values (p_vendedor, p_pedido, coalesce(nullif(p_motivo, ''), 'sin_stock'), left(coalesce(p_nota, ''), 300), v_sancion,
          case when v_sancion = 'suspension_temporal' then now() + make_interval(days => v_dias) end, auth.uid());

  perform public.aplicar_sancion(p_vendedor);
  perform public.registrar_auditoria('registrar_falta', 'vendedores', p_vendedor::text);
  return v_sancion;
end;
$$;

create or replace function public.anular_falta(p_falta uuid, p_motivo text default '')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendedor uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin puede anular faltas'; end if;
  update public.faltas
    set anulada_en = now(), anulada_por = auth.uid(), anulada_motivo = left(coalesce(p_motivo, ''), 300)
    where id = p_falta and anulada_en is null
    returning vendedor_id into v_vendedor;
  if v_vendedor is null then raise exception 'La falta no existe o ya estaba anulada'; end if;
  -- Recalcular: sin la falta anulada puede bajar la sanción
  update public.vendedores set suspendido_hasta = null where perfil_id = v_vendedor;
  perform public.registrar_auditoria('anular_falta', 'vendedores', v_vendedor::text);
  return public.aplicar_sancion(v_vendedor);
end;
$$;

-- Levanta la suspensión sin borrar las faltas (quedan como antecedente).
create or replace function public.levantar_suspension(p_vendedor uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin puede levantar una suspensión'; end if;
  update public.vendedores set suspendido_hasta = null, suspension_definitiva = false where perfil_id = p_vendedor;
  perform public.registrar_auditoria('levantar_suspension', 'vendedores', p_vendedor::text);
end;
$$;

grant execute on function public.registrar_falta(uuid, uuid, text, text) to authenticated;
grant execute on function public.anular_falta(uuid, text) to authenticated;
grant execute on function public.levantar_suspension(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Efectos de la suspensión
-- ─────────────────────────────────────────────────────────────

-- 1) Las prendas de un suspendido no las ve nadie más que él y el admin
--    (catálogo, tienda, ficha: la vista catalogo usa security_invoker).
drop policy if exists prendas_ocultar_suspendidos on public.prendas;
create policy prendas_ocultar_suspendidos on public.prendas as restrictive for select
  using (vendedor_id = auth.uid() or public.es_admin() or not public.vendedor_suspendido(vendedor_id));

-- 2) No puede publicar ni republicar; y nadie puede comprarle (crear_compra reserva la prenda).
create or replace function public.bloquear_suspendidos()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not public.vendedor_suspendido(new.vendedor_id) then return new; end if;

  if tg_op = 'UPDATE' and new.estado = 'reservada' and old.estado = 'activa' then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;

  if current_user in ('anon', 'authenticated') and not public.es_admin() then
    if tg_op = 'INSERT'
       or (new.estado = 'activa' and old.estado is distinct from 'activa')
       or new.publicada_en is distinct from old.publicada_en then
      raise exception 'Tu cuenta de vendedor está suspendida: no podés publicar por ahora.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists prendas_bloquear_suspendidos on public.prendas;
create trigger prendas_bloquear_suspendidos
  before insert or update on public.prendas
  for each row execute function public.bloquear_suspendidos();

-- 3) Su tienda no aparece en el listado de tiendas (misma vista que 0019 + filtro).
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
  v.descripcion_tienda as descripcion
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda
  and not public.vendedor_suspendido(v.perfil_id);

grant select on public.tiendas to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Contrato de adhesión v1.1: suma el régimen de faltas (src/legal/contrato-v1.1.md).
-- Todos los usuarios lo aceptan de nuevo antes de operar.
-- ─────────────────────────────────────────────────────────────
insert into public.contratos (version) values ('1.1') on conflict (version) do nothing;
