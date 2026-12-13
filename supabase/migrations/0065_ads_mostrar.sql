-- Pasamanos Ads · tanda 3: mostrar los anuncios en la app
-- ads_servir(espacio, contexto) elige qué anuncios mostrar en cada lugar, solo de campañas activas y pagadas,
-- con segmentación contextual (categoría, búsqueda, departamento, hora, perfil y canal) y rotación al azar.
-- No guarda nada de quien mira: el tope por persona y día lo lleva una cookie del navegador.
-- La medición (impresiones, clics, antifraude) llega en la tanda 4.
-- También corrige Admin → Ads → Parámetros: guardar fallaba porque el formulario manda ads_cpm_activo / ads_cpc_activo.

insert into public.ajustes (clave, valor) values
  ('ads_mostrar', 1)   -- 0 = interruptor de emergencia: no se muestra ningún anuncio
on conflict (clave) do nothing;

create or replace function public.ads_guardar_parametros(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  k text;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  for k in select jsonb_object_keys(coalesce(p, '{}'::jsonb)) loop
    if k not in ('ads_activo', 'ads_mostrar', 'ads_desc_emprende_pct', 'ads_desc_pro_pct', 'ads_reserva_pago_horas', 'ads_max_dias',
                 'ads_anticipacion_max_dias', 'ads_patrocinados_cada', 'ads_frecuencia_dia', 'ads_aviso_renovar_dias',
                 'ads_rechazo_extiende_horas', 'ads_cpm_activo', 'ads_cpc_activo') then
      raise exception 'Parámetro no válido: %', k;
    end if;
    -- CPM y CPC están preparados pero apagados (el formulario los manda en 0)
    if k in ('ads_cpm_activo', 'ads_cpc_activo') and public.pe_num(p, k) <> 0 then raise exception 'CPM y CPC todavía no están disponibles'; end if;
    if public.pe_num(p, k) is null or public.pe_num(p, k) < 0 then raise exception 'Valor no válido en %', k; end if;
    if k like 'ads_desc_%' and public.pe_num(p, k) > 90 then raise exception 'El descuento no puede pasar de 90%%'; end if;
    if k in ('ads_activo', 'ads_mostrar') and public.pe_num(p, k) not in (0, 1) then raise exception '% es 0 o 1', k; end if;
    if k = 'ads_patrocinados_cada' and public.pe_num(p, k) < 2 then raise exception 'Tiene que haber al menos 2 productos por cada patrocinado'; end if;
    insert into public.ajustes (clave, valor) values (k, public.pe_num(p, k))
    on conflict (clave) do update set valor = excluded.valor;
  end loop;
  perform public.ads_auditar('parametro', 'ads', 'guardado', p);
end;
$$;

grant execute on function public.ads_guardar_parametros(jsonb) to authenticated;

-- Normaliza para comparar búsquedas: minúsculas y sin tildes
create or replace function public.ads_norm(t text)
returns text
language sql
immutable
as $$
  select lower(translate(coalesce(t, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
$$;

/*
  ads_servir(espacio, contexto)
  contexto (todo opcional):
    categoria      slug de la categoría que se está viendo (Explorar, ficha, banner por categoría)
    busqueda       texto buscado
    departamento   del comprador (si no se sabe, no se muestran campañas que eligieron departamentos)
    canal          'minorista' (por defecto) o 'mayorista'
    excluir        ids de prendas que no hay que repetir (la ficha actual, lo que ya está en pantalla)
    excluir_vendedor  vendedor que no hay que mostrar (en la ficha: el mismo vendedor)
    limite         cuántos anuncios (1 a 24)
    vistos         { campana_id: veces } que esta persona ya vio hoy (cookie del navegador), para el tope por día
  Devuelve { cada, items: [...] }; items vacío si el espacio o los anuncios están apagados.
*/
create or replace function public.ads_servir(p_espacio text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.ads_espacios;
  v_cat text := nullif(trim(coalesce(p ->> 'categoria', '')), '');
  v_q text := nullif(trim(public.ads_norm(left(p ->> 'busqueda', 80))), '');
  v_dep text := nullif(trim(public.ads_norm(p ->> 'departamento')), '');
  v_canal text := case when p ->> 'canal' = 'mayorista' then 'mayorista' else 'minorista' end;
  v_lim int := least(greatest(coalesce(public.pe_num(p, 'limite'), 6)::int, 1), 24);
  v_excluir uuid[] := '{}';
  v_excl_vend uuid;
  v_hora int := extract(hour from (now() at time zone 'America/Asuncion'))::int;
  v_uid uuid := auth.uid();
  v_es_vendedor boolean := false;
  v_items jsonb := '[]'::jsonb;
  v_cada int := greatest(public.ads_param('ads_patrocinados_cada', 6)::int, 2);
  v_cap int := public.ads_param('ads_frecuencia_dia', 3)::int;
  v_vistos jsonb := case when jsonb_typeof(p -> 'vistos') = 'object' then p -> 'vistos' else '{}'::jsonb end;
begin
  if public.ads_param('ads_mostrar', 1) = 0 then return jsonb_build_object('cada', v_cada, 'items', v_items); end if;
  select * into e from public.ads_espacios where codigo = p_espacio and activo;
  if not found then return jsonb_build_object('cada', v_cada, 'items', v_items); end if;

  begin
    select coalesce(array_agg(x::uuid), '{}') into v_excluir
    from jsonb_array_elements_text(case when jsonb_typeof(p -> 'excluir') = 'array' then p -> 'excluir' else '[]'::jsonb end) x
    where x ~* '^[0-9a-f-]{36}$';
  exception when others then v_excluir := '{}';
  end;
  if coalesce(p ->> 'excluir_vendedor', '') ~* '^[0-9a-f-]{36}$' then v_excl_vend := (p ->> 'excluir_vendedor')::uuid; end if;
  if v_uid is not null then
    select exists (select 1 from public.vendedores where perfil_id = v_uid) into v_es_vendedor;
  end if;

  -- La búsqueda patrocinada solo sale cuando alguien busca algo
  if e.codigo = 'busqueda' and v_q is null then return jsonb_build_object('cada', v_cada, 'items', v_items); end if;
  -- El banner por categoría solo sale en su categoría
  if e.codigo = 'banner_categoria' and v_cat is null then return jsonb_build_object('cada', v_cada, 'items', v_items); end if;

  with camp as (
    select c.*
    from public.ads_campanas c
    join public.ads_anunciantes a on a.id = c.anunciante_id and a.estado = 'aprobado'
    where c.espacio = e.codigo
      and c.estado = 'activa'
      and c.modalidad = 'duracion'
      and now() >= c.inicio and now() < c.fin
      and exists (select 1 from public.ads_pagos g where g.campana_id = c.id and g.estado = 'acreditado')
      and (e.codigo <> 'banner_categoria' or c.categoria = v_cat)
      -- Categorías: en páginas generales (portada, Explorar sin categoría) salen todas; en una categoría, solo las suyas
      and (cardinality(c.seg_categorias) = 0 or v_cat is null or v_cat = any (c.seg_categorias))
      and (cardinality(c.seg_departamentos) = 0 or (v_dep is not null and exists (
            select 1 from unnest(c.seg_departamentos) d where public.ads_norm(d) = v_dep)))
      and (cardinality(c.seg_horas) = 0 or v_hora = any (c.seg_horas))
      and (c.seg_perfil = 'todos' or (c.seg_perfil = 'vendedores') = v_es_vendedor)
      and (c.seg_canal = 'todos' or c.seg_canal = v_canal)
      -- Tope por persona y día: lo cuenta el navegador de quien mira (cookie), acá no se guarda nada
      and (v_cap <= 0 or case when coalesce(v_vistos ->> c.id::text, '') ~ '^\d{1,6}$' then (v_vistos ->> c.id::text)::int else 0 end < v_cap)
  ),
  piezas as (
    select c.exclusivo, c.seg_busquedas, pz.*
    from camp c join public.ads_piezas pz on pz.campana_id = c.id
  )
  select coalesce(jsonb_agg(x.item order by x.orden), '[]'::jsonb) into v_items
  from (
    -- Productos (portada/Explorar, búsqueda, fichas)
    select jsonb_build_object('campana_id', s.campana_id, 'pieza_id', s.id, 'prenda_id', s.prenda_id) as item, s.azar as orden
    from (
      select distinct on (pz.prenda_id) pz.campana_id, pz.id, pz.prenda_id, random() as azar
      from piezas pz
      join public.prendas pr on pr.id = pz.prenda_id
      where e.objetivo = 'prenda'
        and pr.estado = 'activa' and pr.moderacion = 'ok'
        and pr.id <> all (v_excluir)
        and (v_excl_vend is null or pr.vendedor_id <> v_excl_vend)
        and (v_cat is null or e.codigo = 'busqueda' or pr.categoria = v_cat)
        and (e.codigo <> 'busqueda' or (
              exists (select 1 from unnest(pz.seg_busquedas) b
                      where b <> '' and (v_q like '%' || public.ads_norm(b) || '%' or public.ads_norm(b) like '%' || v_q || '%'))
              or public.ads_norm(pr.titulo || ' ' || coalesce(pr.marca, '') || ' ' || coalesce(pr.tipo, '')) like '%' || v_q || '%'))
      order by pz.prenda_id, random()
    ) s
    union all
    -- Tiendas
    select jsonb_build_object('campana_id', pz.campana_id, 'pieza_id', pz.id, 'vendedor_id', pz.vendedor_id, 'enlace', pz.enlace), random()
    from piezas pz
    where e.objetivo = 'tienda' and pz.vendedor_id is not null and (v_excl_vend is null or pz.vendedor_id <> v_excl_vend)
    union all
    -- Proveedores mayoristas, con sus lotes disponibles
    select jsonb_build_object('campana_id', pz.campana_id, 'pieza_id', pz.id, 'proveedor_id', pv.id,
        'nombre', pv.nombre, 'rubro', pv.rubro, 'ciudad', pv.deposito_ciudad, 'enlace', '/mayoristas/lotes?proveedor=' || pv.id,
        'lotes', coalesce((select jsonb_agg(l.id) from public.lotes l where l.proveedor_id = pv.id and l.estado = 'aprobado'
                  and (l.fecha_limite is null or l.fecha_limite >= current_date)), '[]'::jsonb)), random()
    from piezas pz join public.proveedores pv on pv.id = pz.proveedor_id and pv.estado = 'aprobado'
    where e.objetivo = 'proveedor'
    union all
    -- Lotes y remates
    select jsonb_build_object('campana_id', pz.campana_id, 'pieza_id', pz.id, 'lote_id', pz.lote_id, 'enlace', pz.enlace), random()
    from piezas pz join public.lotes l on l.id = pz.lote_id and l.estado = 'aprobado' and (l.fecha_limite is null or l.fecha_limite >= current_date)
    where e.objetivo = 'lote'
    union all
    -- Banners (con la imagen aprobada); el exclusivo va solo
    select jsonb_build_object('campana_id', pz.campana_id, 'pieza_id', pz.id, 'imagen', pz.imagen_path, 'imagen_movil', pz.imagen_movil_path,
        'titulo', pz.titulo, 'texto', pz.texto, 'enlace', pz.enlace, 'exclusivo', pz.exclusivo),
      case when pz.exclusivo then -1 else random() end
    from piezas pz
    where e.objetivo = 'imagen' and pz.imagen_path is not null
  ) x;

  -- Un exclusivo ocupa todo el espacio ese día
  if e.objetivo = 'imagen' and exists (select 1 from jsonb_array_elements(v_items) i where (i ->> 'exclusivo')::boolean) then
    select coalesce(jsonb_agg(i), '[]'::jsonb) into v_items from jsonb_array_elements(v_items) i where (i ->> 'exclusivo')::boolean;
  end if;
  -- Nunca más que el cupo del espacio ni que lo pedido
  select coalesce(jsonb_agg(i), '[]'::jsonb) into v_items
  from (select i from jsonb_array_elements(v_items) with ordinality t(i, n) order by n limit least(v_lim, e.cupo)) s;

  return jsonb_build_object('cada', v_cada, 'items', v_items);
end;
$$;

revoke all on function public.ads_servir(text, jsonb) from public;
grant execute on function public.ads_servir(text, jsonb) to anon, authenticated;
revoke all on function public.ads_norm(text) from public;
grant execute on function public.ads_norm(text) to anon, authenticated;
