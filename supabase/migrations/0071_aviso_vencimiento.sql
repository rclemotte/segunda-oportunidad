-- ─────────────────────────────────────────────────────────────
-- Pasamanos · aviso al vendedor cuando su publicación está por vencer o venció
-- Hasta ahora el vencimiento se calculaba al leer y nadie le avisaba al vendedor.
-- Una vez por día (9:00 de Paraguay) se le manda, por la campanita y por email:
--   · "por vencer": cuando faltan 2 días o menos (ya puede republicar)
--   · "vencida": el día que vence (dejó de verse en el catálogo)
-- Un solo aviso por vendedor y tipo, con la cantidad de prendas.
-- Cada prenda se avisa una vez por publicación: al republicar, vuelve a avisar.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.avisos_vencimiento (
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  publicada_en timestamptz not null,
  tipo text not null check (tipo in ('por_vencer', 'vencida')),
  creado_en timestamptz not null default now(),
  primary key (prenda_id, publicada_en, tipo)
);
alter table public.avisos_vencimiento enable row level security;
-- Sin políticas: solo la usa la función de abajo

create or replace function public.avisar_vencimientos()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  with candidatas as (
    select p.id, p.publicada_en,
           p.publicada_en + make_interval(days => greatest(coalesce(pl.dias_publicacion, 7), 1)) as vence_en
    from public.prendas p
    cross join lateral (select (public.plan_de(p.vendedor_id)).*) pl
    where p.estado = 'activa'
      and p.moderacion is distinct from 'revisar'
      and coalesce(pl.vence_publicacion, true)
  ),
  con_tipo as (
    select c.*,
           case when now() >= c.vence_en then 'vencida'
                when now() >= c.vence_en - interval '2 days' then 'por_vencer' end as tipo
    from candidatas c
    -- Las que vencieron hace más de 30 días ya no se avisan (primera corrida)
    where c.vence_en > now() - interval '30 days'
  )
  insert into public.avisos_vencimiento (prenda_id, publicada_en, tipo, creado_en)
  select t.id, t.publicada_en, t.tipo, now()
  from con_tipo t
  where t.tipo is not null
  on conflict do nothing;

  -- now() es la hora de esta transacción: agrupa solo lo que se acaba de anotar
  for r in
    select p.vendedor_id, a.tipo, count(*) as cant
    from public.avisos_vencimiento a
    join public.prendas p on p.id = a.prenda_id
    where a.creado_en = now()
    group by p.vendedor_id, a.tipo
  loop
    begin
      if r.tipo = 'por_vencer' then
        perform public.notificar(
          r.vendedor_id,
          case when r.cant = 1 then 'Tu publicación vence pronto' else r.cant || ' publicaciones vencen pronto' end,
          case when r.cant = 1 then 'Faltan 2 días o menos. Republicala con un toque para que siga a la vista de los compradores.'
               else 'Faltan 2 días o menos. Republicalas con un toque para que sigan a la vista de los compradores.' end,
          '/vender/prendas?ver=por-vencer', null, true);
      else
        perform public.notificar(
          r.vendedor_id,
          case when r.cant = 1 then 'Tu publicación venció' else r.cant || ' publicaciones vencieron' end,
          case when r.cant = 1 then 'Ya no aparece en Pasamanos. Republicala para que los compradores la vuelvan a ver.'
               else 'Ya no aparecen en Pasamanos. Republicalas para que los compradores las vuelvan a ver.' end,
          '/vender/prendas?ver=vencidas', null, true);
      end if;
      n := n + 1;
    exception when others then
      raise warning 'avisar_vencimientos %: %', r.vendedor_id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;
revoke all on function public.avisar_vencimientos() from public, anon, authenticated;

-- Todos los días a las 12:00 UTC (9:00 en Paraguay)
select cron.schedule('pasamanos-vencimientos', '0 12 * * *', 'select public.avisar_vencimientos()');
