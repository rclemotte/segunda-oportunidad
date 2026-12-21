-- ─────────────────────────────────────────────────────────────
-- 0097 · Número de cédula de cada persona (pedido de Riccardo, 2026-12-21)
--   · perfiles.ci_numero (solo números, 5 a 9 dígitos) y ci_confirmada_en.
--     Solo la ven la persona y los admins (regla de perfiles: perfiles_ver_propio).
--   · Los nuevos la escriben al registrarse ("Confirmo que este es mi número de
--     cédula"); viaja en user_metadata, como la fecha de nacimiento (0090).
--   · Los que ya tenían cuenta la confirman una sola vez en su próxima compra.
--   · Una vez guardada, la persona ya no la puede cambiar: solo un admin
--     (Admin → Usuarios).
--   · Los vendedores: se copia la cédula de sus datos de vendedor
--     (vendedores_privado), ahora y cada vez que la cargan.
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

alter table public.perfiles add column if not exists ci_numero text;
alter table public.perfiles add column if not exists ci_confirmada_en timestamptz;
alter table public.perfiles drop constraint if exists perfiles_ci_numero_check;
alter table public.perfiles add constraint perfiles_ci_numero_check check (ci_numero is null or ci_numero ~ '^[0-9]{5,9}$');
create index if not exists perfiles_ci_numero_idx on public.perfiles (ci_numero) where ci_numero is not null;

-- Deja solo los números; si no quedan entre 5 y 9 dígitos, null
create or replace function public.ci_limpia(p text)
returns text
language sql
immutable
as $$
  select case when regexp_replace(coalesce(p, ''), '\D', '', 'g') ~ '^[0-9]{5,9}$'
              then regexp_replace(p, '\D', '', 'g') end;
$$;

create or replace function public.perfiles_ci()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.ci_numero is null then
      select public.ci_limpia(u.raw_user_meta_data ->> 'ci_numero') into new.ci_numero from auth.users u where u.id = new.id;
    else
      new.ci_numero := public.ci_limpia(new.ci_numero);
    end if;
    if new.ci_numero is not null and new.ci_confirmada_en is null then
      new.ci_confirmada_en := now();
    end if;
    return new;
  end if;

  if new.ci_numero is distinct from old.ci_numero then
    -- Confirmada = fija para la persona; solo un admin la corrige
    if old.ci_numero is not null and auth.uid() is not null and not public.es_admin() then
      raise exception 'Tu número de cédula ya está confirmado. Si hay un error, escribinos.';
    end if;
    if new.ci_numero is not null then
      if public.ci_limpia(new.ci_numero) is null then
        raise exception 'El número de cédula no es válido (solo números, de 5 a 9 cifras)';
      end if;
      new.ci_numero := public.ci_limpia(new.ci_numero);
      new.ci_confirmada_en := now();
    else
      new.ci_confirmada_en := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists perfiles_ci on public.perfiles;
create trigger perfiles_ci
  before insert or update of ci_numero on public.perfiles
  for each row execute function public.perfiles_ci();

-- Vendedores: la cédula de sus datos de vendedor pasa a su perfil si todavía no tenía
create or replace function public.vendedores_privado_ci_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.perfiles
     set ci_numero = public.ci_limpia(new.ci_numero)
   where id = new.perfil_id
     and ci_numero is null
     and public.ci_limpia(new.ci_numero) is not null;
  return new;
end;
$$;

drop trigger if exists vendedores_privado_ci_perfil on public.vendedores_privado;
create trigger vendedores_privado_ci_perfil
  after insert or update of ci_numero on public.vendedores_privado
  for each row execute function public.vendedores_privado_ci_perfil();

-- Los vendedores que ya estaban
update public.perfiles p
   set ci_numero = public.ci_limpia(vp.ci_numero)
  from public.vendedores_privado vp
 where vp.perfil_id = p.id
   and p.ci_numero is null
   and public.ci_limpia(vp.ci_numero) is not null;

grant execute on function public.ci_limpia(text) to authenticated;
