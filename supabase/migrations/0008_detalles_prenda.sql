-- 0008 · Estado de la prenda más completo
--  * Nuevo estado general "Aceptable" (uso visible, pero sirve).
--  * "Detalles a tener en cuenta": el vendedor marca qué detalles tiene la
--    prenda (mancha, agujero, descosido…) o declara que no tiene ninguno.
--  * Nota corta opcional para explicar dónde está el detalle.
-- Se corre a mano en Supabase (SQL Editor) ANTES de mergear el PR.

-- 1) Estado general: agregar 'aceptable'
alter table public.prendas drop constraint if exists prendas_estado_prenda_check;
alter table public.prendas add constraint prendas_estado_prenda_check
  check (estado_prenda in ('nuevo_etiqueta', 'como_nuevo', 'muy_bueno', 'bueno', 'aceptable'));

-- 2) Detalles declarados
alter table public.prendas add column if not exists detalles text[] not null default '{}';
alter table public.prendas add column if not exists detalles_nota text not null default '';

alter table public.prendas drop constraint if exists prendas_detalles_check;
alter table public.prendas add constraint prendas_detalles_check check (
  detalles <@ array[
    'sin_detalles', 'mancha', 'agujero', 'descosido', 'falta_boton', 'cierre_falla',
    'pilling', 'decolorado', 'estirado', 'olor', 'arreglo', 'falta_etiqueta',
    'suela_gastada', 'plantilla_gastada', 'raspones'
  ]::text[]
  -- "sin detalles" no se puede combinar con otro detalle
  and not ('sin_detalles' = any(detalles) and cardinality(detalles) > 1)
);

alter table public.prendas drop constraint if exists prendas_detalles_nota_check;
alter table public.prendas add constraint prendas_detalles_nota_check check (char_length(detalles_nota) <= 200);

-- Para el filtro "Sin detalles" de Explorar
create index if not exists prendas_detalles_idx on public.prendas using gin (detalles);

-- 3) Vista del catálogo: igual que en 0007, con las dos columnas nuevas al final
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
  p.detalles_nota
from public.prendas p
join public.vendedores v on v.perfil_id = p.vendedor_id;

grant select on public.catalogo to anon, authenticated;
