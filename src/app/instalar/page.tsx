import { Instructivo } from './Instructivo';

export const metadata = { title: 'Instalar la app' };

export default function Instalar() {
  return (
    <div className="contenedor max-w-xl py-8">
      <h1 className="text-2xl font-extrabold text-violeta">Instalá Pasamanos en tu celular</h1>
      <p className="mt-1 text-sm text-carbon-500">
        Pasamanos funciona como una app: la agregás a tu pantalla de inicio y entrás de un toque, sin pasar por la tienda de aplicaciones.
      </p>
      <Instructivo />
    </div>
  );
}
