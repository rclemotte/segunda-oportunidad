-- 0028 · Tercer escalón del descuento por cantidad: 4 o más prendas (pedido de Ángel, 2026-12-08)
--
-- El vendedor ya elegía % por 2 prendas y por 3 o más (0026). Ahora también por 4 o más
-- (sugerido: 5% / 10% / 15%). Lo pone el vendedor, igual que los otros: se aplica sobre el
-- total de su tienda y la comisión se calcula sobre el monto con descuento. Tope 20%.
-- crear_compra no cambia: ya usa descuento_cantidad_pct(vendedor, cantidad).
--
-- Va después de 0026.

select set_config('app.sistema', 'si', false);

alter table public.vendedores add column if not exists descuento_4_pct numeric not null default 0;
alter table public.vendedores drop constraint if exists vendedores_descuento_cantidad_check;
alter table public.vendedores add constraint vendedores_descuento_cantidad_check
  check (descuento_2_pct between 0 and 20 and descuento_3_pct between 0 and 20 and descuento_4_pct between 0 and 20);

create or replace function public.descuento_cantidad_pct(p_vendedor uuid, p_cantidad int)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not coalesce((public.plan_de(p_vendedor)).descuento_cantidad, false) then 0
    when p_cantidad >= 4 then greatest(v.descuento_2_pct, v.descuento_3_pct, v.descuento_4_pct)
    when p_cantidad = 3 then greatest(v.descuento_2_pct, v.descuento_3_pct)
    when p_cantidad = 2 then v.descuento_2_pct
    else 0
  end
  from public.vendedores v where v.perfil_id = p_vendedor;
$$;

-- Escalones de varias tiendas (carrito, checkout, ficha): ahora con pct_4
drop function if exists public.descuentos_cantidad(uuid[]);
create function public.descuentos_cantidad(p_vendedores uuid[])
returns table (vendedor_id uuid, pct_2 numeric, pct_3 numeric, pct_4 numeric)
language sql
stable
security definer
set search_path = public
as $$
  select v.perfil_id,
         public.descuento_cantidad_pct(v.perfil_id, 2),
         public.descuento_cantidad_pct(v.perfil_id, 3),
         public.descuento_cantidad_pct(v.perfil_id, 4)
  from public.vendedores v
  where v.perfil_id = any (p_vendedores);
$$;

grant execute on function public.descuento_cantidad_pct(uuid, int) to anon, authenticated;
grant execute on function public.descuentos_cantidad(uuid[]) to anon, authenticated;

select set_config('app.sistema', '', false);
