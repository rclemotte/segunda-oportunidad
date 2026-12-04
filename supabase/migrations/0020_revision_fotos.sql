-- Pasamanos · 0020 · Revisión de fotos (desnudos e imágenes que no son prendas)
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0019 antes.
--
-- La app revisa cada foto en el celular del vendedor antes de subirla:
--   * desnudo o contenido sexual claro → no se sube;
--   * dudosa, o el vendedor confirma una foto que no parece ropa → la publicación queda
--     `moderacion = 'revisar'`: no se ve en el catálogo hasta que el admin la aprueba
--     (Admin → Prendas → "A revisar").

alter table public.prendas
  add column if not exists moderacion text not null default 'ok',
  add column if not exists moderacion_motivo text not null default '';

alter table public.prendas drop constraint if exists prendas_moderacion_check;
alter table public.prendas add constraint prendas_moderacion_check check (moderacion in ('ok', 'revisar'));
alter table public.prendas drop constraint if exists prendas_moderacion_motivo_check;
alter table public.prendas add constraint prendas_moderacion_motivo_check check (char_length(moderacion_motivo) <= 200);

create index if not exists prendas_moderacion_idx on public.prendas (moderacion) where moderacion = 'revisar';

-- El vendedor no puede sacarse la revisión solo: únicamente si cambia las fotos (y la app las vuelve a revisar)
create or replace function public.proteger_moderacion_prenda()
returns trigger
language plpgsql
as $$
begin
  if public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;
  if old.moderacion = 'revisar' and new.moderacion = 'ok' and new.fotos is not distinct from old.fotos then
    new.moderacion := 'revisar';
    new.moderacion_motivo := old.moderacion_motivo;
  end if;
  return new;
end;
$$;

drop trigger if exists prendas_proteger_moderacion on public.prendas;
create trigger prendas_proteger_moderacion
  before update on public.prendas
  for each row execute function public.proteger_moderacion_prenda();

-- Catálogo: igual que 0019; una publicación en revisión sale con estado 'en_revision'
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
  p.origen
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en);

grant select on public.catalogo to anon, authenticated;

-- Una publicación en revisión no se puede comprar
create or replace function public.bloquear_compra_en_revision()
returns trigger
language plpgsql
as $$
begin
  if new.estado = 'reservada' and old.estado = 'activa' and old.moderacion = 'revisar' then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;
  return new;
end;
$$;

drop trigger if exists prendas_bloquear_en_revision on public.prendas;
create trigger prendas_bloquear_en_revision
  before update on public.prendas
  for each row execute function public.bloquear_compra_en_revision();
