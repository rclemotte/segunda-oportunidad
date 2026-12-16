-- Fotos de las categorías del inicio elegidas por el admin (Admin → Marketing → Categorías del inicio).
-- Sin fila para una categoría, el inicio sigue mostrando la foto automática (la prenda más nueva o destacada).
-- Las fotos van al bucket público `prendas`, en la carpeta del admin que las sube (<user_id>/portada/...):
-- sirven las políticas de Storage de 0003, nada nuevo que habilitar.

create table if not exists public.categorias_inicio (
  slug text primary key check (slug in ('mujer', 'hombre', 'ninos', 'calzados', 'accesorios')),
  -- Una foto, o dos que se muestran lado a lado
  fotos text[] not null check (cardinality(fotos) between 1 and 2),
  actualizado_por uuid,
  actualizado_en timestamptz not null default now()
);

alter table public.categorias_inicio enable row level security;

-- Las ve cualquiera (es la portada); solo el admin las cambia
drop policy if exists categorias_inicio_ver on public.categorias_inicio;
create policy categorias_inicio_ver on public.categorias_inicio for select using (true);
drop policy if exists categorias_inicio_admin on public.categorias_inicio;
create policy categorias_inicio_admin on public.categorias_inicio for all using (public.es_admin()) with check (public.es_admin());

grant select on public.categorias_inicio to anon, authenticated;
grant insert, update, delete on public.categorias_inicio to authenticated;
