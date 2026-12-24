-- ─────────────────────────────────────────────────────────────
-- 0103 · Visitas de cada prenda en Mis prendas (pedido de Riccardo, 2026-12-24)
-- El vendedor ve cuántas visitas tuvo cada una de sus publicaciones. Los contadores ya existen
-- desde 0074 (prenda_vistas_dia, sin acceso directo): esta función solo lee los del usuario.
-- Devuelve { "<id de la prenda>": { "total": n, "semana": n } }; las que no tienen visitas no vienen.
-- Solo lectura. Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create or replace function public.mis_prendas_visitas()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(x.prenda_id, jsonb_build_object('total', x.total, 'semana', x.semana)), '{}'::jsonb)
  from (
    select pv.prenda_id,
           sum(pv.vistas)::int as total,
           coalesce(sum(pv.vistas) filter (where pv.dia > current_date - 7), 0)::int as semana
    from public.prenda_vistas_dia pv
    join public.prendas p on p.id = pv.prenda_id
    where p.vendedor_id = auth.uid() and p.estado <> 'retirada'
    group by pv.prenda_id
  ) x;
$$;
revoke all on function public.mis_prendas_visitas() from public, anon;
grant execute on function public.mis_prendas_visitas() to authenticated;
