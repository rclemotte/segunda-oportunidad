import { Download } from 'lucide-react';
import { requerirTransportadora } from '@/lib/sesion';
import { ESTADOS_ENVIO, puede } from '@/lib/envios';
import { Aviso } from '@/components/ui/Aviso';
import { Importador } from './Importador';

export const dynamic = 'force-dynamic';

export default async function Importar() {
  const { subrol } = await requerirTransportadora();
  const estados = Object.entries(ESTADOS_ENVIO).filter(([k]) => !['preparando', 'cancelado'].includes(k));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Exportar solicitudes</h2>
        <p className="text-carbon-500">
          Descargá las solicitudes en CSV (abre en Excel) para cargarlas en tu sistema. Desde el panel de Envíos podés exportar solo una bandeja o con filtros.
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="/transportadora/exportar?b=nuevas" className="btn-primario h-11 px-4"><Download className="h-4 w-4" /> Nuevas solicitudes</a>
          <a href="/transportadora/exportar" className="btn-secundario h-11 px-4"><Download className="h-4 w-4" /> Todos</a>
        </div>
      </section>

      <section className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Importar estados en lote</h2>
        {puede(subrol, 'importar') ? (
          <>
            <p className="text-carbon-500">
              Subí un CSV con las columnas <b>codigo</b> (o <b>guia</b>), <b>estado</b> y, si querés, <b>nota</b>. Podés usar el mismo archivo exportado: completá las columnas
              &quot;guia&quot;, &quot;estado&quot; y &quot;nota&quot;. Si un envío ya está en ese estado no se duplica. &quot;Entregado&quot; no se importa: necesita foto o código en el panel.
            </p>
            <Importador />
            <details className="text-[12px] text-carbon-500">
              <summary className="cursor-pointer font-bold text-violeta">Estados válidos</summary>
              <ul className="mt-1 grid grid-cols-2 gap-x-3">
                {estados.map(([k, v]) => (
                  <li key={k}><code>{k}</code> · {v.nombre}</li>
                ))}
              </ul>
            </details>
          </>
        ) : (
          <Aviso tipo="info">La importación en lote la hacen el administrador, el supervisor o el operador logístico.</Aviso>
        )}
      </section>
    </div>
  );
}
