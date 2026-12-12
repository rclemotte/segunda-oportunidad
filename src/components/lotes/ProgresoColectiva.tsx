import { Users } from 'lucide-react';
import { fecha } from '@/lib/format';
import { ESTADOS_COLECTIVA, type ColectivaInfo } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';

const n = (x: number) => x.toLocaleString('es-PY');

/** Barra de la compra colectiva: pagado (violeta), anotado sin pagar (lavanda), lo que falta (gris) */
export function ProgresoColectiva({ c, compacto = false }: { c: ColectivaInfo; compacto?: boolean }) {
  const obj = Math.max(c.objetivo || 1, 1);
  const pagado = Math.min(100, (c.financiadas * 100) / obj);
  const anotado = Math.min(100 - pagado, ((c.comprometidas - c.financiadas) * 100) / obj);
  const est = ESTADOS_COLECTIVA[c.estado];
  const barra = (
    <div className="flex h-2.5 overflow-hidden rounded-full bg-carbon/10" title={`${n(c.financiadas)} pagadas · ${n(c.comprometidas)} anotadas de ${n(c.objetivo)}`}>
      <div className="h-full bg-violeta" style={{ width: `${pagado}%` }} />
      <div className="h-full bg-violeta-400" style={{ width: `${anotado}%` }} />
    </div>
  );
  if (compacto) {
    return (
      <div className="space-y-1 rounded-xl bg-lavanda/60 p-2">
        <p className="flex items-center gap-1 text-[12px] font-bold text-violeta">
          <Users className="h-3.5 w-3.5" /> Compra colectiva: {n(c.comprometidas)} de {n(c.objetivo)} unidades
        </p>
        {barra}
        <p className="text-[11px] text-carbon-500">
          {c.estado === 'abierta' ? `Faltan ${n(c.restante)}` : est.nombre}
          {c.cierre && c.estado !== 'confirmada' && c.estado !== 'fallida' ? ` · cierra el ${fecha(c.cierre)}` : ''}
        </p>
      </div>
    );
  }
  return (
    <section className="tarjeta space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-violeta"><Users className="h-5 w-5" /> Compra colectiva</h2>
        <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
      </div>
      {barra}
      <div className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
        <p><span className="block text-carbon-500">Objetivo</span><b>{n(c.objetivo)} u.</b></p>
        <p><span className="block text-carbon-500">Anotadas</span><b>{n(c.comprometidas)} u.</b></p>
        <p><span className="block text-carbon-500">Pagadas</span><b>{n(c.financiadas)} u.</b></p>
        <p><span className="block text-carbon-500">{c.estado === 'confirmada' || c.estado === 'fallida' ? 'Cerró' : 'Cierra'}</span><b>{c.cerrada_en ? fecha(c.cerrada_en) : c.cierre ? fecha(c.cierre) : '—'}</b></p>
      </div>
      <p className="text-[12px] text-carbon-500">
        {c.participantes} {c.participantes === 1 ? 'comprador' : 'compradores'}
        {c.estado === 'abierta' && ` · faltan ${n(c.restante)} unidades para llegar al objetivo`}
        {c.estado === 'pago' && ` · cada anotado tiene ${c.horas_pago} horas para pagar`}
      </p>
    </section>
  );
}
