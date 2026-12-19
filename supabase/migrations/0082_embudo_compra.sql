-- 0082 · Admin → Hoy → Embudo de compra.
-- Cuenta, día por día, cuántas personas distintas llegan a cada paso de la compra:
--   1 visita      entró a la web (cualquier página)
--   2 ficha       abrió la ficha de una prenda
--   3 carrito     agregó una prenda al carrito
--   4 checkout    tocó "Continuar a la entrega" en el carrito
--   5 formulario  llegó al formulario de entrega y pago (ya con cuenta y contrato)
--   6 compra      envió la compra con el comprobante (sale de public.compras)
--   7 aprobada    esa compra tiene el pago aprobado (sale de public.compras)
-- Los pasos 1–5 los manda el navegador con un identificador al azar guardado en el
-- navegador (no identifica a nadie). Se guarda una fila por persona, paso y día.
-- No cuenta a admins ni a Logística. Vercel Analytics sigue igual (visitas, de dónde vienen).

create table if not exists public.embudo_eventos (
  dia date not null,
  visitante text not null,
  paso text not null check (paso in ('visita', 'ficha', 'carrito', 'checkout', 'formulario')),
  usuario_id uuid references auth.users (id) on delete set null,
  creado_en timestamptz not null default now(),
  primary key (dia, paso, visitante)
);

create index if not exists embudo_eventos_dia_idx on public.embudo_eventos (dia);

alter table public.embudo_eventos enable row level security;
-- Sin políticas: nadie lee ni escribe directo; solo por las funciones de abajo.
revoke all on public.embudo_eventos from anon, authenticated;

-- Registrar un paso (lo llama el navegador; también sin sesión)
create or replace function public.embudo_registrar(p_visitante text, p_paso text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_rol text;
begin
  if p_visitante is null or p_visitante !~ '^[A-Za-z0-9_-]{8,40}$' then return; end if;
  if p_paso not in ('visita', 'ficha', 'carrito', 'checkout', 'formulario') then return; end if;
  if auth.uid() is not null then
    select rol into v_rol from public.perfiles where id = auth.uid();
    if v_rol in ('admin', 'logistica') then return; end if;
  end if;

  insert into public.embudo_eventos (dia, visitante, paso, usuario_id)
  values ((now() at time zone 'America/Asuncion')::date, p_visitante, p_paso, auth.uid())
  on conflict (dia, paso, visitante) do update
    set usuario_id = coalesce(public.embudo_eventos.usuario_id, excluded.usuario_id);
end;
$$;

revoke all on function public.embudo_registrar(text, text) from public;
grant execute on function public.embudo_registrar(text, text) to anon, authenticated;

-- Lectura para el admin: pasos por día + totales del período
create or replace function public.admin_embudo(p_dias int default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dias int := least(greatest(coalesce(p_dias, 7), 1), 366);
  v_hoy date := (now() at time zone 'America/Asuncion')::date;
  v_desde date := v_hoy - (v_dias - 1);
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;

  with dias as (
    select d::date as dia from generate_series(v_desde, v_hoy, interval '1 day') d
  ),
  ev as (
    select dia,
           count(*) filter (where paso = 'visita') visita,
           count(*) filter (where paso = 'ficha') ficha,
           count(*) filter (where paso = 'carrito') carrito,
           count(*) filter (where paso = 'checkout') checkout,
           count(*) filter (where paso = 'formulario') formulario
    from public.embudo_eventos where dia >= v_desde group by dia
  ),
  com as (
    select (c.creado_en at time zone 'America/Asuncion')::date dia,
           count(distinct c.comprador_id) compra,
           count(distinct c.comprador_id) filter (where c.estado_pago = 'aprobado') aprobada
    from public.compras c
    join public.perfiles p on p.id = c.comprador_id and coalesce(p.rol, '') not in ('admin', 'logistica')
    where c.creado_en >= v_desde::timestamp at time zone 'America/Asuncion'
    group by 1
  ),
  -- Personas distintas en todo el período (alguien que vuelve 3 días cuenta 1 vez)
  tot as (
    select
      count(distinct visitante) filter (where paso = 'visita') visita,
      count(distinct visitante) filter (where paso = 'ficha') ficha,
      count(distinct visitante) filter (where paso = 'carrito') carrito,
      count(distinct visitante) filter (where paso = 'checkout') checkout,
      count(distinct visitante) filter (where paso = 'formulario') formulario
    from public.embudo_eventos where dia >= v_desde
  ),
  tcom as (
    select count(distinct c.comprador_id) compra,
           count(distinct c.comprador_id) filter (where c.estado_pago = 'aprobado') aprobada
    from public.compras c
    join public.perfiles p on p.id = c.comprador_id and coalesce(p.rol, '') not in ('admin', 'logistica')
    where c.creado_en >= v_desde::timestamp at time zone 'America/Asuncion'
  )
  select jsonb_build_object(
    'desde', (select min(dia) from public.embudo_eventos),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object(
        'dia', d.dia,
        'visita', coalesce(ev.visita, 0),
        'ficha', coalesce(ev.ficha, 0),
        'carrito', coalesce(ev.carrito, 0),
        'checkout', coalesce(ev.checkout, 0),
        'formulario', coalesce(ev.formulario, 0),
        'compra', coalesce(com.compra, 0),
        'aprobada', coalesce(com.aprobada, 0)
      ) order by d.dia desc)
      from dias d
      left join ev on ev.dia = d.dia
      left join com on com.dia = d.dia
    ), '[]'::jsonb),
    'totales', (
      select jsonb_build_object(
        'visita', tot.visita, 'ficha', tot.ficha, 'carrito', tot.carrito, 'checkout', tot.checkout,
        'formulario', tot.formulario, 'compra', tcom.compra, 'aprobada', tcom.aprobada)
      from tot, tcom
    )
  ) into v_res;

  return v_res;
end;
$$;

revoke execute on function public.admin_embudo(int) from public, anon;
grant execute on function public.admin_embudo(int) to authenticated;
