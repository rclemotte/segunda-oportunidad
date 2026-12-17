-- Ajustes de planes según el brief (decisión de Riccardo, 17/12/2026). Requiere 0078.
--   1) Habitual sin mensualidad hasta el 31/03/2027 (sigue el 15% de comisión). El vendedor lo activa solo,
--      sin transferencia, y le dura hasta esa fecha; después vuelve a Ocasional si no paga. Editable en Admin → Planes.
--   2) Cada publicación dura: Ocasional 15 días, Habitual 30, Profesional 30 (para que no dure menos que Habitual).
--   3) Profesional por invitación = 3 meses gratis: es el "Dar Profesional" de Admin → Suscripciones (90 días por defecto, en la app).

alter table public.planes add column if not exists gratis_hasta date;
comment on column public.planes.gratis_hasta is 'Sin mensualidad hasta este día inclusive, hora de Paraguay (null = se paga)';

update public.planes set gratis_hasta = date '2027-03-31' where codigo = 'emprende';

update public.planes set dias_publicacion = 15 where codigo = 'ninguno';
update public.planes set dias_publicacion = 30 where codigo in ('emprende', 'pro');

-- El vendedor activa un plan que hoy no cobra mensualidad
create or replace function public.activar_plan_gratis(p_plan text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pl public.planes;
  v_v public.vendedores;
  v_vigente text;
  v_hasta timestamptz;
begin
  if v_uid is null then raise exception 'Tenés que iniciar sesión'; end if;
  select * into v_pl from public.planes where codigo = p_plan;
  if not found or p_plan = 'ninguno' then raise exception 'Plan no válido'; end if;
  if v_pl.gratis_hasta is null or v_pl.gratis_hasta < (now() at time zone 'America/Asuncion')::date then
    raise exception 'El plan % no está gratis', v_pl.nombre;
  end if;

  select * into v_v from public.vendedores where perfil_id = v_uid for update;
  if not found then raise exception 'Primero registrá tu tienda'; end if;
  v_vigente := public.plan_vigente(v_v.plan, v_v.plan_vence_en);
  if v_vigente not in ('ninguno', p_plan) then
    raise exception 'Tu tienda ya tiene el plan %', (select nombre from public.planes where codigo = v_vigente);
  end if;

  -- Hasta el final del último día gratis (23:59:59), hora de Paraguay
  v_hasta := ((v_pl.gratis_hasta + 1)::timestamp at time zone 'America/Asuncion') - interval '1 second';
  if v_vigente = p_plan and v_v.plan_vence_en >= v_hasta then
    return v_v.plan_vence_en;  -- ya lo tiene por más tiempo (pagó): no se acorta
  end if;

  perform set_config('app.sistema', 'si', true);
  update public.vendedores set plan = p_plan, plan_vence_en = v_hasta where perfil_id = v_uid;
  perform public.registrar_auditoria('plan_gratis_' || p_plan, 'vendedores', v_uid::text);
  return v_hasta;
end;
$$;

revoke execute on function public.activar_plan_gratis(text) from public, anon;
grant execute on function public.activar_plan_gratis(text) to authenticated;
