-- Pasamanos Ads · tanda 5: denuncias, paquetes corporativos, aliados financieros e ingresos
-- Requiere 0063–0066 y 0053 (entidades financieras).

insert into public.ajustes (clave, valor) values
  ('ads_denuncias_pausa', 3),     -- con tantas denuncias distintas pendientes, la campaña se pausa sola para revisar
  ('ads_denuncias_max_dia', 5)    -- denuncias por día desde una misma persona o navegador
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Aliados financieros: solo con autorización vigente y verificada
-- ─────────────────────────────────────────────────────────────
alter table public.ads_anunciantes add column if not exists entidad_financiera_id uuid references public.entidades_financieras (id) on delete set null;
alter table public.ads_anunciantes add column if not exists autorizacion_organismo text not null default '';  -- BCP, INCOOP, Superintendencia de Seguros…
alter table public.ads_anunciantes add column if not exists autorizacion_numero text not null default '';
alter table public.ads_anunciantes add column if not exists autorizacion_vence date;
alter table public.ads_anunciantes add column if not exists autorizacion_verificada boolean not null default false;

alter table public.ads_campanas add column if not exists revision_denuncias boolean not null default false;

-- ¿Este anunciante puede publicar? Los financieros (banco, cooperativa, aseguradora) necesitan autorización verificada y vigente.
create or replace function public.ads_financiero_ok(p_anunciante uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when a.tipo not in ('banco', 'cooperativa', 'aseguradora') then true
    else a.autorizacion_verificada
      and a.autorizacion_numero <> ''
      and (a.autorizacion_vence is null or a.autorizacion_vence >= public.ads_hoy())
      and (a.entidad_financiera_id is null or exists (select 1 from public.entidades_financieras e where e.id = a.entidad_financiera_id and e.estado = 'activa'))
  end
  from public.ads_anunciantes a where a.id = p_anunciante;
$$;
revoke all on function public.ads_financiero_ok(uuid) from public;
grant execute on function public.ads_financiero_ok(uuid) to authenticated;

-- Guardia en la base: enviar una campaña o reanudarla
create or replace function public.ads_guardia_campana()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
begin
  if new.estado is distinct from old.estado then
    -- Enviar (borrador o rechazada → revisión o pago)
    if old.estado in ('borrador', 'rechazada') and new.estado in ('en_revision', 'pendiente_pago') then
      select tipo into v_tipo from public.ads_anunciantes where id = new.anunciante_id;
      if (new.espacio = 'financiero' or v_tipo in ('banco', 'cooperativa', 'aseguradora')) and not coalesce(public.ads_financiero_ok(new.anunciante_id), false) then
        raise exception 'Las campañas financieras necesitan la autorización del ente regulador verificada por Pasamanos. Escribinos para cargarla.';
      end if;
      if new.espacio = 'financiero' and v_tipo not in ('banco', 'cooperativa', 'aseguradora') then
        raise exception 'Este espacio es solo para bancos, cooperativas y aseguradoras autorizados';
      end if;
    end if;
    -- Reanudar
    if old.estado = 'pausada' and new.estado in ('activa', 'programada') and not public.es_admin() then
      if old.revision_denuncias then raise exception 'La campaña está en revisión por denuncias: te avisamos cuando termine'; end if;
      if not coalesce(public.ads_financiero_ok(new.anunciante_id), false) then
        raise exception 'Tu autorización financiera venció: actualizala para reanudar';
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ads_guardia_campana on public.ads_campanas;
create trigger ads_guardia_campana before update of estado on public.ads_campanas
  for each row execute function public.ads_guardia_campana();

-- Admin: carga y verifica la autorización
create or replace function public.ads_autorizar_financiero(p_anunciante uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ent uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if coalesce(p ->> 'entidad_financiera_id', '') ~* '^[0-9a-f-]{36}$' then v_ent := (p ->> 'entidad_financiera_id')::uuid; end if;
  update public.ads_anunciantes set
    entidad_financiera_id = v_ent,
    autorizacion_organismo = public.pe_txt(p, 'organismo', 80),
    autorizacion_numero = public.pe_txt(p, 'numero', 80),
    autorizacion_vence = case when coalesce(p ->> 'vence', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'vence')::date end,
    autorizacion_verificada = coalesce((p ->> 'verificada')::boolean, false),
    actualizado_en = now()
  where id = p_anunciante;
  if not found then raise exception 'Anunciante no encontrado'; end if;
  if coalesce((p ->> 'verificada')::boolean, false) and public.pe_txt(p, 'numero', 80) = '' then
    raise exception 'Cargá el número de autorización antes de verificarla';
  end if;
  perform public.ads_auditar('anunciante', p_anunciante::text, 'autorizacion_financiera', p);
end;
$$;
grant execute on function public.ads_autorizar_financiero(uuid, jsonb) to authenticated;

-- Diario: pausa las campañas de financieros con la autorización vencida
create or replace function public.ads_revisar_financieros()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select c.id, c.numero, a.perfil_id from public.ads_campanas c join public.ads_anunciantes a on a.id = c.anunciante_id
    where c.estado in ('activa', 'programada') and a.tipo in ('banco', 'cooperativa', 'aseguradora') and not public.ads_financiero_ok(a.id)
  loop
    update public.ads_campanas set estado = 'pausada', pausada_en = now(), motivo = 'Autorización financiera vencida o sin verificar', actualizado_en = now()
    where id = r.id;
    perform public.notificar(r.perfil_id, 'Campaña pausada', 'Tu campaña #' || r.numero || ' se pausó porque la autorización financiera venció. Actualizala para reanudar.', '/anunciar/campanas/' || r.id, null, true);
    n := n + 1;
  end loop;
  if n > 0 then perform public.notificar_equipo('Campañas financieras pausadas', n || ' campaña(s) con la autorización vencida.', '/admin/ads/anunciantes', null, true); end if;
  return n;
end;
$$;
revoke execute on function public.ads_revisar_financieros() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('pasamanos-ads-financieros');
exception when others then null;
end $$;
select cron.schedule('pasamanos-ads-financieros', '5 10 * * *', 'select public.ads_revisar_financieros()');

-- ─────────────────────────────────────────────────────────────
-- Denuncias
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_denuncias (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  campana_id uuid not null references public.ads_campanas (id) on delete cascade,
  pieza_id uuid references public.ads_piezas (id) on delete set null,
  motivo text not null check (motivo in ('enganoso', 'ilegal', 'falsificacion', 'financiero', 'ofensivo', 'otro')),
  detalle text not null default '' check (char_length(detalle) <= 500),
  perfil_id uuid references public.perfiles (id) on delete set null,
  visitante text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'descartada', 'aceptada')),
  resolucion text,
  resuelto_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists ads_denuncias_campana_idx on public.ads_denuncias (campana_id, estado);
alter table public.ads_denuncias enable row level security;
drop policy if exists ads_denuncias_admin on public.ads_denuncias;
create policy ads_denuncias_admin on public.ads_denuncias for select using (public.es_admin());
grant select on public.ads_denuncias to authenticated;

-- "Sobre este anuncio": quién lo paga y por qué se muestra (sin datos de nadie)
create or replace function public.ads_info_pieza(p_pieza uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'pieza_id', pz.id, 'campana_id', c.id, 'anunciante', a.nombre, 'tipo', a.tipo,
    'espacio', e.nombre, 'activa', c.estado = 'activa',
    'titulo', coalesce(nullif(pz.titulo, ''), pr.titulo, ''),
    'por_categoria', cardinality(c.seg_categorias) > 0 or c.categoria is not null,
    'por_busqueda', c.espacio = 'busqueda' or cardinality(c.seg_busquedas) > 0,
    'por_departamento', cardinality(c.seg_departamentos) > 0,
    'por_horario', cardinality(c.seg_horas) > 0,
    'autorizado', case when a.tipo in ('banco', 'cooperativa', 'aseguradora')
      then nullif(trim(a.autorizacion_organismo || ' ' || a.autorizacion_numero), '') end)
  from public.ads_piezas pz
  join public.ads_campanas c on c.id = pz.campana_id
  join public.ads_anunciantes a on a.id = c.anunciante_id
  join public.ads_espacios e on e.codigo = c.espacio
  left join public.prendas pr on pr.id = pz.prenda_id
  where pz.id = p_pieza;
$$;
revoke all on function public.ads_info_pieza(uuid) from public;
grant execute on function public.ads_info_pieza(uuid) to anon, authenticated;

create or replace function public.ads_denunciar(p_pieza uuid, p_motivo text, p_detalle text, p_visitante text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  pz public.ads_piezas;
  c public.ads_campanas;
  v_uid uuid := auth.uid();
  v_vis text := case when char_length(coalesce(p_visitante, '')) between 16 and 128 then p_visitante end;
  v_dist int;
begin
  if v_uid is null and v_vis is null then raise exception 'No pudimos registrar la denuncia: recargá la página'; end if;
  if p_motivo not in ('enganoso', 'ilegal', 'falsificacion', 'financiero', 'ofensivo', 'otro') then raise exception 'Elegí un motivo'; end if;
  if p_motivo = 'otro' and char_length(trim(coalesce(p_detalle, ''))) < 5 then raise exception 'Contanos qué pasa con este anuncio'; end if;
  select * into pz from public.ads_piezas where id = p_pieza;
  if not found then raise exception 'Anuncio no encontrado'; end if;
  select * into c from public.ads_campanas where id = pz.campana_id;
  if (select count(*) from public.ads_denuncias d where d.creado_en > now() - interval '1 day'
      and ((v_uid is not null and d.perfil_id = v_uid) or (v_vis is not null and d.visitante = v_vis))) >= public.ads_param('ads_denuncias_max_dia', 5) then
    raise exception 'Ya recibimos varias denuncias tuyas hoy: las estamos revisando';
  end if;
  -- La misma persona no suma dos veces sobre la misma campaña
  if exists (select 1 from public.ads_denuncias d where d.campana_id = c.id and d.estado = 'pendiente'
      and ((v_uid is not null and d.perfil_id = v_uid) or (v_vis is not null and d.visitante = v_vis))) then
    return 'ya_denunciada';
  end if;
  insert into public.ads_denuncias (campana_id, pieza_id, motivo, detalle, perfil_id, visitante)
  values (c.id, pz.id, p_motivo, left(trim(coalesce(p_detalle, '')), 500), v_uid, v_vis);
  perform public.notificar_equipo('Denuncia de un anuncio', 'Campaña #' || c.numero || ': ' || p_motivo || '.', '/admin/ads/denuncias', null, true);

  select count(distinct coalesce(perfil_id::text, visitante)) into v_dist from public.ads_denuncias where campana_id = c.id and estado = 'pendiente';
  if v_dist >= public.ads_param('ads_denuncias_pausa', 3) and c.estado in ('activa', 'programada') then
    update public.ads_campanas set estado = 'pausada', pausada_en = now(), revision_denuncias = true,
      motivo = 'En revisión por denuncias', actualizado_en = now() where id = c.id;
    perform public.notificar(public.ads_perfil_de(c.anunciante_id), 'Campaña en revisión',
      'Pausamos tu campaña #' || c.numero || ' mientras revisamos unas denuncias. Te avisamos apenas terminemos.', '/anunciar/campanas/' || c.id, null, true);
    perform public.ads_auditar('campana', c.id::text, 'pausada_por_denuncias', jsonb_build_object('denuncias', v_dist));
    return 'pausada';
  end if;
  return 'recibida';
end;
$$;
revoke all on function public.ads_denunciar(uuid, text, text, text) from public;
grant execute on function public.ads_denunciar(uuid, text, text, text) to anon, authenticated;

-- Admin resuelve todas las denuncias pendientes de una campaña
create or replace function public.ads_resolver_denuncias(p_campana uuid, p_aceptar boolean, p_nota text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ads_campanas;
  v_estado text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into c from public.ads_campanas where id = p_campana for update;
  if not found then raise exception 'Campaña no encontrada'; end if;
  if p_aceptar and coalesce(trim(p_nota), '') = '' then raise exception 'Escribí el motivo de la suspensión'; end if;

  update public.ads_denuncias set estado = case when p_aceptar then 'aceptada' else 'descartada' end,
    resolucion = nullif(trim(coalesce(p_nota, '')), ''), resuelto_en = now()
  where campana_id = p_campana and estado = 'pendiente';
  update public.ads_campanas set revision_denuncias = false where id = p_campana;

  if p_aceptar then
    if c.estado in ('programada', 'activa', 'pausada') then
      -- Incumplimiento de las condiciones: se suspende sin reembolso
      perform public.ads_suspender(p_campana, trim(p_nota), true);
      v_estado := 'suspendida';
    else
      v_estado := c.estado;
    end if;
  else
    v_estado := c.estado;
    if c.revision_denuncias and c.estado = 'pausada' then
      v_estado := case when now() >= c.fin then 'finalizada' when now() < c.inicio then 'programada' else 'activa' end;
      update public.ads_campanas set estado = v_estado, pausada_en = null, motivo = null,
        finalizada_en = case when v_estado = 'finalizada' then now() else finalizada_en end, actualizado_en = now()
      where id = p_campana;
      perform public.notificar(public.ads_perfil_de(c.anunciante_id), 'Campaña revisada',
        'Revisamos tu campaña #' || c.numero || ' y está todo bien: ya volvió a mostrarse.', '/anunciar/campanas/' || c.id, null, true);
    end if;
  end if;
  perform public.ads_auditar('campana', p_campana::text, case when p_aceptar then 'denuncias_aceptadas' else 'denuncias_descartadas' end,
    jsonb_build_object('nota', p_nota));
  return v_estado;
end;
$$;
grant execute on function public.ads_resolver_denuncias(uuid, boolean, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Paquetes corporativos: catálogo + solicitud que se cierra con el equipo comercial
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ads_paquetes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(trim(nombre)) between 3 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 400),
  incluye text[] not null default '{}',
  dias int not null default 30 check (dias between 1 and 365),
  precio_desde_gs bigint not null default 0 check (precio_desde_gs >= 0),
  para text not null default 'todos' check (para in ('todos', 'externos', 'financieros')),
  activo boolean not null default true,
  orden int not null default 0,
  actualizado_en timestamptz not null default now()
);
insert into public.ads_paquetes (nombre, descripcion, incluye, dias, precio_desde_gs, para, orden)
select * from (values
  ('Lanzamiento de marca', 'Para presentar una marca o colección nueva en todo Pasamanos.',
   array['Banner principal 7 días', 'Productos patrocinados 15 días (hasta 10)', 'Primeros en la búsqueda 15 días'], 15, 900000::bigint, 'todos', 1),
  ('Temporada', 'Presencia sostenida en una categoría durante un mes.',
   array['Banner de una categoría 30 días', 'Productos patrocinados 30 días (hasta 10)', 'Tienda destacada 30 días'], 30, 1500000::bigint, 'todos', 2),
  ('Aliado financiero', 'Bancos, cooperativas y aseguradoras con autorización vigente.',
   array['Espacio de aliado financiero 30 días', 'Banner principal 3 días', 'Informe mensual de resultados'], 30, 1800000::bigint, 'financieros', 3)
) v(nombre, descripcion, incluye, dias, precio, para, orden)
where not exists (select 1 from public.ads_paquetes);

create table if not exists public.ads_paquete_solicitudes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  paquete_id uuid references public.ads_paquetes (id) on delete set null,
  anunciante_id uuid not null references public.ads_anunciantes (id) on delete cascade,
  desde date,
  presupuesto_gs bigint check (presupuesto_gs is null or presupuesto_gs >= 0),
  mensaje text not null default '' check (char_length(mensaje) <= 1000),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_conversacion', 'cerrada', 'descartada')),
  nota_admin text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
alter table public.ads_paquetes enable row level security;
alter table public.ads_paquete_solicitudes enable row level security;
drop policy if exists ads_paquetes_ver on public.ads_paquetes;
create policy ads_paquetes_ver on public.ads_paquetes for select using (activo or public.es_admin());
drop policy if exists ads_solicitudes_ver on public.ads_paquete_solicitudes;
create policy ads_solicitudes_ver on public.ads_paquete_solicitudes for select using (
  public.es_admin() or exists (select 1 from public.ads_anunciantes a where a.id = anunciante_id and a.perfil_id = auth.uid()));
grant select on public.ads_paquetes to anon, authenticated;
grant select on public.ads_paquete_solicitudes to authenticated;

create or replace function public.ads_guardar_paquete(p_id uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := p_id;
  v_incluye text[];
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select coalesce(array_agg(trim(x)) filter (where trim(x) <> ''), '{}') into v_incluye
  from jsonb_array_elements_text(case when jsonb_typeof(p -> 'incluye') = 'array' then p -> 'incluye' else '[]'::jsonb end) x;
  if v_id is null then
    insert into public.ads_paquetes (nombre) values (coalesce(nullif(public.pe_txt(p, 'nombre', 80), ''), 'Paquete')) returning id into v_id;
  end if;
  update public.ads_paquetes set
    nombre = coalesce(nullif(public.pe_txt(p, 'nombre', 80), ''), nombre),
    descripcion = public.pe_txt(p, 'descripcion', 400),
    incluye = v_incluye,
    dias = greatest(1, least(365, coalesce(public.pe_num(p, 'dias'), dias)::int)),
    precio_desde_gs = greatest(0, coalesce(public.pe_num(p, 'precio_desde_gs'), precio_desde_gs)::bigint),
    para = case when p ->> 'para' in ('todos', 'externos', 'financieros') then p ->> 'para' else para end,
    activo = coalesce((p ->> 'activo')::boolean, activo),
    orden = coalesce(public.pe_num(p, 'orden'), orden)::int,
    actualizado_en = now()
  where id = v_id;
  if not found then raise exception 'Paquete no encontrado'; end if;
  perform public.ads_auditar('paquete', v_id::text, 'guardado', p);
  return v_id;
end;
$$;
grant execute on function public.ads_guardar_paquete(uuid, jsonb) to authenticated;

create or replace function public.ads_solicitar_paquete(p_paquete uuid, p_desde date, p_presupuesto bigint, p_mensaje text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.ads_anunciantes;
  k public.ads_paquetes;
  v_num bigint;
begin
  select * into a from public.ads_anunciantes where perfil_id = auth.uid();
  if not found or a.estado <> 'aprobado' then raise exception 'Primero tu cuenta de anunciante tiene que estar aprobada'; end if;
  select * into k from public.ads_paquetes where id = p_paquete and activo;
  if not found then raise exception 'Paquete no disponible'; end if;
  if k.para = 'financieros' and a.tipo not in ('banco', 'cooperativa', 'aseguradora') then raise exception 'Este paquete es para bancos, cooperativas y aseguradoras'; end if;
  if k.para = 'externos' and a.tipo in ('vendedor', 'mayorista') then raise exception 'Este paquete es para marcas y empresas'; end if;
  if p_desde is not null and p_desde < public.ads_hoy() then raise exception 'La fecha ya pasó'; end if;
  if exists (select 1 from public.ads_paquete_solicitudes where anunciante_id = a.id and paquete_id = k.id and estado in ('pendiente', 'en_conversacion')) then
    raise exception 'Ya tenés una solicitud abierta de este paquete: te vamos a contactar';
  end if;
  insert into public.ads_paquete_solicitudes (paquete_id, anunciante_id, desde, presupuesto_gs, mensaje)
  values (k.id, a.id, p_desde, nullif(p_presupuesto, 0), left(trim(coalesce(p_mensaje, '')), 1000))
  returning numero into v_num;
  perform public.notificar_equipo('Solicitud de paquete de publicidad', a.nombre || ' pidió "' || k.nombre || '".', '/admin/ads/paquetes', null, true);
  return v_num;
end;
$$;
grant execute on function public.ads_solicitar_paquete(uuid, date, bigint, text) to authenticated;

create or replace function public.ads_gestionar_solicitud(p_id uuid, p_estado text, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.ads_paquete_solicitudes;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_estado not in ('pendiente', 'en_conversacion', 'cerrada', 'descartada') then raise exception 'Estado no válido'; end if;
  update public.ads_paquete_solicitudes set estado = p_estado, nota_admin = nullif(trim(coalesce(p_nota, '')), ''), actualizado_en = now()
  where id = p_id returning * into s;
  if not found then raise exception 'Solicitud no encontrada'; end if;
  if p_estado in ('en_conversacion', 'cerrada', 'descartada') then
    perform public.notificar(public.ads_perfil_de(s.anunciante_id), 'Tu solicitud de paquete',
      case p_estado when 'en_conversacion' then 'Recibimos tu solicitud y te vamos a contactar para armar la propuesta.'
                    when 'cerrada' then 'Tu paquete quedó acordado: vas a ver las campañas en tu panel.'
                    else 'No pudimos avanzar con tu solicitud' || coalesce(': ' || nullif(trim(p_nota), ''), '.') end,
      '/anunciar', null, true);
  end if;
  perform public.ads_auditar('paquete_solicitud', p_id::text, p_estado, jsonb_build_object('nota', p_nota));
end;
$$;
grant execute on function public.ads_gestionar_solicitud(uuid, text, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Clic: a las fichas se llega con ?ad= para mostrar "Sobre este anuncio" (resto igual a 0066)
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_clic(p_pieza uuid, p_visitante text, p_robot boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pz public.ads_piezas;
  c public.ads_campanas;
  v_perfil uuid;
  v_destino text;
  v_horas int := greatest(public.ads_param('ads_clic_repetido_horas', 24)::int, 0);
  v_max int := greatest(public.ads_param('ads_clics_max_hora', 20)::int, 1);
  v_valido boolean := true;
  v_motivo text := null;
  v_uid uuid := auth.uid();
begin
  select * into pz from public.ads_piezas where id = p_pieza;
  if not found then return jsonb_build_object('destino', null); end if;
  select * into c from public.ads_campanas where id = pz.campana_id;
  select perfil_id into v_perfil from public.ads_anunciantes where id = c.anunciante_id;

  v_destino := case
    when pz.prenda_id is not null then '/prenda/' || pz.prenda_id || '?ad=' || pz.id
    when pz.lote_id is not null then '/mayoristas/lotes/' || pz.lote_id
    when pz.proveedor_id is not null then '/mayoristas/lotes?proveedor=' || pz.proveedor_id
    when pz.vendedor_id is not null then coalesce(nullif(pz.enlace, ''), '/tienda/' || (select slug from public.vendedores where perfil_id = pz.vendedor_id))
    when pz.enlace ~* '^(https://|/)' then pz.enlace
    else '/'
  end;

  if c.estado <> 'activa' or now() < c.inicio or now() >= c.fin then
    return jsonb_build_object('destino', v_destino, 'contado', false);
  end if;
  if p_robot then
    return jsonb_build_object('destino', v_destino, 'contado', false, 'motivo', 'robot');
  end if;

  if p_visitante is null or char_length(p_visitante) not between 16 and 128 then
    v_valido := false; v_motivo := 'sin_identificador';
  elsif v_uid is not null and v_uid = v_perfil then
    v_valido := false; v_motivo := 'propio';
  elsif exists (select 1 from public.ads_actividad x where x.visitante = p_visitante and x.pieza_id = pz.id and x.tipo = 'clic'
      and x.valido and x.creado_en > now() - make_interval(hours => v_horas)) then
    v_valido := false; v_motivo := 'repetido';
  elsif (select count(*) from public.ads_actividad x where x.visitante = p_visitante and x.tipo = 'clic'
      and x.creado_en > now() - interval '1 hour') >= v_max then
    v_valido := false; v_motivo := 'rafaga';
  elsif (select count(*) from public.ads_actividad x where x.pieza_id = pz.id and x.tipo = 'clic'
      and x.creado_en > now() - interval '1 minute') >= 30 then
    v_valido := false; v_motivo := 'pico';
  end if;

  if p_visitante is not null and char_length(p_visitante) between 16 and 128 then
    insert into public.ads_actividad (visitante, pieza_id, tipo, valido) values (p_visitante, pz.id, 'clic', v_valido);
  end if;
  insert into public.ads_metricas_dia (campana_id, pieza_id, dia, clics, clics_invalidos)
  values (c.id, pz.id, public.ads_hoy(), case when v_valido then 1 else 0 end, case when v_valido then 0 else 1 end)
  on conflict (campana_id, pieza_id, dia) do update set
    clics = ads_metricas_dia.clics + excluded.clics,
    clics_invalidos = ads_metricas_dia.clics_invalidos + excluded.clics_invalidos;

  return jsonb_build_object('destino', v_destino, 'contado', true, 'valido', v_valido, 'motivo', v_motivo);
end;
$$;
revoke all on function public.ads_clic(uuid, text, boolean) from public;
grant execute on function public.ads_clic(uuid, text, boolean) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Ingresos y reportes (admin)
-- ─────────────────────────────────────────────────────────────
create or replace function public.ads_reporte_ingresos(p_meses int default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_desde date;
  v_meses jsonb;
  v_esp jsonb;
  v_tipos jsonb;
  v_dias jsonb;
  v_top jsonb;
  v_ini_mes date := date_trunc('month', public.ads_hoy())::date;
  v_fin_mes date := (date_trunc('month', public.ads_hoy()) + interval '1 month - 1 day')::date;
  v_dias_mes int := extract(day from (date_trunc('month', public.ads_hoy()) + interval '1 month - 1 day'))::int;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  v_desde := (date_trunc('month', public.ads_hoy()) - make_interval(months => greatest(1, least(p_meses, 36)) - 1))::date;

  select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'),
      'ingresos_gs', coalesce(i.total, 0), 'pagos', coalesce(i.n, 0),
      'reembolsos_gs', coalesce(r.total, 0), 'neto_gs', coalesce(i.total, 0) - coalesce(r.total, 0)) order by m), '[]'::jsonb)
  into v_meses
  from generate_series(v_desde, date_trunc('month', public.ads_hoy())::date, interval '1 month') m
  left join (select date_trunc('month', acreditado_en at time zone 'America/Asuncion') mes, sum(monto_gs) total, count(*) n
             from public.ads_pagos where estado = 'acreditado' group by 1) i on i.mes = m
  left join (select date_trunc('month', resuelto_en at time zone 'America/Asuncion') mes, sum(monto_gs) total
             from public.ads_reembolsos where estado = 'pagado' group by 1) r on r.mes = m;

  select coalesce(jsonb_agg(jsonb_build_object('espacio', x.espacio, 'nombre', e.nombre, 'ingresos_gs', x.total, 'campanas', x.n) order by x.total desc), '[]'::jsonb)
  into v_esp
  from (select c.espacio, sum(g.monto_gs) total, count(*) n from public.ads_pagos g join public.ads_campanas c on c.id = g.campana_id
        where g.estado = 'acreditado' and (g.acreditado_en at time zone 'America/Asuncion')::date >= v_desde group by c.espacio) x
  join public.ads_espacios e on e.codigo = x.espacio;

  select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'ingresos_gs', x.total, 'anunciantes', x.n) order by x.total desc), '[]'::jsonb)
  into v_tipos
  from (select a.tipo, sum(g.monto_gs) total, count(distinct a.id) n from public.ads_pagos g join public.ads_anunciantes a on a.id = g.anunciante_id
        where g.estado = 'acreditado' and (g.acreditado_en at time zone 'America/Asuncion')::date >= v_desde group by a.tipo) x;

  select coalesce(jsonb_agg(jsonb_build_object('anunciante', x.nombre, 'tipo', x.tipo, 'ingresos_gs', x.total, 'campanas', x.n) order by x.total desc), '[]'::jsonb)
  into v_top
  from (select a.nombre, a.tipo, sum(g.monto_gs) total, count(*) n from public.ads_pagos g join public.ads_anunciantes a on a.id = g.anunciante_id
        where g.estado = 'acreditado' and (g.acreditado_en at time zone 'America/Asuncion')::date >= v_desde group by a.id order by 3 desc limit 10) x;

  -- Ocupación de este mes por espacio: días-anuncio vendidos sobre los disponibles (un exclusivo ocupa todo el cupo)
  select coalesce(jsonb_agg(jsonb_build_object('espacio', e.codigo, 'nombre', e.nombre,
      'dias_vendidos', coalesce(o.dias, 0),
      'dias_disponibles', e.cupo * v_dias_mes * case when e.cupo_por_categoria then greatest(1, (select count(*) from public.categorias)) else 1 end)
      order by e.orden), '[]'::jsonb)
  into v_dias
  from public.ads_espacios e
  left join (
    select c.espacio, sum((least(c.hasta, v_fin_mes) - greatest(c.desde, v_ini_mes) + 1)
                          * case when c.exclusivo then x.cupo else c.items end) dias
    from public.ads_campanas c join public.ads_espacios x on x.codigo = c.espacio
    where c.estado in ('programada', 'activa', 'pausada', 'finalizada') and c.hasta >= v_ini_mes and c.desde <= v_fin_mes
    group by c.espacio) o on o.espacio = e.codigo
  where e.activo;

  return jsonb_build_object('desde', v_desde, 'meses', v_meses, 'espacios', v_esp, 'tipos', v_tipos, 'top', v_top, 'ocupacion', v_dias,
    'denuncias_pendientes', (select count(*) from public.ads_denuncias where estado = 'pendiente'),
    'solicitudes_abiertas', (select count(*) from public.ads_paquete_solicitudes where estado in ('pendiente', 'en_conversacion')));
end;
$$;
revoke all on function public.ads_reporte_ingresos(int) from public;
grant execute on function public.ads_reporte_ingresos(int) to authenticated;
