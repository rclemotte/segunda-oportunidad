-- ─────────────────────────────────────────────────────────────
-- 0092 · Usuarios más activos (pedido de Riccardo, 2026-12-21)
--   · actividad_usuarios: por persona con sesión iniciada y por día, cuántas veces
--     entró (una "visita" = volver después de 30 min sin usar la web) y cuántas
--     prendas abrió. Lo manda el navegador con registrar_actividad(). Sin admins ni logística.
--   · admin_usuarios_activos(dias): ranking para Admin → Hoy → Usuarios → Más activos.
--     Días activos suma también el embudo de compra (0082), que tiene datos desde el 19/12.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.actividad_usuarios (
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  dia date not null,
  visitas int not null default 0,
  fichas int not null default 0,
  primera timestamptz not null default now(),
  ultima timestamptz not null default now(),
  primary key (usuario_id, dia)
);
create index if not exists actividad_usuarios_dia_idx on public.actividad_usuarios (dia);
alter table public.actividad_usuarios enable row level security;
-- Sin políticas: solo se escribe con registrar_actividad y se lee con admin_usuarios_activos.
revoke all on public.actividad_usuarios from anon, authenticated;

create or replace function public.registrar_actividad(p_tipo text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_rol text;
begin
  if auth.uid() is null or p_tipo not in ('visita', 'ficha') then return; end if;
  select rol into v_rol from public.perfiles where id = auth.uid();
  if v_rol is null or v_rol in ('admin', 'logistica') then return; end if;

  insert into public.actividad_usuarios (usuario_id, dia, visitas, fichas)
  values (auth.uid(), (now() at time zone 'America/Asuncion')::date,
          case when p_tipo = 'visita' then 1 else 0 end,
          case when p_tipo = 'ficha' then 1 else 0 end)
  on conflict (usuario_id, dia) do update
    set visitas = public.actividad_usuarios.visitas + excluded.visitas,
        fichas = least(public.actividad_usuarios.fichas + excluded.fichas, 5000),
        ultima = now();
end;
$$;

revoke all on function public.registrar_actividad(text) from public, anon;
grant execute on function public.registrar_actividad(text) to authenticated;

-- Ranking de los últimos p_dias días (hasta 200 personas con algo de actividad).
-- Puntaje: compra 10 · publicación y oferta 3 · día activo 2 · visita, prenda vista y mensaje 1.
create or replace function public.admin_usuarios_activos(p_dias int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dias int := least(greatest(coalesce(p_dias, 30), 1), 366);
  v_desde_dia date := (now() at time zone 'America/Asuncion')::date - (v_dias - 1);
  v_desde timestamptz := (v_desde_dia::timestamp at time zone 'America/Asuncion');
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;

  with dias as (
    select usuario_id, dia from public.actividad_usuarios where dia >= v_desde_dia
    union
    select usuario_id, dia from public.embudo_eventos where dia >= v_desde_dia and usuario_id is not null
  ),
  base as (
    select p.id, p.nombre, coalesce(nullif(u.email, ''), p.email) as email,
           coalesce(nullif(vp.whatsapp, ''), p.telefono) as telefono,
           coalesce(p.ciudad, '') as ciudad,
           (v.perfil_id is not null) as es_vendedor,
           coalesce(v.alias, '') as tienda,
           (select count(*) from dias d where d.usuario_id = p.id) as dias_activos,
           coalesce((select sum(a.visitas) from public.actividad_usuarios a where a.usuario_id = p.id and a.dia >= v_desde_dia), 0) as visitas,
           coalesce((select sum(a.fichas) from public.actividad_usuarios a where a.usuario_id = p.id and a.dia >= v_desde_dia), 0) as fichas,
           (select count(*) from public.compras c where c.comprador_id = p.id and c.creado_en >= v_desde) as compras,
           (select count(*) from public.prendas pr where pr.vendedor_id = p.id and pr.creado_en >= v_desde) as publicaciones,
           (select count(*) from public.ofertas o where o.comprador_id = p.id and o.creado_en >= v_desde) as ofertas,
           (select count(*) from public.consulta_mensajes m where m.autor = p.id and m.creado_en >= v_desde)
             + (select count(*) from public.pedido_mensajes m where m.autor = p.id and m.creado_en >= v_desde) as mensajes,
           greatest(u.last_sign_in_at, (select max(a.ultima) from public.actividad_usuarios a where a.usuario_id = p.id)) as ultimo_uso
    from public.perfiles p
    left join auth.users u on u.id = p.id
    left join public.vendedores v on v.perfil_id = p.id
    left join public.vendedores_privado vp on vp.perfil_id = p.id
    where p.rol = 'usuario'
  ),
  puntos as (
    select b.*,
           (b.compras * 10 + b.publicaciones * 3 + b.ofertas * 3 + b.dias_activos * 2 + b.visitas + b.fichas + b.mensajes)::bigint as puntaje
    from base b
  )
  select coalesce(jsonb_agg(to_jsonb(t) order by t.puntaje desc, t.ultimo_uso desc nulls last), '[]'::jsonb)
  into v_res
  from (
    select * from puntos where puntaje > 0 order by puntaje desc, ultimo_uso desc nulls last limit 200
  ) t;
  return v_res;
end;
$$;

revoke all on function public.admin_usuarios_activos(int) from public, anon;
grant execute on function public.admin_usuarios_activos(int) to authenticated;
