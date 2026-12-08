-- 0025: ubicación, talles e intereses en el perfil (pedido de Ángel, 2026-12-07)
-- Se piden al registrarse (departamento y ciudad obligatorios; talles e intereses opcionales)
-- y se editan en Mi cuenta → Mis talles e intereses. Sirven para completar solos el checkout
-- y los datos de vendedor, y para la fila "Para vos" de la portada.

alter table public.perfiles add column if not exists departamento text not null default '';
alter table public.perfiles add column if not exists ciudad text not null default '';
-- Para quién busca: 'mujer', 'hombre', 'ninos'
alter table public.perfiles add column if not exists generos text[] not null default '{}';
-- Talles de ropa ('S', 'M'…) y de calzado con su sistema ('EUR 38', 'US 8'…)
alter table public.perfiles add column if not exists talles_ropa text[] not null default '{}';
alter table public.perfiles add column if not exists talles_calzado text[] not null default '{}';
-- Tipos de prenda que le interesan (mismos valores que prendas.tipo)
alter table public.perfiles add column if not exists intereses text[] not null default '{}';

alter table public.perfiles drop constraint if exists perfiles_preferencias_check;
alter table public.perfiles add constraint perfiles_preferencias_check check (
  char_length(departamento) <= 40
  and char_length(ciudad) <= 60
  and cardinality(generos) <= 3
  and generos <@ array['mujer', 'hombre', 'ninos']::text[]
  and cardinality(talles_ropa) <= 10
  and cardinality(talles_calzado) <= 12
  and cardinality(intereses) <= 40
);

-- Lista de texto desde el JSON de user_metadata (ignora lo que no sea texto)
create or replace function public.lista_texto_json(j jsonb, maximo int)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(x order by o), '{}')
  from (
    select left(trim(e), 20) as x, min(o) as o
    from jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end) with ordinality as t(e, o)
    where trim(e) <> ''
    group by left(trim(e), 20)
    order by min(o)
    limit maximo
  ) s;
$$;

-- El perfil se crea con lo que se eligió en el registro (viaja en user_metadata porque,
-- si hay que confirmar el email, todavía no hay sesión para guardarlo desde la app)
create or replace function public.crear_perfil_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.perfiles (id, nombre, email, departamento, ciudad, generos, talles_ropa, talles_calzado, intereses)
  values (
    new.id,
    coalesce(m ->> 'nombre', ''),
    new.email,
    left(coalesce(m ->> 'departamento', ''), 40),
    left(trim(coalesce(m ->> 'ciudad', '')), 60),
    array(select g from unnest(public.lista_texto_json(m -> 'generos', 3)) g where g in ('mujer', 'hombre', 'ninos')),
    public.lista_texto_json(m -> 'talles_ropa', 10),
    public.lista_texto_json(m -> 'talles_calzado', 12),
    public.lista_texto_json(m -> 'intereses', 40)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Los que ya venden: su ubicación de vendedor pasa al perfil
update public.perfiles p
set departamento = coalesce(v.departamento, ''), ciudad = left(coalesce(v.ciudad, ''), 60)
from public.vendedores v
where v.perfil_id = p.id and p.ciudad = '' and p.departamento = '';
