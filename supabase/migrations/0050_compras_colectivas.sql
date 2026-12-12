-- 0050: Mayoristas · tanda 3 — compras colectivas
-- Varios compradores juntan unidades para llegar al objetivo que fijó el proveedor.
-- 1) Mientras no se llega al objetivo, cada uno se ANOTA sin pagar (sus unidades quedan apartadas).
-- 2) Al llegar al objetivo, todos los anotados tienen 48 horas para pagar (lot_colectiva_pago_horas).
-- 3) Cuando lo pagado llega al objetivo, la compra se CONFIRMA: se avisa al proveedor y recién ahí
--    las unidades se dan por vendidas. Pasamanos no pone capital: nadie compra sin que el resto pague.
-- 4) Si llega la fecha de cierre sin financiarse: si el proveedor acepta ventas parciales se confirma
--    lo pagado; si no, a los que pagaron se les devuelve el dinero (estado a_reintegrar → reintegrado)
--    y las unidades vuelven al lote.
-- Correr DESPUÉS de 0049.

insert into public.ajustes (clave, valor) values
  ('lot_colectiva_pago_horas', 48)
on conflict (clave) do nothing;

alter table public.lotes add column if not exists colectiva_estado text not null default 'abierta';
do $$ begin
  alter table public.lotes add constraint lotes_colectiva_estado_check
    check (colectiva_estado in ('abierta', 'pago', 'confirmada', 'fallida'));
exception when duplicate_object then null;
end $$;
alter table public.lotes add column if not exists colectiva_cerrada_en timestamptz;

alter table public.pedidos_lote drop constraint if exists pedidos_lote_modalidad_check;
alter table public.pedidos_lote add constraint pedidos_lote_modalidad_check
  check (modalidad in ('completo', 'microlote', 'surtido', 'elegir', 'colectiva'));
alter table public.pedidos_lote drop constraint if exists pedidos_lote_estado_check;
alter table public.pedidos_lote add constraint pedidos_lote_estado_check
  check (estado in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado', 'cancelado', 'vencido',
                    'a_reintegrar', 'reintegrado'));
-- false = pagado pero la colectiva todavía no se confirmó (unidades apartadas, no vendidas)
alter table public.pedidos_lote add column if not exists confirmado boolean not null default false;
update public.pedidos_lote set confirmado = true where estado = 'pagado' and not confirmado and modalidad <> 'colectiva';
alter table public.pedidos_lote add column if not exists reintegrado_en timestamptz;
alter table public.pedidos_lote add column if not exists reintegro_nota text;

-- ─────────────────────────────────────────────────────────────
-- Funciones de 0048/0049 que cambian
-- ─────────────────────────────────────────────────────────────

create or replace function public.enviar_lote_revision(p_lote uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.lotes;
  v_items int;
begin
  if not public.lote_editable(p_lote) then raise exception 'Este lote no se puede enviar'; end if;
  select * into v from public.lotes where id = p_lote for update;
  select count(*) into v_items from public.lote_items where lote_id = p_lote;
  if coalesce(array_length(v.fotos, 1), 0) = 0 then raise exception 'Subí al menos una foto representativa'; end if;
  if v.inventario = 'detallado' and v_items = 0 then raise exception 'Cargá el inventario (a mano o con Excel / CSV)'; end if;
  if v.cantidad_total < 1 then raise exception 'El lote no tiene unidades'; end if;
  if v.neto_unidad_gs < 1 and v.neto_completo_gs is null
     and not exists (select 1 from public.lote_items where lote_id = p_lote and neto_unidad_gs > 0) then
    raise exception 'Poné el precio que pedís (por unidad o por el lote completo)';
  end if;
  if v.solo_completo and v.neto_completo_gs is null and v.neto_unidad_gs < 1 then
    raise exception 'Poné el precio por el lote completo';
  end if;
  if v.acepta_colectiva and v.objetivo_unidades is null then raise exception 'Poné el objetivo mínimo de la compra colectiva'; end if;
  if v.acepta_colectiva and v.fecha_limite is null then raise exception 'Poné la fecha de cierre de la compra colectiva (fecha límite)'; end if;
  if v.objetivo_unidades > v.cantidad_total then raise exception 'El objetivo no puede ser mayor que las unidades del lote'; end if;
  if v.compra_minima > v.cantidad_total then raise exception 'La compra mínima no puede ser mayor que las unidades del lote'; end if;
  if coalesce(array_length(v.logistica, 1), 0) = 0 then raise exception 'Elegí al menos una forma de envío'; end if;
  if v.fecha_limite is not null and v.fecha_limite < current_date then raise exception 'La fecha límite ya pasó'; end if;
  update public.lotes set estado = 'en_revision', motivo = null, enviado_en = now(), actualizado_en = now() where id = p_lote;
  perform public.notificar_equipo('Lote para revisar', 'Lote #' || v.numero || ' · ' || v.nombre || ' (' || v.cantidad_total || ' unidades).',
    '/admin/mayoristas/lotes/' || p_lote, null, true);
end;
$$;


-- Compra colectiva: aparece si el proveedor la habilitó con objetivo y fecha de cierre, y no fracasó
create or replace function public.lote_modalidades(p_lote uuid)
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select array_remove(array[
    'completo',
    case when not l.solo_completo and not l.solo_surtidos and (l.acepta_parciales or l.divide_paquetes) then 'microlote' end,
    case when not l.solo_completo and (l.divide_paquetes or l.solo_surtidos)
              and exists (select 1 from public.lote_paquetes p where p.lote_id = l.id) then 'surtido' end,
    case when not l.solo_completo and not l.solo_surtidos and l.compradores_eligen and l.inventario = 'detallado' then 'elegir' end,
    case when not l.solo_completo and l.acepta_colectiva and l.objetivo_unidades is not null and l.fecha_limite is not null
              and l.colectiva_estado in ('abierta', 'pago', 'confirmada') then 'colectiva' end
  ], null)
  from public.lotes l where l.id = p_lote;
$$;

create or replace function public.lote_armar_pedido(p_lote uuid, p_modalidad text, p_datos jsonb, p_comprador uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  v_disp int;
  v_lineas jsonb := '[]';
  v_u int := 0;
  v_neto bigint := 0;
  v_neto_u bigint;
  v_previas int;
  v_n int;
  v_paq public.lote_paquetes;
  v_paq_disp int;
  v_rest int;
  r record;
  v_regla public.lote_reglas;
  v_cant_regla int;
  v_pct numeric;
begin
  select * into l from public.lotes where id = p_lote;
  if not found or l.estado <> 'aprobado' then raise exception 'Este lote no está disponible'; end if;
  if l.fecha_limite is not null and l.fecha_limite < current_date then raise exception 'Este lote ya cerró su fecha límite'; end if;
  if not (p_modalidad = any (public.lote_modalidades(p_lote))) then raise exception 'El proveedor no habilitó esta forma de compra'; end if;
  v_disp := public.lote_disponibles(p_lote);
  if v_disp < 1 then raise exception 'El lote ya no tiene unidades disponibles'; end if;

  if p_modalidad = 'completo' then
    if l.inventario = 'agrupado' then
      v_u := v_disp;
      v_lineas := jsonb_build_array(jsonb_build_object('cantidad', v_u, 'descripcion', 'Lote completo (surtido)', 'neto_unidad', l.neto_unidad_gs));
      v_neto := l.neto_unidad_gs * v_u;
    else
      v_neto_u := public.lote_neto_unidad(p_lote, v_disp);
      for r in select * from public.lote_items where lote_id = p_lote and cantidad - reservada - vendida > 0 order by creado_en loop
        v_n := r.cantidad - r.reservada - r.vendida;
        v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', v_n,
          'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
          'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
        v_u := v_u + v_n;
        v_neto := v_neto + v_n * coalesce(r.neto_unidad_gs, v_neto_u);
      end loop;
    end if;
    -- Precio especial por el lote entero, si nadie compró nada todavía
    if l.neto_completo_gs is not null and v_u = l.cantidad_total then v_neto := l.neto_completo_gs; end if;

  elsif p_modalidad in ('microlote', 'colectiva') then
    v_u := coalesce((p_datos->>'unidades')::int, 0);
    if v_u < 1 then raise exception 'Indicá cuántas unidades querés'; end if;
    if v_u > v_disp then raise exception 'Quedan % unidades disponibles', v_disp; end if;
    -- En la colectiva cada uno paga el precio por volumen del objetivo total, no el de su parte
    v_neto_u := public.lote_neto_unidad(p_lote, case when p_modalidad = 'colectiva' then greatest(v_u, coalesce(l.objetivo_unidades, v_u)) else v_u end);
    if l.inventario = 'agrupado' then
      v_lineas := jsonb_build_array(jsonb_build_object('cantidad', v_u, 'descripcion', 'Unidades surtidas', 'neto_unidad', v_neto_u));
      v_neto := v_neto_u * v_u;
    else
      -- Reparto proporcional a lo disponible (método del resto mayor): nadie se lleva solo lo mejor
      v_rest := v_u;
      for r in
        with d as (
          select i.*, (i.cantidad - i.reservada - i.vendida) as disp from public.lote_items i
          where i.lote_id = p_lote and i.cantidad - i.reservada - i.vendida > 0),
        c as (select d.*, v_u::numeric * disp / v_disp as ideal from d),
        b as (select c.*, floor(ideal)::int as base, ideal - floor(ideal) as frac from c),
        o as (select b.*, row_number() over (order by frac desc, disp desc, creado_en) as orden from b),
        f as (select o.*, base + case when orden <= v_u - (select sum(base) from b) then 1 else 0 end as asignado from o)
        select * from f where asignado > 0 order by creado_en
      loop
        v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', r.asignado,
          'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
          'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
        v_neto := v_neto + r.asignado * coalesce(r.neto_unidad_gs, v_neto_u);
        v_rest := v_rest - r.asignado;
      end loop;
      if v_rest <> 0 then raise exception 'No pudimos repartir las unidades: probá con otra cantidad'; end if;
    end if;

  elsif p_modalidad = 'surtido' then
    select * into v_paq from public.lote_paquetes where id = (p_datos->>'paquete')::uuid and lote_id = p_lote;
    if not found then raise exception 'Elegí un surtido'; end if;
    v_n := coalesce((p_datos->>'paquetes')::int, 0);
    if v_n < 1 then raise exception 'Indicá cuántos paquetes querés'; end if;
    v_paq_disp := public.lote_paquete_disponibles(v_paq.id);
    if v_n > v_paq_disp then raise exception 'Quedan % paquetes de "%"', v_paq_disp, v_paq.nombre; end if;
    v_u := v_n * v_paq.unidades;
    if v_paq.neto_gs is not null then
      v_neto := v_paq.neto_gs * v_n;
    elsif l.inventario = 'agrupado' then
      v_neto := public.lote_neto_unidad(p_lote, v_u) * v_u;
    else
      select coalesce(sum(pi.cantidad * coalesce(i.neto_unidad_gs, public.lote_neto_unidad(p_lote, v_u))), 0) * v_n into v_neto
      from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = v_paq.id;
    end if;
    v_lineas := jsonb_build_array(jsonb_build_object('paquete', v_paq.id, 'cantidad', v_n,
      'descripcion', v_paq.nombre || ' (' || v_paq.unidades || ' prendas c/u)', 'neto_unidad', v_neto / v_n));

  elsif p_modalidad = 'elegir' then
    select coalesce(sum((e->>'cantidad')::int), 0) into v_u from jsonb_array_elements(coalesce(p_datos->'seleccion', '[]')) e
    where coalesce((e->>'cantidad')::int, 0) > 0;
    if v_u < 1 then raise exception 'Elegí al menos una prenda'; end if;
    v_neto_u := public.lote_neto_unidad(p_lote, v_u);
    for r in
      select i.*, s.cant from (
        select (e->>'item')::uuid as item, sum((e->>'cantidad')::int)::int as cant
        from jsonb_array_elements(p_datos->'seleccion') e where coalesce((e->>'cantidad')::int, 0) > 0 group by 1) s
      left join public.lote_items i on i.id = s.item and i.lote_id = p_lote
    loop
      if r.id is null then raise exception 'Una de las prendas elegidas no es de este lote'; end if;
      if r.cant > r.cantidad - r.reservada - r.vendida then
        raise exception 'De % quedan %', concat_ws(' · ', r.marca, r.modelo, r.talle, r.color), r.cantidad - r.reservada - r.vendida;
      end if;
      v_lineas := v_lineas || jsonb_build_object('item', r.id, 'cantidad', r.cant,
        'descripcion', concat_ws(' · ', nullif(r.marca, ''), nullif(r.modelo, ''), nullif(r.talle, ''), nullif(r.color, '')),
        'neto_unidad', coalesce(r.neto_unidad_gs, v_neto_u));
      v_neto := v_neto + r.cant * coalesce(r.neto_unidad_gs, v_neto_u);
    end loop;
    -- Reglas de composición del proveedor
    for v_regla in select * from public.lote_reglas where lote_id = p_lote loop
      select coalesce(sum((x->>'cantidad')::int), 0) into v_cant_regla
      from jsonb_array_elements(v_lineas) x join public.lote_items i on i.id = (x->>'item')::uuid
      where lower(trim(case v_regla.dimension when 'talle' then i.talle when 'marca' then i.marca when 'modelo' then i.modelo
                         when 'tipo' then i.tipo when 'color' then i.color else i.condicion end)) = lower(trim(v_regla.valor));
      v_pct := v_cant_regla * 100.0 / v_u;
      if v_pct < v_regla.min_pct then
        raise exception 'Este lote pide que al menos el % de tu pedido sea % "%": hoy es %, %.',
          rtrim(to_char(v_regla.min_pct, 'FM990.##'), '.') || '%', v_regla.dimension, v_regla.valor, v_cant_regla, round(v_pct) || '%';
      end if;
      if v_pct > v_regla.max_pct then
        raise exception 'Este lote permite como máximo el % de % "%" por pedido: hoy es %, %.',
          rtrim(to_char(v_regla.max_pct, 'FM990.##'), '.') || '%', v_regla.dimension, v_regla.valor, v_cant_regla, round(v_pct) || '%';
      end if;
    end loop;
  else
    raise exception 'Forma de compra no válida';
  end if;

  if p_modalidad <> 'completo' and v_u < l.compra_minima then
    raise exception 'La compra mínima de este lote es de % unidades', l.compra_minima;
  end if;
  if l.maximo_comprador is not null then
    select coalesce(sum(unidades), 0) into v_previas from public.pedidos_lote
    where lote_id = p_lote and comprador_id = p_comprador and estado in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado');
    if v_previas + v_u > l.maximo_comprador then
      raise exception 'Cada comprador puede llevar hasta % unidades de este lote (ya tenés %)', l.maximo_comprador, v_previas;
    end if;
  end if;

  return jsonb_build_object('lineas', v_lineas, 'unidades', v_u, 'neto_gs', v_neto,
    'preparacion_gs', l.costo_preparacion_gs, 'peso_kg', case when l.peso_unidad_kg is null then null else round(l.peso_unidad_kg * v_u, 2) end);
end;
$$;

create or replace function public.lote_cotizar_pedido_interno(p_lote uuid, p_modalidad text, p_datos jsonb, p_envio text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  a jsonb;
  c jsonb;
  v_envio bigint;
  v_cotizar boolean;
  v_peso numeric;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into l from public.lotes where id = p_lote;
  a := public.lote_armar_pedido(p_lote, p_modalidad, p_datos, auth.uid());
  c := public.lote_cotizar((a->>'neto_gs')::bigint, (a->>'unidades')::int,
         case when p_modalidad in ('completo', 'colectiva') then p_modalidad else 'microlote' end, (a->>'preparacion_gs')::bigint);
  if p_envio is null or not (p_envio = any (l.logistica)) then raise exception 'Elegí una forma de envío'; end if;
  v_peso := (a->>'peso_kg')::numeric;
  v_cotizar := p_envio = 'flete' or v_peso is null or v_peso > public.pm_param('log_peso_max_kg', 5);
  if not v_cotizar then
    select precio_gs into v_envio from public.tarifas_envio where codigo = p_envio and activo;
    if v_envio is null then v_cotizar := true; end if;
  end if;
  return jsonb_build_object('armado', a, 'cotizacion', c, 'envio_a_cotizar', v_cotizar,
    'envio_gs', case when v_cotizar then null else v_envio end,
    'total_gs', case when v_cotizar then null else (c->>'total_gs')::bigint + v_envio end,
    'puede_comprar', public.lote_puede_comprar(auth.uid()));
end;
$$;


-- ─────────────────────────────────────────────────────────────
-- Estado de la compra colectiva (lo que ven comprador, proveedor y admin)
-- comprometidas = anotadas + por pagar + pagadas · financiadas = pagadas
-- ─────────────────────────────────────────────────────────────
create or replace function public.lote_colectiva(p_lote uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'objetivo', l.objetivo_unidades,
    'comprometidas', coalesce(sum(p.unidades) filter (where p.estado in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado')), 0),
    'financiadas', coalesce(sum(p.unidades) filter (where p.estado = 'pagado'), 0),
    'restante', greatest(coalesce(l.objetivo_unidades, 0)
      - coalesce(sum(p.unidades) filter (where p.estado in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado')), 0), 0),
    'participantes', count(distinct p.comprador_id) filter (where p.estado in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision', 'pagado')),
    'cierre', l.fecha_limite,
    'estado', l.colectiva_estado,
    'cerrada_en', l.colectiva_cerrada_en,
    'horas_pago', public.pm_param('lot_colectiva_pago_horas', 48))
  from public.lotes l
  left join public.pedidos_lote p on p.lote_id = l.id and p.modalidad = 'colectiva'
  where l.id = p_lote
  group by l.id;
$$;

-- Revisa la colectiva después de cada anotación, pago, cancelación o vencimiento
create or replace function public.lote_colectiva_evaluar(p_lote uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.lotes;
  c jsonb;
  p record;
  v_horas int := public.pm_param('lot_colectiva_pago_horas', 48)::int;
  v_prov uuid;
  v_unidades int;
begin
  select * into l from public.lotes where id = p_lote for update;
  if not found or not l.acepta_colectiva or l.objetivo_unidades is null or l.colectiva_estado not in ('abierta', 'pago') then return; end if;
  c := public.lote_colectiva(p_lote);

  if (c->>'financiadas')::int >= l.objetivo_unidades then
    -- ¡Financiada! Se confirman todas las compras pagadas y se avisa al proveedor
    update public.lotes set colectiva_estado = 'confirmada', colectiva_cerrada_en = now() where id = p_lote;
    v_unidades := 0;
    for p in select * from public.pedidos_lote where lote_id = p_lote and modalidad = 'colectiva' and estado = 'pagado' and not confirmado loop
      perform public.lote_mover_unidades(p.id, 'confirmar');
      v_unidades := v_unidades + p.unidades;
      perform public.notificar(p.comprador_id, '¡Se completó la compra colectiva del lote #' || l.numero || '!',
        'Ya avisamos al proveedor para que prepare tu parte (' || p.unidades || ' unidades).', '/mayoristas/lotes/pedidos', null, true);
    end loop;
    select perfil_id into v_prov from public.proveedores where id = l.proveedor_id;
    perform public.notificar(v_prov, 'Compra colectiva confirmada: lote #' || l.numero,
      v_unidades || ' unidades vendidas a ' || (c->>'participantes') || ' compradores. Prepará y embalá cada pedido por separado.',
      '/proveedor/lotes/' || l.id, null, true);
    perform public.notificar_equipo('Compra colectiva confirmada', 'Lote #' || l.numero || ' · ' || v_unidades || ' unidades pagadas.',
      '/admin/mayoristas/lotes/' || l.id, null, false);

  elsif (c->>'comprometidas')::int >= l.objetivo_unidades then
    -- Se llegó al objetivo: los anotados pasan a pagar
    if l.colectiva_estado = 'abierta' then
      update public.lotes set colectiva_estado = 'pago' where id = p_lote;
    end if;
    for p in select * from public.pedidos_lote where lote_id = p_lote and modalidad = 'colectiva' and estado = 'anotado' for update loop
      if p.envio_a_cotizar and p.envio_gs is null then
        update public.pedidos_lote set estado = 'cotizando_envio', estado_desde = now() where id = p.id;
        perform public.notificar_equipo('Cotizar envío de lote', 'Compra colectiva del lote #' || l.numero || ': hay que cotizar el envío del pedido #' || p.numero,
          '/admin/mayoristas/lotes/pedidos', null, false);
        perform public.notificar(p.comprador_id, '¡La compra colectiva del lote #' || l.numero || ' llegó al objetivo!',
          'Estamos cotizando tu envío. Apenas lo tengamos vas a tener ' || v_horas || ' horas para pagar.', '/mayoristas/lotes/pedidos', null, true);
      else
        update public.pedidos_lote set estado = 'esperando_pago', estado_desde = now(), reservado_hasta = now() + make_interval(hours => v_horas)
        where id = p.id;
        perform public.notificar(p.comprador_id, '¡La compra colectiva del lote #' || l.numero || ' llegó al objetivo!',
          'Tenés ' || v_horas || ' horas para pagar Gs. ' || to_char(coalesce(p.total_gs, p.precio_gs), 'FM999G999G999G999')
          || '. Si no pagás a tiempo, tu lugar se libera.', '/mayoristas/lotes/pedidos', null, true);
      end if;
    end loop;

  elsif l.colectiva_estado = 'pago' then
    -- Alguien no pagó a tiempo o canceló y ya no alcanza: los que faltan se vuelven a anotar sin plazo
    update public.lotes set colectiva_estado = 'abierta' where id = p_lote;
  end if;
end;
$$;

-- Fecha de cierre sin financiarse: parcial (si el proveedor acepta) o se devuelve el dinero
create or replace function public.lote_colectiva_cerrar(p_lote uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.lotes;
  p record;
  v_prov uuid;
  v_unidades int := 0;
begin
  select * into l from public.lotes where id = p_lote for update;
  if not found or l.colectiva_estado not in ('abierta', 'pago') then return; end if;
  perform set_config('app.cierre_colectiva', 'si', true);
  -- Los que no pagaron: se liberan sus unidades
  for p in select id from public.pedidos_lote where lote_id = p_lote and modalidad = 'colectiva'
           and estado in ('anotado', 'cotizando_envio', 'esperando_pago') loop
    perform public.lote_cancelar_interno(p.id, 'cancelado', 'La compra colectiva cerró sin llegar al objetivo: no tenés que pagar nada.');
  end loop;
  if l.acepta_parciales then
    -- El proveedor acepta vender lo que se juntó: se confirma lo pagado (los pagos en revisión se confirman al validarse)
    for p in select * from public.pedidos_lote where lote_id = p_lote and modalidad = 'colectiva' and estado = 'pagado' and not confirmado loop
      perform public.lote_mover_unidades(p.id, 'confirmar');
      v_unidades := v_unidades + p.unidades;
      perform public.notificar(p.comprador_id, 'Compra colectiva del lote #' || l.numero || ': tu parte sigue',
        'No se llegó al objetivo, pero el proveedor acepta vender lo que se juntó. Ya le avisamos para que prepare tu pedido.',
        '/mayoristas/lotes/pedidos', null, true);
    end loop;
    update public.lotes set colectiva_estado = 'confirmada', colectiva_cerrada_en = now() where id = p_lote;
    if v_unidades > 0 then
      select perfil_id into v_prov from public.proveedores where id = l.proveedor_id;
      perform public.notificar(v_prov, 'Compra colectiva cerrada (parcial): lote #' || l.numero,
        v_unidades || ' unidades pagadas. Prepará y embalá cada pedido por separado.', '/proveedor/lotes/' || l.id, null, true);
    end if;
  else
    -- Se devuelve el dinero a los que pagaron (y a los que tienen el pago en revisión, cuando se valide)
    perform set_config('app.sistema', 'si', true);
    for p in select * from public.pedidos_lote where lote_id = p_lote and modalidad = 'colectiva' and estado in ('pagado', 'pago_en_revision') loop
      perform public.lote_mover_unidades(p.id, 'liberar');
      update public.pedidos_lote set estado = 'a_reintegrar', estado_desde = now(),
        motivo = 'La compra colectiva cerró sin llegar al objetivo: te devolvemos lo que pagaste.' where id = p.id;
      v_unidades := v_unidades + 1;  -- cuenta pagos a devolver
      perform public.notificar(p.comprador_id, 'La compra colectiva del lote #' || l.numero || ' no llegó al objetivo',
        'Te devolvemos el dinero a la cuenta desde la que transferiste. Te avisamos cuando esté hecho.', '/mayoristas/lotes/pedidos', null, true);
    end loop;
    update public.lotes set colectiva_estado = 'fallida', colectiva_cerrada_en = now() where id = p_lote;
    if v_unidades > 0 then
      perform public.notificar_equipo('Devolver dinero de compra colectiva', 'Lote #' || l.numero || ': ' || v_unidades
        || ' pagos para devolver.', '/admin/mayoristas/lotes/pedidos?estado=a_reintegrar', null, true);
    end if;
  end if;
  perform set_config('app.cierre_colectiva', '', true);
end;
$$;

-- Admin: ya devolvió el dinero
create or replace function public.marcar_reintegrado(p_pedido uuid, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.pedidos_lote set estado = 'reintegrado', reintegrado_en = now(), estado_desde = now(),
    reintegro_nota = nullif(left(trim(coalesce(p_nota, '')), 300), '')
  where id = p_pedido and estado = 'a_reintegrar' returning * into p;
  if not found then raise exception 'Este pedido no tiene una devolución pendiente'; end if;
  perform public.notificar(p.comprador_id, 'Te devolvimos el dinero del pedido de lote #' || p.numero,
    'Gs. ' || to_char(coalesce(p.total_gs, p.precio_gs), 'FM999G999G999G999') || coalesce('. ' || p.reintegro_nota, '') || '.',
    '/mayoristas/lotes/pedidos', null, true);
end;
$$;

create or replace function public.mis_pedidos_lote()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'lote_id', p.lote_id, 'modalidad', p.modalidad,
      'unidades', p.unidades, 'precio_gs', p.precio_gs, 'envio_modalidad', p.envio_modalidad, 'peso_kg', p.peso_kg,
      'envio_a_cotizar', p.envio_a_cotizar, 'envio_gs', p.envio_gs, 'total_gs', p.total_gs, 'entrega', p.entrega, 'estado', p.estado,
      'reservado_hasta', p.reservado_hasta, 'comprobante_path', p.comprobante_path, 'motivo', p.motivo, 'estado_desde', p.estado_desde,
      'pagado_en', p.pagado_en, 'creado_en', p.creado_en, 'confirmado', p.confirmado,
      'colectiva', case when p.modalidad = 'colectiva' then public.lote_colectiva(p.lote_id) end,
      'lotes', jsonb_build_object('numero', l.numero, 'nombre', l.nombre, 'fotos', to_jsonb(l.fotos), 'garantia', l.garantia),
      'pedido_lote_items', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]')
                            from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p join public.lotes l on l.id = p.lote_id
  where p.comprador_id = auth.uid();
$$;

create or replace function public.lote_mover_unidades(p_pedido uuid, p_accion text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  l public.lotes;
  li record;
  v_sig int;   -- reservadas: +1 reservar, -1 liberar/confirmar
  v_vend int;  -- vendidas: +1 confirmar
begin
  perform set_config('app.sistema', 'si', true);
  select * into p from public.pedidos_lote where id = p_pedido;
  select * into l from public.lotes where id = p.lote_id;
  v_sig := case p_accion when 'reservar' then 1 else -1 end;
  v_vend := case p_accion when 'confirmar' then 1 else 0 end;
  for li in select * from public.pedido_lote_items where pedido_id = p_pedido loop
    if li.paquete_id is not null then
      update public.lote_paquetes set reservados = reservados + v_sig * li.cantidad, vendidos = vendidos + v_vend * li.cantidad
      where id = li.paquete_id;
      if l.inventario = 'agrupado' then
        update public.lotes set reservadas = reservadas + v_sig * li.cantidad * (select unidades from public.lote_paquetes where id = li.paquete_id),
          vendidas = vendidas + v_vend * li.cantidad * (select unidades from public.lote_paquetes where id = li.paquete_id)
        where id = l.id;
      else
        update public.lote_items i set reservada = reservada + v_sig * li.cantidad * pi.cantidad, vendida = vendida + v_vend * li.cantidad * pi.cantidad
        from public.lote_paquete_items pi where pi.paquete_id = li.paquete_id and i.id = pi.item_id;
      end if;
    elsif li.item_id is not null then
      update public.lote_items set reservada = reservada + v_sig * li.cantidad, vendida = vendida + v_vend * li.cantidad where id = li.item_id;
    else
      update public.lotes set reservadas = reservadas + v_sig * li.cantidad, vendidas = vendidas + v_vend * li.cantidad where id = l.id;
    end if;
  end loop;
  if p_accion = 'confirmar' then
    update public.pedidos_lote set confirmado = true where id = p_pedido;
  end if;
  perform set_config('app.sistema', '', true);
end;
$$;

create or replace function public.crear_pedido_lote(p_lote uuid, p_modalidad text, p_datos jsonb, p_envio text, p_entrega jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_motivo text;
  l public.lotes;
  q jsonb;
  a jsonb;
  c jsonb;
  x jsonb;
  v_id uuid;
  v_cotizar boolean;
  v_horas int := public.pm_param('lot_reserva_horas', 24)::int;
  v_estado text;
begin
  v_motivo := public.lote_puede_comprar(v_uid);
  if v_motivo is not null then raise exception '%', v_motivo; end if;
  perform public.vencer_reservas_lotes();
  -- Un pedido a la vez por lote: evita vender dos veces la misma unidad
  select * into l from public.lotes where id = p_lote for update;
  if not found then raise exception 'Lote no encontrado'; end if;
  if coalesce(trim(p_entrega->>'nombre'), '') = '' or coalesce(trim(p_entrega->>'telefono'), '') = ''
     or coalesce(trim(p_entrega->>'ci'), '') = '' or coalesce(trim(p_entrega->>'ciudad'), '') = ''
     or (p_envio <> 'multienvios_sucursal' and coalesce(trim(p_entrega->>'direccion'), '') = '') then
    raise exception 'Completá nombre, cédula, celular, ciudad y dirección de entrega';
  end if;
  q := public.lote_cotizar_pedido_interno(p_lote, p_modalidad, p_datos, p_envio);
  a := q->'armado';
  c := q->'cotizacion';
  v_cotizar := (q->>'envio_a_cotizar')::boolean;
  -- Colectiva todavía sin objetivo: se anota sin pagar (las unidades quedan apartadas hasta el cierre)
  if p_modalidad = 'colectiva' and l.colectiva_estado = 'abierta' then
    v_estado := 'anotado';
  else
    v_estado := case when v_cotizar then 'cotizando_envio' else 'esperando_pago' end;
    if p_modalidad = 'colectiva' then v_horas := public.pm_param('lot_colectiva_pago_horas', 48)::int; end if;
  end if;

  insert into public.pedidos_lote (lote_id, comprador_id, modalidad, unidades, neto_gs, preparacion_gs, cotizacion, precio_gs,
    envio_modalidad, peso_kg, envio_a_cotizar, envio_gs, total_gs, entrega, estado, reservado_hasta, confirmado)
  values (p_lote, v_uid, p_modalidad, (a->>'unidades')::int, (a->>'neto_gs')::bigint, (a->>'preparacion_gs')::bigint, c,
    (c->>'total_gs')::bigint, p_envio, (a->>'peso_kg')::numeric, v_cotizar, (q->>'envio_gs')::bigint, (q->>'total_gs')::bigint,
    jsonb_build_object(
      'nombre', left(trim(p_entrega->>'nombre'), 80), 'ci', left(trim(p_entrega->>'ci'), 20), 'telefono', left(trim(p_entrega->>'telefono'), 30),
      'ciudad', left(trim(p_entrega->>'ciudad'), 60), 'departamento', left(coalesce(p_entrega->>'departamento', ''), 40),
      'direccion', left(coalesce(trim(p_entrega->>'direccion'), ''), 200), 'referencia', left(coalesce(trim(p_entrega->>'referencia'), ''), 200)),
    v_estado,
    case when v_estado = 'esperando_pago' then now() + make_interval(hours => v_horas) end,
    false)
  returning id into v_id;

  for x in select * from jsonb_array_elements(a->'lineas') loop
    insert into public.pedido_lote_items (pedido_id, item_id, paquete_id, cantidad, descripcion, neto_unidad_gs)
    values (v_id, (x->>'item')::uuid, (x->>'paquete')::uuid, (x->>'cantidad')::int, coalesce(x->>'descripcion', ''), coalesce((x->>'neto_unidad')::bigint, 0));
  end loop;
  perform public.lote_mover_unidades(v_id, 'reservar');

  if p_modalidad = 'colectiva' then
    perform public.lote_colectiva_evaluar(p_lote);
    if v_estado = 'anotado' and not v_cotizar then return v_id; end if;
  end if;
  perform public.notificar_equipo(
    case when v_cotizar then 'Cotizar envío de lote' else 'Pedido de lote nuevo' end,
    'Lote #' || l.numero || ' · ' || (a->>'unidades') || ' unidades' || case when v_cotizar then ': hay que cotizar el envío' else ': esperando el pago' end,
    '/admin/mayoristas/lotes/pedidos', null, not v_cotizar);
  return v_id;
end;
$$;

create or replace function public.lote_cancelar_interno(p_pedido uuid, p_estado text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  select * into p from public.pedidos_lote where id = p_pedido for update;
  if p.estado not in ('anotado', 'cotizando_envio', 'esperando_pago', 'pago_en_revision') then raise exception 'Este pedido ya no se puede cancelar'; end if;
  perform public.lote_mover_unidades(p_pedido, 'liberar');
  update public.pedidos_lote set estado = p_estado, motivo = p_motivo, estado_desde = now() where id = p_pedido;
  if p.modalidad = 'colectiva' and coalesce(current_setting('app.cierre_colectiva', true), '') <> 'si' then
    perform public.lote_colectiva_evaluar(p.lote_id);
  end if;
  perform public.notificar(p.comprador_id,
    case p_estado when 'vencido' then 'Venció la reserva de tu pedido de lote' else 'Pedido de lote cancelado' end,
    coalesce(p_motivo, ''), '/mayoristas/lotes/pedidos', null, true);
end;
$$;

create or replace function public.vencer_reservas_lotes()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v uuid;
  n int := 0;
begin
  for v in select id from public.pedidos_lote where estado = 'esperando_pago' and reservado_hasta < now() for update skip locked loop
    perform public.lote_cancelar_interno(v, 'vencido', 'No recibimos el pago dentro del plazo: las unidades volvieron al lote.');
    n := n + 1;
  end loop;
  -- Compras colectivas que llegaron a la fecha de cierre sin financiarse
  for v in select id from public.lotes
           where acepta_colectiva and colectiva_estado in ('abierta', 'pago') and fecha_limite is not null
             and fecha_limite < (now() at time zone 'America/Asuncion')::date
           for update skip locked loop
    perform public.lote_colectiva_cerrar(v);
    n := n + 1;
  end loop;
  return n;
end;
$$;


do $$ begin
  perform cron.unschedule('pasamanos-lotes-reservas');
exception when others then null;
end $$;
select cron.schedule('pasamanos-lotes-reservas', '*/10 * * * *', 'select public.vencer_reservas_lotes()');

create or replace function public.cancelar_pedido_lote(p_pedido uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  select * into p from public.pedidos_lote where id = p_pedido;
  if not found or (p.comprador_id <> auth.uid() and not public.es_admin()) then raise exception 'Pedido no encontrado'; end if;
  if not public.es_admin() and p.estado = 'pago_en_revision' then raise exception 'Ya informaste el pago: escribinos para cancelarlo'; end if;
  perform public.lote_cancelar_interno(p_pedido, 'cancelado',
    coalesce(nullif(trim(p_motivo), ''), case when public.es_admin() then 'Cancelado por Pasamanos' else 'Cancelado por el comprador' end));
end;
$$;

create or replace function public.cotizar_envio_lote(p_pedido uuid, p_envio_gs bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
begin
  if not (public.es_admin() or public.es_logistica()) then raise exception 'Solo Logística o el admin'; end if;
  if coalesce(p_envio_gs, -1) < 0 then raise exception 'Poné el costo del envío'; end if;
  select * into p from public.pedidos_lote where id = p_pedido for update;
  if not found or not (p.estado = 'cotizando_envio' or (p.estado = 'anotado' and p.envio_a_cotizar)) then
    raise exception 'Este pedido no está esperando cotización';
  end if;
  if p.estado = 'anotado' then
    -- Colectiva sin objetivo todavía: queda anotado con el envío ya cotizado
    update public.pedidos_lote set envio_gs = p_envio_gs, total_gs = precio_gs + p_envio_gs where id = p_pedido returning * into p;
    perform public.notificar(p.comprador_id, 'Ya cotizamos el envío de tu compra colectiva',
      'Si se llega al objetivo vas a pagar Gs. ' || to_char(p.total_gs, 'FM999G999G999G999') || ' con envío incluido.',
      '/mayoristas/lotes/pedidos', null, true);
    return;
  end if;
  update public.pedidos_lote set envio_gs = p_envio_gs, total_gs = precio_gs + p_envio_gs, estado = 'esperando_pago', estado_desde = now(),
    reservado_hasta = now() + make_interval(hours => case when p.modalidad = 'colectiva' then public.pm_param('lot_colectiva_pago_horas', 48)
                                                          else public.pm_param('lot_reserva_horas', 24) end::int)
  where id = p_pedido returning * into p;
  perform public.notificar(p.comprador_id, 'Ya cotizamos el envío de tu lote',
    'Total a pagar: Gs. ' || to_char(p.total_gs, 'FM999G999G999G999') || '. Tenés ' || case when p.modalidad = 'colectiva' then public.pm_param('lot_colectiva_pago_horas', 48) else public.pm_param('lot_reserva_horas', 24) end || ' horas para pagar.',
    '/mayoristas/lotes/pedidos', null, true);
end;
$$;

create or replace function public.validar_pago_lote(p_pedido uuid, p_aprobar boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos_lote;
  l public.lotes;
  v_prov uuid;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into p from public.pedidos_lote where id = p_pedido for update;
  if not found or p.estado <> 'pago_en_revision' then raise exception 'Este pago no está en revisión'; end if;
  select * into l from public.lotes where id = p.lote_id;
  if p_aprobar and p.modalidad = 'colectiva' and l.colectiva_estado <> 'confirmada' then
    -- Colectiva todavía sin financiar: el pago queda guardado y las unidades apartadas hasta llegar al objetivo
    update public.pedidos_lote set estado = 'pagado', pagado_en = now(), estado_desde = now() where id = p_pedido;
    perform public.notificar(p.comprador_id, 'Pago confirmado: compra colectiva del lote #' || l.numero,
      'Cuando todos los anotados paguen la parte que falta para el objetivo, avisamos al proveedor. Si no se llega, te devolvemos el dinero.',
      '/mayoristas/lotes/pedidos', null, true);
    perform public.lote_colectiva_evaluar(l.id);
  elsif p_aprobar then
    perform public.lote_mover_unidades(p_pedido, 'confirmar');
    update public.pedidos_lote set estado = 'pagado', pagado_en = now(), estado_desde = now() where id = p_pedido;
    perform public.notificar(p.comprador_id, 'Pago confirmado: pedido de lote #' || p.numero,
      'Ya avisamos al proveedor para que prepare tu pedido.', '/mayoristas/lotes/pedidos', null, true);
    select perfil_id into v_prov from public.proveedores where id = l.proveedor_id;
    perform public.notificar(v_prov, 'Vendiste ' || p.unidades || ' unidades del lote #' || l.numero,
      'Pedido #' || p.numero || ' pagado. Preparalo y embalalo: te avisamos cuándo pasa la transportadora.', '/proveedor/lotes/' || l.id, null, true);
  else
    if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribí qué pasó con el comprobante'; end if;
    update public.pedidos_lote set estado = 'esperando_pago', motivo = trim(p_motivo), estado_desde = now(),
      reservado_hasta = now() + make_interval(hours => case when p.modalidad = 'colectiva' then public.pm_param('lot_colectiva_pago_horas', 48)
                                                            else public.pm_param('lot_reserva_horas', 24) end::int)
    where id = p_pedido;
    perform public.notificar(p.comprador_id, 'Revisá el pago de tu pedido de lote #' || p.numero, trim(p_motivo), '/mayoristas/lotes/pedidos', null, true);
  end if;
end;
$$;

create or replace function public.lotes_disponibles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb := '[]';
  l public.lotes;
  v_disp int;
  v_u int;
  v_c jsonb;
  v_mods text[];
begin
  if auth.uid() is null then return v; end if;
  for l in select * from public.lotes where estado = 'aprobado' and (fecha_limite is null or fecha_limite >= current_date) order by revisado_en desc nulls last loop
    v_disp := public.lote_disponibles(l.id);
    v_mods := public.lote_modalidades(l.id);
    -- Precio de referencia por unidad: la compra mínima en microlote, o el lote completo
    if 'microlote' = any (v_mods) or 'elegir' = any (v_mods) then
      v_u := least(l.compra_minima, greatest(v_disp, 1));
      v_c := public.lote_cotizar(public.lote_neto_unidad(l.id, v_u) * v_u, v_u, 'microlote', l.costo_preparacion_gs);
    else
      v_u := greatest(v_disp, 1);
      v_c := public.lote_cotizar(coalesce(case when v_disp = l.cantidad_total then l.neto_completo_gs end, public.lote_neto_unidad(l.id, v_u) * v_u),
        v_u, 'completo', l.costo_preparacion_gs);
    end if;
    v := v || jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'categoria', l.categoria,
      'estado_mercaderia', l.estado_mercaderia, 'fotos', to_jsonb(l.fotos), 'cantidad_total', l.cantidad_total, 'disponibles', v_disp,
      'marcas', to_jsonb(l.marcas), 'talles', to_jsonb(l.talles), 'colores', to_jsonb(l.colores),
      'compra_minima', l.compra_minima, 'fecha_limite', l.fecha_limite, 'modalidades', to_jsonb(v_mods),
      'desde_por_unidad_gs', (v_c->>'por_unidad_gs')::bigint, 'desde_unidades', v_u,
      'colectiva', case when 'colectiva' = any (v_mods) then public.lote_colectiva(l.id) || jsonb_build_object('por_unidad_gs',
        (public.lote_cotizar(public.lote_neto_unidad(l.id, greatest(l.compra_minima, l.objetivo_unidades)) * l.compra_minima, l.compra_minima,
          'colectiva', l.costo_preparacion_gs)->>'por_unidad_gs')::bigint) end);
  end loop;
  return v;
end;
$$;

create or replace function public.lote_publico(p_lote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  l public.lotes;
  v_items jsonb;
  v_paqs jsonb;
  v_reglas jsonb;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into l from public.lotes where id = p_lote and (estado = 'aprobado' or public.es_admin());
  if not found then raise exception 'Este lote no está disponible'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'marca', marca, 'modelo', modelo, 'tipo', tipo, 'talle', talle, 'color', color,
      'condicion', condicion, 'disponible', cantidad - reservada - vendida) order by marca, modelo, talle, color), '[]')
    into v_items from public.lote_items where lote_id = p_lote and cantidad - reservada - vendida > 0;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'garantizado', p.garantizado, 'unidades', p.unidades,
      'disponibles', public.lote_paquete_disponibles(p.id),
      'precio_gs', (public.lote_cotizar(coalesce(p.neto_gs,
          case when l.inventario = 'agrupado' then public.lote_neto_unidad(l.id, p.unidades) * p.unidades
               else (select coalesce(sum(pi.cantidad * coalesce(i.neto_unidad_gs, public.lote_neto_unidad(l.id, p.unidades))), 0)
                     from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = p.id) end)::bigint,
          p.unidades, 'microlote', l.costo_preparacion_gs)->>'total_gs')::bigint,
      'composicion', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', pi.cantidad,
          'descripcion', concat_ws(' · ', nullif(i.marca, ''), nullif(i.modelo, ''), nullif(i.talle, ''), nullif(i.color, ''))) order by i.marca, i.talle), '[]')
        from public.lote_paquete_items pi join public.lote_items i on i.id = pi.item_id where pi.paquete_id = p.id)) order by p.creado_en), '[]')
    into v_paqs from public.lote_paquetes p where p.lote_id = p_lote;
  select coalesce(jsonb_agg(jsonb_build_object('dimension', dimension, 'valor', valor, 'min_pct', min_pct, 'max_pct', max_pct)), '[]')
    into v_reglas from public.lote_reglas where lote_id = p_lote;
  return jsonb_build_object('id', l.id, 'numero', l.numero, 'nombre', l.nombre, 'categoria', l.categoria, 'estado_mercaderia', l.estado_mercaderia,
    'descripcion', l.descripcion, 'fotos', to_jsonb(l.fotos), 'inventario', l.inventario, 'cantidad_total', l.cantidad_total,
    'disponibles', public.lote_disponibles(l.id), 'marcas', to_jsonb(l.marcas), 'modelos', to_jsonb(l.modelos), 'talles', to_jsonb(l.talles),
    'colores', to_jsonb(l.colores), 'compra_minima', l.compra_minima, 'maximo_comprador', l.maximo_comprador, 'garantia', l.garantia,
    'fecha_limite', l.fecha_limite, 'peso_unidad_kg', l.peso_unidad_kg, 'logistica', to_jsonb(l.logistica),
    'modalidades', to_jsonb(public.lote_modalidades(l.id)), 'items', v_items, 'paquetes', v_paqs, 'reglas', v_reglas,
    'colectiva', case when l.acepta_colectiva then public.lote_colectiva(l.id) end,
    'puede_comprar', public.lote_puede_comprar(auth.uid()));
end;
$$;

create or replace function public.ventas_de_lote(p_lote uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'modalidad', p.modalidad, 'unidades', p.unidades, 'neto_gs', p.neto_gs,
      'preparacion_gs', p.preparacion_gs, 'estado', p.estado, 'creado_en', p.creado_en, 'pagado_en', p.pagado_en, 'confirmado', p.confirmado, 'ciudad', p.entrega->>'ciudad',
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cantidad', i.cantidad, 'descripcion', i.descripcion)), '[]') from public.pedido_lote_items i where i.pedido_id = p.id))
    order by p.creado_en desc), '[]')
  from public.pedidos_lote p
  where p.lote_id = p_lote and p.estado in ('anotado', 'esperando_pago', 'cotizando_envio', 'pago_en_revision', 'pagado', 'a_reintegrar')
    and (public.es_admin() or public.lote_propio(p_lote));
$$;


-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.lote_colectiva(uuid) from public, anon;
revoke execute on function public.lote_colectiva_evaluar(uuid) from public, anon, authenticated;
revoke execute on function public.lote_colectiva_cerrar(uuid) from public, anon, authenticated;
revoke execute on function public.marcar_reintegrado(uuid, text) from public, anon;
grant execute on function public.lote_colectiva(uuid) to authenticated;
grant execute on function public.marcar_reintegrado(uuid, text) to authenticated;

select set_config('app.sistema', '', false);
