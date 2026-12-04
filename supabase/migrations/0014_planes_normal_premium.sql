-- Pasamanos · Dos suscripciones: Normal y Premium (además de Free)
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0011 y 0012 antes.
--
-- Pedido de Riccardo (2026-12-04):
--   Free     Gs. 0         20%  (código interno 'ninguno')
--   Normal   Gs. 150.000   15%  tienda propia + inventario          (código interno 'emprende')
--   Premium  Gs. 300.000   10%  todo: punto de venta, caja, clientes, tendencias, sale primero
--                               y trae la prueba gratis de 15 días       (código interno 'pro')
--   Business queda oculto: quien lo tenga lo conserva hasta que venza.
-- Todo (precios, comisiones, qué incluye cada plan, cuál se muestra y cuál tiene la prueba gratis)
-- se edita en Admin → Planes. Los días de la prueba son el ajuste `dias_prueba`.

select set_config('app.sistema', 'si', false);

alter table public.planes
  add column if not exists visible boolean not null default true,   -- se ofrece al elegir suscripción
  add column if not exists prueba boolean not null default false,   -- este plan trae la prueba gratis
  add column if not exists descripcion text not null default '';    -- frase corta para la pantalla de planes

-- Solo cambiamos los planes que siguen con los valores de 0011 (no pisa lo que el admin ya editó)
update public.planes set
  nombre = 'Normal', precio_gs = 150000, comision_pct = 15, max_productos = 100, max_destacados = 3,
  muestra_tienda = true, inventario = true, punto_venta = false, destaca = false, tendencias = false,
  vence_publicacion = false, visible = true, prueba = false,
  descripcion = 'Tu tienda online con inventario para vender en Pasamanos'
where codigo = 'emprende' and nombre = 'Emprende';

update public.planes set
  nombre = 'Premium', precio_gs = 300000, comision_pct = 10, max_productos = null, max_destacados = 30,
  muestra_tienda = true, inventario = true, punto_venta = true, destaca = true, tendencias = true,
  vence_publicacion = false, visible = true, prueba = true,
  descripcion = 'Todo Pasamanos Negocios: punto de venta, caja y clientes para tu local'
where codigo = 'pro' and nombre = 'Pro';

update public.planes set visible = false, prueba = false
where codigo = 'business' and nombre = 'Business';

update public.planes set descripcion = 'Para vender lo que ya no usás'
where codigo = 'ninguno' and descripcion = '';

-- Prueba gratis: 15 días (si seguía en los 30 de 0011)
insert into public.ajustes (clave, valor) values ('dias_prueba', 15)
on conflict (clave) do update set valor = 15 where public.ajustes.valor = 30;

-- La prueba activa el plan marcado con `prueba` (hoy Premium)
create or replace function public.activar_prueba()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_dias int := public.ajuste('dias_prueba', 15)::int;
  v_plan text;
  v_v public.vendedores;
  v_hasta timestamptz;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_v from public.vendedores where perfil_id = v_uid for update;
  if not found then raise exception 'Primero registrá tu tienda'; end if;
  if v_v.prueba_usada_en is not null then raise exception 'Ya usaste tu prueba gratis'; end if;
  if public.plan_vigente(v_v.plan, v_v.plan_vence_en) <> 'ninguno' then
    raise exception 'Tu tienda ya tiene un plan activo';
  end if;
  select codigo into v_plan from public.planes
  where prueba and codigo <> 'ninguno' order by orden limit 1;
  if v_plan is null or v_dias < 1 then raise exception 'Por ahora no hay prueba gratis'; end if;

  v_hasta := now() + make_interval(days => v_dias);
  perform set_config('app.sistema', 'si', true);
  update public.vendedores
  set plan = v_plan, plan_vence_en = v_hasta, prueba_usada_en = now()
  where perfil_id = v_uid;
  return v_hasta;
end;
$$;

-- Solo se puede pedir un plan visible (o renovar el que uno ya tiene, aunque esté oculto)
create or replace function public.solicitar_suscripcion(p_plan text, p_comprobante_path text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_monto bigint;
  v_id uuid;
  v_v public.vendedores;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_v from public.vendedores where perfil_id = v_uid;
  if not found then raise exception 'Primero registrá tu tienda'; end if;
  if p_plan not in ('emprende', 'pro', 'business') then raise exception 'Plan no válido'; end if;
  if not exists (select 1 from public.planes where codigo = p_plan and visible)
     and public.plan_vigente(v_v.plan, v_v.plan_vence_en) <> p_plan then
    raise exception 'Ese plan ya no está disponible';
  end if;
  if p_comprobante_path is null or p_comprobante_path not like v_uid::text || '/%' then
    raise exception 'Falta el comprobante de la transferencia';
  end if;
  if exists (select 1 from public.pagos_suscripcion where vendedor_id = v_uid and estado = 'en_revision') then
    raise exception 'Ya tenés un pago en revisión. Te avisamos apenas lo validemos.';
  end if;

  select precio_gs into v_monto from public.planes where codigo = p_plan;

  insert into public.pagos_suscripcion (vendedor_id, plan, monto_gs, comprobante_path)
  values (v_uid, p_plan, v_monto, p_comprobante_path)
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function public.activar_prueba() to authenticated;
grant execute on function public.solicitar_suscripcion(text, text) to authenticated;

select set_config('app.sistema', '', false);
