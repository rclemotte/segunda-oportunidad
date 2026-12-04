-- 0010 · Tipo de prenda y filtros de Explorar
--  * Nueva columna prendas.tipo (remera, pantalón, championes, cartera…) que el
--    vendedor elige al publicar. Las prendas viejas se completan adivinando
--    por el título; las que no se reconocen quedan en '' (sin tipo).
--  * La vista `catalogo` suma la columna `tipo` al final.
--  * Vista `marcas_catalogo`: marcas que hoy tienen prendas activas, con
--    cuántas hay de cada una, para armar el filtro de marca.
-- Se corre a mano en Supabase (SQL Editor) ANTES de mergear el PR.

-- 1) Columna nueva
alter table public.prendas add column if not exists tipo text not null default '';

alter table public.prendas drop constraint if exists prendas_tipo_check;
alter table public.prendas add constraint prendas_tipo_check check (
  tipo in (
    '',
    -- ropa
    'remera', 'camisa', 'blusa', 'top', 'buzo', 'sweater', 'campera', 'saco',
    'pantalon', 'jean', 'short', 'pollera', 'vestido', 'enterito', 'calza',
    'conjunto', 'pijama', 'ropa_interior', 'malla',
    -- calzado
    'championes', 'zapatos', 'sandalias', 'botas', 'ojotas', 'tacos',
    -- accesorios
    'cartera', 'mochila', 'cinturon', 'gorra', 'lentes', 'bijouterie', 'reloj', 'bufanda',
    'otro'
  )
);

create index if not exists prendas_tipo_idx on public.prendas (tipo, estado);
create index if not exists prendas_marca_idx on public.prendas (lower(btrim(marca)));

-- 2) Completar las prendas ya publicadas mirando el título: gana la palabra que
--    aparece primero ("Campera de jean" es campera), y si empatan, el orden de la lista.
--    Modo sistema: si no, el trigger de prendas rechaza tocar las reservadas o vendidas.
select set_config('app.sistema', 'si', false);

update public.prendas p set tipo = t.tipo
from (
  select p2.id, (
    select r.tipo from (values
      (1, 'jean', '\m(jean|jeans|vaquero)'),
      (2, 'championes', '\m(champion|championes|zapatilla|zapatillas|tenis|sneaker)'),
      (3, 'sandalias', '\m(sandalia|sandalias)'),
      (4, 'botas', '\m(bota|botas|botineta|botinetas|borcego|borcegos)'),
      (5, 'ojotas', '\m(ojota|ojotas|chinela|chinelas)'),
      (6, 'tacos', '\m(taco|tacos|stiletto)'),
      (7, 'zapatos', '\m(zapato|zapatos|mocasin|mocasines|chata|chatas)'),
      (8, 'remera', '\m(remera|remeras|camiseta|musculosa|polo|chomba)'),
      (9, 'camisa', '\m(camisa|camisas)'),
      (10, 'blusa', '\m(blusa|blusas)'),
      (11, 'top', '\m(top|crop|body)\M'),
      (12, 'buzo', '\m(buzo|buzos|hoodie|canguro)'),
      (13, 'sweater', '\m(sweater|sueter|suéter|pulover|pulóver|cardigan|cárdigan|tejido)'),
      (14, 'campera', '\m(campera|camperas|chaqueta|parka|rompevientos|abrigo|tapado)'),
      (15, 'saco', '\m(saco|sacos|blazer)'),
      (16, 'short', '\m(short|shorts|bermuda|bermudas)'),
      (17, 'pollera', '\m(pollera|polleras|falda|minifalda)'),
      (18, 'vestido', '\m(vestido|vestidos)'),
      (19, 'enterito', '\m(enterito|mono|jumpsuit|jardinero)\M'),
      (20, 'calza', '\m(calza|calzas|legging|leggings)'),
      (21, 'pantalon', '\m(pantalon|pantalón|pantalones|jogger|joggers|cargo)'),
      (22, 'conjunto', '\m(conjunto|conjuntos)'),
      (23, 'pijama', '\m(pijama|pijamas)'),
      (24, 'malla', '\m(malla|bikini|traje de baño)'),
      (25, 'ropa_interior', '\m(corpiño|bombacha|boxer|lenceria|lencería)'),
      (26, 'cartera', '\m(cartera|bolso|bolsa|billetera|clutch)'),
      (27, 'mochila', '\m(mochila|mochilas)'),
      (28, 'cinturon', '\m(cinto|cinturon|cinturón)'),
      (29, 'gorra', '\m(gorra|gorro|sombrero|cap)\M'),
      (30, 'lentes', '\m(lentes|anteojos|gafas)'),
      (31, 'bijouterie', '\m(collar|aros|pulsera|anillo|bijou|bijouterie)'),
      (32, 'reloj', '\m(reloj|relojes)'),
      (33, 'bufanda', '\m(bufanda|pañuelo|chal)')
    ) as r(orden, tipo, patron)
    where lower(p2.titulo) ~ r.patron
    order by regexp_instr(lower(p2.titulo), r.patron), r.orden
    limit 1
  ) as tipo
  from public.prendas p2
  where p2.tipo = ''
) t
where p.id = t.id and t.tipo is not null;

select set_config('app.sistema', '', false);

-- 3) Vista del catálogo: igual que en 0008, con `tipo` al final
create or replace view public.catalogo
with (security_invoker = true)
as
select
  p.id, p.vendedor_id, p.titulo, p.descripcion, p.categoria, p.talle, p.marca, p.color,
  p.estado_prenda, p.precio_gs, p.precio_original_gs, p.fotos,
  case when p.estado = 'activa' and p.publicada_en <= now() - interval '7 days' then 'vencida' else p.estado end as estado,
  p.creado_en,
  case when public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno' then v.alias end as vendedor_alias,
  v.ciudad as vendedor_ciudad,
  (v.estado_kyc = 'aprobado') as vendedor_verificado,
  p.publicada_en,
  (p.publicada_en + interval '7 days') as vence_en,
  (public.plan_vigente(v.plan, v.plan_vence_en) <> 'ninguno') as vendedor_suscripto,
  (public.plan_vigente(v.plan, v.plan_vence_en) = 'premium') as vendedor_premium,
  p.detalles,
  p.detalles_nota,
  p.tipo
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id;

grant select on public.catalogo to anon, authenticated;

-- 4) Marcas disponibles hoy por categoría (solo prendas activas y no vencidas).
--    Se agrupan sin mayúsculas ni espacios de más; se muestra la forma más usada.
create or replace view public.marcas_catalogo
with (security_invoker = true)
as
select
  c.categoria,
  mode() within group (order by btrim(c.marca)) as marca,
  count(*)::int as cantidad
from public.catalogo c
where c.estado = 'activa' and btrim(c.marca) <> ''
group by c.categoria, lower(btrim(c.marca));

grant select on public.marcas_catalogo to anon, authenticated;
