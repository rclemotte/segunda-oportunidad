-- 0109: Perfumes y Relojes como categorías propias (pedido de Riccardo, 2026-12-25)
-- Requiere 0023, 0043 y 0055. Se puede correr más de una vez.
--  * Categorías nuevas `perfumes` y `relojes` (antes eran tipos dentro de Accesorios).
--  * Tipos nuevos: body_splash, set_perfume y smartwatch.
--  * Detalles propios (abierto, falta contenido, sin caja, necesita pila…).
--  * prendas.talle guarda el contenido ("100 ml") o el ancho de la caja ("42 mm").
--  * Lo ya publicado en Accesorios como perfume o reloj pasa a su sección, con los ml o mm y
--    para quién es si el título lo dice.
--  * Los descuentos del Club, las promos bancarias y los anuncios que eran para Accesorios
--    siguen cubriendo perfumes y relojes.

begin;

update public.categorias set orden = orden + 2
where slug in ('deportivo', 'premium', 'ofertas') and not exists (select 1 from public.categorias where slug = 'perfumes');

insert into public.categorias (slug, nombre, orden) values
  ('perfumes', 'Perfumes', 6),
  ('relojes', 'Relojes', 7)
on conflict (slug) do nothing;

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
    'cartera', 'mochila', 'cinturon', 'gorra', 'lentes', 'bijouterie', 'bufanda',
    -- perfumes
    'perfume', 'body_splash', 'set_perfume',
    -- relojes
    'reloj', 'smartwatch',
    'otro'
  )
);

alter table public.prendas drop constraint if exists prendas_detalles_check;
alter table public.prendas add constraint prendas_detalles_check check (
  detalles <@ array[
    'sin_detalles', 'mancha', 'agujero', 'descosido', 'falta_boton', 'cierre_falla',
    'pilling', 'decolorado', 'estirado', 'olor', 'arreglo', 'falta_etiqueta',
    'suela_gastada', 'plantilla_gastada', 'raspones',
    -- perfumes
    'abierto', 'falta_contenido', 'tester', 'sin_tapa',
    -- relojes
    'vidrio_rayado', 'malla_gastada', 'sin_pila', 'no_funciona',
    -- los dos
    'sin_caja'
  ]::text[]
  -- "sin detalles" no se puede combinar con otro detalle
  and not ('sin_detalles' = any(detalles) and cardinality(detalles) > 1)
);

-- Beneficios que eran para Accesorios: antes de mover las prendas, para que no pierdan el descuento.
-- Solo la primera vez (mientras quede algo por mover): si después alguien saca Perfumes de un
-- beneficio, volver a correr esto no se lo agrega.
do $$
begin
  if exists (select 1 from public.prendas where categoria = 'accesorios' and tipo in ('perfume', 'reloj')) then
    update public.club_beneficios set categorias = categorias || array['perfumes', 'relojes']
    where 'accesorios' = any (categorias) and not categorias && array['perfumes', 'relojes'];
    update public.promociones_bancarias set categorias = categorias || array['perfumes', 'relojes']
    where 'accesorios' = any (categorias) and not categorias && array['perfumes', 'relojes'];
    update public.ads_campanas set seg_categorias = seg_categorias || array['perfumes', 'relojes']
    where 'accesorios' = any (seg_categorias) and not seg_categorias && array['perfumes', 'relojes'];
  end if;
end $$;

-- Mueve lo ya publicado
select set_config('app.sistema', 'si', true);

update public.prendas
set categoria = case tipo when 'perfume' then 'perfumes' else 'relojes' end,
    -- "Perfume X 100ml" → "100 ml"; "Reloj 42 mm" → "42 mm". Si no lo dice, queda "Único" (sin medida)
    talle = case
      when tipo = 'perfume' then coalesce(
        nullif(ltrim(substring(lower(titulo) from '\m(\d{1,3})\s*ml\M'), '0'), '') || ' ml',
        nullif(ltrim(substring(lower(descripcion) from '\m(\d{1,3})\s*ml\M'), '0'), '') || ' ml',
        'Único')
      else coalesce(substring(lower(titulo) from '\m([2-5]\d)\s*mm\M') || ' mm', 'Único')
    end,
    genero = case
      when genero <> '' then genero
      when titulo ~* '\munisex\M' then 'unisex'
      when titulo ~* '\m(mujer|dama|damas|femenin[oa]|femme|women|woman|her)\M' then 'mujer'
      when titulo ~* '\m(hombre|caballero|caballeros|masculin[oa]|homme|men|man|him)\M' then 'hombre'
      else ''
    end
where categoria = 'accesorios' and tipo in ('perfume', 'reloj');

commit;
