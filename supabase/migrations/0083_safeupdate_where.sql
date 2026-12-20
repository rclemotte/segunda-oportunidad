-- 0083: arreglo "DELETE requires a WHERE clause" al confirmar compra.
-- Supabase tiene activo pg-safeupdate para las llamadas de la app: rechaza
-- DELETE/UPDATE sin WHERE, aunque sea sobre una tabla temporal dentro de una función.
-- Se redefinen (sin cambiar la lógica) las funciones que lo hacían, agregando "where true":
--   beneficios_compra, crear_compra (checkout), pe_armar_rutas y pe_guardar_tarifas (Pasamanos Envíos).

-- public.beneficios_compra (última versión: 0047_club_cupones_referidos_avisos.sql)
create or replace function public.beneficios_compra(p_prendas uuid[], p_comprador uuid, p_cupon text, p_usar_puntos boolean)
returns table (vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric,
               cupon_id uuid, cupon_vend_gs bigint, cupon_pm_gs bigint, puntos_gs bigint, puntos int,
               cupon_msg text, puntos_msg text, sin_aporte boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_cupon public.cupones;
  v_codigo text := upper(trim(coalesce(p_cupon, '')));
  v_msg_c text := '';
  v_msg_p text := '';
  v_base bigint := 0;
  v_monto bigint := 0;
  v_resto bigint;
  v_share numeric := 0;
  v_pm_total bigint := 0;
  v_sin_aporte boolean := false;
  v_pts_saldo int; v_pts_valor numeric; v_pts_monto bigint := 0; v_pts int := 0; v_pts_tope bigint; v_pts_pres bigint;
  v_dp_total bigint;
  v_n int; v_i int;
  v_proc numeric := public.pm_param('pm_procesamiento_pct', 0) / 100;
  v_iva numeric := public.pm_param('pm_iva_pct', 10) / 100;
  v_costos numeric := public.pm_param('pm_costos_gs', 2500);
  v_margen numeric := public.pm_param('pm_margen_min_pct', 5) / 100;
  v_disp bigint;
  v_glob boolean := public.pm_param('club_pts_canje_global', 0) <> 0;
  v_own int; v_shared int := 0; v_shared_usado int := 0;
  r record;
begin
  create temporary table if not exists _benef (
    vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric, aplica boolean default false,
    cupon_gs bigint default 0, cupon_vend_gs bigint default 0, cupon_pm_gs bigint default 0, puntos_gs bigint default 0
  ) on commit drop;
  delete from _benef where true;

  insert into _benef (vendedor_id, s, dv, b, dp, comision_pct)
  select t.vendedor_id, sum(c.precio), sum(c.descuento + c.monto_gs + c.club_gs),
         sum(c.precio) - sum(c.descuento + c.monto_gs + c.club_gs), sum(c.pm_gs), max(c.comision_pct)
  from (select distinct p.vendedor_id from public.prendas p where p.id = any (p_prendas)) t
  cross join lateral public.cotizar_tienda(p_prendas, t.vendedor_id, p_comprador, false) c
  group by t.vendedor_id;

  -- Cupón
  if v_codigo <> '' then
    select * into v_cupon from public.cupones where codigo = v_codigo and not plantilla;
    if v_cupon.id is null or not v_cupon.activo then
      v_msg_c := 'Ese cupón no existe o no está activo';
    elsif v_cupon.desde is not null and v_cupon.desde > now() then
      v_msg_c := 'Ese cupón todavía no empezó';
    elsif v_cupon.hasta is not null and v_cupon.hasta <= now() then
      v_msg_c := 'Ese cupón ya venció';
    elsif v_cupon.comprador_id is not null and v_cupon.comprador_id is distinct from p_comprador then
      v_msg_c := 'Ese cupón es de otra persona';
    elsif v_cupon.solo_club and not coalesce((select club_socio from public.perfiles where id = p_comprador), false) then
      v_msg_c := 'Ese cupón es para socios de Pasamanos Club';
    elsif v_cupon.usos_max is not null
          and (select count(*) from public.cupon_usos u where u.cupon_id = v_cupon.id and u.estado = 'usado') >= v_cupon.usos_max then
      v_msg_c := 'Ese cupón ya se usó todas las veces posibles';
    elsif (select count(distinct u.compra_id) from public.cupon_usos u
           where u.cupon_id = v_cupon.id and u.comprador_id = p_comprador and u.estado = 'usado') >= v_cupon.por_persona then
      v_msg_c := 'Ya usaste este cupón';
    elsif v_cupon.vendedor_id is not null and v_cupon.para = 'primera_tienda' and exists (
          select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.vendedor_id = v_cupon.vendedor_id and p.estado <> 'cancelado') then
      v_msg_c := 'Ese cupón es para tu primera compra en esta tienda';
    elsif v_cupon.vendedor_id is not null and v_cupon.para = 'recurrentes' and (
          select count(*) from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.vendedor_id = v_cupon.vendedor_id and p.estado = 'entregado') < coalesce(v_cupon.compras_min, 1) then
      v_msg_c := case when coalesce(v_cupon.compras_min, 1) = 1 then 'Ese cupón es para clientas que ya compraron en esta tienda'
                      else 'Ese cupón es para clientas que ya compraron ' || v_cupon.compras_min || ' veces o más en esta tienda' end;
    elsif v_cupon.primera_compra and exists (
          select 1 from public.compras c join public.pedidos p on p.compra_id = c.id
          where c.comprador_id = p_comprador and p.estado <> 'cancelado') then
      v_msg_c := 'Ese cupón es para tu primera compra';
    else
      update _benef x set aplica = true
      where (v_cupon.vendedor_id is null or x.vendedor_id = v_cupon.vendedor_id)
        and (v_cupon.planes is null or public.plan_vigente_de(x.vendedor_id) = any (v_cupon.planes));
      select coalesce(sum(x.b), 0) into v_base from _benef x where x.aplica;
      if v_base = 0 then
        v_msg_c := case when v_cupon.vendedor_id is not null then 'Ese cupón es de otra tienda' else 'Ese cupón no vale para estas tiendas' end;
      elsif v_base < v_cupon.minimo_gs then
        v_msg_c := 'Te faltan ' || replace(to_char(v_cupon.minimo_gs - v_base, 'FM999,999,999'), ',', '.') || ' Gs. para usar este cupón';
        update _benef set aplica = false where true;
      else
        v_monto := case when v_cupon.tipo = 'pct' then round(v_base * v_cupon.valor / 100) else least(v_cupon.valor, v_base) end;
        if v_cupon.tope_gs is not null then v_monto := least(v_monto, v_cupon.tope_gs); end if;
        v_share := case v_cupon.financia when 'pasamanos' then 1 when 'compartido' then v_cupon.pasamanos_pct / 100 else 0 end;
        -- Reparto proporcional a lo que suma cada tienda (el resto, a la última)
        v_resto := v_monto;
        select count(*) into v_n from _benef where aplica;
        v_i := 0;
        for r in select x.vendedor_id, x.b from _benef x where x.aplica order by x.b, x.vendedor_id loop
          v_i := v_i + 1;
          update _benef set cupon_gs = case when v_i = v_n then v_resto else round(v_monto * r.b::numeric / v_base) end
          where _benef.vendedor_id = r.vendedor_id;
          v_resto := v_resto - (select cupon_gs from _benef where _benef.vendedor_id = r.vendedor_id);
        end loop;
        update _benef set cupon_pm_gs = round(cupon_gs * v_share), cupon_vend_gs = cupon_gs - round(cupon_gs * v_share) where aplica;
        -- Lo de Pasamanos: motor de rentabilidad por tienda y presupuesto (sin aporte progresivo en la misma compra)
        if exists (select 1 from _benef where cupon_pm_gs > 0) then
          if public.pm_param('pm_activo', 1) = 0 then
            update _benef set cupon_pm_gs = 0 where true;
          else
            update _benef x set cupon_pm_gs = greatest(0, least(x.cupon_pm_gs, floor(
              ((x.b - x.cupon_vend_gs) * x.comision_pct / 100 / (1 + v_iva) - (x.b - x.cupon_vend_gs) * v_proc - v_costos - x.s * v_margen)
              / (1 - v_proc))))::bigint where true;
            v_disp := public.pm_presupuesto_disponible();
            select coalesce(sum(cupon_pm_gs), 0) into v_pm_total from _benef;
            if v_pm_total > v_disp then
              update _benef set cupon_pm_gs = floor(cupon_pm_gs * v_disp::numeric / v_pm_total)::bigint where true;
            end if;
          end if;
          select coalesce(sum(cupon_pm_gs), 0) into v_pm_total from _benef;
          if v_pm_total < (select coalesce(sum(round(cupon_gs * v_share)), 0) from _benef) then
            v_msg_c := case when v_pm_total = 0 and v_share = 1 then 'Ese cupón no está disponible ahora' else 'El cupón se aplicó en parte' end;
          end if;
          if v_pm_total > 0 then v_sin_aporte := true; end if;
        end if;
        update _benef set cupon_gs = cupon_vend_gs + cupon_pm_gs where true;
        if (select coalesce(sum(cupon_gs), 0) from _benef) = 0 then
          update _benef set aplica = false where true;
          if v_msg_c = '' then v_msg_c := 'Ese cupón no está disponible ahora'; end if;
        elsif v_msg_c = '' then
          v_msg_c := 'ok';
        end if;
      end if;
    end if;
  end if;

  -- Puntos Club (0046): 1 punto = Gs 1. Los respaldó la tienda que los dio; en cada tienda se usan hasta el
  -- 10% de su compra, con un saldo mínimo de 5.000 y una compra mínima de Gs 100.000. Solo los de esa tienda,
  -- salvo que el admin abra el canje a toda la plataforma (ajustes.club_pts_canje_global).
  if p_usar_puntos then
    if public.pm_param('club_pts_activo', 1) = 0 then
      v_msg_p := 'Los puntos no están disponibles ahora';
    elsif public.saldo_puntos(p_comprador) <= 0 then
      v_msg_p := 'Todavía no tenés puntos disponibles';
    else
      v_pts_monto := 0;
      v_msg_p := '';
      -- Puntos de Pasamanos (sin tienda: referidos y campañas propias) valen en cualquier tienda
      v_shared := public.club_puntos_compartidos(p_comprador);
      for r in select x.vendedor_id, x.b - x.cupon_gs as neto from _benef x order by x.b desc, x.vendedor_id loop
        if v_glob then
          v_own := 0;
          v_pts_saldo := public.club_puntos_disponibles(p_comprador, null) - v_pts_monto;
        else
          v_own := public.club_puntos_disponibles(p_comprador, r.vendedor_id) - v_shared;
          v_pts_saldo := v_own + v_shared - v_shared_usado;
        end if;
        if r.neto < public.pm_param('club_pts_compra_min_gs', 100000) then
          if v_msg_p = '' then v_msg_p := 'Los puntos se usan en compras desde Gs. ' || replace(to_char(public.pm_param('club_pts_compra_min_gs', 100000), 'FM999,999,999'), ',', '.') || ' por tienda'; end if;
        elsif v_pts_saldo < public.pm_param('club_pts_min_canje', 5000) then
          if v_msg_p = '' or v_msg_p like 'Los puntos se usan en compras%' then
            v_msg_p := case when v_glob or v_shared > 0 then 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos para usarlos'
                            else 'Necesitás al menos ' || replace(to_char(public.pm_param('club_pts_min_canje', 5000), 'FM999,999,999'), ',', '.') || ' puntos de esta tienda para usarlos' end;
          end if;
        else
          v_pts := least(v_pts_saldo, floor(r.neto * public.pm_param('club_pts_canje_pct', 10) / 100))::int;
          if v_pts > 0 then
            update _benef set puntos_gs = v_pts where _benef.vendedor_id = r.vendedor_id;
            v_pts_monto := v_pts_monto + v_pts;
            if not v_glob then v_shared_usado := v_shared_usado + greatest(0, v_pts - v_own); end if;
          end if;
        end if;
      end loop;
      if v_pts_monto > 0 then v_msg_p := 'ok'; end if;
      if v_msg_p = '' then v_msg_p := 'Los puntos no se pueden usar en esta compra'; end if;
      v_pts := v_pts_monto;
    end if;
  end if;

  if v_sin_aporte then update _benef set dp = 0 where true; end if;

  return query
  select x.vendedor_id, x.s, x.dv + x.cupon_vend_gs, x.b - x.cupon_vend_gs, x.dp, x.comision_pct,
         case when x.cupon_gs > 0 then v_cupon.id end, x.cupon_vend_gs, x.cupon_pm_gs, x.puntos_gs,
         case when v_pts_monto > 0 then round(v_pts * x.puntos_gs::numeric / v_pts_monto)::int else 0 end,
         v_msg_c, v_msg_p, v_sin_aporte
  from _benef x;
end;
$$;

-- public.crear_compra (última versión: 0047_club_cupones_referidos_avisos.sql)
create or replace function public.crear_compra(
  p_prendas uuid[],
  p_metodo_envio text,
  p_nombre text,
  p_telefono text,
  p_direccion jsonb,
  p_comprobante_path text,
  p_cupon text default null,
  p_usar_puntos boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tarifa public.tarifas_envio%rowtype;
  v_compra uuid;
  v_pedido uuid;
  v_subtotal bigint := 0;
  v_envio_total bigint := 0;
  v_descuento bigint := 0;
  v_aporte_total bigint := 0;
  v_cupon_total bigint := 0;
  v_puntos_total bigint := 0;
  v_puntos_cant int := 0;
  v_cupon_id uuid;
  v_s bigint; v_desc bigint; v_monto bigint; v_club bigint; v_neto bigint; v_dp bigint; v_com numeric; v_comision bigint; v_motivo text;
  v_no_disponibles int;
  v_depto text := coalesce(p_direccion ->> 'departamento', '');
  v_falta int;
  v_benv uuid;
  v_bonif bigint;
  v_ciudad text := coalesce(p_direccion ->> 'ciudad', '');
  v_anticipada text;
  v_cb_ben uuid;
  v_cb_pts int;
  r record;
  m record;
begin
  if v_uid is null then
    raise exception 'Tenés que iniciar sesión para comprar';
  end if;
  if p_prendas is null or array_length(p_prendas, 1) is null then
    raise exception 'El carrito está vacío';
  end if;
  p_prendas := array(select distinct x from unnest(p_prendas) as x);
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if coalesce(trim(p_telefono), '') = '' then
    raise exception 'Falta el número de celular';
  end if;

  select * into v_tarifa from public.tarifas_envio where codigo = p_metodo_envio and activo;
  if v_tarifa.codigo is null then
    raise exception 'Forma de entrega no válida';
  end if;

  perform 1 from public.prendas where id = any (p_prendas) for update;

  select count(*) into v_no_disponibles
  from unnest(p_prendas) as x(id)
  left join public.prendas p on p.id = x.id
  where p.id is null or p.estado <> 'activa' or p.stock < 1 or p.vendedor_id = v_uid
     or public.publicacion_vencida(p.vendedor_id, p.publicada_en)
     or public.vendedor_suspendido(p.vendedor_id);

  if v_no_disponibles > 0 then
    raise exception 'Alguna prenda del carrito ya no está disponible. Actualizá el carrito.';
  end if;

  if v_tarifa.mismo_departamento and exists (
    select 1 from public.prendas p join public.vendedores v on v.perfil_id = p.vendedor_id
    where p.id = any (p_prendas) and coalesce(v.departamento, '') <> v_depto
  ) then
    raise exception '% solo está disponible si el vendedor está en tu mismo departamento', v_tarifa.nombre;
  end if;

  -- Acceso anticipado Club (0044): esas prendas solo las compran socios hasta que termine
  if not coalesce((select club_socio from public.perfiles where id = v_uid), false) then
    select p.titulo into v_anticipada
    from public.prendas p
    where p.id = any (p_prendas) and public.club_anticipado_hasta(p.id) > now()
    limit 1;
    if v_anticipada is not null then
      raise exception '"%" está en acceso anticipado para socios del Club. Sumate gratis al Club o esperá a que se libere.', v_anticipada;
    end if;
  end if;

  -- Una compra a la vez toca presupuestos, cupones y puntos
  perform pg_advisory_xact_lock(hashtext('pasamanos_presupuesto_promos'));

  -- Cupón y puntos por tienda (mismo cálculo que el checkout)
  create temporary table if not exists _benef36 (
    vendedor_id uuid, s bigint, dv bigint, b bigint, dp bigint, comision_pct numeric, cupon_id uuid,
    cupon_vend_gs bigint, cupon_pm_gs bigint, puntos_gs bigint, puntos int, cupon_msg text, puntos_msg text, sin_aporte boolean
  ) on commit drop;
  delete from _benef36 where true;
  insert into _benef36 select * from public.beneficios_compra(p_prendas, v_uid, p_cupon, coalesce(p_usar_puntos, false));
  if coalesce(trim(p_cupon), '') <> '' and not exists (select 1 from _benef36 where cupon_id is not null) then
    raise exception '%', coalesce((select max(cupon_msg) from _benef36), 'El cupón no es válido');
  end if;
  -- Puntos: si al final no se pueden usar, la compra sigue sin ellos (el checkout ya lo mostró)

  insert into public.compras (comprador_id, subtotal_gs, envio_gs, total_gs, metodo_envio,
                              nombre_contacto, telefono, direccion, comprobante_path)
  values (v_uid, 0, 0, 0, p_metodo_envio, coalesce(p_nombre, ''), trim(p_telefono),
          coalesce(p_direccion, '{}'::jsonb), p_comprobante_path)
  returning id into v_compra;

  for r in select * from _benef36 loop
    create temporary table if not exists _cotizacion36 (
      prenda_id uuid, titulo text, talle text, foto text, precio bigint, pct numeric, descuento bigint,
      pm_pct numeric, pm_gs bigint, pm_motivo text, comision_pct numeric, monto_pct numeric, monto_gs bigint,
      club_pct numeric, club_gs bigint
    ) on commit drop;
    delete from _cotizacion36 where true;
    insert into _cotizacion36
    select c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.pm_motivo, c.comision_pct,
           c.monto_pct, c.monto_gs, c.club_pct, c.club_gs
    from public.cotizar_tienda(p_prendas, r.vendedor_id, v_uid, r.sin_aporte) c;

    select coalesce(sum(precio), 0), coalesce(sum(descuento + monto_gs + club_gs), 0), coalesce(sum(monto_gs), 0), coalesce(sum(club_gs), 0),
           coalesce(sum(pm_gs), 0), max(comision_pct), max(pm_motivo)
      into v_s, v_desc, v_monto, v_club, v_dp, v_com, v_motivo
    from _cotizacion36;
    v_desc := v_desc + r.cupon_vend_gs;            -- el cupón que pone la tienda también baja la base
    v_neto := v_s - v_desc;                         -- B: base de la comisión y de lo que cobra el vendedor
    v_comision := round(v_neto * v_com / 100);

    -- Envío que paga la tienda para socios del Club (0044): se descuenta de lo que cobra la tienda
    v_benv := null; v_bonif := 0;
    select e.beneficio_id, e.bonificado_gs into v_benv, v_bonif
    from public.club_envio_bonif(r.vendedor_id, v_uid, p_metodo_envio, v_neto, v_ciudad, v_depto) e;
    v_bonif := coalesce(v_bonif, 0);

    -- Cashback en puntos de la tienda (0046): sobre lo que el socio paga por sus productos; lo respalda la tienda
    v_cb_ben := null; v_cb_pts := 0;
    select c.beneficio_id, c.puntos into v_cb_ben, v_cb_pts
    from public.club_cashback(r.vendedor_id, v_uid, v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) c;
    v_cb_pts := coalesce(v_cb_pts, 0);

    insert into public.pedidos (compra_id, vendedor_id, subtotal_gs, descuento_gs, envio_gs, comision_gs, metodo_envio,
                                ciudad_destino, departamento_destino, aporte_pasamanos_gs, comision_pct, margen_gs, descuento_monto_gs,
                                club_gs, cupon_id, cupon_gs, cupon_pasamanos_gs, puntos_gs, puntos_usados,
                                envio_tienda_gs, envio_beneficio_id, cashback_pts, cashback_beneficio_id)
    values (v_compra, r.vendedor_id, v_neto, v_desc, v_tarifa.precio_gs, v_comision,
            p_metodo_envio, coalesce(p_direccion ->> 'ciudad', ''), v_depto, v_dp, v_com,
            round(v_comision / (1 + public.pm_param('pm_iva_pct', 10) / 100)
                  - (v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs) * public.pm_param('pm_procesamiento_pct', 0) / 100
                  - v_dp - r.cupon_pm_gs - public.pm_param('pm_costos_gs', 2500)),
            v_monto, v_club, r.cupon_id, r.cupon_vend_gs, r.cupon_pm_gs, r.puntos_gs, r.puntos,
            v_bonif, case when v_bonif > 0 then v_benv end, v_cb_pts, case when v_cb_pts > 0 then v_cb_ben end)
    returning id into v_pedido;

    insert into public.pedido_items (pedido_id, prenda_id, titulo, talle, foto, precio_gs, descuento_pct, descuento_gs,
                                     aporte_pasamanos_pct, aporte_pasamanos_gs, descuento_monto_pct, descuento_monto_gs,
                                     precio_lista_gs, descuento_individual_pct, club_pct, club_gs, campana_pct)
    select v_pedido, c.prenda_id, c.titulo, c.talle, c.foto, c.precio, c.pct, c.descuento, c.pm_pct, c.pm_gs, c.monto_pct, c.monto_gs,
           case when p.descuento_activo and p.descuento_pct > 0 then p.precio_lista_gs end,
           case when p.descuento_activo and p.descuento_pct > 0 then p.descuento_pct else 0 end,
           c.club_pct, c.club_gs,
           coalesce((select cp.pct from public.campana_prenda(p.id) cp), 0)
    from _cotizacion36 c join public.prendas p on p.id = c.prenda_id;

    if v_bonif > 0 then
      insert into public.club_beneficio_usos (beneficio_id, pedido_id, compra_id, comprador_id, vendedor_id, monto_gs)
      values (v_benv, v_pedido, v_compra, v_uid, r.vendedor_id, v_bonif)
      on conflict (beneficio_id, pedido_id) do nothing;
    end if;

    if v_cb_pts > 0 then
      insert into public.club_beneficio_usos (beneficio_id, pedido_id, compra_id, comprador_id, vendedor_id, monto_gs)
      values (v_cb_ben, v_pedido, v_compra, v_uid, r.vendedor_id, v_cb_pts)
      on conflict (beneficio_id, pedido_id) do nothing;
      -- Quedan pendientes: se liberan 7 días después de la entrega confirmada
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, restantes, pedido_id, compra_id, vendedor_id, origen, nota)
      values (v_uid, 'gana', v_cb_pts, v_cb_pts, v_pedido, v_compra, r.vendedor_id, 'cashback', 'Cashback Club');
    end if;

    -- Puntos usados en esta tienda: primero los que vencen antes
    if r.puntos > 0 then
      v_falta := r.puntos;
      for m in
        select id, restantes from public.puntos_movimientos
        where perfil_id = v_uid and tipo in ('gana', 'devuelve', 'ajuste') and restantes > 0 and not anulado and not bloqueado
          and disponible_en <= now() and (vence_en is null or vence_en > now())
          and (public.pm_param('club_pts_canje_global', 0) <> 0 or vendedor_id = r.vendedor_id or vendedor_id is null)
        order by (vendedor_id is null), vence_en nulls last, creado_en
        for update
      loop
        exit when v_falta <= 0;
        update public.puntos_movimientos set restantes = restantes - least(m.restantes, v_falta) where id = m.id;
        v_falta := v_falta - least(m.restantes, v_falta);
      end loop;
      if v_falta > 0 then raise exception 'No te alcanzan los puntos. Actualizá la página.'; end if;
      insert into public.puntos_movimientos (perfil_id, tipo, puntos, valor_gs, pedido_id, compra_id, vendedor_id, nota)
      values (v_uid, 'usa', -r.puntos, r.puntos_gs, v_pedido, v_compra, r.vendedor_id, 'Usados en una compra');
    end if;

    -- Presupuesto de Pasamanos: aporte progresivo o la parte del cupón que pone Pasamanos
    if v_dp + r.cupon_pm_gs > 0 then
      insert into public.promo_consumos (pedido_id, compra_id, vendedor_id, comprador_id, monto_gs)
      values (v_pedido, v_compra, r.vendedor_id, v_uid, v_dp + r.cupon_pm_gs);
    elsif v_motivo = 'margen' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('sin_margen', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s, 'descuento_vendedor_gs', v_desc, 'comision_gs', v_comision));
    elsif v_motivo = 'presupuesto' then
      insert into public.alertas_promocion (tipo, vendedor_id, compra_id, detalle)
      values ('presupuesto_agotado', r.vendedor_id, v_compra, jsonb_build_object('subtotal_gs', v_s));
    end if;

    if r.cupon_id is not null then
      insert into public.cupon_usos (cupon_id, compra_id, pedido_id, comprador_id, monto_gs, pasamanos_gs)
      values (r.cupon_id, v_compra, v_pedido, v_uid, r.cupon_vend_gs + r.cupon_pm_gs, r.cupon_pm_gs);
      v_cupon_id := r.cupon_id;
    end if;

    v_subtotal := v_subtotal + v_neto - v_dp - r.cupon_pm_gs - r.puntos_gs;   -- lo que paga el comprador por las prendas
    v_descuento := v_descuento + v_desc + v_dp + r.cupon_pm_gs + r.puntos_gs;
    v_aporte_total := v_aporte_total + v_dp;
    v_cupon_total := v_cupon_total + r.cupon_vend_gs + r.cupon_pm_gs;
    v_puntos_total := v_puntos_total + r.puntos_gs;
    v_puntos_cant := v_puntos_cant + r.puntos;
    v_envio_total := v_envio_total + v_tarifa.precio_gs - v_bonif;
  end loop;

  update public.compras
  set subtotal_gs = v_subtotal, descuento_gs = v_descuento, aporte_pasamanos_gs = v_aporte_total,
      envio_gs = v_envio_total, total_gs = v_subtotal + v_envio_total,
      cupon_id = v_cupon_id, cupon_gs = v_cupon_total, puntos_gs = v_puntos_total, puntos_usados = v_puntos_cant
  where id = v_compra;

  update public.ofertas
  set estado = 'comprada', compra_id = v_compra
  where comprador_id = v_uid and prenda_id = any (p_prendas)
    and estado = 'aceptada' and vence_en > now();

  update public.carritos
  set estado = 'comprado', compra_id = v_compra, cerrado_en = now(), actualizado_en = now()
  where comprador_id = v_uid and estado = 'abierto';

  perform set_config('app.sistema', 'si', true);
  perform set_config('app.motivo_stock', 'venta', true);
  update public.prendas
  set stock = stock - 1,
      estado = case when stock - 1 = 0 then 'reservada' else estado end
  where id = any (p_prendas);
  perform set_config('app.motivo_stock', '', true);

  return v_compra;
end;
$$;

-- public.pe_armar_rutas (última versión: 0060_envios_rutas.sql)
create or replace function public.pe_armar_rutas(p_fecha date, p_bloque text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bloques_pe;
  v_hoy date := public.pe_ahora_local()::date;
  v_clat numeric; v_clng numeric;
  v_n int; v_k int;
  v_max int := public.pe_param('pe_max_entregas_ruta', 12)::int;
  -- Valor máximo por ruta: el tope sin seguro, sin pasar el del nivel inicial (así cualquier conductor habilitado la puede tomar)
  v_tope bigint := least(public.pe_param('pe_tope_ruta_gs', 1000000)::bigint,
                         coalesce((select nullif(tope_ruta_gs, 0) from public.niveles_conductor where codigo = 'inicial'), 1000000000));
  v_cap_vol numeric; v_cap_peso numeric;
  cand record;
  v_ids uuid[] := '{}';
  v_vol numeric := 0; v_peso numeric := 0; v_val bigint := 0;
  v_rutas int := 0;
  v_ruta uuid;
  v_g text[] := '{}';
  i int;
begin
  if auth.uid() is not null and not public.es_admin() then raise exception 'Solo el admin'; end if;
  select * into b from public.bloques_pe where codigo = p_bloque;
  if not found then raise exception 'Bloque no válido'; end if;
  perform pg_advisory_xact_lock(hashtext('pe_rutas:' || p_fecha || ':' || p_bloque));

  -- Capacidad de referencia: el auto más grande (motos y autos), con su factor de ocupación
  select max(capacidad_litros * factor_ocupacion), max(peso_max_kg) into v_cap_vol, v_cap_peso
  from public.tipos_vehiculo where activo and clase in ('moto', 'auto') and codigo <> 'otro';

  create temp table if not exists _pe_cand (envio_id uuid, ang numeric, vol numeric, peso numeric, valor bigint, rn int, ord int) on commit drop;
  truncate _pe_cand;
  -- Envíos pagados de ese día que entran en el horario del bloque. Hoy también suma los atrasados.
  insert into _pe_cand (envio_id, vol, peso, valor)
    select e.id, e.largo_cm * e.ancho_cm * e.alto_cm / 1000.0, e.peso_kg, e.valor_declarado_gs
    from public.envios_pe e
    where e.estado = 'pagado' and e.ruta_id is null and e.dest_lat is not null
      and (e.retiro_fecha = p_fecha or (p_fecha = v_hoy and e.retiro_fecha < p_fecha))
      and (e.retiro_desde is null or e.retiro_desde < b.retiro_hasta)
      and (e.retiro_hasta is null or e.retiro_hasta > b.retiro_desde);
  select count(*) into v_n from _pe_cand;
  if v_n = 0 then return 0; end if;

  -- Barrido: ángulo de cada destino alrededor del centro de los retiros; se empieza después del hueco más grande
  select avg(e.retiro_lat), avg(e.retiro_lng) into v_clat, v_clng from public.envios_pe e join _pe_cand c on c.envio_id = e.id;
  update _pe_cand c set ang = atan2(e.dest_lat - v_clat, e.dest_lng - v_clng) from public.envios_pe e where e.id = c.envio_id;
  with s as (select envio_id, row_number() over (order by ang, envio_id) as rn from _pe_cand)
  update _pe_cand c set rn = s.rn from s where s.envio_id = c.envio_id;
  with s as (select rn, ang, lead(ang) over (order by rn) as nx from _pe_cand)
  select s.rn into v_k from s order by coalesce(s.nx, (select min(ang) from _pe_cand) + 2 * pi()) - s.ang desc, s.rn limit 1;
  update _pe_cand set ord = ((rn - (v_k + 1)) + v_n) % v_n where true;

  for cand in select * from _pe_cand order by ord loop
    if array_length(v_ids, 1) > 0 and (array_length(v_ids, 1) + 1 > v_max or v_vol + cand.vol > v_cap_vol
        or v_peso + cand.peso > v_cap_peso or v_val + cand.valor > v_tope) then
      v_g := v_g || array_to_string(v_ids, ',');
      v_ids := '{}'; v_vol := 0; v_peso := 0; v_val := 0;
    end if;
    v_ids := v_ids || cand.envio_id; v_vol := v_vol + cand.vol; v_peso := v_peso + cand.peso; v_val := v_val + cand.valor;
  end loop;
  if array_length(v_ids, 1) > 0 then v_g := v_g || array_to_string(v_ids, ','); end if;

  for i in 1 .. coalesce(array_length(v_g, 1), 0) loop
    insert into public.rutas_pe (fecha, bloque) values (p_fecha, p_bloque) returning id into v_ruta;
    update public.envios_pe set ruta_id = v_ruta, bloque = p_bloque, actualizado_en = now()
      where id = any (string_to_array(v_g[i], ',')::uuid[]);
    perform public.pe_log(e.id, e.estado, 'ruta', 'Agrupado en la ruta ' || (select codigo from public.rutas_pe where id = v_ruta), 'sistema', false)
      from public.envios_pe e where e.ruta_id = v_ruta;
    perform public.pe_construir_ruta(v_ruta);
    perform public.pe_decidir_ruta(v_ruta);
    v_rutas := v_rutas + 1;
  end loop;
  perform public.pe_auditar('ruta', p_fecha || ':' || p_bloque, 'rutas_armadas', jsonb_build_object('rutas', v_rutas, 'envios', v_n));
  return v_rutas;
end;
$$;

-- public.pe_guardar_tarifas (última versión: 0059_envios_solicitudes_pagos.sql)
create or replace function public.pe_guardar_tarifas(p_tramos jsonb, p_categorias jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  if p_tramos is not null and jsonb_typeof(p_tramos) = 'array' then
    if jsonb_array_length(p_tramos) = 0 then raise exception 'Tiene que haber al menos un tramo'; end if;
    delete from public.tarifas_pe where true;
    for r in select * from jsonb_array_elements(p_tramos) loop
      if public.pe_num(r, 'hasta_km') is null or public.pe_num(r, 'hasta_km') <= 0 or public.pe_num(r, 'precio_gs') is null then
        raise exception 'Tramo no válido';
      end if;
      insert into public.tarifas_pe (hasta_km, precio_gs) values (public.pe_num(r, 'hasta_km'), public.pe_num(r, 'precio_gs')::bigint)
      on conflict (hasta_km) do update set precio_gs = excluded.precio_gs;
    end loop;
  end if;
  if p_categorias is not null and jsonb_typeof(p_categorias) = 'array' then
    for r in select * from jsonb_array_elements(p_categorias) loop
      -- alto valor, restringido y prohibido no se habilitan desde acá (necesitan seguro y procedimiento)
      update public.categorias_pe set habilitada = coalesce((r ->> 'habilitada')::boolean, false) and clase in ('estandar', 'especial')
      where id = r ->> 'id';
    end loop;
  end if;
  perform public.pe_auditar('parametro', 'tarifas_pe', 'guardado', jsonb_build_object('tramos', p_tramos, 'categorias', p_categorias));
end;
$$;

