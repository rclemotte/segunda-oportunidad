-- Más publicaciones por plan (pedido de Ángel, 17/12/2026).
--   Límite normal: Ocasional 30 → 50, Habitual 100 → 150 (Profesional sigue sin límite).
--   Promoción hasta el 31/03/2027: Ocasional 100 y Habitual 200. El día siguiente vuelve sola a 50/150.
-- Las dos cosas se editan en Admin → Planes (columnas nuevas promo_max_productos y promo_hasta).
-- Si una tienda queda con más publicaciones que el límite cuando termina la promo, no se le baja nada:
-- solo no puede publicar productos nuevos hasta quedar por debajo.

alter table public.planes add column if not exists promo_max_productos int
  check (promo_max_productos is null or promo_max_productos > 0);
alter table public.planes add column if not exists promo_hasta date;

comment on column public.planes.promo_max_productos is 'Máx. productos durante la promoción (null = sin promo)';
comment on column public.planes.promo_hasta is 'Último día de la promoción, hora de Paraguay (inclusive)';

update public.planes set max_productos = 50,  promo_max_productos = 100, promo_hasta = date '2027-03-31' where codigo = 'ninguno';
update public.planes set max_productos = 150, promo_max_productos = 200, promo_hasta = date '2027-03-31' where codigo = 'emprende';

-- Límite de productos que rige hoy para un plan (con la promo si está vigente)
create or replace function public.max_productos_hoy(p public.planes)
returns int
language sql
stable
as $$
  select case
    when p.max_productos is null then null                       -- sin límite
    when p.promo_max_productos is not null and p.promo_hasta is not null
         and p.promo_hasta >= (now() at time zone 'America/Asuncion')::date
      then greatest(p.max_productos, p.promo_max_productos)
    else p.max_productos
  end;
$$;

-- Misma validación de 0011, pero con el límite de hoy
create or replace function public.validar_limites_prenda()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.planes := public.plan_de(new.vendedor_id);
  v_max int := public.max_productos_hoy(v_plan);
  v_cant int;
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;

  -- Productos publicados: al crear uno nuevo o al volver a publicar uno retirado
  if v_max is not null
     and (tg_op = 'INSERT' or (old.estado = 'retirada' and new.estado <> 'retirada')) then
    select count(*) into v_cant from public.prendas
    where vendedor_id = new.vendedor_id and estado in ('activa', 'pausada', 'reservada')
      and id <> new.id;
    if v_cant >= v_max then
      raise exception 'Tu plan % permite hasta % productos publicados. Pasate a un plan más alto para publicar más.',
        v_plan.nombre, v_max;
    end if;
  end if;

  -- Destacados
  if new.destacada and (tg_op = 'INSERT' or not old.destacada) then
    if v_plan.max_destacados = 0 then
      raise exception 'Los productos destacados son parte de los planes pagos';
    end if;
    select count(*) into v_cant from public.prendas
    where vendedor_id = new.vendedor_id and destacada and estado in ('activa', 'pausada') and id <> new.id;
    if v_cant >= v_plan.max_destacados then
      raise exception 'Tu plan % permite hasta % productos destacados. Quitá uno para destacar este.',
        v_plan.nombre, v_plan.max_destacados;
    end if;
  end if;
  return new;
end;
$$;
