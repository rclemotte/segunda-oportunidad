import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import type { Anunciante } from '@/lib/ads';
import { Titulo } from '@/components/ui/Titulo';
import { FormCampana } from '../FormCampana';
import { datosCampana } from '../datos';

export const metadata = { title: 'Nueva campaña · Pasamanos Ads' };

export default async function NuevaCampana() {
  const { supabase, user } = await requerirSesion('/anunciar/nueva');
  const { data } = await supabase.from('ads_anunciantes').select('*').eq('perfil_id', user.id).maybeSingle();
  const anunciante = data as Anunciante | null;
  if (!anunciante || anunciante.estado !== 'aprobado') redirect('/anunciar');
  const d = await datosCampana(supabase, user.id, anunciante);
  return (
    <>
      <Titulo titulo="Nueva campaña" subtitulo="Elegí dónde, qué y cuándo. El precio se calcula al instante." volver="/anunciar" />
      <FormCampana usuarioId={user.id} {...d} />
    </>
  );
}
