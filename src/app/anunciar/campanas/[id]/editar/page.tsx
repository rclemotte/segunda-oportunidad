import { notFound, redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/sesion';
import type { Anunciante, Campana, Pieza } from '@/lib/ads';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { FormCampana } from '../../../FormCampana';
import { datosCampana } from '../../../datos';

export const metadata = { title: 'Editar campaña · Pasamanos Ads' };

export default async function EditarCampana({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion(`/anunciar/campanas/${params.id}/editar`);
  const [{ data: a }, { data: c }, { data: pz }] = await Promise.all([
    supabase.from('ads_anunciantes').select('*').eq('perfil_id', user.id).maybeSingle(),
    supabase.from('ads_campanas').select('*').eq('id', params.id).maybeSingle(),
    supabase.from('ads_piezas').select('*').eq('campana_id', params.id).order('orden'),
  ]);
  const anunciante = a as Anunciante | null;
  const campana = c as Campana | null;
  if (!anunciante || !campana || campana.anunciante_id !== anunciante.id) notFound();
  if (!['borrador', 'rechazada'].includes(campana.estado)) redirect(`/anunciar/campanas/${campana.id}`);
  const d = await datosCampana(supabase, user.id, anunciante);
  return (
    <>
      <Titulo titulo={`Campaña #${campana.numero}`} subtitulo="Editar y enviar" volver={`/anunciar/campanas/${campana.id}`} />
      {campana.estado === 'rechazada' && campana.motivo && <div className="mb-4"><Aviso tipo="error">Para corregir: {campana.motivo}</Aviso></div>}
      <FormCampana usuarioId={user.id} {...d} inicial={campana} piezas={(pz ?? []) as Pieza[]} />
    </>
  );
}
