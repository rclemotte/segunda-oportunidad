import { cargarMultiplica } from '@/lib/multiplicaDatos';
import { ListaPromos } from '@/components/multiplica/ListaPromos';
import { Pagina, TituloSeccion } from '@/components/multiplica/Piezas';
import { FormCampana } from './FormCampana';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ofertas flash y liquidación' };

export default async function Ofertas({ searchParams }: { searchParams: { editar?: string; tipo?: string; dias?: string; pct?: string } }) {
  const { campanas, prendas, promos } = await cargarMultiplica('/vender/multiplica/ofertas');
  const editar = campanas.find((c) => c.id === searchParams.editar);
  const suyas = promos.filter((p) => p.herramienta === 'ofertas');
  const cifras = (x?: string) => (x && /^\d{1,4}$/.test(x) ? x : undefined);
  return (
    <Pagina titulo={editar ? 'Editar promoción' : 'Ofertas flash y liquidación'} texto="Descuentos por tiempo limitado o para liquidar stock." volver="/vender/multiplica">
      <FormCampana
        key={editar?.id ?? 'nueva'}
        editar={editar}
        sugerido={{ tipo: searchParams.tipo === 'liquidacion' ? 'liquidacion' : 'flash', dias: cifras(searchParams.dias), pct: cifras(searchParams.pct) }}
        prendas={prendas.map((p) => ({ id: p.id, titulo: p.titulo, precio: p.precio_gs }))}
      />
      {suyas.length > 0 && (
        <section id="lista" className="mt-7 scroll-mt-20" aria-labelledby="lista-titulo">
          <TituloSeccion id="lista-titulo">Tus ofertas</TituloSeccion>
          <ListaPromos promos={suyas} todas />
        </section>
      )}
    </Pagina>
  );
}
