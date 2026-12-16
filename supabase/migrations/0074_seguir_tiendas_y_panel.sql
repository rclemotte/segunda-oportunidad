-- Pasamanos 2.0, Tienda (rediseño de Ángel): seguir tiendas con avisos, visitas de productos y tiendas,
-- y el panel de estadísticas del vendedor. Requiere 0037 (notificar), 0072 (historias) y 0073 (reseñas).

-- ── Seguir tiendas ──────────────────────────────────────────
create table if not exists public.tienda_seguidores (
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (vendedor_id, usuario_id)
);
create index if not exists tienda_seguidores_usuario on public.tienda_seguidores (usuario_id, creado_en desc);

alter table public.tienda_seguidores enable row level security;
-- Cada uno ve, agrega y saca las suyas; la tienda solo ve cuántos la siguen (con la función de abajo)
drop policy if exists seguidores_propios on public.tienda_seguidores;
create policy seguidores_propios on public.tienda_seguidores for select using (usuario_id = auth.uid());
drop policy if exists seguidores_seguir on public.tienda_seguidores;
create policy seguidores_seguir on public.tienda_seguidores for insert with check (usuario_id = auth.uid() and vendedor_id <> auth.uid());
drop policy if exists seguidores_dejar on public.tienda_seguidores;
create policy seguidores_dejar on public.tienda_seguidores for delete using (usuario_id = auth.uid());
grant select, insert, delete on public.tienda_seguidores to authenticated;

create or replace function public.tienda_seguidores_cuenta(p_vendedores uuid[])
returns table (vendedor_id uuid, seguidores int)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, (select count(*) from public.tienda_seguidores s where s.vendedor_id = v.id)::int
  from unnest(p_vendedores[1:100]) as v(id);
$$;
revoke all on function public.tienda_seguidores_cuenta(uuid[]) from public;
grant execute on function public.tienda_seguidores_cuenta(uuid[]) to anon, authenticated;

-- Aviso diario a los seguidores (campanita, sin email): productos nuevos y historias de las últimas 24 h.
-- Uno por tienda y por día, así no se llena de avisos.
create table if not exists public.avisos_seguidores (
  vendedor_id uuid not null,
  dia date not null,
  primary key (vendedor_id, dia)
);
alter table public.avisos_seguidores enable row level security;

create or replace function public.avisar_seguidores()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  seg record;
  n int := 0;
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
begin
  for t in
    select v.perfil_id, v.alias, coalesce(v.slug, v.perfil_id::text) as slug,
      (select count(*) from public.prendas p where p.vendedor_id = v.perfil_id and p.estado = 'activa'
         and coalesce(p.publicada_en, p.creado_en) > now() - interval '24 hours') as nuevas,
      (select count(*) from public.tienda_historias h where h.vendedor_id = v.perfil_id and h.estado = 'publicada'
         and h.creado_en > now() - interval '24 hours') as historias
    from public.vendedores v
    where exists (select 1 from public.tienda_seguidores s where s.vendedor_id = v.perfil_id)
      and coalesce((public.plan_de(v.perfil_id)).muestra_tienda, false)
      and not public.vendedor_suspendido(v.perfil_id)
  loop
    continue when t.nuevas = 0 and t.historias = 0;
    insert into public.avisos_seguidores (vendedor_id, dia) values (t.perfil_id, v_hoy) on conflict do nothing;
    continue when not found;
    for seg in select usuario_id from public.tienda_seguidores where vendedor_id = t.perfil_id loop
      perform public.notificar(
        seg.usuario_id,
        t.alias || case when t.nuevas > 0 then ' subió ' || t.nuevas || case when t.nuevas = 1 then ' producto nuevo' else ' productos nuevos' end
                        else ' tiene historias nuevas' end,
        case when t.nuevas > 0 and t.historias > 0 then 'Y también historias nuevas. Mirá antes que se vendan.'
             else 'Mirá lo nuevo de la tienda que seguís.' end,
        '/tienda/' || t.slug, null, false);
      n := n + 1;
    end loop;
  end loop;
  return n;
end;
$$;
revoke all on function public.avisar_seguidores() from public, anon, authenticated;

-- Todos los días a las 18:00 de Paraguay (21:00 UTC)
do $$
begin
  perform cron.unschedule('pasamanos-seguidores') where exists (select 1 from cron.job where jobname = 'pasamanos-seguidores');
  perform cron.schedule('pasamanos-seguidores', '0 21 * * *', 'select public.avisar_seguidores()');
end $$;

-- ── Visitas (contadores por día) ────────────────────────────
create table if not exists public.prenda_vistas_dia (
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  dia date not null default current_date,
  vistas int not null default 0,
  primary key (prenda_id, dia)
);
create table if not exists public.tienda_vistas_dia (
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  dia date not null default current_date,
  vistas int not null default 0,
  primary key (vendedor_id, dia)
);
alter table public.prenda_vistas_dia enable row level security;
alter table public.tienda_vistas_dia enable row level security;
-- Sin políticas: se escriben y se leen con las funciones de abajo

-- El navegador avisa una vez por sesión (no cuenta las del propio vendedor)
create or replace function public.registrar_vista(p_prenda uuid default null, p_vendedor uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dueno uuid;
begin
  if p_prenda is not null then
    select vendedor_id into v_dueno from public.prendas where id = p_prenda and estado = 'activa';
    if v_dueno is null or v_dueno = auth.uid() then return; end if;
    insert into public.prenda_vistas_dia (prenda_id, dia, vistas) values (p_prenda, current_date, 1)
    on conflict (prenda_id, dia) do update set vistas = prenda_vistas_dia.vistas + 1;
  elsif p_vendedor is not null then
    if p_vendedor = auth.uid() or not exists (select 1 from public.vendedores where perfil_id = p_vendedor) then return; end if;
    insert into public.tienda_vistas_dia (vendedor_id, dia, vistas) values (p_vendedor, current_date, 1)
    on conflict (vendedor_id, dia) do update set vistas = tienda_vistas_dia.vistas + 1;
  end if;
end;
$$;
revoke all on function public.registrar_vista(uuid, uuid) from public;
grant execute on function public.registrar_vista(uuid, uuid) to anon, authenticated;

-- ── Panel del vendedor ──────────────────────────────────────
-- Todo de la tienda del usuario, en los últimos p_dias días (7, 30 o 90).
create or replace function public.panel_tienda(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v uuid := auth.uid();
  d int := case when p_dias in (7, 30, 90) then p_dias else 30 end;
  desde timestamptz := now() - make_interval(days => d);
  r jsonb;
begin
  if v is null or not exists (select 1 from public.vendedores where perfil_id = v) then
    raise exception 'Solo para vendedores';
  end if;
  select jsonb_build_object(
    'dias', d,
    'vistas_productos', coalesce((select sum(pv.vistas) from public.prenda_vistas_dia pv join public.prendas p on p.id = pv.prenda_id
                                   where p.vendedor_id = v and pv.dia >= (desde)::date), 0),
    'visitas_tienda', coalesce((select sum(tv.vistas) from public.tienda_vistas_dia tv where tv.vendedor_id = v and tv.dia >= (desde)::date), 0),
    'seguidores', (select count(*) from public.tienda_seguidores s where s.vendedor_id = v),
    'seguidores_nuevos', (select count(*) from public.tienda_seguidores s where s.vendedor_id = v and s.creado_en >= desde),
    'productos_activos', (select count(*) from public.prendas p where p.vendedor_id = v and p.estado = 'activa'),
    'ventas', (select count(*) from public.pedidos pe join public.compras c on c.id = pe.compra_id
               where pe.vendedor_id = v and c.estado_pago = 'aprobado' and pe.estado <> 'cancelado' and pe.creado_en >= desde),
    'productos_vendidos', (select count(*) from public.pedido_items i join public.pedidos pe on pe.id = i.pedido_id join public.compras c on c.id = pe.compra_id
               where pe.vendedor_id = v and c.estado_pago = 'aprobado' and pe.estado <> 'cancelado' and pe.creado_en >= desde),
    'ingresos_gs', coalesce((select sum(pe.subtotal_gs) from public.pedidos pe join public.compras c on c.id = pe.compra_id
               where pe.vendedor_id = v and c.estado_pago = 'aprobado' and pe.estado <> 'cancelado' and pe.creado_en >= desde), 0),
    'historias_activas', (select count(*) from public.tienda_historias h where h.vendedor_id = v and h.estado = 'publicada' and h.vence_en > now()),
    'historias_vistas', (select count(*) from public.historia_eventos e join public.tienda_historias h on h.id = e.historia_id
               where h.vendedor_id = v and e.tipo = 'vista' and e.creado_en >= desde),
    'historias_clics', (select count(*) from public.historia_eventos e join public.tienda_historias h on h.id = e.historia_id
               where h.vendedor_id = v and e.tipo in ('producto', 'comprar') and e.creado_en >= desde),
    'mas_vistos', coalesce((select jsonb_agg(x order by x.vistas desc) from (
        select p.id, p.titulo, p.fotos[1] as foto, p.precio_gs, p.estado, sum(pv.vistas)::int as vistas
        from public.prenda_vistas_dia pv join public.prendas p on p.id = pv.prenda_id
        where p.vendedor_id = v and pv.dia >= (desde)::date
        group by p.id order by sum(pv.vistas) desc limit 5) x), '[]'::jsonb),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', g.dia, 'vistas', coalesce(pv.n, 0) + coalesce(tv.n, 0)) order by g.dia)
        from generate_series((desde)::date, current_date, interval '1 day') as g(dia)
        left join (select pv.dia, sum(pv.vistas) n from public.prenda_vistas_dia pv join public.prendas p on p.id = pv.prenda_id
                   where p.vendedor_id = v group by pv.dia) pv on pv.dia = g.dia
        left join (select dia, sum(vistas) n from public.tienda_vistas_dia where vendedor_id = v group by dia) tv on tv.dia = g.dia), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;
revoke all on function public.panel_tienda(int) from public;
grant execute on function public.panel_tienda(int) to authenticated;
