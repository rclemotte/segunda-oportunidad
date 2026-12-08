-- 0027: marcas sin duplicados (pedido de Ángel, 2026-12-08)
-- "PUMA", "puma" y "Puma" eran tres marcas distintas en los filtros. Desde ahora:
--  * al guardar una prenda, si la marca ya existe (sin importar mayúsculas ni espacios),
--    se guarda escrita igual que la forma más usada;
--  * si es nueva y viene toda en MAYÚSCULAS (más de 4 letras) o toda en minúsculas,
--    se guarda con la primera letra de cada palabra en mayúscula ("PUMA" → "Puma");
--    las siglas cortas (DKNY, H&M) quedan como están.
--  * las que ya están cargadas se unifican una vez, abajo.

create index if not exists prendas_marca_lower_idx on public.prendas (lower(btrim(marca)));

-- Escribe una marca nueva de forma prolija
create or replace function public.prolijar_marca(m text)
returns text
language sql
immutable
as $$
  select case
    when x = '' then ''
    when x = lower(x) then initcap(x)
    when x = upper(x) and char_length(regexp_replace(x, '[^[:alpha:]]', '', 'g')) > 4 then initcap(x)
    else x
  end
  from (select regexp_replace(btrim(coalesce(m, '')), '\s+', ' ', 'g') as x) s;
$$;

create or replace function public.unificar_marca()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existente text;
begin
  new.marca := regexp_replace(btrim(coalesce(new.marca, '')), '\s+', ' ', 'g');
  if new.marca = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.marca = old.marca then
    return new;
  end if;
  select p.marca into v_existente
  from public.prendas p
  where lower(btrim(p.marca)) = lower(new.marca) and p.id <> new.id
  group by p.marca
  order by count(*) desc, p.marca
  limit 1;
  new.marca := coalesce(v_existente, public.prolijar_marca(new.marca));
  return new;
end;
$$;

-- Unificar lo ya cargado: cada grupo queda con su forma más usada (prolijada si era toda mayúscula/minúscula)
with formas as (
  select lower(regexp_replace(btrim(marca), '\s+', ' ', 'g')) as clave,
         regexp_replace(btrim(marca), '\s+', ' ', 'g') as forma,
         count(*) as n
  from public.prendas
  where btrim(marca) <> ''
  group by 1, 2
),
elegida as (
  select distinct on (clave) clave, public.prolijar_marca(forma) as marca
  from formas
  order by clave, n desc, (forma <> lower(forma) and forma <> upper(forma)) desc, (forma = lower(forma)) desc, forma
)
update public.prendas p
set marca = e.marca
from elegida e
where lower(regexp_replace(btrim(p.marca), '\s+', ' ', 'g')) = e.clave
  and p.marca is distinct from e.marca;

-- El trigger va después de unificar (si no, volvería a la forma vieja más usada)
drop trigger if exists unificar_marca on public.prendas;
create trigger unificar_marca
  before insert or update of marca on public.prendas
  for each row execute function public.unificar_marca();

