-- ─────────────────────────────────────────────────────────────
-- 0104 · Favoritos guardados en la cuenta (pedido de Riccardo, 2026-12-24)
-- Hasta ahora el corazón quedaba solo en el navegador. Con esto, quien inició sesión ve sus favoritos
-- en cualquier dispositivo y el vendedor ve CUÁNTOS favoritos tiene cada prenda (nunca de quién son).
-- Quien no tiene cuenta sigue guardándolos en su celular y no suma al número.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.favoritos (
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (usuario_id, prenda_id)
);
create index if not exists favoritos_prenda_idx on public.favoritos (prenda_id);

-- Sin políticas ni permisos directos: se leen y se escriben solo con las funciones de abajo
alter table public.favoritos enable row level security;
revoke all on public.favoritos from anon, authenticated;

-- Favoritos de la persona, del más nuevo al más viejo
create or replace function public.mis_favoritos()
returns uuid[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  -- Error y no lista vacía: si la sesión venció, el navegador no tiene que creer que se borraron
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  return array(select prenda_id from public.favoritos where usuario_id = auth.uid() order by creado_en desc, prenda_id);
end;
$$;

-- Suma y quita favoritos de la persona. Las prendas que ya no existen se ignoran.
create or replace function public.cambiar_favoritos(p_agregar uuid[], p_quitar uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  delete from public.favoritos where usuario_id = auth.uid() and prenda_id = any (coalesce(p_quitar, '{}'));
  -- p_agregar viene del más nuevo al más viejo: se conserva ese orden
  insert into public.favoritos (usuario_id, prenda_id, creado_en)
  select auth.uid(), p.id, now() - x.orden * interval '1 millisecond'
  from unnest(coalesce(p_agregar, '{}')) with ordinality as x (id, orden)
  join public.prendas p on p.id = x.id
  where x.orden <= 1000
  on conflict do nothing;
end;
$$;

-- Vendedor: { "<id de la prenda>": cantidad }. No cuenta los que marcó él mismo. Las que no tienen no vienen.
create or replace function public.mis_prendas_favoritos()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(x.prenda_id, x.n), '{}'::jsonb)
  from (
    select f.prenda_id, count(*)::int as n
    from public.favoritos f
    join public.prendas p on p.id = f.prenda_id
    where p.vendedor_id = auth.uid() and p.estado <> 'retirada' and f.usuario_id <> p.vendedor_id
    group by f.prenda_id
  ) x;
$$;

revoke all on function public.mis_favoritos() from public, anon;
revoke all on function public.cambiar_favoritos(uuid[], uuid[]) from public, anon;
revoke all on function public.mis_prendas_favoritos() from public, anon;
grant execute on function public.mis_favoritos() to authenticated;
grant execute on function public.cambiar_favoritos(uuid[], uuid[]) to authenticated;
grant execute on function public.mis_prendas_favoritos() to authenticated;
