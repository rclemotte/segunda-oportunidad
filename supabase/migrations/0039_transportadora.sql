-- Pasamanos · Panel de transportadora (Multienvíos) y retiros automáticos · tanda 1
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Necesita la 0037 (confirmación de entrega) y la 0038 (Multienvíos).
--
-- Qué hace:
--   1. Transportadoras y su equipo: tabla transportadoras (arranca con Multienvíos) y
--      transportadora_usuarios con 6 funciones: administrador, operador, sucursal, retiros,
--      repartidor y supervisor. Cada persona ve SOLO los envíos de su empresa.
--   2. Envíos: cuando el admin aprueba el pago de un pedido por Multienvíos se crea el envío
--      (código PM000123) en "preparando" y se le pide al vendedor que arme el paquete.
--      Recién cuando el vendedor marca "paquete listo" se genera la solicitud de retiro,
--      con fecha calculada por el calendario, y aparece en el panel de la transportadora.
--   3. Calendario logístico: hora de corte (12:00), sábados, domingos y feriados editables
--      en Admin → Envíos → Calendario. Zona horaria America/Asuncion.
--   4. Estados del envío (solicitud recibida → … → entregado, más fallida, retrasado,
--      extraviado, dañado, devuelto), cada cambio con usuario, fecha, nota y evidencia,
--      y avisos automáticos a comprador, vendedor y equipo.
--   5. Al marcar "entregado", la transportadora sube una foto o carga el código de 6 dígitos
--      del comprador: entra en el circuito de confirmación de la 0037 (recordatorios, plazo de
--      revisión, liberación del saldo). Retirar el paquete NO cuenta como entrega.
--   6. Importación masiva de estados (CSV) sin duplicar: si el estado ya es el mismo, no hace nada.
--   7. Datos completos del remitente (barrio, número, horarios, instrucciones, punto en el mapa)
--      y de las sucursales (punto en el mapa, horarios, servicios, restricciones).
--   8. Plazo de revisión: avisos al comprador a los 30 y 50 minutos (ajustes ent_rev_aviso_*).
--   9. Tarifa de Multienvíos a Gs. 35.000 (hasta 5 kg; más pesado queda "a cotizar").
--
-- Para darle acceso a alguien de Multienvíos: Admin → Envíos → Transportadoras → agregar por email
-- (la persona tiene que tener cuenta en Pasamanos).

-- ─────────────────────────────────────────────────────────────
-- 1) Transportadoras y su equipo
-- ─────────────────────────────────────────────────────────────
create table if not exists public.transportadoras (
  id text primary key,
  nombre text not null,
  telefono text,
  email text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
insert into public.transportadoras (id, nombre, telefono)
values ('multienvios', 'Multienvíos', '0972 719 000')
on conflict (id) do nothing;

create table if not exists public.transportadora_usuarios (
  perfil_id uuid primary key references public.perfiles (id) on delete cascade,
  transportadora_id text not null references public.transportadoras (id) on delete cascade,
  subrol text not null default 'operador'
    check (subrol in ('admin', 'operador', 'sucursal', 'retiros', 'repartidor', 'supervisor')),
  sucursal_id text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  creado_por uuid references public.perfiles (id)
);
create index if not exists transportadora_usuarios_tr_idx on public.transportadora_usuarios (transportadora_id);

-- ¿De qué transportadora es el usuario actual? (null si no es de ninguna)
create or replace function public.tr_mia()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.transportadora_id from public.transportadora_usuarios u
  join public.transportadoras t on t.id = u.transportadora_id and t.activo
  where u.perfil_id = auth.uid() and u.activo;
$$;

create or replace function public.tr_subrol()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.subrol from public.transportadora_usuarios u where u.perfil_id = auth.uid() and u.activo;
$$;

-- Qué puede hacer cada función. Acciones: ver, estado:<estado>, guia, paquete, equipo
create or replace function public.tr_puede(p_accion text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sub text := public.tr_subrol();
  v_estado text := case when p_accion like 'estado:%' then substr(p_accion, 8) end;
begin
  if public.tr_mia() is null or v_sub is null then return false; end if;
  if v_sub in ('admin', 'supervisor', 'operador') then
    return p_accion <> 'equipo' or v_sub = 'admin';
  end if;
  if p_accion = 'ver' then return true; end if;
  if v_sub = 'retiros' then
    return p_accion in ('paquete')
      or v_estado in ('retiro_programado', 'retiro_iniciado', 'retirado', 'retrasado', 'entrega_fallida');
  elsif v_sub = 'sucursal' then
    return p_accion in ('guia', 'paquete')
      or v_estado in ('retirado', 'en_agencia', 'en_transito', 'en_agencia_destino', 'disponible_retiro',
                      'entregado', 'entrega_fallida', 'retrasado', 'danado', 'devuelto');
  elsif v_sub = 'repartidor' then
    return v_estado in ('en_reparto', 'entregado', 'entrega_fallida', 'retrasado');
  end if;
  return false;
end;
$$;

alter table public.transportadoras enable row level security;
drop policy if exists transportadoras_ver on public.transportadoras;
create policy transportadoras_ver on public.transportadoras for select
  using (public.es_logistica() or id = public.tr_mia());
drop policy if exists transportadoras_admin on public.transportadoras;
create policy transportadoras_admin on public.transportadoras for all
  using (public.es_admin()) with check (public.es_admin());
grant select on public.transportadoras to authenticated;
grant insert, update on public.transportadoras to authenticated;

alter table public.transportadora_usuarios enable row level security;
drop policy if exists transportadora_usuarios_ver on public.transportadora_usuarios;
create policy transportadora_usuarios_ver on public.transportadora_usuarios for select
  using (public.es_admin() or perfil_id = auth.uid() or (transportadora_id = public.tr_mia() and public.tr_puede('equipo')));
grant select on public.transportadora_usuarios to authenticated;

-- Agregar / cambiar / quitar personas del equipo (admin de Pasamanos o administrador de la transportadora)
create or replace function public.tr_guardar_usuario(p_email text, p_subrol text, p_transportadora text default null, p_activo boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tr text;
  v_perfil uuid;
begin
  if public.es_admin() then
    v_tr := coalesce(p_transportadora, 'multienvios');
  elsif public.tr_puede('equipo') then
    v_tr := public.tr_mia();
  else
    raise exception 'Solo el administrador';
  end if;
  if p_subrol not in ('admin', 'operador', 'sucursal', 'retiros', 'repartidor', 'supervisor') then
    raise exception 'Función no válida';
  end if;
  select id into v_perfil from public.perfiles where lower(email) = lower(trim(p_email));
  if v_perfil is null then raise exception 'No hay ninguna cuenta con ese email: que se registre primero en Pasamanos'; end if;
  if exists (select 1 from public.transportadora_usuarios where perfil_id = v_perfil and transportadora_id <> v_tr)
     and not public.es_admin() then
    raise exception 'Esa persona ya pertenece a otra transportadora';
  end if;
  insert into public.transportadora_usuarios (perfil_id, transportadora_id, subrol, activo, creado_por)
  values (v_perfil, v_tr, p_subrol, coalesce(p_activo, true), auth.uid())
  on conflict (perfil_id) do update set transportadora_id = excluded.transportadora_id, subrol = excluded.subrol, activo = excluded.activo;
end;
$$;

create or replace function public.tr_equipo(p_transportadora text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tr text := case when public.es_admin() then coalesce(p_transportadora, 'multienvios') else public.tr_mia() end;
begin
  if not (public.es_admin() or public.tr_puede('equipo')) then raise exception 'Solo el administrador'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('perfil_id', u.perfil_id, 'nombre', p.nombre, 'email', p.email,
      'subrol', u.subrol, 'activo', u.activo, 'creado_en', u.creado_en) order by u.creado_en)
    from public.transportadora_usuarios u join public.perfiles p on p.id = u.perfil_id
    where u.transportadora_id = v_tr
  ), '[]'::jsonb);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) Calendario logístico (America/Asuncion)
-- ─────────────────────────────────────────────────────────────
insert into public.ajustes (clave, valor) values
  ('log_corte_hora', 12),        -- solicitudes después de esta hora → siguiente día operativo
  ('log_retira_sabado', 1),      -- 1 = la transportadora retira los sábados
  ('log_retira_domingo', 0),
  ('log_peso_max_kg', 5),        -- hasta este peso vale la tarifa fija; más pesado queda "a cotizar"
  ('ent_rev_aviso_1_min', 30),   -- avisos al comprador durante el plazo de revisión
  ('ent_rev_aviso_2_min', 50)
on conflict (clave) do nothing;

-- Tarifa de Multienvíos: Gs. 35.000 por paquete hasta ~5 kg (decisión de Riccardo, 11/12/2026).
-- Solo cambia si sigue en 30.000 (si ya la editaron desde Admin → Envíos, no la pisa).
update public.tarifas_envio set precio_gs = 35000
where aliado = 'multienvios' and precio_gs = 30000;

create table if not exists public.feriados (
  fecha date primary key,
  nombre text not null,
  tipo text not null default 'feriado' check (tipo in ('feriado', 'cierre'))
);
alter table public.feriados enable row level security;
drop policy if exists feriados_ver on public.feriados;
create policy feriados_ver on public.feriados for select using (true);
drop policy if exists feriados_admin on public.feriados;
create policy feriados_admin on public.feriados for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.feriados to authenticated;

-- Feriados nacionales (fechas originales de la ley; si el Ejecutivo traslada alguno, se corrige en el admin)
insert into public.feriados (fecha, nombre) values
  ('2026-12-25', 'Navidad'),
  ('2027-01-01', 'Año Nuevo'),
  ('2027-03-01', 'Día de los Héroes'),
  ('2027-03-25', 'Jueves Santo'),
  ('2027-03-26', 'Viernes Santo'),
  ('2027-05-01', 'Día de los Trabajadores'),
  ('2027-05-14', 'Independencia Nacional'),
  ('2027-05-15', 'Independencia Nacional'),
  ('2027-06-12', 'Paz del Chaco'),
  ('2027-06-20', 'Jura de la Constitución'),
  ('2027-08-15', 'Fundación de Asunción'),
  ('2027-09-29', 'Batalla de Boquerón'),
  ('2027-12-08', 'Virgen de Caacupé'),
  ('2027-12-25', 'Navidad')
on conflict (fecha) do nothing;

create or replace function public.log_dia_operativo(p_dia date)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (select 1 from public.feriados f where f.fecha = p_dia)
    and case extract(dow from p_dia)
          when 6 then public.ent_param('log_retira_sabado', 1) <> 0
          when 0 then public.ent_param('log_retira_domingo', 0) <> 0
          else true end;
$$;

-- Próximo día de retiro para una solicitud hecha en p_desde
create or replace function public.log_proximo_retiro(p_desde timestamptz default now())
returns date
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_local timestamp := p_desde at time zone 'America/Asuncion';
  v_dia date := v_local::date;
  v_i int := 0;
begin
  if extract(hour from v_local) + extract(minute from v_local) / 60.0 >= public.ent_param('log_corte_hora', 12) then
    v_dia := v_dia + 1;
  end if;
  while not public.log_dia_operativo(v_dia) and v_i < 30 loop
    v_dia := v_dia + 1;
    v_i := v_i + 1;
  end loop;
  return v_dia;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) Remitente y sucursales: datos completos
-- ─────────────────────────────────────────────────────────────
alter table public.vendedores_privado add column if not exists barrio_retiro text not null default '';
alter table public.vendedores_privado add column if not exists numero_retiro text not null default '';
alter table public.vendedores_privado add column if not exists horarios_retiro text not null default '';
alter table public.vendedores_privado add column if not exists instrucciones_retiro text not null default '';
alter table public.vendedores_privado add column if not exists lat_retiro numeric;
alter table public.vendedores_privado add column if not exists lng_retiro numeric;
alter table public.vendedores_privado add column if not exists sucursal_despacho text;

alter table public.sucursales_envio add column if not exists lat numeric;
alter table public.sucursales_envio add column if not exists lng numeric;
alter table public.sucursales_envio add column if not exists horarios text not null default '';
alter table public.sucursales_envio add column if not exists recibe_paquetes boolean not null default true;
alter table public.sucursales_envio add column if not exists entrega_mostrador boolean not null default true;
alter table public.sucursales_envio add column if not exists retiro_domicilio boolean not null default false;
alter table public.sucursales_envio add column if not exists entrega_domicilio boolean not null default false;
alter table public.sucursales_envio add column if not exists cobertura text not null default '';
alter table public.sucursales_envio add column if not exists restricciones text not null default '';
grant update on public.sucursales_envio to authenticated;  -- la política sucursales_envio_admin limita a admins

-- ─────────────────────────────────────────────────────────────
-- 4) Envíos y su historial
-- ─────────────────────────────────────────────────────────────
create sequence if not exists public.envios_numero_seq start 1001;

create table if not exists public.envios (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('PM' || lpad(nextval('public.envios_numero_seq')::text, 6, '0')),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  tipo text not null default 'ida' check (tipo in ('ida', 'devolucion')),
  transportadora_id text not null references public.transportadoras (id),
  modalidad text not null check (modalidad in ('domicilio', 'sucursal')),
  estado text not null default 'preparando' check (estado in (
    'preparando', 'solicitud_recibida', 'retiro_programado', 'retiro_iniciado', 'retirado', 'en_agencia',
    'en_transito', 'en_agencia_destino', 'disponible_retiro', 'en_reparto', 'entregado', 'entrega_fallida',
    'retrasado', 'extraviado', 'danado', 'devuelto', 'cancelado')),
  estado_desde timestamptz not null default now(),
  sucursal_destino_id text,
  guia_transportadora text,
  retiro_programado_para date,
  paquete_listo_en timestamptz,
  retirado_en timestamptz,
  entregado_en timestamptz,
  cantidad_paquetes int not null default 1 check (cantidad_paquetes between 1 and 20),
  cantidad_prendas int not null default 1,
  categoria text not null default 'Ropa, calzado y accesorios',
  peso_estimado_kg numeric,
  peso_confirmado_kg numeric,
  dimensiones_estimadas text,
  dimensiones_confirmadas text,
  valor_declarado_gs bigint not null default 0,
  importe_productos_gs bigint not null default 0,
  tarifa_gs bigint not null default 0,
  a_cotizar boolean not null default false,
  fotos_embalaje text[] not null default '{}',
  observaciones text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (pedido_id, tipo)
);
create index if not exists envios_tr_estado_idx on public.envios (transportadora_id, estado, estado_desde);
create unique index if not exists envios_guia_unica on public.envios (transportadora_id, guia_transportadora)
  where guia_transportadora is not null;

create table if not exists public.envio_eventos (
  id bigserial primary key,
  envio_id uuid not null references public.envios (id) on delete cascade,
  estado text,
  tipo text not null default 'estado',   -- estado · guia · paquete · aviso · nota
  actor uuid,
  actor_rol text not null,               -- vendedor · transportadora:<función> · logistica · admin · sistema
  origen text not null default 'panel' check (origen in ('panel', 'csv', 'api', 'sistema')),
  nota text,
  evidencia text[] not null default '{}',
  creado_en timestamptz not null default now()
);
create index if not exists envio_eventos_envio_idx on public.envio_eventos (envio_id, creado_en);

-- ¿El usuario actual puede ver este envío?
create or replace function public.envio_visible(p_envio uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.envios e
    join public.pedidos p on p.id = e.pedido_id
    join public.compras c on c.id = p.compra_id
    where e.id = p_envio and (
      public.es_logistica()
      or p.vendedor_id = auth.uid()
      or c.comprador_id = auth.uid()
      or (e.transportadora_id = public.tr_mia() and e.estado <> 'preparando')
    )
  );
$$;

alter table public.envios enable row level security;
drop policy if exists envios_ver on public.envios;
create policy envios_ver on public.envios for select using (public.envio_visible(id));
grant select on public.envios to authenticated;

alter table public.envio_eventos enable row level security;
drop policy if exists envio_eventos_ver on public.envio_eventos;
create policy envio_eventos_ver on public.envio_eventos for select using (public.envio_visible(envio_id));
grant select on public.envio_eventos to authenticated;

-- Fotos del embalaje y evidencias de la transportadora (privado)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('envios', 'envios', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "envios: subir en su carpeta" on storage.objects;
create policy "envios: subir en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'envios' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "envios: ver" on storage.objects;
create policy "envios: ver" on storage.objects for select to authenticated
  using (bucket_id = 'envios' and (
    (storage.foldername(name))[1] = auth.uid()::text or public.es_logistica()
    or exists (select 1 from public.envios e where e.transportadora_id = public.tr_mia()
               and (name = any (e.fotos_embalaje) or exists (select 1 from public.envio_eventos ev where ev.envio_id = e.id and name = any (ev.evidencia))))
    or exists (select 1 from public.envios e join public.pedidos p on p.id = e.pedido_id
               where p.vendedor_id = auth.uid() and name = any (e.fotos_embalaje))
  ));

-- Nombres de los estados (para avisos)
create or replace function public.envio_estado_nombre(p_estado text)
returns text
language sql
immutable
as $$
  select case p_estado
    when 'preparando' then 'Preparando paquete'
    when 'solicitud_recibida' then 'Solicitud de retiro recibida'
    when 'retiro_programado' then 'Retiro programado'
    when 'retiro_iniciado' then 'Retiro en camino'
    when 'retirado' then 'Paquete retirado'
    when 'en_agencia' then 'Recibido en agencia'
    when 'en_transito' then 'En tránsito'
    when 'en_agencia_destino' then 'En agencia de destino'
    when 'disponible_retiro' then 'Disponible para retirar'
    when 'en_reparto' then 'En reparto'
    when 'entregado' then 'Entregado'
    when 'entrega_fallida' then 'Entrega fallida'
    when 'retrasado' then 'Retrasado'
    when 'extraviado' then 'Extraviado'
    when 'danado' then 'Dañado'
    when 'devuelto' then 'Devuelto'
    when 'cancelado' then 'Cancelado'
    else p_estado end;
$$;

create or replace function public.envio_log(p_envio uuid, p_estado text, p_tipo text, p_nota text,
                                            p_evidencia text[] default '{}', p_origen text default 'panel')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
begin
  v_rol := case
    when auth.uid() is null then 'sistema'
    when public.es_admin() then 'admin'
    when public.tr_mia() is not null then 'transportadora:' || coalesce(public.tr_subrol(), '')
    when public.es_logistica() then 'logistica'
    else 'vendedor' end;
  insert into public.envio_eventos (envio_id, estado, tipo, actor, actor_rol, origen, nota, evidencia)
  values (p_envio, p_estado, p_tipo, auth.uid(), v_rol, coalesce(p_origen, 'panel'), nullif(trim(coalesce(p_nota, '')), ''), coalesce(p_evidencia, '{}'));
end;
$$;

-- Avisar a todo el equipo de una transportadora
create or replace function public.notificar_transportadora(p_tr text, p_titulo text, p_texto text, p_ruta text, p_pedido uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notificaciones (usuario_id, titulo, texto, ruta, pedido_id)
  select perfil_id, p_titulo, p_texto, p_ruta, p_pedido
  from public.transportadora_usuarios where transportadora_id = p_tr and activo
    and subrol in ('admin', 'operador', 'supervisor', 'retiros');
$$;

-- Crear el envío al aprobarse el pago (solo formas de envío de un aliado)
create or replace function public.envio_crear(p_pedido uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  c public.compras;
  t public.tarifas_envio;
  v_id uuid;
begin
  select * into p from public.pedidos where id = p_pedido;
  select * into t from public.tarifas_envio where codigo = p.metodo_envio;
  if p.id is null or t.aliado is null or not exists (select 1 from public.transportadoras where id = t.aliado) then
    return null;
  end if;
  select * into c from public.compras where id = p.compra_id;
  insert into public.envios (pedido_id, transportadora_id, modalidad, sucursal_destino_id, cantidad_prendas,
                             valor_declarado_gs, importe_productos_gs, tarifa_gs)
  values (p.id, t.aliado, case when t.requiere_sucursal then 'sucursal' else 'domicilio' end,
          c.direccion ->> 'sucursal_id',
          greatest(1, (select count(*) from public.pedido_items i where i.pedido_id = p.id)::int),
          p.subtotal_gs, p.subtotal_gs - coalesce(p.descuento_gs, 0), p.envio_gs)
  on conflict (pedido_id, tipo) do nothing
  returning id into v_id;
  if v_id is not null then
    perform public.envio_log(v_id, 'preparando', 'estado', 'Pago confirmado: se pide al vendedor que prepare el paquete', '{}', 'sistema');
    perform public.notificar(p.vendedor_id, '¡Vendiste! Prepará el paquete',
      'Armá el paquete y marcá "Paquete listo": recién ahí pedimos el retiro a ' || (select nombre from public.transportadoras where id = t.aliado) || '.',
      '/vender/ventas/' || p.id, p.id, true);
  end if;
  return v_id;
end;
$$;

create or replace function public.pedidos_envio_al_aprobar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'coordinar_vendedor' and old.estado is distinct from 'coordinar_vendedor' then
    perform public.envio_crear(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists pedidos_envio_al_aprobar on public.pedidos;
create trigger pedidos_envio_al_aprobar
  after update of estado on public.pedidos
  for each row execute function public.pedidos_envio_al_aprobar();

-- Pedidos por Multienvíos que ya estaban pagados y sin despachar
do $$
declare r record;
begin
  for r in
    select p.id from public.pedidos p join public.tarifas_envio t on t.codigo = p.metodo_envio
    where t.aliado is not null and p.estado in ('coordinar_vendedor', 'coordinar_comprador', 'generar_envio')
      and not exists (select 1 from public.envios e where e.pedido_id = p.id)
  loop
    perform public.envio_crear(r.id);
  end loop;
end $$;

-- El vendedor confirma que el paquete está listo → solicitud de retiro automática
create or replace function public.paquete_listo(p_pedido uuid, p_paquetes int, p_peso_kg numeric, p_dimensiones text,
                                                p_fotos text[] default '{}', p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  e public.envios;
  vp public.vendedores_privado;
  v_fecha date;
  v_cotizar boolean;
  v_fotos text[] := coalesce(p_fotos, '{}');
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null or p.vendedor_id <> auth.uid() then raise exception 'Esta venta no es tuya'; end if;
  if p.estado in ('pago_en_revision', 'entregado', 'cancelado') then raise exception 'Esta venta no está para despachar'; end if;
  select * into e from public.envios where pedido_id = p_pedido and tipo = 'ida' for update;
  if e.id is null then
    perform public.envio_crear(p_pedido);
    select * into e from public.envios where pedido_id = p_pedido and tipo = 'ida' for update;
  end if;
  if e.id is null then raise exception 'Esta venta no se envía por transportadora'; end if;
  if e.estado <> 'preparando' then raise exception 'El retiro ya fue solicitado'; end if;
  select * into vp from public.vendedores_privado where perfil_id = auth.uid();
  if coalesce(trim(vp.direccion_retiro), '') = '' or coalesce(trim(vp.horarios_retiro), '') = '' then
    raise exception 'Completá tu dirección y horarios de retiro en Mis datos';
  end if;
  if p_peso_kg is null or p_peso_kg <= 0 or p_peso_kg > 100 then raise exception 'Indicá el peso aproximado del paquete'; end if;
  if exists (select 1 from unnest(v_fotos) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;

  v_fecha := public.log_proximo_retiro(now());
  v_cotizar := p_peso_kg > public.ent_param('log_peso_max_kg', 5);
  update public.envios set
    estado = 'solicitud_recibida', estado_desde = now(), paquete_listo_en = now(),
    retiro_programado_para = v_fecha,
    cantidad_paquetes = greatest(1, coalesce(p_paquetes, 1)),
    peso_estimado_kg = p_peso_kg,
    dimensiones_estimadas = nullif(trim(coalesce(p_dimensiones, '')), ''),
    fotos_embalaje = v_fotos,
    observaciones = nullif(trim(coalesce(p_nota, '')), ''),
    a_cotizar = v_cotizar,
    actualizado_en = now()
  where id = e.id;

  -- El pedido deja de esperar coordinación manual
  update public.pedidos set
    estado = case when estado in ('coordinar_vendedor', 'coordinar_comprador') then 'generar_envio' else estado end,
    horario_vendedor = coalesce(nullif(horario_vendedor, ''), vp.horarios_retiro)
  where id = p_pedido;

  perform public.envio_log(e.id, 'solicitud_recibida', 'estado',
    'Paquete listo. Retiro para el ' || to_char(v_fecha, 'DD/MM/YYYY') || case when v_cotizar then ' · más de ' || public.ent_param('log_peso_max_kg', 5) || ' kg: a cotizar' else '' end,
    v_fotos);
  perform public.notificar_transportadora(e.transportadora_id, 'Nueva solicitud de retiro ' || e.codigo,
    'Retiro para el ' || to_char(v_fecha, 'DD/MM/YYYY') || '.', '/transportadora?q=' || e.codigo, p_pedido);
  perform public.notificar(p.vendedor_id, 'Retiro solicitado',
    'Pasan a retirar el paquete el ' || to_char(v_fecha, 'DD/MM/YYYY') || '. Identificalo con el código ' || e.codigo || '.',
    '/vender/ventas/' || p.id, p.id, true);
  perform public.notificar(public.ent_comprador(p_pedido), 'Tu compra ya está preparada',
    'El vendedor preparó tu paquete. Lo retiran el ' || to_char(v_fecha, 'DD/MM/YYYY') || '.',
    '/cuenta/compras/' || p.compra_id, p_pedido);
  if v_cotizar then
    perform public.notificar_equipo('Paquete a cotizar ' || e.codigo,
      'Pesa más de ' || public.ent_param('log_peso_max_kg', 5) || ' kg: revisar la tarifa.', '/logistica', p_pedido, true);
  end if;
  return jsonb_build_object('codigo', e.codigo, 'retiro', v_fecha, 'a_cotizar', v_cotizar);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) La transportadora actualiza estados
-- ─────────────────────────────────────────────────────────────
create or replace function public.tr_actualizar(p_envio uuid, p_estado text, p_nota text default null,
                                                p_evidencia text[] default '{}', p_origen text default 'panel')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  p public.pedidos;
  v_ev text[] := coalesce(p_evidencia, '{}');
  v_guia_estado text;
  v_nombre text := public.envio_estado_nombre(p_estado);
  v_comprador uuid;
  v_incidencia boolean := p_estado in ('entrega_fallida', 'retrasado', 'extraviado', 'danado', 'devuelto');
  v_email boolean := p_estado in ('retirado', 'disponible_retiro', 'en_reparto', 'entregado', 'entrega_fallida', 'extraviado', 'danado', 'devuelto');
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('estado:' || p_estado))) then
    raise exception 'No tenés permiso para marcar "%"', v_nombre;
  end if;
  if p_estado in ('preparando', 'cancelado') or v_nombre = p_estado then raise exception 'Estado no válido'; end if;
  if e.estado = 'preparando' then raise exception 'El vendedor todavía no confirmó que el paquete está listo'; end if;
  if e.estado in ('entregado', 'devuelto', 'cancelado') then raise exception 'El envío ya está cerrado (%)', public.envio_estado_nombre(e.estado); end if;
  if exists (select 1 from unnest(v_ev) a where a not like auth.uid()::text || '/%') then raise exception 'Archivo inválido'; end if;

  -- Sin cambios: no se duplica (útil para importaciones repetidas)
  if e.estado = p_estado and coalesce(trim(p_nota), '') = '' and cardinality(v_ev) = 0 then
    return 'sin_cambios';
  end if;

  select * into p from public.pedidos where id = e.pedido_id for update;
  if p.estado = 'cancelado' then raise exception 'El pedido fue cancelado'; end if;

  if p_estado = 'entregado' then
    if cardinality(v_ev) = 0 then
      raise exception 'Para marcar entregado subí una foto o firma de la entrega, o cargá el código de 6 dígitos del comprador';
    end if;
  end if;

  update public.envios set estado = p_estado, estado_desde = case when estado = p_estado then estado_desde else now() end,
    retirado_en = case when p_estado = 'retirado' then coalesce(retirado_en, now()) else retirado_en end,
    entregado_en = case when p_estado = 'entregado' then now() else entregado_en end,
    actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, p_estado, 'estado', p_nota, v_ev, p_origen);

  -- Sincronizar el pedido y la etapa de guía que ve Logística
  v_guia_estado := case
    when p_estado = 'retirado' then 'admitida'
    when p_estado in ('en_agencia', 'en_transito') then 'en_transito'
    when p_estado in ('en_agencia_destino', 'disponible_retiro', 'en_reparto') then 'en_sucursal_destino'
    when p_estado = 'entregado' then 'entregada' end;
  if p_estado in ('retirado', 'en_agencia', 'en_transito', 'en_agencia_destino', 'disponible_retiro', 'en_reparto', 'entregado')
     and p.estado <> 'en_camino' and p.estado <> 'entregado' then
    update public.pedidos set estado = 'en_camino', despachado_en = coalesce(despachado_en, now()),
      guia = coalesce(guia, e.guia_transportadora, e.codigo)
    where id = p.id;
  end if;
  if v_guia_estado is not null then
    update public.pedidos set guia_estado = v_guia_estado where id = p.id and estado = 'en_camino';
  end if;

  -- Entregado: entra al circuito de confirmación de la 0037 con evidencia de la transportadora
  if p_estado = 'entregado' and p.estado <> 'entregado' then
    insert into public.entregas (pedido_id, estado, informada_en, informada_por, nota, archivos,
                                 evidencia_verificada, verificada_por, verificada_en, verificada_nota)
    values (p.id, 'informada', now(), auth.uid(), coalesce(nullif(trim(p_nota), ''), 'Entregado por la transportadora'), v_ev,
            true, auth.uid(), now(), 'Evidencia de la transportadora')
    on conflict (pedido_id) do update set
      archivos = entregas.archivos || excluded.archivos,
      evidencia_verificada = true, verificada_por = excluded.verificada_por, verificada_en = now(),
      verificada_nota = 'Evidencia de la transportadora', actualizada_en = now()
    where entregas.estado in ('informada', 'pendiente', 'escalada');
    perform public.ent_log(p.id, 'transportadora', 'entrega_informada', jsonb_build_object('envio', e.codigo, 'archivos', cardinality(v_ev)));
    if (select recordatorios from public.entregas where pedido_id = p.id) = 0 and public.ent_param('ent_aviso_1_min', 0) <= 0 then
      perform public.ent_recordar(p.id);
    end if;
  end if;

  -- Avisos
  v_comprador := public.ent_comprador(p.id);
  if p_estado <> 'entregado' then  -- el aviso de entrega lo manda ent_recordar con los 3 botones
    perform public.notificar(v_comprador, 'Tu envío: ' || v_nombre,
      case p_estado
        when 'disponible_retiro' then 'Ya podés retirar tu paquete en la sucursal. Llevá tu cédula.'
        when 'en_reparto' then 'Tu paquete sale hoy a reparto.'
        when 'entrega_fallida' then 'No pudimos entregar tu paquete. Te vamos a contactar para reprogramar.'
        when 'retrasado' then 'Tu envío viene con demora. Te avisamos cualquier novedad.'
        else 'Código ' || e.codigo || '.' end || coalesce(' ' || nullif(trim(p_nota), ''), ''),
      '/cuenta/compras/' || p.compra_id, p.id, v_email);
  end if;
  if p_estado in ('retirado', 'entregado') or v_incidencia then
    perform public.notificar(p.vendedor_id, 'Envío ' || e.codigo || ': ' || v_nombre,
      coalesce(nullif(trim(p_nota), ''), 'Seguilo desde tu venta.'), '/vender/ventas/' || p.id, p.id, v_incidencia);
  end if;
  if v_incidencia then
    perform public.notificar_equipo('Incidencia de envío: ' || v_nombre || ' (' || e.codigo || ')',
      coalesce(nullif(trim(p_nota), ''), 'Revisá el envío.'), '/logistica', p.id, false);
  end if;
  return 'ok';
end;
$$;

-- Código de guía propio de la transportadora
create or replace function public.tr_guia(p_envio uuid, p_guia text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  v_guia text := nullif(upper(trim(coalesce(p_guia, ''))), '');
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('guia'))) then
    raise exception 'No tenés permiso para cargar la guía';
  end if;
  if v_guia is not null and exists (select 1 from public.envios where transportadora_id = e.transportadora_id and guia_transportadora = v_guia and id <> e.id) then
    raise exception 'Esa guía ya está cargada en otro envío';
  end if;
  if e.guia_transportadora is not distinct from v_guia then return; end if;
  update public.envios set guia_transportadora = v_guia, actualizado_en = now() where id = e.id;
  update public.pedidos set guia = coalesce(v_guia, guia) where id = e.pedido_id;
  perform public.envio_log(e.id, e.estado, 'guia', 'Guía ' || coalesce(v_guia, '(borrada)'));
end;
$$;

-- Peso y medidas confirmados (si pasa el máximo, queda a cotizar y se avisa)
create or replace function public.tr_paquete(p_envio uuid, p_peso_kg numeric, p_dimensiones text, p_paquetes int default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
  v_max numeric := public.ent_param('log_peso_max_kg', 5);
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('paquete'))) then
    raise exception 'No tenés permiso';
  end if;
  update public.envios set peso_confirmado_kg = p_peso_kg,
    dimensiones_confirmadas = nullif(trim(coalesce(p_dimensiones, '')), ''),
    cantidad_paquetes = coalesce(p_paquetes, cantidad_paquetes),
    a_cotizar = a_cotizar or coalesce(p_peso_kg, 0) > v_max,
    actualizado_en = now()
  where id = e.id;
  perform public.envio_log(e.id, e.estado, 'paquete',
    'Peso confirmado ' || coalesce(p_peso_kg::text, '—') || ' kg' || coalesce(' · ' || nullif(trim(p_dimensiones), ''), ''));
  if coalesce(p_peso_kg, 0) > v_max and not e.a_cotizar then
    perform public.notificar_equipo('Diferencia de peso ' || e.codigo,
      'La transportadora confirmó ' || p_peso_kg || ' kg (máximo de la tarifa: ' || v_max || ' kg).', '/logistica', e.pedido_id, true);
  end if;
end;
$$;

-- Importación masiva: [{codigo|guia, estado?, guia_nueva?, nota?}] → resultado por fila
create or replace function public.tr_importar(p_filas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  e public.envios;
  v_res jsonb := '[]'::jsonb;
  v_estado text;
  v_out text;
  v_tr text := public.tr_mia();
begin
  if v_tr is null and not public.es_logistica() then raise exception 'Solo transportadoras'; end if;
  if jsonb_array_length(coalesce(p_filas, '[]'::jsonb)) > 500 then raise exception 'Máximo 500 filas por vez'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_filas, '[]'::jsonb)) loop
    begin
      select * into e from public.envios x
      where (x.codigo = upper(trim(r ->> 'codigo')) or (coalesce(r ->> 'guia', '') <> '' and x.guia_transportadora = upper(trim(r ->> 'guia'))))
        and (v_tr is null or x.transportadora_id = v_tr)
      limit 1;
      if e.id is null then raise exception 'No existe'; end if;
      if coalesce(trim(r ->> 'guia'), '') <> '' and e.guia_transportadora is distinct from upper(trim(r ->> 'guia')) then
        perform public.tr_guia(e.id, r ->> 'guia');
      end if;
      v_estado := nullif(lower(trim(coalesce(r ->> 'estado', ''))), '');
      v_out := 'ok';
      if v_estado is not null then
        v_out := public.tr_actualizar(e.id, v_estado, r ->> 'nota', '{}', 'csv');
      end if;
      v_res := v_res || jsonb_build_object('fila', r, 'ok', true, 'resultado', v_out);
    exception when others then
      v_res := v_res || jsonb_build_object('fila', r, 'ok', false, 'resultado', sqlerrm);
    end;
  end loop;
  return v_res;
end;
$$;

-- Bandeja de la transportadora: solo los datos necesarios para hacer el servicio
create or replace function public.tr_envios(p_buscar text default null, p_estados text[] default null,
                                           p_desde date default null, p_hasta date default null,
                                           p_departamento text default null, p_ciudad text default null,
                                           p_sucursal text default null, p_modalidad text default null,
                                           p_transportadora text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tr text := case when public.es_logistica() then coalesce(p_transportadora, public.tr_mia(), 'multienvios') else public.tr_mia() end;
  v_q text := nullif(upper(trim(coalesce(p_buscar, ''))), '');
begin
  if v_tr is null or not (public.es_logistica() or public.tr_puede('ver')) then raise exception 'Solo transportadoras'; end if;
  return coalesce((
    select jsonb_agg(fila order by (fila ->> 'orden'))
    from (
      select jsonb_build_object(
        'orden', to_char(coalesce(e.retiro_programado_para, '2999-01-01'::date), 'YYYYMMDD') || to_char(e.estado_desde, 'YYYYMMDDHH24MISS'),
        'id', e.id, 'codigo', e.codigo, 'tipo', e.tipo, 'estado', e.estado, 'estado_desde', e.estado_desde,
        'modalidad', e.modalidad, 'guia', e.guia_transportadora, 'retiro_para', e.retiro_programado_para,
        'paquete_listo_en', e.paquete_listo_en, 'creado_en', e.creado_en, 'entregado_en', e.entregado_en,
        'pedido_numero', c.numero,
        'paquete', jsonb_build_object(
          'cantidad_paquetes', e.cantidad_paquetes, 'cantidad_prendas', e.cantidad_prendas, 'categoria', e.categoria,
          'peso_estimado_kg', e.peso_estimado_kg, 'peso_confirmado_kg', e.peso_confirmado_kg,
          'dimensiones_estimadas', e.dimensiones_estimadas, 'dimensiones_confirmadas', e.dimensiones_confirmadas,
          'valor_declarado_gs', e.valor_declarado_gs, 'tarifa_gs', e.tarifa_gs, 'a_cotizar', e.a_cotizar,
          'fotos', e.fotos_embalaje, 'observaciones', e.observaciones),
        'remitente', case when e.estado = 'preparando' then
            jsonb_build_object('ciudad', v.ciudad, 'departamento', v.departamento)
          else jsonb_build_object(
            'nombre', vp.nombre_completo, 'telefono', vp.whatsapp, 'ciudad', v.ciudad, 'departamento', v.departamento,
            'barrio', vp.barrio_retiro, 'direccion', vp.direccion_retiro, 'numero', vp.numero_retiro,
            'referencia', vp.referencia_retiro, 'lat', vp.lat_retiro, 'lng', vp.lng_retiro, 'mapa', vp.ubicacion_retiro,
            'horarios', vp.horarios_retiro, 'instrucciones', vp.instrucciones_retiro, 'agencia', vp.sucursal_despacho) end,
        'destinatario', case when e.estado = 'preparando' then
            jsonb_build_object('ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento')
          else jsonb_build_object(
            'nombre', coalesce(nullif(c.direccion ->> 'recibe_nombre', ''), c.nombre_contacto),
            'ci', c.direccion ->> 'recibe_ci',
            'telefono', coalesce(nullif(c.direccion ->> 'recibe_telefono', ''), c.telefono),
            'ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento',
            'barrio', c.direccion ->> 'barrio', 'direccion', c.direccion ->> 'calle', 'referencia', c.direccion ->> 'referencia',
            'mapa', c.direccion ->> 'ubicacion', 'horarios', p.horario_comprador,
            'sucursal', c.direccion ->> 'sucursal', 'sucursal_id', e.sucursal_destino_id,
            'sucursal_direccion', c.direccion ->> 'sucursal_direccion') end,
        'eventos', (select coalesce(jsonb_agg(jsonb_build_object('estado', ev.estado, 'tipo', ev.tipo, 'actor_rol', ev.actor_rol,
                      'origen', ev.origen, 'nota', ev.nota, 'evidencia', ev.evidencia, 'creado_en', ev.creado_en) order by ev.creado_en), '[]'::jsonb)
                    from public.envio_eventos ev where ev.envio_id = e.id)
      ) as fila
      from public.envios e
      join public.pedidos p on p.id = e.pedido_id
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
      where e.transportadora_id = v_tr
        and (p_estados is null or e.estado = any (p_estados))
        and (v_q is null or e.codigo = v_q or e.guia_transportadora = v_q or c.numero::text = v_q
             or upper(coalesce(c.direccion ->> 'recibe_nombre', c.nombre_contacto)) like '%' || v_q || '%')
        and (p_desde is null or (coalesce(e.retiro_programado_para, e.creado_en::date)) >= p_desde)
        and (p_hasta is null or (coalesce(e.retiro_programado_para, e.creado_en::date)) <= p_hasta)
        and (p_departamento is null or c.direccion ->> 'departamento' = p_departamento or v.departamento = p_departamento)
        and (p_ciudad is null or c.direccion ->> 'ciudad' ilike p_ciudad or v.ciudad ilike p_ciudad)
        and (p_sucursal is null or e.sucursal_destino_id = p_sucursal)
        and (p_modalidad is null or e.modalidad = p_modalidad)
      order by e.estado_desde desc
      limit 500
    ) t
  ), '[]'::jsonb);
end;
$$;

-- Datos para la etiqueta (vendedor del pedido, transportadora asignada o Logística)
create or replace function public.envio_etiqueta(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.envios;
  p public.pedidos;
  c public.compras;
  v public.vendedores;
  vp public.vendedores_privado;
begin
  select * into e from public.envios where codigo = upper(trim(p_codigo));
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  select * into p from public.pedidos where id = e.pedido_id;
  if not (public.es_logistica() or p.vendedor_id = auth.uid() or (e.transportadora_id = public.tr_mia() and e.estado <> 'preparando')) then
    raise exception 'No tenés acceso a esta etiqueta';
  end if;
  select * into c from public.compras where id = p.compra_id;
  select * into v from public.vendedores where perfil_id = p.vendedor_id;
  select * into vp from public.vendedores_privado where perfil_id = p.vendedor_id;
  return jsonb_build_object(
    'codigo', e.codigo, 'guia', e.guia_transportadora, 'modalidad', e.modalidad, 'estado', e.estado,
    'transportadora', (select nombre from public.transportadoras where id = e.transportadora_id),
    'pedido_numero', c.numero, 'paquetes', e.cantidad_paquetes, 'prendas', e.cantidad_prendas,
    'peso', coalesce(e.peso_confirmado_kg, e.peso_estimado_kg), 'retiro_para', e.retiro_programado_para,
    'remitente', jsonb_build_object('nombre', coalesce(vp.nombre_completo, v.alias), 'telefono', vp.whatsapp,
      'direccion', trim(concat_ws(' ', vp.direccion_retiro, nullif(vp.numero_retiro, ''))), 'barrio', vp.barrio_retiro,
      'ciudad', v.ciudad, 'departamento', v.departamento),
    'destinatario', jsonb_build_object(
      'nombre', coalesce(nullif(c.direccion ->> 'recibe_nombre', ''), c.nombre_contacto),
      'ci', c.direccion ->> 'recibe_ci',
      'telefono', coalesce(nullif(c.direccion ->> 'recibe_telefono', ''), c.telefono),
      'direccion', c.direccion ->> 'calle', 'barrio', c.direccion ->> 'barrio', 'referencia', c.direccion ->> 'referencia',
      'ciudad', c.direccion ->> 'ciudad', 'departamento', c.direccion ->> 'departamento',
      'sucursal', c.direccion ->> 'sucursal', 'sucursal_direccion', c.direccion ->> 'sucursal_direccion')
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 6) Plazo de revisión: avisos a los 30 y 50 minutos
-- ─────────────────────────────────────────────────────────────
alter table public.entregas add column if not exists avisos_revision int not null default 0;

create or replace function public.ent_aviso_revision(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.entregas;
  v_n int;
  v_min numeric;
  v_compra uuid;
begin
  select * into e from public.entregas where pedido_id = p_pedido;
  if e.estado <> 'revision' or e.acreditada_en is null or e.respuesta = 'recibido' then return; end if;
  v_n := e.avisos_revision + 1;
  if v_n > 2 then return; end if;
  v_min := public.ent_param('ent_rev_aviso_' || v_n || '_min', case v_n when 1 then 30 else 50 end);
  if now() < e.acreditada_en + make_interval(mins => v_min::int) then return; end if;
  update public.entregas set avisos_revision = v_n where pedido_id = p_pedido;
  select compra_id into v_compra from public.pedidos where id = p_pedido;
  perform public.notificar(public.ent_comprador(p_pedido),
    'Te quedan ' || greatest(1, ceil(extract(epoch from (e.revision_hasta - now())) / 60))::int || ' minutos para revisar tu compra',
    'Si todo está bien no tenés que hacer nada. Si hay un problema, avisanos desde tu compra.',
    '/cuenta/compras/' || v_compra, p_pedido, true);
  perform public.ent_log(p_pedido, 'sistema', 'aviso_revision', jsonb_build_object('n', v_n));
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.envio_log(uuid, text, text, text, text[], text) from public, anon, authenticated;
revoke execute on function public.notificar_transportadora(text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.envio_crear(uuid) from public, anon, authenticated;
revoke execute on function public.ent_aviso_revision(uuid) from public, anon, authenticated;
revoke execute on function public.tr_guardar_usuario(text, text, text, boolean) from public, anon;
revoke execute on function public.tr_equipo(text) from public, anon;
revoke execute on function public.paquete_listo(uuid, int, numeric, text, text[], text) from public, anon;
revoke execute on function public.tr_actualizar(uuid, text, text, text[], text) from public, anon;
revoke execute on function public.tr_guia(uuid, text) from public, anon;
revoke execute on function public.tr_paquete(uuid, numeric, text, int) from public, anon;
revoke execute on function public.tr_importar(jsonb) from public, anon;
revoke execute on function public.tr_envios(text, text[], date, date, text, text, text, text, text) from public, anon;
revoke execute on function public.envio_etiqueta(text) from public, anon;
grant execute on function public.tr_mia() to authenticated;
grant execute on function public.tr_subrol() to authenticated;
grant execute on function public.tr_puede(text) to authenticated;
grant execute on function public.log_proximo_retiro(timestamptz) to authenticated, anon;
grant execute on function public.log_dia_operativo(date) to authenticated, anon;
grant execute on function public.tr_guardar_usuario(text, text, text, boolean) to authenticated;
grant execute on function public.tr_equipo(text) to authenticated;
grant execute on function public.paquete_listo(uuid, int, numeric, text, text[], text) to authenticated;
grant execute on function public.tr_actualizar(uuid, text, text, text[], text) to authenticated;
grant execute on function public.tr_guia(uuid, text) to authenticated;
grant execute on function public.tr_paquete(uuid, numeric, text, int) to authenticated;
grant execute on function public.tr_importar(jsonb) to authenticated;
grant execute on function public.tr_envios(text, text[], date, date, text, text, text, text, text) to authenticated;
grant execute on function public.envio_etiqueta(text) to authenticated;
grant usage on sequence public.envios_numero_seq to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 7) Código de 6 dígitos: también lo puede cargar la transportadora al entregar
--    (misma función de la 0037, con la transportadora asignada como actor posible)
-- ─────────────────────────────────────────────────────────────
create or replace function public.validar_codigo_entrega(p_pedido uuid, p_codigo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.pedidos;
  k public.pedido_codigos;
  v_rol text;
  v_max int := public.ent_param('ent_codigo_max_intentos', 5)::int;
  v_compra uuid;
begin
  select * into p from public.pedidos where id = p_pedido for update;
  if p.id is null then raise exception 'Pedido no encontrado'; end if;
  if p.vendedor_id = auth.uid() then v_rol := 'vendedor';
  elsif public.es_logistica() then v_rol := 'logistica';
  elsif exists (select 1 from public.envios x where x.pedido_id = p_pedido and x.transportadora_id = public.tr_mia()
                and x.estado <> 'preparando' and public.tr_puede('estado:entregado')) then v_rol := 'transportadora';
  else raise exception 'Esta venta no es tuya'; end if;
  if p.estado in ('pago_en_revision', 'entregado', 'cancelado') then raise exception 'Esta venta no está esperando entrega'; end if;
  if exists (select 1 from public.entregas where pedido_id = p_pedido and estado in ('revision', 'reclamo', 'liberada', 'cancelada')) then
    raise exception 'La entrega ya está acreditada o en reclamo';
  end if;

  select * into k from public.pedido_codigos where pedido_id = p_pedido for update;
  if k.pedido_id is null then raise exception 'Este pedido no tiene código'; end if;
  if k.bloqueado_hasta is not null and k.bloqueado_hasta > now() then
    raise exception 'Demasiados intentos. Probá de nuevo más tarde o pedí ayuda a Logística';
  end if;

  if regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g') <> k.codigo then
    update public.pedido_codigos
    set intentos_fallidos = intentos_fallidos + 1,
        bloqueado_hasta = case when intentos_fallidos + 1 >= v_max then now() + interval '1 hour' else null end
    where pedido_id = p_pedido;
    perform public.ent_log(p_pedido, v_rol, 'codigo_incorrecto', jsonb_build_object('intento', k.intentos_fallidos + 1));
    if k.intentos_fallidos + 1 >= v_max then
      perform public.notificar_equipo('Código de entrega bloqueado',
        'Hubo varios intentos fallidos con el código de un pedido.', '/admin/entregas', p_pedido);
    end if;
    raise exception 'El código no coincide';
  end if;

  if p.estado <> 'en_camino' then
    update public.pedidos set estado = 'en_camino', despachado_en = coalesce(despachado_en, now()) where id = p_pedido;
  end if;
  perform public.ent_log(p_pedido, v_rol, 'codigo_validado');
  perform public.ent_acreditar(p_pedido, 'codigo', v_rol);
  select compra_id into v_compra from public.pedidos where id = p_pedido;
  perform public.notificar(public.ent_comprador(p_pedido), 'Confirmamos tu entrega con el código',
    'Si algo no está bien, avisanos desde tu compra en los próximos ' || public.ent_param('ent_revision_min', 60) || ' minutos.',
    '/cuenta/compras/' || v_compra, p_pedido, true);
end;
$$;

create or replace function public.tr_codigo(p_envio uuid, p_codigo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.envios;
begin
  select * into e from public.envios where id = p_envio for update;
  if e.id is null then raise exception 'Envío no encontrado'; end if;
  if not (public.es_logistica() or (e.transportadora_id = public.tr_mia() and public.tr_puede('estado:entregado'))) then
    raise exception 'No tenés permiso para entregar';
  end if;
  if e.estado in ('preparando', 'entregado', 'devuelto', 'cancelado') then raise exception 'Este envío no está para entregar'; end if;
  perform public.validar_codigo_entrega(e.pedido_id, p_codigo);
  update public.envios set estado = 'entregado', estado_desde = now(), entregado_en = now(), actualizado_en = now() where id = e.id;
  update public.pedidos set guia_estado = 'entregada' where id = e.pedido_id and estado = 'en_camino';
  perform public.envio_log(e.id, 'entregado', 'estado', 'Entregado con el código del comprador');
  perform public.notificar((select vendedor_id from public.pedidos where id = e.pedido_id), 'Envío ' || e.codigo || ': Entregado',
    'El comprador dio su código al recibir.', '/vender/ventas/' || e.pedido_id, e.pedido_id);
end;
$$;
revoke execute on function public.tr_codigo(uuid, text) from public, anon;
grant execute on function public.tr_codigo(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 8) Reloj de entregas (0037) con los avisos del plazo de revisión
-- ─────────────────────────────────────────────────────────────
create or replace function public.ent_evaluar(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.entregas;
  p public.pedidos;
  k public.pedido_codigos;
  v_n int;
  v_aviso numeric;
  v_alerta boolean;
begin
  select * into e from public.entregas where pedido_id = p_pedido for update;
  if e.pedido_id is null then return; end if;
  select * into p from public.pedidos where id = p_pedido;
  if p.estado in ('entregado', 'cancelado') then return; end if;

  if e.estado = 'revision' then
    perform public.ent_aviso_revision(p_pedido);
    perform public.ent_intentar_liberar(p_pedido);
    return;
  end if;
  if e.estado not in ('informada', 'pendiente') or e.informada_en is null or e.respuesta is not null then return; end if;

  -- Recordatorios pendientes
  v_n := e.recordatorios + 1;
  if v_n <= 4 then
    v_aviso := public.ent_param('ent_aviso_' || v_n || '_min', case v_n when 1 then 0 when 2 then 30 when 3 then 60 else 180 end);
    if now() >= e.informada_en + make_interval(mins => v_aviso::int) then
      perform public.ent_recordar(p_pedido);
    end if;
  end if;

  -- Escalar al admin
  if now() >= e.informada_en + make_interval(hours => public.ent_param('ent_escalar_horas', 24)::int) then
    update public.entregas set estado = 'escalada', escalada_en = now(), actualizada_en = now(),
      motivo = coalesce(motivo, 'Sin respuesta del comprador ni evidencia verificada')
    where pedido_id = p_pedido;
    perform public.ent_log(p_pedido, 'sistema', 'escalada');
    perform public.notificar_equipo('Entrega sin resolver hace ' || public.ent_param('ent_escalar_horas', 24) || ' h',
      'Resolución prioritaria en Admin → Entregas.', '/admin/entregas', p_pedido, true);
    return;
  end if;

  -- Pasó el plazo de espera sin respuesta
  if now() >= e.informada_en + make_interval(mins => public.ent_param('ent_espera_min', 180)::int) then
    select * into k from public.pedido_codigos where pedido_id = p_pedido;
    v_alerta := coalesce(k.intentos_fallidos, 0) >= 3;
    if e.evidencia_verificada
       and not v_alerta
       and public.ent_param('ent_auto_validar', 1) <> 0
       and coalesce(public.ent_vendedor_elegible(p.vendedor_id), false) then
      perform public.ent_acreditar(p_pedido, 'evidencia', 'sistema');
      perform public.notificar(public.ent_comprador(p_pedido), 'Dimos por recibida tu compra',
        'Verificamos la evidencia de entrega. Si algo no está bien, avisanos desde tu compra en los próximos '
          || public.ent_param('ent_revision_min', 60) || ' minutos.',
        '/cuenta/compras/' || p.compra_id, p_pedido, true);
    elsif e.estado = 'informada' then
      update public.entregas set estado = 'pendiente', actualizada_en = now(),
        motivo = case
          when not e.evidencia_verificada then 'Falta que Logística verifique la evidencia'
          when v_alerta then 'Intentos fallidos con el código'
          when public.ent_param('ent_auto_validar', 1) = 0 then 'Validación automática apagada'
          else 'El vendedor todavía no cumple los requisitos para la validación automática' end
      where pedido_id = p_pedido;
      perform public.ent_log(p_pedido, 'sistema', 'pendiente_sin_evidencia');
      perform public.notificar(p.vendedor_id, 'Tu entrega sigue en revisión',
        'El comprador no respondió y todavía no pudimos validar la evidencia. El saldo queda retenido mientras lo revisamos.',
        '/vender#ventas', p_pedido);
    end if;
  end if;
end;
$$;
