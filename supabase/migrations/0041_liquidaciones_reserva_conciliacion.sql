-- 0041 · Logística tanda 3: estados de liquidación, reserva de contingencias,
-- conciliación con la transportadora y reportes de logística.
-- Va después de la 0040. Se puede correr más de una vez.

-- ─────────────────────────────────────────────────────────────
-- 1. Estados de liquidación por venta
--    Retenida → En revisión → (Suspendida / En reclamo) → Autorizada (automático) → Acreditada (botón del admin)
-- ─────────────────────────────────────────────────────────────
create or replace function public.liq_estado(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  m record;
  p record;
  en record;
  v_inc record;
begin
  select * into p from public.pedidos where id = p_pedido;
  if p.id is null then return null; end if;
  select coalesce(sum(monto_gs) filter (where estado <> 'anulado'), 0) as monto,
         bool_or(estado = 'pagado') as pagado, bool_or(estado = 'disponible') as disponible,
         bool_or(estado = 'retenido') as retenido, bool_and(estado = 'anulado') as anulado,
         max(liquidacion_id::text) as liq
    into m from public.movimientos where pedido_id = p_pedido and tipo = 'venta';
  select * into en from public.entregas where pedido_id = p_pedido;
  select numero, tipo into v_inc from public.incidencias
   where pedido_id = p_pedido and suspende_liquidacion and estado in ('abierta', 'en_gestion') order by creado_en limit 1;

  if p.estado = 'cancelado' or coalesce(m.anulado, false) then
    return jsonb_build_object('estado', 'anulada', 'monto', 0, 'detalle', 'Venta cancelada o devuelta');
  elsif m.pagado then
    return jsonb_build_object('estado', 'acreditada', 'monto', m.monto, 'detalle', 'Transferida a tu cuenta', 'liquidacion_id', m.liq);
  elsif m.disponible then
    return jsonb_build_object('estado', 'autorizada', 'monto', m.monto, 'detalle', 'Lista para transferir en la próxima liquidación');
  elsif v_inc.numero is not null then
    return jsonb_build_object('estado', 'suspendida', 'monto', m.monto, 'detalle', format('Incidencia #%s abierta', v_inc.numero));
  elsif en.estado in ('reclamo', 'escalada') then
    return jsonb_build_object('estado', 'reclamo', 'monto', m.monto, 'detalle', 'Pasamanos está revisando la entrega');
  elsif en.estado in ('informada', 'pendiente', 'revision') then
    return jsonb_build_object('estado', 'en_revision', 'monto', m.monto,
      'detalle', case when en.revision_hasta is not null then 'El comprador tiene tiempo para revisar hasta ' || to_char(en.revision_hasta at time zone 'America/Asuncion', 'DD/MM HH24:MI')
                      else 'Esperando que el comprador confirme' end);
  else
    return jsonb_build_object('estado', 'retenida', 'monto', m.monto, 'detalle', 'Se libera cuando se confirme la entrega');
  end if;
end;
$$;

-- Ventas con su estado de liquidación: el vendedor ve las suyas, el admin las de cualquiera (o todas)
create or replace function public.liq_ventas(p_vendedor uuid default null, p_dias int default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_vend uuid := p_vendedor;
begin
  if not public.es_admin() then v_vend := auth.uid(); end if;
  if v_vend is null and not public.es_admin() then raise exception 'Sin sesión'; end if;
  return (
    select coalesce(jsonb_agg(x order by x->>'creado_en' desc), '[]'::jsonb) from (
      select jsonb_build_object('pedido_id', p.id, 'compra_numero', c.numero, 'creado_en', p.creado_en, 'entregado_en', p.entregado_en,
               'vendedor_id', p.vendedor_id, 'vendedor', v.alias, 'subtotal_gs', p.subtotal_gs, 'comision_gs', p.comision_gs,
               'prendas', (select string_agg(i.titulo, ', ') from public.pedido_items i where i.pedido_id = p.id)) || public.liq_estado(p.id) as x
      from public.pedidos p
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      where (v_vend is null or p.vendedor_id = v_vend)
        and c.estado_pago = 'aprobado'
        and exists (select 1 from public.movimientos mm where mm.pedido_id = p.id and mm.tipo = 'venta')
        and (p.creado_en > now() - make_interval(days => p_dias)
             or exists (select 1 from public.movimientos mm where mm.pedido_id = p.id and mm.estado in ('retenido', 'disponible')))
    ) s
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Reserva de contingencias (solo registro: la plata no se mueve sola)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.reserva_movimientos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default (now() at time zone 'America/Asuncion')::date,
  tipo text not null check (tipo in ('aporte', 'uso', 'ajuste')),
  monto_gs bigint not null check (monto_gs <> 0),
  concepto text not null check (char_length(trim(concepto)) between 2 and 140),
  periodo text,                                    -- 'YYYY-MM' para el aporte mensual sugerido
  incidencia_id uuid references public.incidencias (id) on delete set null,
  nota text not null default '' check (char_length(nota) <= 300),
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);
create index if not exists reserva_movimientos_fecha_idx on public.reserva_movimientos (fecha desc, creado_en desc);
alter table public.reserva_movimientos enable row level security;
drop policy if exists reserva_ver on public.reserva_movimientos;
create policy reserva_ver on public.reserva_movimientos for select using (public.es_socio() or public.es_admin());
grant select on public.reserva_movimientos to authenticated;

insert into public.ajustes (clave, valor) values
  ('reserva_inicial_gs', 500000),
  ('reserva_meta_pct', 1)
on conflict (clave) do nothing;

create or replace function public.reserva_registrar(p_tipo text, p_monto bigint, p_concepto text, p_incidencia uuid default null,
                                                    p_periodo text default null, p_nota text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_monto bigint := abs(coalesce(p_monto, 0));
begin
  if not (public.es_socio() or public.es_admin()) then raise exception 'Solo socios o administradores'; end if;
  if p_tipo not in ('aporte', 'uso', 'ajuste') then raise exception 'Tipo inválido'; end if;
  if v_monto = 0 then raise exception 'Poné un monto'; end if;
  if p_tipo = 'uso' then v_monto := -v_monto; end if;
  if p_tipo = 'ajuste' then v_monto := p_monto; end if;
  insert into public.reserva_movimientos (tipo, monto_gs, concepto, incidencia_id, periodo, nota, creado_por)
  values (p_tipo, v_monto, trim(p_concepto), p_incidencia, nullif(p_periodo, ''), coalesce(p_nota, ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.reserva_borrar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.es_socio() or public.es_admin()) then raise exception 'Solo socios o administradores'; end if;
  delete from public.reserva_movimientos where id = p_id;
end;
$$;

-- Resumen: saldo, meta, aporte sugerido del mes (1% de las ventas entregadas) y compensaciones sin registrar
create or replace function public.reserva_resumen()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ini bigint := coalesce((select valor::bigint from public.ajustes where clave = 'reserva_inicial_gs'), 500000);
  v_pct numeric := coalesce((select valor from public.ajustes where clave = 'reserva_meta_pct'), 1);
  v_mes text := to_char(now() at time zone 'America/Asuncion', 'YYYY-MM');
  v_desde timestamptz := date_trunc('month', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion';
  v_ventas_mes bigint;
  v_ventas_total bigint;
begin
  if not (public.es_socio() or public.es_admin()) then raise exception 'Solo socios o administradores'; end if;
  select coalesce(sum(subtotal_gs), 0) into v_ventas_mes from public.pedidos where estado = 'entregado' and entregado_en >= v_desde;
  select coalesce(sum(subtotal_gs), 0) into v_ventas_total from public.pedidos where estado = 'entregado';
  return jsonb_build_object(
    'saldo', (select coalesce(sum(monto_gs), 0) from public.reserva_movimientos),
    'aportado', (select coalesce(sum(monto_gs), 0) from public.reserva_movimientos where tipo = 'aporte'),
    'usado', (select coalesce(-sum(monto_gs), 0) from public.reserva_movimientos where tipo = 'uso'),
    'inicial', v_ini,
    'pct', v_pct,
    'inicial_registrado', exists (select 1 from public.reserva_movimientos where tipo = 'aporte' and periodo = 'inicial'),
    'meta', greatest(v_ini, round(v_ventas_total * v_pct / 100)),
    'mes', v_mes,
    'ventas_mes', v_ventas_mes,
    'sugerido_mes', round(v_ventas_mes * v_pct / 100),
    'aportado_mes', (select coalesce(sum(monto_gs), 0) from public.reserva_movimientos where tipo = 'aporte' and periodo = v_mes),
    'compensaciones', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'numero', i.numero, 'tipo', i.tipo, 'compensacion_gs', i.compensacion_gs,
                         'resolucion', i.resolucion, 'resuelto_en', i.resuelto_en) order by i.resuelto_en desc), '[]'::jsonb)
                       from public.incidencias i
                       where i.estado = 'resuelta' and i.compensacion_gs > 0
                         and not exists (select 1 from public.reserva_movimientos r where r.incidencia_id = i.id)),
    'movimientos', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'fecha', r.fecha, 'tipo', r.tipo, 'monto_gs', r.monto_gs, 'concepto', r.concepto,
                      'nota', r.nota, 'incidencia', i.numero) order by r.fecha desc, r.creado_en desc), '[]'::jsonb)
                    from (select * from public.reserva_movimientos order by fecha desc, creado_en desc limit 100) r
                    left join public.incidencias i on i.id = r.incidencia_id)
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3. Conciliación con la transportadora
-- ─────────────────────────────────────────────────────────────
create table if not exists public.transportadora_facturas (
  id uuid primary key default gen_random_uuid(),
  transportadora_id text not null references public.transportadoras (id),
  numero text not null check (char_length(trim(numero)) between 1 and 40),
  desde date not null,
  hasta date not null,
  monto_gs bigint not null check (monto_gs >= 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'con_diferencias', 'conciliada', 'pagada')),
  diferencias jsonb not null default '{}'::jsonb,
  nota text not null default '',
  pago_referencia text,
  pagada_en timestamptz,
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  unique (transportadora_id, numero)
);
alter table public.transportadora_facturas enable row level security;
drop policy if exists tr_facturas_ver on public.transportadora_facturas;
create policy tr_facturas_ver on public.transportadora_facturas for select
  using (public.es_admin() or public.es_socio() or transportadora_id = public.tr_mia());
grant select on public.transportadora_facturas to authenticated;

alter table public.envios add column if not exists costo_transportadora_gs bigint;
alter table public.envios add column if not exists factura_id uuid references public.transportadora_facturas (id) on delete set null;
create index if not exists envios_factura_idx on public.envios (factura_id);

-- Envíos de un período que la transportadora debería cobrar (salieron de la casa del remitente)
create or replace function public.conc_envios(p_transportadora text, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.es_admin() or public.es_socio()) then raise exception 'Solo administradores'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'tipo', e.tipo, 'estado', e.estado, 'modalidad', e.modalidad,
             'retirado_en', e.retirado_en, 'tarifa_gs', e.tarifa_gs, 'costo_gs', e.costo_transportadora_gs, 'cobrado_gs',
             case when e.tipo = 'ida' then p.envio_gs else 0 end,
             'factura', f.numero, 'compra_numero', c.numero, 'guia', e.guia_transportadora) order by e.retirado_en, e.codigo), '[]'::jsonb)
    from public.envios e
    join public.pedidos p on p.id = e.pedido_id
    join public.compras c on c.id = p.compra_id
    left join public.transportadora_facturas f on f.id = e.factura_id
    where e.transportadora_id = p_transportadora
      and e.retirado_en is not null
      and (e.retirado_en at time zone 'America/Asuncion')::date between p_desde and p_hasta
  );
end;
$$;

-- Carga una factura: líneas [{codigo, monto}] (o vacío: se toma la tarifa de cada envío del período)
create or replace function public.conc_cargar_factura(p_transportadora text, p_numero text, p_desde date, p_hasta date,
                                                      p_monto bigint, p_lineas jsonb default '[]'::jsonb, p_nota text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fac uuid;
  l jsonb;
  e record;
  v_no_encontrados jsonb := '[]'::jsonb;
  v_otra_factura jsonb := '[]'::jsonb;
  v_montos jsonb := '[]'::jsonb;
  v_sin_facturar jsonb;
  v_suma bigint := 0;
  v_dif jsonb;
  v_codigo text;
  v_monto bigint;
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if p_hasta < p_desde then raise exception 'El período está al revés'; end if;
  if exists (select 1 from public.transportadora_facturas where transportadora_id = p_transportadora and numero = trim(p_numero) and estado = 'pagada') then
    raise exception 'Esa factura ya está pagada';
  end if;

  insert into public.transportadora_facturas (transportadora_id, numero, desde, hasta, monto_gs, nota, creado_por)
  values (p_transportadora, trim(p_numero), p_desde, p_hasta, coalesce(p_monto, 0), coalesce(p_nota, ''), auth.uid())
  on conflict (transportadora_id, numero) do update set desde = excluded.desde, hasta = excluded.hasta, monto_gs = excluded.monto_gs, nota = excluded.nota
  returning id into v_fac;

  -- Si se vuelve a cargar, se desmarcan los envíos de la versión anterior
  update public.envios set factura_id = null where factura_id = v_fac;

  if jsonb_array_length(coalesce(p_lineas, '[]'::jsonb)) = 0 then
    -- Sin detalle: se asume que factura todos los envíos del período a la tarifa acordada
    update public.envios set factura_id = v_fac, costo_transportadora_gs = coalesce(costo_transportadora_gs, tarifa_gs)
     where transportadora_id = p_transportadora and factura_id is null and retirado_en is not null
       and (retirado_en at time zone 'America/Asuncion')::date between p_desde and p_hasta;
  else
    for l in select * from jsonb_array_elements(p_lineas) loop
      v_codigo := upper(trim(coalesce(l->>'codigo', '')));
      v_monto := nullif(regexp_replace(coalesce(l->>'monto', ''), '[^0-9]', '', 'g'), '')::bigint;
      select * into e from public.envios where transportadora_id = p_transportadora and (codigo = v_codigo or guia_transportadora = v_codigo);
      if e.id is null then
        v_no_encontrados := v_no_encontrados || jsonb_build_object('codigo', v_codigo, 'monto', v_monto);
        continue;
      end if;
      if e.factura_id is not null and e.factura_id <> v_fac then
        v_otra_factura := v_otra_factura || jsonb_build_object('codigo', e.codigo, 'factura', (select numero from public.transportadora_facturas where id = e.factura_id));
        continue;
      end if;
      update public.envios set factura_id = v_fac, costo_transportadora_gs = coalesce(v_monto, tarifa_gs) where id = e.id;
      if v_monto is not null and v_monto <> e.tarifa_gs then
        v_montos := v_montos || jsonb_build_object('codigo', e.codigo, 'tarifa', e.tarifa_gs, 'facturado', v_monto);
      end if;
    end loop;
  end if;

  select coalesce(sum(costo_transportadora_gs), 0) into v_suma from public.envios where factura_id = v_fac;
  select coalesce(jsonb_agg(jsonb_build_object('codigo', codigo, 'tarifa', tarifa_gs) order by codigo), '[]'::jsonb) into v_sin_facturar
    from public.envios
   where transportadora_id = p_transportadora and factura_id is null and retirado_en is not null
     and (retirado_en at time zone 'America/Asuncion')::date between p_desde and p_hasta;

  v_dif := jsonb_build_object('no_encontrados', v_no_encontrados, 'en_otra_factura', v_otra_factura, 'montos', v_montos,
                              'sin_facturar', v_sin_facturar, 'suma_lineas', v_suma, 'diferencia_total', coalesce(p_monto, 0) - v_suma);

  update public.transportadora_facturas
     set diferencias = v_dif,
         estado = case when jsonb_array_length(v_no_encontrados) = 0 and jsonb_array_length(v_otra_factura) = 0
                            and jsonb_array_length(v_montos) = 0 and coalesce(p_monto, 0) = v_suma then 'conciliada' else 'con_diferencias' end
   where id = v_fac;

  return (select to_jsonb(f) from public.transportadora_facturas f where id = v_fac);
end;
$$;

-- El admin acepta la factura con diferencias (después de hablar con la transportadora) o la marca pagada
create or replace function public.conc_estado_factura(p_factura uuid, p_estado text, p_referencia text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if p_estado not in ('conciliada', 'pagada') then raise exception 'Estado inválido'; end if;
  if p_estado = 'pagada' and coalesce(trim(p_referencia), '') = '' then raise exception 'Poné la referencia de la transferencia'; end if;
  update public.transportadora_facturas
     set estado = p_estado,
         pago_referencia = case when p_estado = 'pagada' then trim(p_referencia) else pago_referencia end,
         pagada_en = case when p_estado = 'pagada' then now() else pagada_en end
   where id = p_factura;
end;
$$;

create or replace function public.conc_borrar_factura(p_factura uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo administradores'; end if;
  if exists (select 1 from public.transportadora_facturas where id = p_factura and estado = 'pagada') then
    raise exception 'Una factura pagada no se borra';
  end if;
  update public.envios set factura_id = null, costo_transportadora_gs = null where factura_id = p_factura;
  delete from public.transportadora_facturas where id = p_factura;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4. Reporte de logística
-- ─────────────────────────────────────────────────────────────
create or replace function public.reporte_logistica(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not (public.es_admin() or public.es_socio()) then raise exception 'Solo administradores'; end if;
  with env as (
    select e.*, p.envio_gs as cobrado, p.ciudad_destino,
           coalesce(c.direccion->>'departamento', '') as departamento,
           (select min(ev.creado_en) from public.envio_eventos ev where ev.envio_id = e.id and ev.estado = 'solicitud_recibida') as listo_en
    from public.envios e
    join public.pedidos p on p.id = e.pedido_id
    join public.compras c on c.id = p.compra_id
    where e.creado_en >= p_desde and e.creado_en < p_hasta
  )
  select jsonb_build_object(
    'total', (select count(*) from env),
    'ida', (select count(*) from env where tipo = 'ida'),
    'devoluciones', (select count(*) from env where tipo = 'devolucion'),
    'entregados', (select count(*) from env where tipo = 'ida' and estado = 'entregado'),
    'en_curso', (select count(*) from env where estado not in ('entregado', 'cancelado', 'devuelto', 'extraviado')),
    'cancelados', (select count(*) from env where estado = 'cancelado'),
    'fallidas', (select count(distinct ev.envio_id) from public.envio_eventos ev join env on env.id = ev.envio_id where ev.estado = 'entrega_fallida'),
    'horas_retiro', (select round(avg(extract(epoch from (retirado_en - coalesce(paquete_listo_en, listo_en))) / 3600)::numeric, 1)
                       from env where retirado_en is not null and coalesce(paquete_listo_en, listo_en) is not null),
    'dias_entrega', (select round(avg(extract(epoch from (entregado_en - retirado_en)) / 86400)::numeric, 1)
                       from env where entregado_en is not null and retirado_en is not null),
    'a_tiempo', (select count(*) from env where entregado_en is not null and retirado_en is not null and entregado_en - retirado_en <= interval '48 hours'),
    'con_tiempos', (select count(*) from env where entregado_en is not null and retirado_en is not null),
    'retiros_tarde', (select count(*) from env where retiro_programado_para is not null
                        and coalesce((retirado_en at time zone 'America/Asuncion')::date, (now() at time zone 'America/Asuncion')::date) > retiro_programado_para
                        and estado <> 'cancelado'),
    'cobrado', (select coalesce(sum(cobrado), 0) from env where tipo = 'ida' and estado <> 'cancelado'),
    'costo', (select coalesce(sum(coalesce(costo_transportadora_gs, tarifa_gs)), 0) from env where retirado_en is not null),
    'costo_facturado', (select coalesce(sum(costo_transportadora_gs), 0) from env where factura_id is not null),
    'modalidad', (select coalesce(jsonb_object_agg(modalidad, n), '{}'::jsonb) from (select modalidad, count(*) n from env where tipo = 'ida' group by 1) s),
    'departamentos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', d, 'envios', n, 'entregados', ent) order by n desc), '[]'::jsonb)
                        from (select coalesce(nullif(departamento, ''), 'Sin dato') d, count(*) n, count(*) filter (where estado = 'entregado') ent
                                from env where tipo = 'ida' group by 1 order by 2 desc limit 10) s),
    'incidencias', (select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'total', n, 'abiertas', ab, 'compensado', comp) order by n desc), '[]'::jsonb)
                      from (select i.tipo, count(*) n, count(*) filter (where i.estado in ('abierta', 'en_gestion')) ab, coalesce(sum(i.compensacion_gs), 0) comp
                              from public.incidencias i where i.creado_en >= p_desde and i.creado_en < p_hasta group by 1) s),
    'estados', (select coalesce(jsonb_object_agg(estado, n), '{}'::jsonb) from (select estado, count(*) n from env group by 1) s)
  ) into v;
  return v;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.liq_estado(uuid) from public, anon;
revoke execute on function public.liq_ventas(uuid, int) from public, anon;
revoke execute on function public.reserva_registrar(text, bigint, text, uuid, text, text) from public, anon;
revoke execute on function public.reserva_borrar(uuid) from public, anon;
revoke execute on function public.reserva_resumen() from public, anon;
revoke execute on function public.conc_envios(text, date, date) from public, anon;
revoke execute on function public.conc_cargar_factura(text, text, date, date, bigint, jsonb, text) from public, anon;
revoke execute on function public.conc_estado_factura(uuid, text, text) from public, anon;
revoke execute on function public.conc_borrar_factura(uuid) from public, anon;
revoke execute on function public.reporte_logistica(timestamptz, timestamptz) from public, anon;
grant execute on function public.liq_ventas(uuid, int) to authenticated;
grant execute on function public.reserva_registrar(text, bigint, text, uuid, text, text) to authenticated;
grant execute on function public.reserva_borrar(uuid) to authenticated;
grant execute on function public.reserva_resumen() to authenticated;
grant execute on function public.conc_envios(text, date, date) to authenticated;
grant execute on function public.conc_cargar_factura(text, text, date, date, bigint, jsonb, text) to authenticated;
grant execute on function public.conc_estado_factura(uuid, text, text) to authenticated;
grant execute on function public.conc_borrar_factura(uuid) to authenticated;
grant execute on function public.reporte_logistica(timestamptz, timestamptz) to authenticated;
