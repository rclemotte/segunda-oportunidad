-- ─────────────────────────────────────────────────────────────
-- Pasamanos · las publicaciones vencen a los 7 días
-- Una prenda activa con más de 7 días desde su publicación deja de verse
-- en el catálogo y no se puede comprar, hasta que el vendedor la republica.
-- No hace falta ninguna tarea programada: el vencimiento se calcula al leer.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

-- Las prendas que ya existían arrancan hoy con 7 días por delante
alter table public.prendas
  add column if not exists publicada_en timestamptz not null default now();

drop index if exists public.prendas_catalogo_idx;
create index if not exists prendas_catalogo_idx on public.prendas (estado, publicada_en desc);
create index if not exists prendas_vendedor_talle_idx on public.prendas (vendedor_id, talle, estado);

-- Reglas de estado y de republicación
create or replace function public.proteger_estado_prenda()
returns trigger
language plpgsql
as $$
declare
  v_sistema boolean := public.es_admin() or current_setting('app.sistema', true) = 'si';
  v_vencida boolean;
begin
  if tg_op = 'INSERT' then
    new.publicada_en := now();
  else
    v_vencida := old.publicada_en <= now() - interval '7 days';

    -- Una publicación vencida no se puede comprar
    if new.estado = 'reservada' and old.estado = 'activa' and v_vencida then
      raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
    end if;

    if new.publicada_en is distinct from old.publicada_en then
      -- Republicar: vuelve a contar 7 días y sube al principio del catálogo.
      -- El vendedor puede hacerlo cuando faltan 2 días o menos, o ya venció.
      if not v_sistema and old.publicada_en > now() - interval '5 days' then
        raise exception 'Vas a poder republicar cuando falten 2 días o menos para que venza';
      end if;
      new.publicada_en := now();
    elsif new.estado = 'activa' and old.estado is distinct from 'activa' then
      -- Al volver al catálogo (después de una compra cancelada, o una pausa
      -- que la dejó vencida) arranca de nuevo
      if old.estado = 'reservada' or v_vencida then
        new.publicada_en := now();
      end if;
    end if;
  end if;

  if v_sistema then
    new.actualizado_en := now();
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.estado := 'activa';
  elsif new.estado is distinct from old.estado then
    if old.estado in ('reservada', 'vendida') or new.estado not in ('activa', 'pausada', 'retirada') then
      raise exception 'No se puede cambiar el estado de una prenda reservada o vendida';
    end if;
  elsif old.estado in ('reservada', 'vendida') then
    raise exception 'No se puede editar una prenda reservada o vendida';
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;

-- Catálogo público: una activa vencida aparece con estado 'vencida'
-- (las columnas nuevas van al final para poder usar create or replace)
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and p.publicada_en <= now() - interval '7 days'
       then 'vencida' else p.estado end as estado,
  p.creado_en,
  v.alias as vendedor_alias, v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  (p.publicada_en + interval '7 days') as vence_en
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id;

grant select on public.catalogo to anon, authenticated;
