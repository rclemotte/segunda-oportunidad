-- Pasamanos · 0018 · Nuevo, outlet, liquidación y segunda mano + talles de calzado EUR/BR/CM
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0016 antes (no depende de 0015 ni de 0017).
--
-- * prendas.origen: de dónde viene el producto. Las prendas ya publicadas quedan como 'segunda_mano'.
--     nuevo · outlet · liquidacion · temporada_pasada · segunda_mano
-- * Estado nuevo "Nuevo sin etiqueta" (además de "Nuevo con etiqueta").
-- * Lo nuevo (nuevo, outlet, liquidación, temporada pasada) solo puede estar "nuevo con/sin etiqueta".
-- * Talles de calzado: se guardan como texto con su numeración ("US 8.5", "EUR 42", "BR 40",
--   "CM 26.5"), así que no hace falta cambiar nada en la base para eso.

-- 1) Origen
alter table public.prendas add column if not exists origen text not null default 'segunda_mano';

alter table public.prendas drop constraint if exists prendas_origen_check;
alter table public.prendas add constraint prendas_origen_check
  check (origen in ('nuevo', 'outlet', 'liquidacion', 'temporada_pasada', 'segunda_mano'));

create index if not exists prendas_origen_idx on public.prendas (origen);

-- 2) Estado: suma "nuevo sin etiqueta"
alter table public.prendas drop constraint if exists prendas_estado_prenda_check;
alter table public.prendas add constraint prendas_estado_prenda_check
  check (estado_prenda in ('nuevo_etiqueta', 'nuevo_sin_etiqueta', 'como_nuevo', 'muy_bueno', 'bueno', 'aceptable'));

-- Lo nuevo no puede estar usado (no se valida en filas viejas: todas son segunda mano)
alter table public.prendas drop constraint if exists prendas_origen_estado_check;
alter table public.prendas add constraint prendas_origen_estado_check
  check (origen = 'segunda_mano' or estado_prenda in ('nuevo_etiqueta', 'nuevo_sin_etiqueta'));

-- 3) Catálogo: igual que 0011, con `origen` al final
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and pl.vence_publicacion and p.publicada_en <= now() - interval '7 days'
       then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when pl.muestra_tienda then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  case when pl.vence_publicacion then p.publicada_en + interval '7 days' end as vence_en,
  pl.muestra_tienda as vendedor_suscripto,
  pl.destaca as vendedor_premium,
  p.detalles,
  p.detalles_nota,
  p.tipo,
  p.stock,
  (p.destacada and pl.max_destacados > 0) as destacada,
  case when pl.muestra_tienda then v.slug end as vendedor_slug,
  p.origen
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

grant select on public.catalogo to anon, authenticated;
