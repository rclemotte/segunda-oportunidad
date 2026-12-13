import { redirect } from 'next/navigation';
import type { CategoriaPe } from '@/lib/enviosPropios';
import { Titulo } from '@/components/ui/Titulo';
import { miComercio } from '../datos';
import { Importador } from './Importador';

export const metadata = { title: 'Cargar planilla · Pasamanos Envíos' };

export default async function ImportarEnvios() {
  const { supabase, comercio } = await miComercio('/envios/comercio/envios/importar');
  if (!comercio || comercio.estado !== 'aprobado') redirect('/envios/comercio');
  const { data } = await supabase.from('categorias_pe').select('*').eq('habilitada', true).order('orden');
  return (
    <>
      <Titulo titulo="Cargar envíos desde una planilla" subtitulo="Excel o CSV, hasta 200 por vez" volver="/envios/comercio/envios" />
      <Importador categorias={(data ?? []) as CategoriaPe[]} />
    </>
  );
}
