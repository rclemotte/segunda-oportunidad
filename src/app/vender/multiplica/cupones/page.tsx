import { cargarMultiplica } from '@/lib/multiplicaDatos';
import { ListaPromos } from '@/components/multiplica/ListaPromos';
import { Pagina, TituloSeccion } from '@/components/multiplica/Piezas';
import { FormCupon } from './FormCupon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cupones de tu tienda' };

export default async function Cupones({ searchParams }: { searchParams: { editar?: string } }) {
  const { cupones, promos } = await cargarMultiplica('/vender/multiplica/cupones');
  const editar = cupones.find((c) => c.id === searchParams.editar);
  const suyos = promos.filter((p) => p.herramienta === 'cupones');
  return (
    <Pagina titulo={editar ? 'Editar cupón' : 'Cupones de tu tienda'} texto="Creá códigos de descuento para compartir con tus clientes." volver="/vender/multiplica">
      <FormCupon key={editar?.id ?? 'nuevo'} editar={editar} />
      {suyos.length > 0 && (
        <section id="lista" className="mt-7 scroll-mt-20" aria-labelledby="lista-titulo">
          <TituloSeccion id="lista-titulo">Tus cupones</TituloSeccion>
          <ListaPromos promos={suyos} todas />
        </section>
      )}
    </Pagina>
  );
}
