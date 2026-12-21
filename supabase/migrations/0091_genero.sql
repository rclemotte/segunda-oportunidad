-- ─────────────────────────────────────────────────────────────
-- 0091 · Género de los usuarios (pedido de Riccardo, 2026-12-21)
--   · perfiles.genero: 'mujer' | 'hombre' | 'otro' | 'no_decir' (null = sin dato)
--   · perfiles.genero_origen: de dónde salió el dato
--       'declarado' = lo eligió la persona (registro o Mi cuenta): siempre gana
--       'admin'     = lo cargó o corrigió un admin
--       'estimado'  = deducido del primer nombre (genero_por_nombre); es una estimación
--   · Opcional al registrarse y en Mi cuenta. Solo lo ven la persona y los admins.
--   · Para los que ya estaban: al final de este archivo se estima por el nombre
--     (solo a quien no tiene dato). Se puede repetir con el botón de Admin → Usuarios.
--   · admin_rangos_edad() suma el conteo por género (Admin → Actividad).
-- Se puede correr más de una vez.
-- ─────────────────────────────────────────────────────────────

alter table public.perfiles add column if not exists genero text;
alter table public.perfiles add column if not exists genero_origen text;
alter table public.perfiles drop constraint if exists perfiles_genero_check;
alter table public.perfiles add constraint perfiles_genero_check check (
  (genero is null or genero in ('mujer', 'hombre', 'otro', 'no_decir'))
  and (genero_origen is null or genero_origen in ('declarado', 'admin', 'estimado'))
);

-- Estimación por el primer nombre: listas de nombres comunes en Paraguay y, si no está,
-- la terminación (-a mujer, -o hombre). Devuelve null si no se puede saber.
create or replace function public.genero_por_nombre(p_nombre text)
returns text
language plpgsql
immutable
as $$
declare
  n text := lower(translate(split_part(trim(coalesce(p_nombre, '')), ' ', 1), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
begin
  n := regexp_replace(n, '[^a-z]', '', 'g');
  if char_length(n) < 2 then
    return null;
  end if;
  if n = any (array[
    'maria','ana','rosa','carmen','laura','andrea','gabriela','patricia','claudia','sandra','monica','veronica','liz','luz',
    'raquel','ruth','rut','noemi','beatriz','isabel','ines','belen','abigail','araceli','nancy','gladys','mirian','miriam',
    'karen','carolina','natalia','fatima','lourdes','rocio','elizabeth','jazmin','yazmin','yanina','jessica','leticia','lorena',
    'cinthia','cynthia','alejandra','fernanda','sofia','valeria','camila','micaela','milagros','nadia','norma','zunilda',
    'ramona','graciela','marlene','magali','magaly','perla','sara','esther','ester','dahiana','daiana','dayana','dalila','edith',
    'evelyn','evelin','judith','maribel','marisol','soledad','mercedes','dolores','pilar','consuelo','amparo','socorro',
    'ingrid','iris','ivonne','yvonne','janet','jennifer','johana','joana','karin','katherine','kathia','lilian','liliana',
    'lucia','luciana','mabel','marta','martha','nelly','nilda','olga','paola','pamela','raquel','romina','rossana','ruth',
    'silvia','stella','estela','susana','tamara','teresa','vanesa','vanessa','viviana','yolanda','zulma','gisela','gisel',
    'giselle','nathalia','noelia','marcela','marina','mariela','mariana','marisa','analia','angelica','antonia','aurora',
    'blanca','celeste','cecilia','clara','cristina','diana','elena','elsa','emilia','eva','florencia','gloria','irene',
    'josefina','julia','juliana','lidia','lilia','luisa','maite','margarita','martina','victoria','violeta','ximena',
    'agustina','antonella','brenda','daniela','emily','emely','guadalupe','jimena','julieta','kiara','lara','lizzie',
    'lisa','madelaine','mia','nicole','nicol','paula','priscila','rebeca','renata','sabrina','selena','tania','vivian',
    'yessica','yesica','yennifer','zoe','ailin','aylen','belinda','dora','fabiola','flor','hilda','ilda','mirta','miryam',
    'myriam','nidia','nilsa','petrona','porfiria','rosalba','rosalia','rosana','sonia','yamila','yanet','gilda','delia'
  ]) then
    return 'mujer';
  end if;
  if n = any (array[
    'jose','juan','luis','carlos','jorge','miguel','angel','pedro','pablo','ramon','raul','victor','oscar','hugo','julio',
    'cesar','david','daniel','diego','eduardo','enrique','fernando','francisco','gabriel','gustavo','hector','ignacio',
    'javier','jesus','joel','jonathan','jonatan','josue','leonardo','lucas','manuel','marcelo','marcos','mario','martin',
    'matias','mauricio','nelson','nestor','nicolas','osvaldo','ricardo','riccardo','roberto','rodrigo','ruben','samuel',
    'sebastian','sergio','tomas','walter','william','alberto','alejandro','alfredo','andres','antonio','arturo','benjamin',
    'bruno','christian','cristian','derlis','edgar','elias','emilio','esteban','ever','fabian','federico','felipe',
    'freddy','gerardo','gilberto','guillermo','gonzalo','heriberto','hernan','ivan','jaime','joaquin','kevin','lorenzo',
    'luca','mathias','miguelangel','orlando','pascual','rafael','rene','rolando','santiago','saul','thiago','tiago',
    'blas','celso','cirilo','crispin','dionisio','elvio','fermin','fidel','gregorio','isidro','justo','leopoldo','lino',
    'nicanor','ruperto','teodoro','venancio','wilson','aldo','alan','axel','brian','bryan','dylan','enzo','facundo',
    'franco','gaston','ian','isaac','jeremias','juanjose','lautaro','leandro','liam','maximiliano','noah','ramiro',
    'sixto','ulises','valentin','agustin','adrian','abel','adolfo','amado','anibal','apolinar','aristides','bernardo',
    'carmelo','clemente','domingo','dario','elvis','ezequiel','genaro','german','hilario','horacio','humberto','jacinto',
    'jeronimo','juvencio','lazaro','marciano','narciso','norberto','pastor','reinaldo','rigoberto','severo','silvio',
    'teofilo','ubaldo','vicente','wilfrido','zacarias','angelo','nahuel','joshua','bautista','batista','nicola'
  ]) then
    return 'hombre';
  end if;
  if n ~ 'a$' then
    return 'mujer';
  end if;
  if n ~ 'o$' then
    return 'hombre';
  end if;
  return null;
end;
$$;

-- Al crear el perfil toma el género del registro (user_metadata) como declarado.
-- Al cambiarlo: si no es admin queda 'declarado'; un admin manda el origen ('admin' desde el panel,
-- 'estimado' desde admin_estimar_genero) y, si no lo manda, queda 'admin'.
create or replace function public.perfiles_genero()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txt text;
begin
  if tg_op = 'INSERT' then
    if new.genero is null then
      select u.raw_user_meta_data ->> 'genero' into v_txt from auth.users u where u.id = new.id;
      if v_txt in ('mujer', 'hombre', 'otro', 'no_decir') then
        new.genero := v_txt;
        new.genero_origen := 'declarado';
      end if;
    end if;
    return new;
  end if;

  if new.genero is distinct from old.genero or new.genero_origen is distinct from old.genero_origen then
    if new.genero is null then
      new.genero_origen := null;
    elsif auth.uid() is not null and not public.es_admin() then
      new.genero_origen := 'declarado';
    elsif new.genero_origen is null then
      -- Admin o SQL Editor sin decir el origen: cuenta como cargado por un admin
      new.genero_origen := 'admin';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists perfiles_genero on public.perfiles;
create trigger perfiles_genero
  before insert or update of genero, genero_origen on public.perfiles
  for each row execute function public.perfiles_genero();

-- Estima el género por el nombre a quien no tiene dato o solo tiene uno estimado.
-- Nunca toca lo declarado por la persona ni lo cargado por un admin. Devuelve cuántos cambió.
create or replace function public.admin_estimar_genero()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int;
begin
  if auth.uid() is not null and not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  update public.perfiles p
  set genero = e.g, genero_origen = 'estimado'
  from (select id, public.genero_por_nombre(nombre) as g from public.perfiles) e
  where e.id = p.id
    and e.g is not null
    and (p.genero is null or p.genero_origen = 'estimado')
    and p.genero is distinct from e.g;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Admin → Actividad: rangos de edad (0090) + género por grupo
create or replace function public.admin_rangos_edad()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;

  with base as (
    select p.id,
           case when p.fecha_nacimiento is null then null
                else date_part('year', age(current_date, p.fecha_nacimiento))::int end as edad,
           p.genero, p.genero_origen,
           exists (select 1 from public.compras c where c.comprador_id = p.id) as compro,
           exists (select 1 from public.vendedores v where v.perfil_id = p.id) as vende
    from public.perfiles p
    where p.rol = 'usuario'
  ),
  grupos as (
    select 'todos' as grupo, 1 as orden, b.* from base b
    union all select 'compradores', 2, b.* from base b where b.compro
    union all select 'vendedores', 3, b.* from base b where b.vende
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'grupo', g.grupo,
           'total', g.total,
           'sin_dato', g.sin_dato,
           'promedio', g.promedio,
           'rangos', jsonb_build_object(
             'menos_18', g.r0, '18_24', g.r1, '25_34', g.r2, '35_44', g.r3, '45_54', g.r4, '55_mas', g.r5),
           'generos', jsonb_build_object(
             'mujer', g.mujer, 'hombre', g.hombre, 'otro', g.otro, 'no_decir', g.no_decir, 'sin_dato', g.sin_genero),
           'genero_estimado', g.estimado
         ) order by g.orden), '[]'::jsonb)
  into v_res
  from (
    select grupo, orden,
           count(*) as total,
           count(*) filter (where edad is null) as sin_dato,
           round(avg(edad), 1) as promedio,
           count(*) filter (where edad < 18) as r0,
           count(*) filter (where edad between 18 and 24) as r1,
           count(*) filter (where edad between 25 and 34) as r2,
           count(*) filter (where edad between 35 and 44) as r3,
           count(*) filter (where edad between 45 and 54) as r4,
           count(*) filter (where edad >= 55) as r5,
           count(*) filter (where genero = 'mujer') as mujer,
           count(*) filter (where genero = 'hombre') as hombre,
           count(*) filter (where genero = 'otro') as otro,
           count(*) filter (where genero = 'no_decir') as no_decir,
           count(*) filter (where genero is null) as sin_genero,
           count(*) filter (where genero_origen = 'estimado') as estimado
    from grupos
    group by grupo, orden
  ) g;
  return v_res;
end;
$$;

revoke all on function public.admin_estimar_genero() from public, anon;
revoke all on function public.admin_rangos_edad() from public, anon;
grant execute on function public.admin_estimar_genero() to authenticated;
grant execute on function public.admin_rangos_edad() to authenticated;

-- Primera estimación para los que ya estaban (solo quien no tiene dato)
select public.admin_estimar_genero() as perfiles_estimados;
