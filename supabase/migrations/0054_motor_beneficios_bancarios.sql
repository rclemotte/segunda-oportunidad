-- 0054: Alianzas financieras · tanda 2 — bancos del comprador y cálculo de beneficios bancarios (comparador)
-- 1) perfil_entidades: cada comprador marca, si quiere, con qué bancos y cooperativas opera.
-- 2) bancos_cotizar(): para un carrito ya calculado (después de descuentos de la tienda, Multiplica, Club, cupones y puntos,
--    o sea los pasos 1 a 6 del orden de la spec) calcula, para cada promoción bancaria visible que aplique:
--      7. descuento bancario inmediato  →  9. importe a pagar  →  10. reintegro estimado  →  12. cuotas.
--    Cada porcentaje se calcula sobre el importe que corresponde en ese paso, nunca todos sobre el precio original.
--    El cashback del Club (paso 11) ya lo devuelve cotizar_checkout (0046) y no se toca.
--    SOLO ESTIMA: no cambia el cobro (hoy se paga por transferencia). El cobro con beneficios llega con la pasarela.
-- Correr DESPUÉS de 0053.

-- ─────────────────────────────────────────────────────────────
-- 1) Bancos y cooperativas del comprador (voluntario)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.perfil_entidades (
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  entidad_id uuid not null references public.entidades_financieras (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (perfil_id, entidad_id)
);
alter table public.perfil_entidades enable row level security;
drop policy if exists perfil_entidades_propias on public.perfil_entidades;
create policy perfil_entidades_propias on public.perfil_entidades for all
  using (perfil_id = auth.uid() or public.es_admin()) with check (perfil_id = auth.uid());
grant select, insert, delete on public.perfil_entidades to authenticated;

-- Entidades que se pueden elegir: activas y con alguna promoción visible (nombre y logo autorizado, nada interno)
create or replace function public.entidades_elegibles()
returns table (id uuid, nombre text, tipo text, logo_path text, promos int, mia boolean)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.nombre, e.tipo, case when e.logo_autorizado then e.logo_path end,
         (select count(*)::int from public.promociones_bancarias p where p.entidad_id = e.id and public.promo_visible(p)),
         exists (select 1 from public.perfil_entidades pe where pe.perfil_id = auth.uid() and pe.entidad_id = e.id)
  from public.entidades_financieras e
  where e.estado = 'activa'
    and e.tipo <> 'procesadora'
    and (exists (select 1 from public.promociones_bancarias p where p.entidad_id = e.id and public.promo_visible(p))
         or exists (select 1 from public.perfil_entidades pe where pe.perfil_id = auth.uid() and pe.entidad_id = e.id))
  order by 6 desc, 5 desc, 2;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Motor de beneficios bancarios (estimación)
-- ─────────────────────────────────────────────────────────────
-- p_mercaderia_gs: lo que paga por las prendas después de los pasos 1 a 6 (cotizar_checkout.neto)
-- p_envio_gs: envío que paga el comprador (ya con la bonificación de la tienda)
-- p_usa_multiplica / p_usa_club / p_usa_cupon: qué beneficios de Pasamanos ya trae la compra (para validar acumulación)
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
               and (cardinality(p.tiendas) = 0 or pr.vendedor_id = any (p.tiendas))) as bruto_ok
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

grant execute on function public.entidades_elegibles() to authenticated;
grant execute on function public.bancos_cotizar(uuid[], bigint, bigint, boolean, boolean, boolean, text) to authenticated;
