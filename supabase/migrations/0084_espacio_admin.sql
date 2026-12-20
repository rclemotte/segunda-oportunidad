-- 0084 · Admin → Hoy → Espacio: cuánto ocupan la base de datos y las fotos.
-- Una sola función de lectura para el admin. No crea tablas ni cambia datos.

create or replace function public.admin_espacio()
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

  select jsonb_build_object(
    'base_bytes', pg_database_size(current_database()),
    'tablas', coalesce((
      select jsonb_agg(t order by t.bytes desc)
      from (
        select c.relname as tabla, pg_total_relation_size(c.oid) as bytes, c.reltuples::bigint as filas
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by pg_total_relation_size(c.oid) desc
        limit 12
      ) t
    ), '[]'::jsonb),
    'buckets', coalesce((
      select jsonb_agg(b order by b.bytes desc)
      from (
        select o.bucket_id as bucket,
               count(*) as archivos,
               coalesce(sum((o.metadata->>'size')::bigint), 0) as bytes,
               coalesce(max((o.metadata->>'size')::bigint), 0) as mayor
        from storage.objects o
        group by o.bucket_id
      ) b
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

revoke execute on function public.admin_espacio() from public, anon;
grant execute on function public.admin_espacio() to authenticated;
