-- 0085 · Admin → Prendas: rechazar una publicación explicando el motivo.
-- La prenda queda retirada (no se ve en el catálogo), se guarda el motivo y el
-- vendedor recibe un aviso en la campanita. En "Mis prendas" la ve como Rechazada
-- con el motivo. Se puede correr más de una vez. Va después de 0084.

alter table public.prendas
  add column if not exists rechazo_motivo text,
  add column if not exists rechazada_en timestamptz;

alter table public.prendas drop constraint if exists prendas_rechazo_motivo_check;
alter table public.prendas add constraint prendas_rechazo_motivo_check
  check (rechazo_motivo is null or char_length(rechazo_motivo) <= 600);

create or replace function public.admin_rechazar_prenda(p_prenda uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_prenda record;
begin
  if not public.es_admin() then
    raise exception 'Solo para administradores';
  end if;
  if char_length(v_motivo) < 5 then
    raise exception 'Escribí el motivo del rechazo';
  end if;
  v_motivo := left(v_motivo, 600);

  select id, titulo, vendedor_id, estado into v_prenda from public.prendas where id = p_prenda for update;
  if not found then
    raise exception 'No se encontró la publicación';
  end if;
  if v_prenda.estado not in ('activa', 'pausada') then
    raise exception 'Solo se puede rechazar una publicación activa o pausada (esta está %)', v_prenda.estado;
  end if;

  update public.prendas
     set estado = 'retirada', rechazo_motivo = v_motivo, rechazada_en = now()
   where id = p_prenda;

  perform public.notificar(
    v_prenda.vendedor_id,
    'Rechazamos tu publicación «' || left(v_prenda.titulo, 60) || '»',
    v_motivo,
    '/vender/prendas?ver=rechazadas'
  );
  perform public.registrar_auditoria('rechazar_prenda', 'prendas', p_prenda::text);
end;
$$;

revoke execute on function public.admin_rechazar_prenda(uuid, text) from public, anon;
grant execute on function public.admin_rechazar_prenda(uuid, text) to authenticated;
