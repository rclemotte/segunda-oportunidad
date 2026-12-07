-- Pasamanos · 0024 · Calzado de mujer, de hombre o unisex
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0020 antes (repite su vista `catalogo` y le suma `genero` al final).
--
-- prendas.genero: 'mujer', 'hombre', 'unisex' o '' (sin dato). La app lo pide al publicar
-- en Calzados, y Explorar → Calzados filtra por Mujer / Hombre (unisex sale en los dos).

alter table public.prendas add column if not exists genero text not null default '';

alter table public.prendas drop constraint if exists prendas_genero_check;
alter table public.prendas add constraint prendas_genero_check check (genero in ('', 'mujer', 'hombre', 'unisex'));

create index if not exists prendas_genero_idx on public.prendas (categoria, genero);

-- Calzados ya publicados: se adivina por el tipo y el título. Los que no se puedan quedan sin dato
-- (se ven en "Todo" y el vendedor lo completa al editar).
update public.prendas
set genero = case
  when tipo = 'tacos' then 'mujer'
  when titulo ~* '\munisex\M' then 'unisex'
  when titulo ~* '\m(mujer|mujeres|dama|damas|femenin[oa]s?|nena|chica)\M' then 'mujer'
  when titulo ~* '\m(hombre|hombres|caballero|caballeros|masculin[oa]s?|var[oó]n)\M' then 'hombre'
  else ''
end
where categoria = 'calzados' and genero = '';

-- Catálogo: igual que 0020 + genero
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and p.moderacion = 'revisar' then 'en_revision'
       when p.estado = 'activa' and pl.vence_publicacion
            and p.publicada_en <= now() - make_interval(days => greatest(pl.dias_publicacion, 1))
       then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when pl.muestra_tienda then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  case when pl.vence_publicacion then p.publicada_en + make_interval(days => greatest(pl.dias_publicacion, 1)) end as vence_en,
  pl.muestra_tienda as vendedor_suscripto,
  pl.destaca as vendedor_premium,
  p.detalles,
  p.detalles_nota,
  p.tipo,
  p.stock,
  (p.destacada and pl.max_destacados > 0) as destacada,
  case when pl.muestra_tienda then v.slug end as vendedor_slug,
  p.origen,
  p.genero
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

grant select on public.catalogo to anon, authenticated;
