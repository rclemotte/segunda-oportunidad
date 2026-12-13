-- Foto de perfil y portada de la tienda, que carga el propio vendedor en Panel → Mi tienda online.
-- Las imágenes van al bucket público `prendas`, en la carpeta del vendedor (<user_id>/tienda/...),
-- así que sirven las políticas de Storage de 0003: nada nuevo que habilitar.
-- Requiere 0043 (vista tiendas con Club).

alter table public.vendedores add column if not exists foto_perfil text;
alter table public.vendedores add column if not exists foto_portada text;

-- Solo rutas dentro de la carpeta propia del vendedor
alter table public.vendedores drop constraint if exists vendedores_fotos_tienda_check;
alter table public.vendedores add constraint vendedores_fotos_tienda_check check (
  (foto_perfil is null or foto_perfil like perfil_id::text || '/tienda/%')
  and (foto_portada is null or foto_portada like perfil_id::text || '/tienda/%')
);

-- Tiendas: igual que 0043 + las dos fotos (al final, para no romper la vista)
create or replace view public.tiendas
with (security_invoker = true)
as
select
  v.perfil_id as id,
  v.alias,
  v.ciudad,
  (v.estado_kyc = 'aprobado') as verificada,
  pl.destaca as premium,
  (select count(*) from public.prendas p
    where p.vendedor_id = v.perfil_id and p.estado = 'activa'
      and (not pl.vence_publicacion
           or p.publicada_en > now() - make_interval(days => greatest(pl.dias_publicacion, 1))))::int as prendas_activas,
  v.creado_en,
  v.slug,
  v.descripcion_tienda as descripcion,
  (v.fundadora_desde is not null) as fundadora,
  public.club_tienda_activa(v.perfil_id) as club,
  v.foto_perfil,
  v.foto_portada
from public.vendedores v
join public.planes pl on pl.codigo = public.plan_vigente(v.plan, v.plan_vence_en)
where pl.muestra_tienda
  and not public.vendedor_suspendido(v.perfil_id);

grant select on public.tiendas to anon, authenticated;
