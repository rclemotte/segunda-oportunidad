-- Ficha de producto 2.0 (rediseño de Ángel): calificación real del vendedor, ventas y tiempo de respuesta.
-- Solo datos reales: la reseña la deja quien compró y recibió el pedido; sin datos suficientes, no se muestra nada.
-- Requiere 0037 (notificar), 0042 (pedido_mensajes) y 0016 (ofertas).

-- ── Reseñas: una por pedido entregado ───────────────────────
create table if not exists public.resenas (
  pedido_id uuid primary key references public.pedidos (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  estrellas smallint not null check (estrellas between 1 and 5),
  texto text check (texto is null or char_length(texto) <= 300),
  oculta boolean not null default false,
  creado_en timestamptz not null default now()
);
create index if not exists resenas_vendedor on public.resenas (vendedor_id, creado_en desc);

alter table public.resenas enable row level security;
-- Se ven las no ocultas; el comprador ve la suya y el admin todas. Se escribe solo con resenar_pedido.
drop policy if exists resenas_ver on public.resenas;
create policy resenas_ver on public.resenas for select using (not oculta or comprador_id = auth.uid() or public.es_admin());
drop policy if exists resenas_admin on public.resenas;
create policy resenas_admin on public.resenas for update using (public.es_admin()) with check (public.es_admin());
grant select on public.resenas to anon, authenticated;
grant update on public.resenas to authenticated;

-- El comprador califica un pedido entregado (hasta 60 días después). Se puede cambiar dentro de ese plazo.
create or replace function public.resenar_pedido(p_pedido uuid, p_estrellas int, p_texto text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vendedor uuid;
  v_entregado timestamptz;
  v_nueva boolean;
begin
  if p_estrellas not between 1 and 5 then raise exception 'Elegí de 1 a 5 estrellas'; end if;
  select p.vendedor_id, coalesce(p.entregado_en, p.creado_en) into v_vendedor, v_entregado
  from public.pedidos p join public.compras c on c.id = p.compra_id
  where p.id = p_pedido and c.comprador_id = auth.uid() and p.estado = 'entregado';
  if v_vendedor is null then raise exception 'Podés calificar cuando recibiste el pedido'; end if;
  if v_entregado < now() - interval '60 days' then raise exception 'Pasaron más de 60 días desde la entrega'; end if;
  v_nueva := not exists (select 1 from public.resenas where pedido_id = p_pedido);
  insert into public.resenas (pedido_id, vendedor_id, comprador_id, estrellas, texto)
  values (p_pedido, v_vendedor, auth.uid(), p_estrellas, nullif(btrim(left(coalesce(p_texto, ''), 300)), ''))
  on conflict (pedido_id) do update set estrellas = excluded.estrellas, texto = excluded.texto, creado_en = now();
  if v_nueva then
    perform public.notificar(v_vendedor, 'Te calificaron con ' || p_estrellas || ' estrella' || case when p_estrellas = 1 then '' else 's' end,
      coalesce(nullif(btrim(left(coalesce(p_texto, ''), 120)), ''), 'Un comprador calificó su compra.'), '/vender/ventas', p_pedido, false);
  end if;
end;
$$;
revoke all on function public.resenar_pedido(uuid, int, text) from public;
grant execute on function public.resenar_pedido(uuid, int, text) to authenticated;

-- ── Indicadores públicos de cada tienda ─────────────────────
-- ventas: pedidos entregados. estrellas: promedio de reseñas visibles (null sin reseñas).
-- respuesta_min: mediana de minutos que tarda en responder ofertas y mensajes del chat (últimos 90 días),
-- null si hay menos de 3 respuestas para calcularla.
create or replace function public.tienda_indicadores(p_vendedores uuid[])
returns table (vendedor_id uuid, ventas int, resenas int, estrellas numeric, respuesta_min int)
language sql
stable
security definer
set search_path = public
as $$
  with v as (select unnest(p_vendedores[1:50]) as id),
  tiempos as (
    select o.vendedor_id as id, extract(epoch from (o.respondida_en - o.creado_en)) / 60 as m
    from public.ofertas o
    where o.vendedor_id = any(p_vendedores[1:50]) and o.respondida_en is not null and o.creado_en > now() - interval '90 days'
    union all
    select p.vendedor_id, extract(epoch from (r.creado_en - m.creado_en)) / 60
    from public.pedido_mensajes m
    join public.pedidos p on p.id = m.pedido_id
    cross join lateral (
      select m2.creado_en from public.pedido_mensajes m2
      where m2.pedido_id = m.pedido_id and m2.rol = 'vendedor' and m2.creado_en > m.creado_en
      order by m2.creado_en limit 1
    ) r
    where p.vendedor_id = any(p_vendedores[1:50]) and m.rol = 'comprador' and m.creado_en > now() - interval '90 days'
      -- Solo el primer mensaje de cada tanda del comprador
      and not exists (
        select 1 from public.pedido_mensajes a
        where a.pedido_id = m.pedido_id and a.creado_en < m.creado_en and a.rol = 'comprador'
          and not exists (select 1 from public.pedido_mensajes b where b.pedido_id = m.pedido_id and b.rol = 'vendedor' and b.creado_en > a.creado_en and b.creado_en < m.creado_en)
      )
  )
  select v.id,
    (select count(*) from public.pedidos p where p.vendedor_id = v.id and p.estado = 'entregado')::int,
    (select count(*) from public.resenas r where r.vendedor_id = v.id and not r.oculta)::int,
    (select round(avg(r.estrellas)::numeric, 1) from public.resenas r where r.vendedor_id = v.id and not r.oculta),
    (select case when count(*) >= 3 then round(percentile_cont(0.5) within group (order by t.m))::int end from tiempos t where t.id = v.id)
  from v;
$$;
revoke all on function public.tienda_indicadores(uuid[]) from public;
grant execute on function public.tienda_indicadores(uuid[]) to anon, authenticated;
