-- 0055: Alianzas financieras · tanda 3 — costo de cobro por medio de pago, ganancia real del envío,
--       calculadora de rentabilidad y adhesión voluntaria de tiendas Profesional a campañas bancarias.
-- 1) Costo de cobro por medio de pago (decisión de Riccardo): tarjeta 4%, transferencia 0%, QR y débito editables.
--    pm_procesamiento_pct (0034) sigue siendo el de hoy (transferencia). Lo nuevo se usa en la calculadora y en
--    la ganancia de los envíos; cuando haya pasarela, el cobro con tarjeta usará fin_cobro_tarjeta_pct.
-- 2) Costo real del envío: tarifas_envio.costo_gs (lo que cobra la transportadora). La ganancia de cada envío se calcula
--    restando el costo, el costo de cobro sobre lo cobrado y el IVA incluido en la diferencia (spec §24).
-- 3) rentabilidad_operacion(): el "motor central" de la spec §19 para simular una venta (venta, comisión, envío,
--    medio de pago, costos variables, reserva, subsidio) y ver la contribución de Pasamanos. Todo editable.
-- 4) Tiendas en campañas bancarias: la tienda Profesional ve las condiciones y el neto estimado y se suma o se retira.
--    Si la tienda paga una parte del beneficio, la campaña SIEMPRE es por adhesión (nunca se le cobra sin aceptar).
-- Correr DESPUÉS de 0054.

insert into public.ajustes (clave, valor) values
  ('fin_cobro_tarjeta_pct', 4),
  ('fin_cobro_debito_pct', 4),
  ('fin_cobro_qr_pct', 4),
  ('fin_cobro_transferencia_pct', 0),
  ('fin_envio_margen_obj_gs', 5000),     -- contribución objetivo por envío, después de costos directos
  ('fin_reserva_pct', 1)                 -- reserva de contingencias sobre lo cobrado (calculadora)
on conflict (clave) do nothing;

create or replace function public.fin_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

create or replace function public.costo_cobro_pct(p_medio text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case p_medio
    when 'credito' then public.fin_param('fin_cobro_tarjeta_pct', 4)
    when 'tarjeta' then public.fin_param('fin_cobro_tarjeta_pct', 4)
    when 'debito' then public.fin_param('fin_cobro_debito_pct', 4)
    when 'qr' then public.fin_param('fin_cobro_qr_pct', 4)
    else public.fin_param('fin_cobro_transferencia_pct', 0) end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Ganancia real del envío
-- ─────────────────────────────────────────────────────────────
alter table public.tarifas_envio add column if not exists costo_gs bigint check (costo_gs is null or costo_gs >= 0);

-- Ejemplo de la spec: costo 35.000, cobrado 40.000, tarjeta 4% → cobro 1.600, IVA 455, contribución 2.945
create or replace function public.rentabilidad_envio(p_costo_gs numeric, p_precio_gs numeric, p_medio text default 'transferencia')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_iva numeric := public.fin_param('pm_iva_pct', 10);
  v_cobro_pct numeric := public.costo_cobro_pct(p_medio);
  v_obj numeric := public.fin_param('fin_envio_margen_obj_gs', 5000);
  v_dif numeric := coalesce(p_precio_gs, 0) - coalesce(p_costo_gs, 0);
  v_cobro numeric := round(coalesce(p_precio_gs, 0) * v_cobro_pct / 100);
  v_iva_gs numeric := case when v_dif > 0 then round(v_dif * v_iva / (100 + v_iva)) else 0 end;
  v_contrib numeric;
  v_sugerido numeric;
begin
  v_contrib := v_dif - v_cobro - v_iva_gs;
  -- Precio mínimo para llegar al objetivo: (P − C)·100/(100+IVA) − P·cobro% ≥ objetivo
  v_sugerido := ceil(((v_obj + coalesce(p_costo_gs, 0) * 100 / (100 + v_iva)) / (100 / (100 + v_iva) - v_cobro_pct / 100)) / 500) * 500;
  return jsonb_build_object('costo_gs', p_costo_gs, 'precio_gs', p_precio_gs, 'diferencia_gs', v_dif, 'cobro_pct', v_cobro_pct,
    'cobro_gs', v_cobro, 'iva_gs', v_iva_gs, 'contribucion_gs', v_contrib, 'objetivo_gs', v_obj,
    'llega', v_contrib >= v_obj, 'precio_sugerido_gs', v_sugerido);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) Calculadora de rentabilidad de una operación (spec §19)
-- ─────────────────────────────────────────────────────────────
-- p_venta_gs: lo que paga el comprador por la mercadería (ya con descuentos)
-- p_comision_pct: comisión de Pasamanos (la del plan de la tienda)
-- p_envio_cobrado_gs / p_envio_costo_gs: envío cobrado al comprador y costo real de la transportadora
-- p_subsidio_gs: lo que pone Pasamanos de su bolsillo en promociones (0 por defecto)
create or replace function public.rentabilidad_operacion(
  p_venta_gs numeric, p_comision_pct numeric, p_envio_cobrado_gs numeric default 0, p_envio_costo_gs numeric default 0,
  p_medio text default 'transferencia', p_subsidio_gs numeric default 0, p_costo_financiero_pct numeric default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_iva numeric := public.fin_param('pm_iva_pct', 10);
  v_total numeric := coalesce(p_venta_gs, 0) + coalesce(p_envio_cobrado_gs, 0);
  v_comision numeric := round(coalesce(p_venta_gs, 0) * coalesce(p_comision_pct, 0) / 100);
  v_vendedor numeric := coalesce(p_venta_gs, 0) - v_comision;
  v_cobro numeric := round(v_total * public.costo_cobro_pct(p_medio) / 100);
  v_financiero numeric := round(v_total * coalesce(p_costo_financiero_pct, 0) / 100);
  v_iva_com numeric := round(v_comision * v_iva / (100 + v_iva));
  v_env_dif numeric := coalesce(p_envio_cobrado_gs, 0) - coalesce(p_envio_costo_gs, 0);
  v_iva_env numeric := case when v_env_dif > 0 then round(v_env_dif * v_iva / (100 + v_iva)) else 0 end;
  v_variables numeric := public.fin_param('pm_costos_gs', 2500);
  v_reserva numeric := round(v_total * public.fin_param('fin_reserva_pct', 1) / 100);
  v_contrib_com numeric;
  v_contrib_env numeric;
  v_final numeric;
  v_min_pct numeric := public.fin_param('pm_margen_min_pct', 5);
begin
  v_contrib_com := v_comision - v_iva_com;
  v_contrib_env := v_env_dif - v_iva_env;
  v_final := v_contrib_com + v_contrib_env - v_cobro - v_financiero - v_variables - v_reserva - coalesce(p_subsidio_gs, 0);
  return jsonb_build_object(
    'total_cobrado_gs', v_total, 'vendedor_gs', v_vendedor, 'transportadora_gs', coalesce(p_envio_costo_gs, 0),
    'comision_gs', v_comision, 'iva_comision_gs', v_iva_com, 'contribucion_comercial_gs', v_contrib_com,
    'envio_diferencia_gs', v_env_dif, 'iva_envio_gs', v_iva_env, 'contribucion_logistica_gs', v_contrib_env,
    'cobro_pct', public.costo_cobro_pct(p_medio), 'cobro_gs', v_cobro, 'financiero_gs', v_financiero,
    'costos_variables_gs', v_variables, 'reserva_gs', v_reserva, 'subsidio_gs', coalesce(p_subsidio_gs, 0),
    'contribucion_final_gs', v_final,
    'margen_pct', case when v_total > 0 then round(v_final * 100 / v_total, 2) else 0 end,
    'margen_min_pct', v_min_pct,
    'aprobada', v_total > 0 and v_final * 100 / v_total >= v_min_pct);
end;
$$;

grant execute on function public.rentabilidad_envio(numeric, numeric, text) to authenticated;
grant execute on function public.rentabilidad_operacion(numeric, numeric, numeric, numeric, text, numeric, numeric) to authenticated;
grant execute on function public.costo_cobro_pct(text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) Tiendas Profesional en campañas bancarias (voluntario)
-- ─────────────────────────────────────────────────────────────
alter table public.promociones_bancarias add column if not exists abierta_tiendas boolean not null default false;

create table if not exists public.promo_bancaria_tiendas (
  promo_id uuid not null references public.promociones_bancarias (id) on delete cascade,
  vendedor_id uuid not null references public.vendedores (perfil_id) on delete cascade,
  estado text not null default 'adherida' check (estado in ('adherida', 'retirada', 'excluida')),
  condiciones jsonb not null default '{}'::jsonb,   -- lo que la tienda vio y aceptó (para el expediente)
  adherida_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now(),
  primary key (promo_id, vendedor_id)
);
alter table public.promo_bancaria_tiendas enable row level security;
drop policy if exists pbt_ver on public.promo_bancaria_tiendas;
create policy pbt_ver on public.promo_bancaria_tiendas for select using (vendedor_id = auth.uid() or public.es_admin());
drop policy if exists pbt_admin on public.promo_bancaria_tiendas;
create policy pbt_admin on public.promo_bancaria_tiendas for update using (public.es_admin()) with check (public.es_admin());
grant select, update on public.promo_bancaria_tiendas to authenticated;

-- Si la tienda paga una parte, la campaña es por adhesión
create or replace function public.promo_bancaria_adhesion()
returns trigger
language plpgsql
as $$
begin
  if new.financia_tienda_pct > 0 then new.abierta_tiendas := true; end if;
  if new.abierta_tiendas then
    new.tiendas := coalesce((select array_agg(t.vendedor_id order by t.adherida_en) from public.promo_bancaria_tiendas t
                             where t.promo_id = new.id and t.estado = 'adherida'), '{}');
  end if;
  return new;
end;
$$;
drop trigger if exists promo_bancaria_adhesion on public.promociones_bancarias;
create trigger promo_bancaria_adhesion before insert or update on public.promociones_bancarias
  for each row execute function public.promo_bancaria_adhesion();

-- Mantener promociones_bancarias.tiendas al día con las adhesiones
create or replace function public.pbt_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.promociones_bancarias set actualizado_en = now() where id = coalesce(new.promo_id, old.promo_id);
  return null;
end;
$$;
drop trigger if exists pbt_sincronizar on public.promo_bancaria_tiendas;
create trigger pbt_sincronizar after insert or update or delete on public.promo_bancaria_tiendas
  for each row execute function public.pbt_sincronizar();

-- ¿La promoción alcanza a esta tienda? Abierta a tiendas: solo las adheridas. Si no, tiendas vacío = todas.
create or replace function public.promo_alcanza_tienda(p public.promociones_bancarias, p_vendedor uuid)
returns boolean
language sql
stable
as $$
  select case when p.abierta_tiendas then p_vendedor = any (p.tiendas)
              else cardinality(p.tiendas) = 0 or p_vendedor = any (p.tiendas) end;
$$;

-- Campañas para la tienda: abiertas, aprobadas o publicadas, vigentes; con condiciones y neto estimado sobre un ejemplo
create or replace function public.campanas_bancarias_tienda(p_ejemplo_gs bigint default 100000)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_plan public.planes;
  v_pro boolean;
begin
  if v_yo is null then return '[]'::jsonb; end if;
  v_plan := public.plan_de(v_yo);
  v_pro := v_plan.codigo = 'pro';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'nombre', p.nombre, 'tipo', p.tipo, 'entidad', e.nombre,
      'logo_path', case when e.logo_autorizado then e.logo_path end,
      'descuento_pct', p.descuento_pct, 'reintegro_pct', p.reintegro_pct, 'monto_fijo_gs', p.monto_fijo_gs,
      'cuotas', p.cuotas, 'compra_minima_gs', p.compra_minima_gs, 'tope_operacion_gs', p.tope_operacion_gs,
      'dias', p.dias, 'segmento', p.segmento, 'categorias', p.categorias, 'desde', p.desde, 'hasta', p.hasta,
      'estado', p.estado, 'condiciones', p.condiciones, 'costos_adicionales', p.costos_adicionales,
      'financia_entidad_pct', p.financia_entidad_pct, 'financia_tienda_pct', p.financia_tienda_pct,
      'financia_pasamanos_pct', p.financia_pasamanos_pct, 'financia_otro_pct', p.financia_otro_pct, 'financia_otro_nombre', p.financia_otro_nombre,
      'comision_pct', v_plan.comision_pct,
      'ejemplo', jsonb_build_object(
        'venta_gs', p_ejemplo_gs,
        -- Lo que pone la tienda del beneficio inmediato (los reintegros los paga quien los financia, después)
        'aporte_tienda_gs', round(least(
            case when p.descuento_pct > 0 then p_ejemplo_gs * p.descuento_pct / 100 else p.monto_fijo_gs end,
            coalesce(p.tope_operacion_gs, p_ejemplo_gs)) * p.financia_tienda_pct / 100)
          * case when p.tipo in ('descuento', 'primera_compra') then 1 else 0 end,
        'comision_gs', round(p_ejemplo_gs * v_plan.comision_pct / 100)),
      'adhesion', (select t.estado from public.promo_bancaria_tiendas t where t.promo_id = p.id and t.vendedor_id = v_yo),
      'puede', v_pro)
      order by p.hasta nulls last, p.nombre)
    from public.promociones_bancarias p
    join public.entidades_financieras e on e.id = p.entidad_id and e.estado = 'activa'
    where p.abierta_tiendas
      and p.estado in ('aprobada', 'publicada')
      and (p.hasta is null or p.hasta >= (now() at time zone 'America/Asuncion')::date)), '[]'::jsonb);
end;
$$;

create or replace function public.adherir_campana_bancaria(p_promo uuid, p_adherir boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_p public.promociones_bancarias;
  v_cond jsonb;
begin
  if v_yo is null then raise exception 'Ingresá a tu cuenta'; end if;
  select * into v_p from public.promociones_bancarias where id = p_promo;
  if not found or not v_p.abierta_tiendas or v_p.estado not in ('aprobada', 'publicada') then
    raise exception 'Esta campaña no está abierta a tiendas';
  end if;
  if exists (select 1 from public.promo_bancaria_tiendas where promo_id = p_promo and vendedor_id = v_yo and estado = 'excluida') then
    raise exception 'Pasamanos te quitó de esta campaña. Escribinos si querés volver.';
  end if;
  if p_adherir then
    if (public.plan_de(v_yo)).codigo <> 'pro' then raise exception 'Las campañas bancarias son para tiendas con plan Profesional'; end if;
    v_cond := jsonb_build_object('nombre', v_p.nombre, 'tipo', v_p.tipo, 'descuento_pct', v_p.descuento_pct, 'reintegro_pct', v_p.reintegro_pct,
      'monto_fijo_gs', v_p.monto_fijo_gs, 'tope_operacion_gs', v_p.tope_operacion_gs, 'financia_tienda_pct', v_p.financia_tienda_pct,
      'costos_adicionales', v_p.costos_adicionales, 'desde', v_p.desde, 'hasta', v_p.hasta, 'comision_pct', (public.plan_de(v_yo)).comision_pct,
      'aceptado_en', now());
    insert into public.promo_bancaria_tiendas (promo_id, vendedor_id, estado, condiciones)
    values (p_promo, v_yo, 'adherida', v_cond)
    on conflict (promo_id, vendedor_id) do update set estado = 'adherida', condiciones = excluded.condiciones, adherida_en = now(), actualizada_en = now();
    return 'adherida';
  else
    update public.promo_bancaria_tiendas set estado = 'retirada', actualizada_en = now() where promo_id = p_promo and vendedor_id = v_yo;
    return 'retirada';
  end if;
end;
$$;

grant execute on function public.campanas_bancarias_tienda(bigint) to authenticated;
grant execute on function public.adherir_campana_bancaria(uuid, boolean) to authenticated;

-- Tiendas que dejan de ser Profesional: se retiran solas de las campañas (se revisa al leer; el cron no hace falta)
-- Se aplica el filtro también en lo que ve el público:
create or replace function public.beneficios_bancarios()
returns table (
  id uuid, nombre text, tipo text, entidad_id uuid, entidad text, entidad_tipo text, logo_path text, entidad_url text,
  tarjetas text[], medios text[], descuento_pct numeric, reintegro_pct numeric, monto_fijo_gs bigint,
  compra_minima_gs bigint, tope_operacion_gs bigint, tope_cliente_gs bigint, dias smallint[], hora_desde time, hora_hasta time,
  categorias text[], con_tiendas boolean, modalidades text[], cuotas int[], segmento text, desde date, hasta date,
  acumula_multiplica boolean, acumula_club boolean, acumula_cupones boolean, acreditacion_dias int,
  condiciones text, enlace_url text, financia text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nombre, p.tipo, e.id, e.nombre, e.tipo, case when e.logo_autorizado then e.logo_path end, nullif(e.sitio_url, ''),
         p.tarjetas, p.medios, p.descuento_pct, p.reintegro_pct, p.monto_fijo_gs,
         p.compra_minima_gs, p.tope_operacion_gs, p.tope_cliente_gs, p.dias, p.hora_desde, p.hora_hasta,
         p.categorias, cardinality(p.tiendas) > 0 or p.abierta_tiendas, p.modalidades,
         case when coalesce((select valor from public.ajustes where clave = 'fin_cuotas_visibles'), 0) = 1 then p.cuotas else '{}'::int[] end,
         p.segmento, p.desde, p.hasta,
         p.acumula_multiplica, p.acumula_club, p.acumula_cupones, p.acreditacion_dias,
         p.condiciones, nullif(p.enlace_url, ''),
         array_to_string(array_remove(array[
           case when p.financia_entidad_pct > 0 then e.nombre end,
           case when p.financia_tienda_pct > 0 then 'la tienda' end,
           case when p.financia_pasamanos_pct > 0 then 'Pasamanos' end,
           case when p.financia_otro_pct > 0 then nullif(trim(p.financia_otro_nombre), '') end], null), ', ')
  from public.promociones_bancarias p
  join public.entidades_financieras e on e.id = p.entidad_id
  where public.promo_visible(p)
    and (not p.abierta_tiendas or cardinality(p.tiendas) > 0)   -- abierta sin tiendas sumadas: todavía no se muestra
  order by greatest(p.descuento_pct, p.reintegro_pct) desc, p.monto_fijo_gs desc, p.hasta nulls last, p.nombre;
$$;

create or replace function public.beneficios_prenda(p_prenda uuid)
returns table (id uuid, nombre text, tipo text, entidad text, logo_path text, descuento_pct numeric, reintegro_pct numeric,
               monto_fijo_gs bigint, compra_minima_gs bigint, tope_operacion_gs bigint, cuotas int[], dias smallint[],
               acumula_club boolean, segmento text)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, b.nombre, b.tipo, b.entidad, b.logo_path, b.descuento_pct, b.reintegro_pct,
         b.monto_fijo_gs, b.compra_minima_gs, b.tope_operacion_gs, b.cuotas, b.dias, b.acumula_club, b.segmento
  from public.beneficios_bancarios() b
  join public.promociones_bancarias p on p.id = b.id
  join public.prendas pr on pr.id = p_prenda
  where ('marketplace' = any (p.modalidades) or 'envio' = any (p.modalidades))
    and (cardinality(p.categorias) = 0 or pr.categoria = any (p.categorias))
    and public.promo_alcanza_tienda(p, pr.vendedor_id)
    and b.tipo not in ('comerciantes', 'mayorista')
  limit 4;
$$;

-- El comparador (0054) también respeta la adhesión de tiendas
create or replace function public.bancos_cotizar(
  p_prendas uuid[],
  p_mercaderia_gs bigint,
  p_envio_gs bigint,
  p_usa_multiplica boolean default false,
  p_usa_club boolean default false,
  p_usa_cupon boolean default false,
  p_modalidad text default 'marketplace'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ahora timestamp := now() at time zone 'America/Asuncion';
  v_dia int := extract(dow from v_ahora)::int;
  v_hora time := v_ahora::time;
  v_bruto numeric;
  v_socio boolean;
  v_primera boolean;
  v_profesional boolean;
  v_cuotas_on boolean := coalesce((select valor from public.ajustes where clave = 'fin_cuotas_visibles'), 0) = 1;
  v_merc numeric := greatest(coalesce(p_mercaderia_gs, 0), 0);
  v_envio numeric := greatest(coalesce(p_envio_gs, 0), 0);
  r record;
  v_base numeric; v_desc numeric; v_paga numeric; v_reint numeric; v_valor numeric; v_tope numeric;
  v_motivo text;
  v_cuotas jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  select coalesce(sum(precio_gs), 0) into v_bruto from public.prendas where id = any (coalesce(p_prendas, '{}'));
  select coalesce(club_socio, false) into v_socio from public.perfiles where id = auth.uid();
  v_primera := not exists (select 1 from public.compras c where c.comprador_id = auth.uid() and c.estado_pago = 'aprobado');
  v_profesional := exists (select 1 from public.vendedores v where v.perfil_id = auth.uid() and v.plan = 'pro'
                           and v.plan_vence_en is not null and v.plan_vence_en > now());

  for r in
    select p.*, e.nombre as entidad, case when e.logo_autorizado then e.logo_path end as logo,
           exists (select 1 from public.perfil_entidades pe where pe.perfil_id = auth.uid() and pe.entidad_id = e.id) as mia,
           -- Parte de la compra que entra en la promo (por categoría y tienda), proporcional al precio
           (select coalesce(sum(pr.precio_gs), 0) from public.prendas pr
             where pr.id = any (coalesce(p_prendas, '{}'))
               and (cardinality(p.categorias) = 0 or pr.categoria = any (p.categorias))
               and public.promo_alcanza_tienda(p, pr.vendedor_id)) as bruto_ok
    from public.promociones_bancarias p
    join public.entidades_financieras e on e.id = p.entidad_id
    where public.promo_visible(p)
      and (p_modalidad = any (p.modalidades) or (p.tipo = 'envio' and 'envio' = any (p.modalidades)))
      and p.tipo in ('descuento', 'reintegro', 'cuotas', 'envio', 'primera_compra')
  loop
    v_motivo := null;
    -- Base: mercadería que participa (o el envío si es promo de envío)
    if r.tipo = 'envio' then
      v_base := v_envio;
    elsif v_bruto > 0 then
      v_base := round(v_merc * r.bruto_ok / v_bruto);
    else
      v_base := 0;
    end if;

    if v_base <= 0 then
      v_motivo := case when r.tipo = 'envio' then 'Tu compra no tiene envío a cobrar' else 'No aplica a estas prendas o tiendas' end;
    elsif r.compra_minima_gs > 0 and v_merc < r.compra_minima_gs then
      v_motivo := 'Compra mínima Gs. ' || replace(to_char(r.compra_minima_gs, 'FM999,999,999,999'), ',', '.');
    elsif cardinality(r.dias) > 0 and not (v_dia = any (r.dias)) then
      v_motivo := 'No es válida hoy';
    elsif r.hora_desde is not null and v_hora < r.hora_desde or r.hora_hasta is not null and v_hora > r.hora_hasta then
      v_motivo := 'Fuera del horario de la promoción';
    elsif r.segmento = 'club' and not v_socio then
      v_motivo := 'Solo para socios del Club';
    elsif (r.segmento = 'primera_compra' or r.tipo = 'primera_compra') and not v_primera then
      v_motivo := 'Solo para la primera compra';
    elsif r.segmento in ('profesional', 'comerciantes') and not v_profesional then
      v_motivo := 'Solo para tiendas Profesional';
    elsif p_usa_multiplica and not r.acumula_multiplica then
      v_motivo := 'No se suma a Pasamanos Multiplica';
    elsif p_usa_club and not r.acumula_club then
      v_motivo := 'No se suma a los beneficios del Club';
    elsif p_usa_cupon and not r.acumula_cupones then
      v_motivo := 'No se suma a cupones';
    end if;

    v_desc := 0; v_reint := 0;
    if v_motivo is null then
      -- Paso 7: descuento bancario inmediato
      if r.tipo in ('descuento', 'envio', 'primera_compra') then
        v_valor := case when r.descuento_pct > 0 then round(v_base * r.descuento_pct / 100) else r.monto_fijo_gs end;
        v_tope := least(coalesce(r.tope_operacion_gs, v_valor), coalesce(r.tope_cliente_gs, v_valor), v_base);
        v_desc := greatest(least(v_valor, v_tope), 0);
      end if;
      -- Paso 10: reintegro estimado, sobre lo que efectivamente se paga de la parte que participa
      if r.tipo = 'reintegro' or (r.tipo <> 'cuotas' and r.reintegro_pct > 0) then
        v_valor := case when r.reintegro_pct > 0 then round((v_base - v_desc) * r.reintegro_pct / 100) else r.monto_fijo_gs end;
        v_tope := least(coalesce(r.tope_operacion_gs, v_valor), coalesce(r.tope_cliente_gs, v_valor), v_base - v_desc);
        v_reint := greatest(least(v_valor, v_tope), 0);
      end if;
    end if;

    -- Paso 9: importe a pagar
    v_paga := v_merc + v_envio - v_desc;
    -- Paso 12: cuotas (solo si hay convenio de cuotas y están visibles al público)
    v_cuotas := '[]'::jsonb;
    if v_cuotas_on and v_motivo is null and cardinality(r.cuotas) > 0 then
      select coalesce(jsonb_agg(jsonb_build_object('n', c, 'monto_gs', ceil(v_paga / c)) order by c), '[]'::jsonb)
      into v_cuotas from unnest(r.cuotas) c where c > 1;
    end if;
    if r.tipo = 'cuotas' and v_cuotas = '[]'::jsonb and v_motivo is null then
      v_motivo := 'Cuotas no disponibles todavía';
    end if;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', r.id, 'nombre', r.nombre, 'tipo', r.tipo, 'entidad_id', r.entidad_id, 'entidad', r.entidad, 'logo_path', r.logo,
      'mia', r.mia, 'medios', r.medios, 'tarjetas', r.tarjetas,
      'aplica', v_motivo is null, 'motivo', v_motivo,
      'descuento_gs', v_desc, 'paga_gs', v_paga, 'reintegro_gs', v_reint,
      'costo_final_gs', v_paga - v_reint, 'ahorro_gs', v_desc + v_reint,
      'acreditacion_dias', r.acreditacion_dias, 'cuotas', v_cuotas,
      'acumula_club', r.acumula_club, 'hasta', r.hasta));
  end loop;

  return jsonb_build_object(
    'sin_banco_gs', v_merc + v_envio,
    'cuotas_visibles', v_cuotas_on,
    'opciones', coalesce((select jsonb_agg(o order by (o->>'aplica')::boolean desc, (o->>'mia')::boolean desc, (o->>'costo_final_gs')::numeric)
                          from jsonb_array_elements(v_out) o), '[]'::jsonb));
end;
$$;

