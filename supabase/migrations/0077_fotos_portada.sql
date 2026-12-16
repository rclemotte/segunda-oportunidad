-- Fotos de los banners propios de la portada (pedido de Ángel: banner púrpura con foto a la derecha).
-- Reusa la tabla de 0076 (categorias_inicio): además de las 5 categorías, guarda la foto de cada banner propio.
-- Se eligen en Admin → Marketing → Categorías del inicio, de las prendas publicadas o subiendo una foto propia.
-- Requiere 0076.

alter table public.categorias_inicio drop constraint if exists categorias_inicio_slug_check;
alter table public.categorias_inicio add constraint categorias_inicio_slug_check check (
  slug in (
    'mujer', 'hombre', 'ninos', 'calzados', 'accesorios',
    'portada-ofertas', 'portada-inicio', 'portada-vender', 'portada-combo', 'portada-club'
  )
);
