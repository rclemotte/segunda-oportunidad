-- Foto de perfil y portada de la tienda, que carga el propio vendedor en Panel → Mi tienda online.
-- Las imágenes van al bucket público `prendas`, en la carpeta del vendedor (<user_id>/tienda/...),
-- así que sirven las políticas de Storage de 0003: nada nuevo que habilitar.
-- Además: la solicitud de Pasamanos Club acepta RUC (1234567-8) o cédula sola (1234567).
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

-- ── Pasamanos Club: RUC o cédula ─────────────────────────────
-- Igual que en 0043, salvo que acepta la cédula sin guion e ignora puntos.
create or replace function public.club_solicitar(p_ruc text, p_razon_social text, p_mensaje text, p_acepta boolean, p_version text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.vendedores;
  r jsonb;
  v_id uuid;
begin
  select * into v from public.vendedores where perfil_id = auth.uid() for update;
  if v.perfil_id is null then raise exception 'Primero registrate como vendedor'; end if;
  if v.club_estado = 'pendiente' then raise exception 'Ya tenés una solicitud en revisión'; end if;
  if v.club_estado = 'aprobada' then raise exception 'Tu tienda ya es Tienda Club'; end if;
  if v.club_estado = 'suspendida' then raise exception 'Tu tienda está suspendida del Club. Escribinos para revisarlo.'; end if;
  r := public.club_requisitos(v.perfil_id);
  if not (r ->> 'plan_profesional')::boolean then raise exception 'Pasamanos Club es para tiendas con Plan Profesional'; end if;
  if not (r ->> 'identidad')::boolean then raise exception 'Primero tienen que estar aprobados tus datos (cédula y cuenta)'; end if;
  if (r ->> 'suspendida')::boolean then raise exception 'Tu tienda está suspendida'; end if;
  if (r ->> 'prendas_activas')::int < 1 then raise exception 'Publicá al menos un producto antes de pedir la entrada'; end if;
  p_ruc := regexp_replace(coalesce(p_ruc, ''), '[\s.]', '', 'g');
  -- RUC con dígito verificador (el control del dígito lo hace la app) o cédula sola
  if p_ruc !~ '^[0-9]{5,9}(-[0-9])?$' then raise exception 'Revisá el RUC o la cédula (ejemplo: 1234567-8 o 1234567)'; end if;
  if char_length(trim(coalesce(p_razon_social, ''))) < 3 then raise exception 'Escribí la razón social o el nombre comercial'; end if;
  if not coalesce(p_acepta, false) then raise exception 'Para pedir la entrada tenés que aceptar las condiciones del Club'; end if;

  insert into public.club_solicitudes (vendedor_id, ruc, razon_social, mensaje, acepta_condiciones, condiciones_version, requisitos)
  values (v.perfil_id, p_ruc, trim(p_razon_social), left(trim(coalesce(p_mensaje, '')), 600), true, coalesce(p_version, ''), r)
  returning id into v_id;

  perform set_config('app.sistema', 'si', true);
  update public.vendedores set club_estado = 'pendiente', club_estado_en = now(), club_motivo = '' where perfil_id = v.perfil_id;
  perform set_config('app.sistema', '', true);

  perform public.notificar_equipo('Pasamanos Club: nueva solicitud', v.alias || ' pidió entrar al Club', '/admin/club', null, true);
  return v_id;
end;
$$;
grant execute on function public.club_solicitar(text, text, text, boolean, text) to authenticated;
