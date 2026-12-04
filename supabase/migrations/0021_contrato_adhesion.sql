-- Pasamanos · 0021 · Contrato de adhesión con aceptación registrada
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
-- Requiere 0020 antes. Conviene correrla junto con el deploy del PR: desde ese momento, quien
-- no aceptó el contrato no puede comprar, ofertar, publicar, registrarse como vendedor,
-- revender ni pedir una suscripción (la app le muestra el contrato para aceptarlo).
--
-- * contratos: versiones publicadas. La vigente es la última. El texto está en el repo
--   (src/legal/contrato-v1.0.md) y en cada aceptación se guarda su huella SHA-256.
-- * aceptaciones_contrato: cuenta, versión, huella del texto, fecha y hora, IP, navegador e
--   identificador de la sesión. Cada nueva aceptación o confirmación es una fila más.
--   El usuario ve y descarga las suyas en Mi cuenta → Contrato; el admin ve todas.

create table if not exists public.contratos (
  version text primary key check (char_length(version) between 1 and 20),
  vigente_desde timestamptz not null default now()
);
insert into public.contratos (version) values ('1.0') on conflict (version) do nothing;

alter table public.contratos enable row level security;
drop policy if exists contratos_ver on public.contratos;
create policy contratos_ver on public.contratos for select using (true);
drop policy if exists contratos_admin on public.contratos;
create policy contratos_admin on public.contratos for all using (public.es_admin()) with check (public.es_admin());

create table if not exists public.aceptaciones_contrato (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfiles (id) on delete cascade,
  version text not null references public.contratos (version),
  hash_texto text not null check (char_length(hash_texto) = 64),
  tipo text not null default 'aceptacion' check (tipo in ('aceptacion', 'confirmacion')),
  aceptado_en timestamptz not null default now(),
  ip text not null default '' check (char_length(ip) <= 100),
  user_agent text not null default '' check (char_length(user_agent) <= 400),
  sesion_id text not null default '' check (char_length(sesion_id) <= 100)
);
create index if not exists aceptaciones_contrato_perfil_idx on public.aceptaciones_contrato (perfil_id, aceptado_en desc);

-- Solo lectura para el usuario (las suyas) y el admin (todas). Se escribe con aceptar_contrato().
alter table public.aceptaciones_contrato enable row level security;
drop policy if exists aceptaciones_ver on public.aceptaciones_contrato;
create policy aceptaciones_ver on public.aceptaciones_contrato for select
  using (perfil_id = auth.uid() or public.es_admin());

create or replace function public.contrato_vigente()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select version from public.contratos order by vigente_desde desc, version desc limit 1;
$$;

-- ¿La cuenta aceptó la versión vigente?
create or replace function public.contrato_aceptado(p_perfil uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.aceptaciones_contrato
    where perfil_id = p_perfil and version = public.contrato_vigente()
  );
$$;

-- Registra la aceptación (o una confirmación posterior) de la versión vigente
create or replace function public.aceptar_contrato(
  p_version text,
  p_hash text,
  p_ip text default '',
  p_user_agent text default '',
  p_tipo text default 'aceptacion'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_sesion text := '';
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  if p_version is distinct from public.contrato_vigente() then
    raise exception 'Hay una versión más nueva del contrato. Recargá la página.';
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Contrato no válido'; end if;
  begin
    v_sesion := coalesce(auth.jwt() ->> 'session_id', '');
  exception when others then
    v_sesion := '';
  end;

  insert into public.aceptaciones_contrato (perfil_id, version, hash_texto, tipo, ip, user_agent, sesion_id)
  values (v_uid, p_version, p_hash,
          case when p_tipo = 'confirmacion' then 'confirmacion' else 'aceptacion' end,
          left(coalesce(p_ip, ''), 100), left(coalesce(p_user_agent, ''), 400), left(v_sesion, 100))
  returning id into v_id;
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Sin contrato aceptado no se opera (cláusula segunda)
-- ─────────────────────────────────────────────────────────────
create or replace function public.exigir_contrato()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Admin, procesos internos y el SQL Editor (sin usuario) no se frenan
  if v_uid is null or public.es_admin() or current_setting('app.sistema', true) = 'si' then
    return new;
  end if;
  if not public.contrato_aceptado(v_uid) then
    raise exception 'Antes de operar tenés que aceptar el contrato de adhesión de Pasamanos (pasamanos.com.py/contrato).';
  end if;
  return new;
end;
$$;

drop trigger if exists compras_exigir_contrato on public.compras;
create trigger compras_exigir_contrato before insert on public.compras
  for each row execute function public.exigir_contrato();
drop trigger if exists ofertas_exigir_contrato on public.ofertas;
create trigger ofertas_exigir_contrato before insert on public.ofertas
  for each row execute function public.exigir_contrato();
drop trigger if exists prendas_exigir_contrato on public.prendas;
create trigger prendas_exigir_contrato before insert on public.prendas
  for each row execute function public.exigir_contrato();
drop trigger if exists vendedores_exigir_contrato on public.vendedores;
create trigger vendedores_exigir_contrato before insert on public.vendedores
  for each row execute function public.exigir_contrato();
drop trigger if exists pedidos_mayoristas_exigir_contrato on public.pedidos_mayoristas;
create trigger pedidos_mayoristas_exigir_contrato before insert on public.pedidos_mayoristas
  for each row execute function public.exigir_contrato();
drop trigger if exists pagos_suscripcion_exigir_contrato on public.pagos_suscripcion;
create trigger pagos_suscripcion_exigir_contrato before insert on public.pagos_suscripcion
  for each row execute function public.exigir_contrato();

grant select on public.contratos to anon, authenticated;
grant insert, update, delete on public.contratos to authenticated;
grant select on public.aceptaciones_contrato to authenticated;
grant execute on function public.contrato_vigente() to anon, authenticated;
grant execute on function public.contrato_aceptado(uuid) to authenticated;
grant execute on function public.aceptar_contrato(text, text, text, text, text) to authenticated;
