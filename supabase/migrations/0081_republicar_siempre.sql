-- ─────────────────────────────────────────────────────────────
-- 0081 · Republicar en cualquier momento (pedido de Riccardo, 2026-12-19)
-- Antes la base solo dejaba republicar cuando faltaban 2 días o menos para
-- que venciera. Ahora el vendedor puede renovar cuando quiera, una vez por día
-- por prenda (para que nadie quede siempre primero republicando seguido):
-- vuelve a contar los días de su plan y la prenda sube al principio del catálogo.
-- Misma función que 0019, con el tope diario en lugar del control de 2 días. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create or replace function public.proteger_estado_prenda()
returns trigger
language plpgsql
as $$
declare
  v_sistema boolean := public.es_admin() or current_setting('app.sistema', true) = 'si';
  v_plan public.planes := public.plan_de(new.vendedor_id);
  v_vence boolean := coalesce(v_plan.vence_publicacion, true);
  v_dias int := greatest(coalesce(v_plan.dias_publicacion, 7), 1);
  v_vencida boolean;
begin
  if tg_op = 'INSERT' then
    new.publicada_en := now();
  else
    v_vencida := v_vence and old.publicada_en <= now() - make_interval(days => v_dias);

    -- Una publicación vencida no se puede comprar
    if new.estado = 'reservada' and old.estado = 'activa' and v_vencida then
      raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
    end if;

    if new.publicada_en is distinct from old.publicada_en then
      -- Republicar (0081): en cualquier momento, una vez cada 24 h por prenda.
      -- Vuelve a contar los días del plan y sube al principio del catálogo.
      if not v_sistema and old.publicada_en > now() - interval '24 hours' then
        raise exception 'Ya la publicaste o republicaste hace menos de 24 horas. Vas a poder republicarla de nuevo en % h',
          greatest(ceil(extract(epoch from (old.publicada_en + interval '24 hours' - now())) / 3600)::int, 1);
      end if;
      new.publicada_en := now();
    elsif new.estado = 'activa' and old.estado is distinct from 'activa' then
      if old.estado in ('reservada', 'vendida') or v_vencida then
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
    new.stock := greatest(coalesce(new.stock, 1), 1);
  elsif old.estado = 'reservada' then
    raise exception 'No se puede editar una prenda reservada';
  elsif old.estado = 'vendida' then
    -- Reponer stock de un producto agotado lo vuelve a publicar
    if new.stock > 0 and new.estado in ('vendida', 'activa') then
      new.estado := 'activa';
      new.publicada_en := now();
    else
      raise exception 'No se puede editar una prenda vendida';
    end if;
  elsif new.estado is distinct from old.estado and new.estado not in ('activa', 'pausada', 'retirada') then
    raise exception 'No se puede cambiar a ese estado';
  end if;

  if new.estado = 'activa' and new.stock = 0 then
    raise exception 'Sin stock: cargá al menos una unidad para publicarla';
  end if;

  new.actualizado_en := now();
  return new;
end;
$$;
