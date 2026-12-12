import { CLUB_CONDICIONES_TEXTO } from '@/legal/club';
import { TextoLegal } from '@/components/TextoLegal';
import { Titulo } from '@/components/ui/Titulo';

export const metadata = { title: 'Condiciones de Pasamanos Club' };

export default function CondicionesClub() {
  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo="Condiciones del Club" volver="/club" />
      <article className="tarjeta p-6">
        <TextoLegal texto={CLUB_CONDICIONES_TEXTO} />
      </article>
    </div>
  );
}
