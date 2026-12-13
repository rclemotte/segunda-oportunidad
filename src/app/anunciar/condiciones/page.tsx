import { ADS_CONDICIONES } from '@/legal/ads';
import { TextoLegal } from '@/components/TextoLegal';
import { Titulo } from '@/components/ui/Titulo';

export const metadata = { title: 'Condiciones · Pasamanos Ads' };

export default function CondicionesAds() {
  return (
    <>
      <Titulo titulo={ADS_CONDICIONES.titulo} subtitulo={`Versión ${ADS_CONDICIONES.version} (borrador)`} volver="/anunciar" />
      <div className="tarjeta p-5">
        <TextoLegal texto={ADS_CONDICIONES.texto} />
      </div>
    </>
  );
}
