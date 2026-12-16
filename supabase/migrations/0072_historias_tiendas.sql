-- Historias de tiendas (rediseño 2.0 de Ángel): fotos de 24 horas, estilo Instagram, con hasta 4 productos
-- enlazados para ver o comprar sin salir de Pasamanos. SOLO FOTOS por ahora (decisión de Riccardo, sin videos).
-- Las fotos van al bucket público `prendas`, en la carpeta del vendedor (<user_id>/historias/...):
-- sirven las políticas de Storage de 0003, nada nuevo que habilitar.
-- Requiere 0068 (fotos de tienda) y 0030 (vendedor_suspendido).

-- ── Historias ────────────────────────────────────────────────
create table if not exists public.tienda_historias (
  id uuid primary key default gen_random_uuid(),
  vendedor_id uuid not null references public.vendedores(perfil_id) on delete cascade,
  foto text not null,
  texto text check (texto is null or char_length(texto) <= 140),
  categoria text not null default 'novedades'
    check (categoria in ('novedades', 'ofertas', 'calzados', 'ropa', 'accesorios', 'mas')),
  prendas uuid[] not null default '{}' check (cardinality(prendas) <= 4),
  estado text not null default 'publicada' check (estado in ('publicada', 'oculta')),
  destacada boolean not null default false,
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '24 hours',
  -- Solo fotos dentro de la carpeta propia del vendedor
  constraint tienda_historias_foto_propia check (foto like vendedor_id::text || '/historias/%')
);

create index if not exists tienda_historias_vigentes on public.tienda_historias (vence_en desc) where estado = 'publicada';
create index if not exists tienda_historias_vendedor on public.tienda_historias (vendedor_id, creado_en desc);

alter table public.tienda_historias enable row level security;

-- Cualquiera ve las publicadas y vigentes de tiendas visibles; el dueño y el admin ven todas
drop policy if exists historias_ver on public.tienda_historias;
create policy historias_ver on public.tienda_historias for select using (
  (estado = 'publicada' and vence_en > now() and not public.vendedor_suspendido(vendedor_id))
  or vendedor_id = auth.uid()
  or public.es_admin()
);

-- Publica el propio vendedor, si su plan tiene tienda propia y no está suspendido
drop policy if exists historias_crear on public.tienda_historias;
create policy historias_crear on public.tienda_historias for insert with check (
  vendedor_id = auth.uid()
  and coalesce((public.plan_de(auth.uid())).muestra_tienda, false)
  and not public.vendedor_suspendido(auth.uid())
);

-- Borra el dueño o el admin; solo el admin cambia estado o destacada
drop policy if exists historias_borrar on public.tienda_historias;
create policy historias_borrar on public.tienda_historias for delete using (vendedor_id = auth.uid() or public.es_admin());
drop policy if exists historias_admin on public.tienda_historias;
create policy historias_admin on public.tienda_historias for update using (public.es_admin()) with check (public.es_admin());

grant select on public.tienda_historias to anon, authenticated;
grant insert, delete, update on public.tienda_historias to authenticated;

-- Al crear: 24 h desde ahora, publicada, sin destacar, productos propios y activos, y hasta 10 por día
create or replace function public.historia_antes_de_crear()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.creado_en := now();
  new.vence_en := now() + interval '24 hours';
  new.estado := 'publicada';
  new.destacada := false;
  new.texto := nullif(btrim(coalesce(new.texto, '')), '');
  if (select count(*) from public.tienda_historias h
      where h.vendedor_id = new.vendedor_id and h.creado_en > now() - interval '24 hours') >= 10 then
    raise exception 'Llegaste al máximo de 10 historias por día';
  end if;
  if exists (select 1 from unnest(new.prendas) as x(id)
             where not exists (select 1 from public.prendas p where p.id = x.id and p.vendedor_id = new.vendedor_id and p.estado = 'activa')) then
    raise exception 'Solo podés enlazar tus propios productos activos';
  end if;
  return new;
end;
$$;

drop trigger if exists historia_antes_de_crear on public.tienda_historias;
create trigger historia_antes_de_crear before insert on public.tienda_historias
  for each row execute function public.historia_antes_de_crear();

-- ── Vistas y clics ───────────────────────────────────────────
-- visitante: el id del usuario, o un id anónimo que guarda el navegador. Una vista por visitante.
create table if not exists public.historia_eventos (
  id bigint generated always as identity primary key,
  historia_id uuid not null references public.tienda_historias(id) on delete cascade,
  tipo text not null check (tipo in ('vista', 'producto', 'comprar', 'tienda')),
  prenda_id uuid,
  visitante text not null check (char_length(visitante) between 8 and 64),
  usuario uuid,
  creado_en timestamptz not null default now()
);

create unique index if not exists historia_eventos_una_vista on public.historia_eventos (historia_id, visitante) where tipo = 'vista';
create index if not exists historia_eventos_historia on public.historia_eventos (historia_id, tipo);

alter table public.historia_eventos enable row level security;
-- Sin políticas: se escribe y se lee solo con las funciones de abajo
revoke all on public.historia_eventos from anon, authenticated;

create or replace function public.historia_registrar(p_historia uuid, p_tipo text, p_visitante text, p_prenda uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_tipo not in ('vista', 'producto', 'comprar', 'tienda') then return; end if;
  if coalesce(char_length(p_visitante), 0) not between 8 and 64 then return; end if;
  -- Solo historias vigentes, y nada del propio dueño
  if not exists (select 1 from public.tienda_historias h
                 where h.id = p_historia and h.estado = 'publicada' and h.vence_en > now()
                   and h.vendedor_id is distinct from auth.uid()) then
    return;
  end if;
  -- Clics: como mucho 20 por visitante y historia
  if p_tipo <> 'vista' and (select count(*) from public.historia_eventos e
                             where e.historia_id = p_historia and e.visitante = p_visitante) >= 20 then
    return;
  end if;
  insert into public.historia_eventos (historia_id, tipo, prenda_id, visitante, usuario)
  values (p_historia, p_tipo, p_prenda, p_visitante, auth.uid())
  on conflict do nothing;
end;
$$;

revoke all on function public.historia_registrar(uuid, text, text, uuid) from public;
grant execute on function public.historia_registrar(uuid, text, text, uuid) to anon, authenticated;

-- Números de cada historia: el dueño ve las suyas, el admin todas
create or replace function public.historias_numeros(p_ids uuid[])
returns table (historia_id uuid, vistas int, productos int, comprar int, tienda int)
language sql
stable
security definer
set search_path = public
as $$
  select h.id,
    count(*) filter (where e.tipo = 'vista')::int,
    count(*) filter (where e.tipo = 'producto')::int,
    count(*) filter (where e.tipo = 'comprar')::int,
    count(*) filter (where e.tipo = 'tienda')::int
  from public.tienda_historias h
  left join public.historia_eventos e on e.historia_id = h.id
  where h.id = any(p_ids)
    and (h.vendedor_id = auth.uid() or public.es_admin())
  group by h.id;
$$;

revoke all on function public.historias_numeros(uuid[]) from public;
grant execute on function public.historias_numeros(uuid[]) to authenticated;
