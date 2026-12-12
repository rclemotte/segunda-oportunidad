import type { Incidencia } from '@/lib/envios';
import { Expediente } from './Expediente';
import { ReportarIncidencia } from './ReportarIncidencia';

/** Incidencias del pedido para vendedor y comprador: ver, comentar y reportar (tipos permitidos a las partes). */
export function BloqueIncidencias({ pedidoId, incidencias, puedeReportar }: { pedidoId: string; incidencias: Incidencia[]; puedeReportar: boolean }) {
  if (!incidencias.length && !puedeReportar) return null;
  return (
    <section className="tarjeta mt-4 space-y-3 p-4 text-sm">
      <h2 className="font-extrabold text-violeta">Incidencias</h2>
      {!incidencias.length && <p className="text-carbon-500">¿Algún problema con el envío? Registralo y Pasamanos lo sigue con la transportadora.</p>}
      {incidencias.map((i) => <Expediente key={i.id} inc={i} />)}
      {puedeReportar && <ReportarIncidencia pedidoId={pedidoId} partes />}
    </section>
  );
}
