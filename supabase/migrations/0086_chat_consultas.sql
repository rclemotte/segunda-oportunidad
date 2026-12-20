-- 0086 · Chat entre comprador y vendedor, tanda 1 (decisiones de Riccardo del 2026-12-20):
--   * Consultas privadas antes de comprar: una conversación por comprador y prenda.
--   * Filtro que tapa teléfonos, emails, links, @usuarios y frases para cerrar la venta por fuera,
--     antes y después de la compra (también en el chat del pedido de la 0042).
--   * Intentos: aviso al 3º, el chat de consultas se bloquea al 5º (el admin lo puede desbloquear).
--   * Fotos en consultas: hasta 3 por día por persona en cada chat (bucket privado "chat").
--   * Bandeja "Mensajes" con no leídos (consultas + chats de pedidos) y tiempo real.
--   * Contrato 1.2 (cláusula del chat): todos lo aceptan en el próximo ingreso.
-- Va después de la 0085. Se puede correr más de una vez.

insert into public.ajustes (clave, valor) values
  ('chat_intentos_aviso', 3),
  ('chat_intentos_bloqueo', 5),
  ('chat_fotos_dia', 3),
  ('chat_dias_cierre', 30)
on conflict (clave) do nothing;

-- ─────────────────────────────────────────────────────────────
-- 1. Filtro de datos de contacto
-- ─────────────────────────────────────────────────────────────
-- Devuelve el texto con los datos tapados (•••) y qué tipos encontró.
-- p_links_ok: en el chat del pedido se permiten links de mapas y de seguimiento de Bolt/Uber.
create or replace function public.chat_tapar(p_texto text, p_links_ok boolean default false)
returns table (texto text, tipos text[])
language plpgsql
immutable
set search_path = public
as $$
declare
  t text := coalesce(p_texto, '');
  h text[] := '{}';
  m text[];
  c text;
  d text;
begin
  -- Emails (también "arroba") y nombres de proveedores de email sueltos
  if t ~* '[a-z0-9._%+-]+(@|\s*\(at\)\s*|\s+arroba\s+)[a-z0-9-]+((\.|\s+punto\s+)[a-z0-9-]+)+' then
    t := regexp_replace(t, '[a-z0-9._%+-]+(@|\s*\(at\)\s*|\s+arroba\s+)[a-z0-9-]+((\.|\s+punto\s+)[a-z0-9-]+)+', '•••', 'gi');
    h := h || 'email'::text;
  end if;
  if t ~* '\m(gmail|hotmail|outlook|yahoo|icloud)\M' then
    t := regexp_replace(t, '\m(gmail|hotmail|outlook|yahoo|icloud)\M(\.com)?', '•••', 'gi');
    h := h || 'email'::text;
  end if;

  -- Links (pasamanos siempre; mapas y Bolt/Uber solo en el chat del pedido)
  for m in select regexp_matches(t, '((https?://|www\.)[^\s]+|\m[a-z0-9-]+\.(com|net|org|py|me|ly|link|app|io|co|eu|gl)(\.[a-z]{2})?(/[^\s]*)?)', 'gi') loop
    c := m[1];
    continue when c ~* 'pasamanos\.com\.py';
    continue when p_links_ok and c ~* '(bolt\.eu|uber\.com|google\.[a-z.]+/maps|maps\.google|maps\.app\.goo\.gl|goo\.gl/maps)';
    t := replace(t, c, '•••');
    h := h || 'link'::text;
  end loop;

  -- @usuario (Instagram, TikTok, Telegram…)
  if t ~ '(^|[\s(])@[A-Za-z0-9_.]{3,}' then
    t := regexp_replace(t, '(^|[\s(])@[A-Za-z0-9_.]{3,}', '\1•••', 'g');
    h := h || 'usuario'::text;
  end if;

  -- Números largos: teléfonos (09xx, +595, 9xx), cédulas, cuentas o alias bancarios.
  -- No se tapan los precios con puntos de miles (1.500.000) ni listas cortas de talles (38 40 42).
  for m in select regexp_matches(t, '\+?\d[\d\s.\-()/]{5,}\d', 'g') loop
    c := m[1];
    d := regexp_replace(c, '\D', '', 'g');
    continue when c ~ '^\d{1,3}(\.\d{3})+$';                              -- precio: 1.500.000
    continue when c ~ '^\d{1,2}\s*[/.\-]\s*\d{1,2}(\s*[/.\-]\s*\d{2,4})?$';  -- fecha: 20/12/2026
    if (d ~ '^09\d{8}$') or (d ~ '^5959\d{8}$') or (d ~ '^9[6-9]\d{7}$') or (d ~ '^0\d{8,9}$')
       or (length(d) >= 7 and c !~ '\s') then
      t := replace(t, c, '•••');
      h := h || 'telefono'::text;
    end if;
  end loop;

  -- Números dictados en palabras ("cero nueve ocho uno…")
  if t ~* '(\m(cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|\d)\M[\s,.\-]*){6,}' then
    t := regexp_replace(t, '(\m(cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|\d)\M[\s,.\-]*){6,}', '••• ', 'gi');
    h := h || 'telefono'::text;
  end if;

  -- Redes y apps de mensajes
  if t ~* '\m(whats\s?app|wsp|wpp|watsap|guasap|wasap|telegram|instagram|insta|ig|facebook|face|tiktok|messenger)\M' then
    t := regexp_replace(t, '\m(whats\s?app|wsp|wpp|watsap|guasap|wasap|telegram|instagram|insta|ig|facebook|face|tiktok|messenger)\M', '•••', 'gi');
    h := h || 'red'::text;
  end if;

  -- Frases para pasar el contacto o pagar por fuera
  if t ~* '(\m(pasame|pasá|pasa|dame|mandame|mandá|agendame|agendá)\s+(tu|el|un|mi)?\s*(n[uú]mero|nro|cel|celu|celular|tel[eé]fono|contacto)\M|\mmi\s+(n[uú]mero|nro|cel|celu|celular|tel[eé]fono)\M|\mte\s+transfiero\M|\mtransferime\M|\mpor\s+fuera\M|\mfuera\s+de\s+(la\s+app|pasamanos|la\s+p[aá]gina)|\msin\s+(la\s+app|pasamanos)\M|\malias\M|\msipap\M)' then
    t := regexp_replace(t, '(\m(pasame|pasá|pasa|dame|mandame|mandá|agendame|agendá)\s+(tu|el|un|mi)?\s*(n[uú]mero|nro|cel|celu|celular|tel[eé]fono|contacto)\M|\mmi\s+(n[uú]mero|nro|cel|celu|celular|tel[eé]fono)\M|\mte\s+transfiero\M|\mtransferime\M|\mpor\s+fuera\M|\mfuera\s+de\s+(la\s+app|pasamanos|la\s+p[aá]gina)|\msin\s+(la\s+app|pasamanos)\M|\malias\M|\msipap\M)', '•••', 'gi');
    h := h || 'fuera'::text;
  end if;

  return query select t, (select coalesce(array_agg(distinct x), '{}') from unnest(h) x);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2. Intentos y bloqueos
-- ─────────────────────────────────────────────────────────────
-- Cada mensaje con datos tapados suma un intento. El texto original queda solo para el admin.
create table if not exists public.chat_infracciones (
  id bigserial primary key,
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  origen text not null check (origen in ('consulta', 'pedido')),
  ref_id uuid not null,
  texto_original text not null,
  tipos text[] not null default '{}',
  creado_en timestamptz not null default now()
);
create index if not exists chat_infracciones_perfil_idx on public.chat_infracciones (perfil_id, creado_en);
alter table public.chat_infracciones enable row level security;
drop policy if exists chat_infracciones_admin on public.chat_infracciones;
create policy chat_infracciones_admin on public.chat_infracciones for select using (public.es_admin());
grant select on public.chat_infracciones to authenticated;

-- Bloqueo del chat de consultas. Desbloquear = poner desbloqueado_en (los intentos vuelven a contar desde ahí).
create table if not exists public.chat_bloqueos (
  perfil_id uuid primary key references public.perfiles (id) on delete cascade,
  bloqueado_en timestamptz not null default now(),
  desbloqueado_en timestamptz,
  motivo text not null default ''
);
alter table public.chat_bloqueos enable row level security;
drop policy if exists chat_bloqueos_ver on public.chat_bloqueos;
create policy chat_bloqueos_ver on public.chat_bloqueos for select using (perfil_id = auth.uid() or public.es_admin());
grant select on public.chat_bloqueos to authenticated;

create or replace function public.chat_param(p_clave text, p_defecto numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select valor from public.ajustes where clave = p_clave), p_defecto);
$$;

create or replace function public.chat_bloqueado(p_perfil uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.chat_bloqueos where perfil_id = p_perfil and desbloqueado_en is null);
$$;

create or replace function public.chat_intentos(p_perfil uuid default auth.uid())
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.chat_infracciones i
  where i.perfil_id = p_perfil
    and i.creado_en > coalesce((select b.desbloqueado_en from public.chat_bloqueos b where b.perfil_id = p_perfil), '-infinity'::timestamptz);
$$;

-- Registra un intento y bloquea al llegar al tope. Devuelve el total de intentos.
create or replace function public.chat_registrar_intento(p_origen text, p_ref uuid, p_original text, p_tipos text[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  insert into public.chat_infracciones (perfil_id, origen, ref_id, texto_original, tipos)
  values (auth.uid(), p_origen, p_ref, left(p_original, 1000), p_tipos);
  v_n := public.chat_intentos(auth.uid());
  if v_n >= public.chat_param('chat_intentos_bloqueo', 5) and not public.chat_bloqueado(auth.uid()) then
    insert into public.chat_bloqueos (perfil_id, bloqueado_en, desbloqueado_en, motivo)
    values (auth.uid(), now(), null, 'Datos de contacto en el chat (' || v_n || ' intentos)')
    on conflict (perfil_id) do update set bloqueado_en = now(), desbloqueado_en = null, motivo = excluded.motivo;
    perform public.notificar_equipo('Chat bloqueado por datos de contacto',
      coalesce((select nullif(trim(nombre), '') from public.perfiles where id = auth.uid()), 'Un usuario') || ' llegó a ' || v_n || ' intentos.',
      '/admin', null, true);
  end if;
  return v_n;
end;
$$;

-- Lo que la pantalla necesita saber del usuario
create or replace function public.chat_mi_estado()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'intentos', public.chat_intentos(auth.uid()),
    'aviso', public.chat_param('chat_intentos_aviso', 3),
    'tope', public.chat_param('chat_intentos_bloqueo', 5),
    'bloqueado', public.chat_bloqueado(auth.uid()));
$$;

create or replace function public.admin_chat_desbloquear(p_perfil uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo el admin'; end if;
  update public.chat_bloqueos set desbloqueado_en = now() where perfil_id = p_perfil and desbloqueado_en is null;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3. Consultas antes de comprar
-- ─────────────────────────────────────────────────────────────
create table if not exists public.consultas (
  id uuid primary key default gen_random_uuid(),
  prenda_id uuid not null references public.prendas (id) on delete cascade,
  comprador_id uuid not null references public.perfiles (id) on delete cascade,
  vendedor_id uuid not null references public.perfiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  ultimo_en timestamptz not null default now(),
  leido_comprador_en timestamptz not null default now(),
  leido_vendedor_en timestamptz not null default '-infinity',
  unique (prenda_id, comprador_id)
);
create index if not exists consultas_comprador_idx on public.consultas (comprador_id, ultimo_en desc);
create index if not exists consultas_vendedor_idx on public.consultas (vendedor_id, ultimo_en desc);

create table if not exists public.consulta_mensajes (
  id bigserial primary key,
  consulta_id uuid not null references public.consultas (id) on delete cascade,
  autor uuid references public.perfiles (id) on delete set null,
  rol text not null check (rol in ('comprador', 'vendedor', 'pasamanos')),
  texto text not null default '' check (char_length(texto) <= 1000),
  fotos text[] not null default '{}',
  tapado boolean not null default false,
  creado_en timestamptz not null default now(),
  check (char_length(trim(texto)) > 0 or cardinality(fotos) > 0)
);
create index if not exists consulta_mensajes_idx on public.consulta_mensajes (consulta_id, creado_en);

-- Rol del usuario actual en una consulta (null si no participa)
create or replace function public.consulta_rol(p_consulta uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when c.comprador_id = auth.uid() then 'comprador'
    when c.vendedor_id = auth.uid() then 'vendedor'
    when public.es_admin() then 'pasamanos'
  end
  from public.consultas c where c.id = p_consulta;
$$;

-- abierta | vendida | no_disponible | vencida
create or replace function public.consulta_estado(p_consulta uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.estado = 'vendida' then 'vendida'
    when p.estado = 'retirada' then 'no_disponible'
    when c.ultimo_en < now() - make_interval(days => public.chat_param('chat_dias_cierre', 30)::int) then 'vencida'
    else 'abierta'
  end
  from public.consultas c join public.prendas p on p.id = c.prenda_id
  where c.id = p_consulta;
$$;

alter table public.consultas enable row level security;
drop policy if exists consultas_ver on public.consultas;
create policy consultas_ver on public.consultas for select
  using (comprador_id = auth.uid() or vendedor_id = auth.uid() or public.es_admin());
grant select on public.consultas to authenticated;

alter table public.consulta_mensajes enable row level security;
drop policy if exists consulta_mensajes_ver on public.consulta_mensajes;
create policy consulta_mensajes_ver on public.consulta_mensajes for select
  using (public.consulta_rol(consulta_id) is not null);
grant select on public.consulta_mensajes to authenticated;

-- Abre (o retoma) la consulta del comprador por una prenda
create or replace function public.consulta_abrir(p_prenda uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Ingresá para preguntar'; end if;
  select id, vendedor_id, estado into p from public.prendas where id = p_prenda;
  if p.id is null then raise exception 'La prenda no existe'; end if;
  if p.vendedor_id = auth.uid() then raise exception 'Es tu propia prenda'; end if;
  select id into v_id from public.consultas where prenda_id = p_prenda and comprador_id = auth.uid();
  if v_id is not null then return v_id; end if;
  if p.estado not in ('activa', 'reservada') then raise exception 'Esta prenda ya no está disponible'; end if;
  if public.chat_bloqueado(auth.uid()) then
    raise exception 'Tu chat está bloqueado por compartir datos de contacto. Escribinos a info@pasamanos.com.py';
  end if;
  insert into public.consultas (prenda_id, comprador_id, vendedor_id) values (p_prenda, auth.uid(), p.vendedor_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- Envía un mensaje (texto y/o fotos ya subidas al bucket "chat")
create or replace function public.consulta_enviar(p_consulta uuid, p_texto text, p_fotos text[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.consulta_rol(p_consulta);
  c record;
  v_texto text := left(trim(coalesce(p_texto, '')), 1000);
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_tap record;
  v_intentos int := 0;
  v_hoy int;
  v_max int := public.chat_param('chat_fotos_dia', 3)::int;
  v_id bigint;
  v_otro uuid;
  v_otro_leido timestamptz;
  v_titulo text;
  v_quien text;
  f text;
begin
  if v_rol is null then raise exception 'No participás de esta conversación'; end if;
  if public.consulta_estado(p_consulta) <> 'abierta' then raise exception 'Esta conversación está cerrada'; end if;
  if v_rol <> 'pasamanos' and public.chat_bloqueado(auth.uid()) then
    raise exception 'Tu chat está bloqueado por compartir datos de contacto. Escribinos a info@pasamanos.com.py';
  end if;
  if v_texto = '' and cardinality(v_fotos) = 0 then raise exception 'Escribí un mensaje'; end if;

  -- Fotos: solo de su carpeta y hasta 3 por día (hora de Paraguay) por persona en este chat
  if cardinality(v_fotos) > 0 then
    foreach f in array v_fotos loop
      if f is null or f not like p_consulta::text || '/' || auth.uid()::text || '/%' then raise exception 'Foto inválida'; end if;
    end loop;
    select coalesce(sum(cardinality(fotos)), 0) into v_hoy from public.consulta_mensajes
    where consulta_id = p_consulta and autor = auth.uid()
      and (creado_en at time zone 'America/Asuncion')::date = (now() at time zone 'America/Asuncion')::date;
    if v_hoy + cardinality(v_fotos) > v_max then
      raise exception 'Podés mandar hasta % fotos por día en cada chat (hoy te quedan %)', v_max, greatest(v_max - v_hoy, 0);
    end if;
  end if;

  select * into v_tap from public.chat_tapar(v_texto, false);
  if cardinality(v_tap.tipos) > 0 and v_rol <> 'pasamanos' then
    v_intentos := public.chat_registrar_intento('consulta', p_consulta, v_texto, v_tap.tipos);
  end if;
  if v_rol <> 'pasamanos' then v_texto := v_tap.texto; end if;

  select * into c from public.consultas where id = p_consulta;
  insert into public.consulta_mensajes (consulta_id, autor, rol, texto, fotos, tapado)
  values (p_consulta, auth.uid(), v_rol, v_texto, v_fotos, cardinality(v_tap.tipos) > 0 and v_rol <> 'pasamanos')
  returning id into v_id;

  update public.consultas set
    ultimo_en = now(),
    leido_comprador_en = case when v_rol = 'comprador' then now() else leido_comprador_en end,
    leido_vendedor_en = case when v_rol = 'vendedor' then now() else leido_vendedor_en end
  where id = p_consulta;

  -- Campanita solo si la otra persona no tenía ya mensajes sin leer (así no se llena de avisos)
  select titulo into v_titulo from public.prendas where id = c.prenda_id;
  if v_rol <> 'vendedor' then
    v_otro := c.vendedor_id; v_otro_leido := c.leido_vendedor_en;
    if v_otro_leido >= c.ultimo_en or not exists (select 1 from public.consulta_mensajes where consulta_id = p_consulta and id <> v_id) then
      v_quien := coalesce(nullif(split_part(trim((select nombre from public.perfiles where id = c.comprador_id)), ' ', 1), ''), 'Un comprador');
      perform public.notificar(v_otro,
        case when not exists (select 1 from public.consulta_mensajes where consulta_id = p_consulta and id <> v_id)
             then 'Nueva consulta sobre ' || coalesce(v_titulo, 'tu prenda') else 'Mensaje sobre ' || coalesce(v_titulo, 'tu prenda') end,
        case when v_rol = 'pasamanos' then 'Pasamanos: ' else v_quien || ': ' end || coalesce(nullif(left(v_texto, 120), ''), '📷 Foto'),
        '/mensajes/' || p_consulta, null, false);
    end if;
  end if;
  if v_rol <> 'comprador' then
    v_otro := c.comprador_id; v_otro_leido := c.leido_comprador_en;
    if v_otro_leido >= c.ultimo_en then
      perform public.notificar(v_otro, 'Respuesta sobre ' || coalesce(v_titulo, 'la prenda'),
        coalesce(nullif(left(v_texto, 120), ''), '📷 Foto'), '/mensajes/' || p_consulta, null, false);
    end if;
  end if;

  return jsonb_build_object(
    'id', v_id,
    'tapado', cardinality(v_tap.tipos) > 0 and v_rol <> 'pasamanos',
    'intentos', v_intentos,
    'aviso', public.chat_param('chat_intentos_aviso', 3),
    'tope', public.chat_param('chat_intentos_bloqueo', 5),
    'bloqueado', public.chat_bloqueado(auth.uid()));
end;
$$;

create or replace function public.consulta_marcar_leida(p_consulta uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.consultas set
    leido_comprador_en = case when comprador_id = auth.uid() then now() else leido_comprador_en end,
    leido_vendedor_en = case when vendedor_id = auth.uid() then now() else leido_vendedor_en end
  where id = p_consulta and (comprador_id = auth.uid() or vendedor_id = auth.uid());
$$;

-- Cabecera de una consulta: prenda, con quién y estado
create or replace function public.consulta_detalle(p_consulta uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'rol', public.consulta_rol(c.id),
    'estado', public.consulta_estado(c.id),
    'prenda_id', p.id,
    'titulo', p.titulo,
    'precio_gs', p.precio_gs,
    'talle', p.talle,
    'foto', p.fotos[1],
    'prenda_estado', p.estado,
    'vendedor', coalesce(nullif(v.alias, ''), 'Vendedor'),
    'comprador', coalesce(nullif(split_part(trim(pf.nombre), ' ', 1), ''), 'Comprador'))
  from public.consultas c
  join public.prendas p on p.id = c.prenda_id
  left join public.vendedores v on v.perfil_id = c.vendedor_id
  left join public.perfiles pf on pf.id = c.comprador_id
  where c.id = p_consulta and public.consulta_rol(c.id) is not null;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4. Chat del pedido (0042): filtro, leídos y respuesta con aviso
-- ─────────────────────────────────────────────────────────────
create table if not exists public.pedido_chat_leidos (
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  leido_en timestamptz not null default now(),
  primary key (pedido_id, perfil_id)
);
alter table public.pedido_chat_leidos enable row level security;
drop policy if exists pedido_chat_leidos_ver on public.pedido_chat_leidos;
create policy pedido_chat_leidos_ver on public.pedido_chat_leidos for select using (perfil_id = auth.uid());
grant select on public.pedido_chat_leidos to authenticated;

create or replace function public.pedido_chat_marcar_leido(p_pedido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.chat_rol(p_pedido) is null then return; end if;
  insert into public.pedido_chat_leidos (pedido_id, perfil_id, leido_en) values (p_pedido, auth.uid(), now())
  on conflict (pedido_id, perfil_id) do update set leido_en = now();
end;
$$;

-- Envía en el chat del pedido con el filtro. El bloqueo de consultas NO frena este chat:
-- la compra ya está pagada en Pasamanos y tienen que poder coordinar la entrega.
create or replace function public.chat_pedido_enviar(p_pedido uuid, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text := public.chat_rol(p_pedido);
  v_texto text := left(trim(coalesce(p_texto, '')), 1000);
  v_tap record;
  v_intentos int := 0;
  v_id bigint;
  p record;
  v_corto text;
begin
  if v_rol is null then raise exception 'No participás de este pedido'; end if;
  if not coalesce(public.chat_abierto(p_pedido), false) then
    raise exception 'El chat se abre cuando se aprueba el pago y se cierra 15 días después de la entrega';
  end if;
  if v_texto = '' then raise exception 'Escribí un mensaje'; end if;

  select * into v_tap from public.chat_tapar(v_texto, true);
  if cardinality(v_tap.tipos) > 0 and v_rol <> 'pasamanos' then
    v_intentos := public.chat_registrar_intento('pedido', p_pedido, v_texto, v_tap.tipos);
    v_texto := v_tap.texto;
  end if;

  insert into public.pedido_mensajes (pedido_id, autor, rol, texto) values (p_pedido, auth.uid(), v_rol, v_texto)
  returning id into v_id;
  perform public.pedido_chat_marcar_leido(p_pedido);

  v_corto := left(v_texto, 140);
  select pe.id, pe.vendedor_id, c.comprador_id, c.numero into p
  from public.pedidos pe join public.compras c on c.id = pe.compra_id where pe.id = p_pedido;
  if v_rol <> 'comprador' then
    perform public.notificar(p.comprador_id, 'Mensaje sobre tu compra #' || p.numero, v_corto, '/cuenta/compras', p_pedido, false);
  end if;
  if v_rol <> 'vendedor' then
    perform public.notificar(p.vendedor_id, 'Mensaje sobre tu venta #' || p.numero, v_corto, '/vender/ventas/' || p_pedido, p_pedido, false);
  end if;

  return jsonb_build_object(
    'id', v_id,
    'tapado', cardinality(v_tap.tipos) > 0 and v_rol <> 'pasamanos',
    'intentos', v_intentos,
    'aviso', public.chat_param('chat_intentos_aviso', 3),
    'tope', public.chat_param('chat_intentos_bloqueo', 5),
    'bloqueado', public.chat_bloqueado(auth.uid()));
end;
$$;

-- La función vieja sigue existiendo (por si una pestaña quedó abierta con la versión anterior) y ahora filtra
create or replace function public.chat_enviar(p_pedido uuid, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
  return (public.chat_pedido_enviar(p_pedido, p_texto) ->> 'id')::bigint;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5. Bandeja "Mensajes"
-- ─────────────────────────────────────────────────────────────
create or replace function public.mis_conversaciones()
returns table (tipo text, id uuid, rol text, titulo text, foto text, con_quien text, ultimo_texto text,
               ultimo_en timestamptz, no_leidos int, ruta text, estado text)
language sql
stable
security definer
set search_path = public
as $$
  -- Consultas
  select 'consulta', c.id,
    case when c.comprador_id = auth.uid() then 'comprador' else 'vendedor' end,
    p.titulo, p.fotos[1],
    case when c.comprador_id = auth.uid() then coalesce(nullif(v.alias, ''), 'Vendedor')
         else coalesce(nullif(split_part(trim(pf.nombre), ' ', 1), ''), 'Comprador') end,
    um.texto, c.ultimo_en,
    (select count(*)::int from public.consulta_mensajes m
      where m.consulta_id = c.id and m.autor is distinct from auth.uid()
        and m.creado_en > case when c.comprador_id = auth.uid() then c.leido_comprador_en else c.leido_vendedor_en end),
    '/mensajes/' || c.id,
    public.consulta_estado(c.id)
  from public.consultas c
  join public.prendas p on p.id = c.prenda_id
  left join public.vendedores v on v.perfil_id = c.vendedor_id
  left join public.perfiles pf on pf.id = c.comprador_id
  cross join lateral (
    select case when m.texto = '' then '📷 Foto' else m.texto end as texto
    from public.consulta_mensajes m where m.consulta_id = c.id order by m.creado_en desc limit 1
  ) um
  where c.comprador_id = auth.uid() or c.vendedor_id = auth.uid()

  union all

  -- Chats de pedidos con al menos un mensaje
  select 'pedido', pe.id,
    case when co.comprador_id = auth.uid() then 'comprador' else 'vendedor' end,
    case when co.comprador_id = auth.uid() then 'Compra #' else 'Venta #' end || co.numero
      || coalesce(' · ' || it.titulo, ''),
    it.foto,
    case when co.comprador_id = auth.uid() then coalesce(nullif(v.alias, ''), 'Vendedor')
         else coalesce(nullif(split_part(trim(pf.nombre), ' ', 1), ''), 'Comprador') end,
    um.texto, um.creado_en,
    (select count(*)::int from public.pedido_mensajes m
      where m.pedido_id = pe.id and m.autor is distinct from auth.uid()
        and m.creado_en > coalesce((select l.leido_en from public.pedido_chat_leidos l where l.pedido_id = pe.id and l.perfil_id = auth.uid()), '-infinity'::timestamptz)),
    case when co.comprador_id = auth.uid() then '/cuenta/compras/' || co.id else '/vender/ventas/' || pe.id end,
    case when coalesce(public.chat_abierto(pe.id), false) then 'abierta' else 'cerrada' end
  from public.pedidos pe
  join public.compras co on co.id = pe.compra_id
  left join public.vendedores v on v.perfil_id = pe.vendedor_id
  left join public.perfiles pf on pf.id = co.comprador_id
  left join lateral (select i.titulo, i.foto from public.pedido_items i where i.pedido_id = pe.id limit 1) it on true
  cross join lateral (
    select m.texto, m.creado_en from public.pedido_mensajes m where m.pedido_id = pe.id order by m.creado_en desc limit 1
  ) um
  where co.comprador_id = auth.uid() or pe.vendedor_id = auth.uid()

  order by 8 desc
  limit 200;
$$;

create or replace function public.mensajes_no_leidos()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(no_leidos), 0)::int from public.mis_conversaciones();
$$;

-- ─────────────────────────────────────────────────────────────
-- 6. Fotos del chat (bucket privado): carpeta <consulta>/<usuario>/
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.chat_carpeta_rol(p_carpeta text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when p_carpeta ~ '^[0-9a-f-]{36}$' then public.consulta_rol(p_carpeta::uuid) end;
$$;

drop policy if exists "chat: subir en su carpeta" on storage.objects;
create policy "chat: subir en su carpeta" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat'
              and (storage.foldername(name))[2] = auth.uid()::text
              and public.chat_carpeta_rol((storage.foldername(name))[1]) in ('comprador', 'vendedor', 'pasamanos'));
drop policy if exists "chat: ver si participa" on storage.objects;
create policy "chat: ver si participa" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.chat_carpeta_rol((storage.foldername(name))[1]) is not null);

-- ─────────────────────────────────────────────────────────────
-- 7. Tiempo real (Supabase Realtime respeta las políticas de arriba)
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'consulta_mensajes') then
      alter publication supabase_realtime add table public.consulta_mensajes;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedido_mensajes') then
      alter publication supabase_realtime add table public.pedido_mensajes;
    end if;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 8. "Responde rápido": ahora también cuenta las consultas
-- ─────────────────────────────────────────────────────────────
create or replace function public.tienda_indicadores(p_vendedores uuid[])
returns table (vendedor_id uuid, ventas int, resenas int, estrellas numeric, respuesta_min int)
language sql
stable
security definer
set search_path = public
as $$
  with v as (select unnest(p_vendedores[1:50]) as id),
  tiempos as (
    select o.vendedor_id as id, extract(epoch from (o.respondida_en - o.creado_en)) / 60 as m
    from public.ofertas o
    where o.vendedor_id = any(p_vendedores[1:50]) and o.respondida_en is not null and o.creado_en > now() - interval '90 days'
    union all
    select p.vendedor_id, extract(epoch from (r.creado_en - m.creado_en)) / 60
    from public.pedido_mensajes m
    join public.pedidos p on p.id = m.pedido_id
    cross join lateral (
      select m2.creado_en from public.pedido_mensajes m2
      where m2.pedido_id = m.pedido_id and m2.rol = 'vendedor' and m2.creado_en > m.creado_en
      order by m2.creado_en limit 1
    ) r
    where p.vendedor_id = any(p_vendedores[1:50]) and m.rol = 'comprador' and m.creado_en > now() - interval '90 days'
      -- Solo el primer mensaje de cada tanda del comprador
      and not exists (
        select 1 from public.pedido_mensajes a
        where a.pedido_id = m.pedido_id and a.creado_en < m.creado_en and a.rol = 'comprador'
          and not exists (select 1 from public.pedido_mensajes b where b.pedido_id = m.pedido_id and b.rol = 'vendedor' and b.creado_en > a.creado_en and b.creado_en < m.creado_en)
      )
    union all
    -- Consultas antes de comprar (0086), con la misma regla
    select c.vendedor_id, extract(epoch from (r.creado_en - m.creado_en)) / 60
    from public.consulta_mensajes m
    join public.consultas c on c.id = m.consulta_id
    cross join lateral (
      select m2.creado_en from public.consulta_mensajes m2
      where m2.consulta_id = m.consulta_id and m2.rol = 'vendedor' and m2.creado_en > m.creado_en
      order by m2.creado_en limit 1
    ) r
    where c.vendedor_id = any(p_vendedores[1:50]) and m.rol = 'comprador' and m.creado_en > now() - interval '90 days'
      and not exists (
        select 1 from public.consulta_mensajes a
        where a.consulta_id = m.consulta_id and a.creado_en < m.creado_en and a.rol = 'comprador'
          and not exists (select 1 from public.consulta_mensajes b where b.consulta_id = m.consulta_id and b.rol = 'vendedor' and b.creado_en > a.creado_en and b.creado_en < m.creado_en)
      )
  )
  select v.id,
    (select count(*) from public.pedidos p where p.vendedor_id = v.id and p.estado = 'entregado')::int,
    (select count(*) from public.resenas r where r.vendedor_id = v.id and not r.oculta)::int,
    (select round(avg(r.estrellas)::numeric, 1) from public.resenas r where r.vendedor_id = v.id and not r.oculta),
    (select case when count(*) >= 3 then round(percentile_cont(0.5) within group (order by t.m))::int end from tiempos t where t.id = v.id)
  from v;
$$;

-- ─────────────────────────────────────────────────────────────
-- 9. Contrato 1.2 (cláusula del chat): todos lo aceptan en el próximo ingreso
-- ─────────────────────────────────────────────────────────────
insert into public.contratos (version) values ('1.2') on conflict (version) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Permisos
-- ─────────────────────────────────────────────────────────────
revoke execute on function public.chat_registrar_intento(text, uuid, text, text[]) from public, anon, authenticated;
revoke execute on function public.consulta_abrir(uuid) from public, anon;
revoke execute on function public.consulta_enviar(uuid, text, text[]) from public, anon;
revoke execute on function public.consulta_marcar_leida(uuid) from public, anon;
revoke execute on function public.consulta_detalle(uuid) from public, anon;
revoke execute on function public.chat_pedido_enviar(uuid, text) from public, anon;
revoke execute on function public.pedido_chat_marcar_leido(uuid) from public, anon;
revoke execute on function public.mis_conversaciones() from public, anon;
revoke execute on function public.mensajes_no_leidos() from public, anon;
revoke execute on function public.chat_mi_estado() from public, anon;
revoke execute on function public.admin_chat_desbloquear(uuid) from public, anon;
grant execute on function public.chat_tapar(text, boolean) to authenticated;
grant execute on function public.consulta_abrir(uuid) to authenticated;
grant execute on function public.consulta_enviar(uuid, text, text[]) to authenticated;
grant execute on function public.consulta_marcar_leida(uuid) to authenticated;
grant execute on function public.consulta_detalle(uuid) to authenticated;
grant execute on function public.consulta_rol(uuid) to authenticated;
grant execute on function public.consulta_estado(uuid) to authenticated;
grant execute on function public.chat_pedido_enviar(uuid, text) to authenticated;
grant execute on function public.pedido_chat_marcar_leido(uuid) to authenticated;
grant execute on function public.mis_conversaciones() to authenticated;
grant execute on function public.mensajes_no_leidos() to authenticated;
grant execute on function public.chat_mi_estado() to authenticated;
grant execute on function public.admin_chat_desbloquear(uuid) to authenticated;
grant execute on function public.chat_carpeta_rol(text) to authenticated;
