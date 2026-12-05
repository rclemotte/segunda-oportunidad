-- 0023: nuevo tipo de producto "perfume" (en Accesorios).
-- Repite la lista de 0010 y le suma 'perfume'. Se puede correr más de una vez.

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
    'perfume',
    'otro'
  )
);

-- Prendas viejas sin tipo cuyo título dice perfume / colonia / fragancia
update public.prendas
set tipo = 'perfume'
where tipo = ''
  and (titulo ~* '\mperfum' or titulo ~* '\mcolonia\M' or titulo ~* '\mfragancia' or titulo ~* '\meau de (parfum|toilette)\M');
