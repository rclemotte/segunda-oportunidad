import { Sparkles } from 'lucide-react';
import { fecha, fechaHora, gs } from '@/lib/format';
import { urlFoto } from '@/lib/storage';
import { nombreCategoria } from '@/lib/catalogo';
import { ESTADOS_CAMPANA, nombreTipo, urlAnuncio, type Anunciante, type Campana, type Espacio, type Pieza } from '@/lib/ads';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { BotonAccion } from '../Boton';
import { aprobarCampana, cancelarCampanaAdmin, pausarAdmin, reanudarAdmin, rechazarCampana, suspenderCampana } from './actions';

export type PrendaMini = { id: string; titulo: string; fotos: string[]; estado: string };

export function TarjetaCampana({
  c,
  anunciante,
  espacio,
  piezas,
  prendas,
}: {
  c: Campana;
  anunciante?: Anunciante;
  espacio?: Espacio;
  piezas: Pieza[];
  prendas: PrendaMini[];
}) {
  const reservaVigente = c.reserva_hasta && new Date(c.reserva_hasta) > new Date();
  return (
    <div className="tarjeta space-y-2 p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-bold text-violeta">#{c.numero} · {c.nombre}</p>
          <p className="text-carbon-500">{anunciante ? `${anunciante.nombre} (${nombreTipo(anunciante.tipo)})` : ''}</p>
        </div>
        <Etiqueta tono={ESTADOS_CAMPANA[c.estado].tono}>{ESTADOS_CAMPANA[c.estado].nombre}</Etiqueta>
      </div>
      <p>
        {espacio?.nombre ?? c.espacio}
        {c.categoria ? ` · ${nombreCategoria(c.categoria)}` : ''}
        {c.exclusivo ? ' · exclusivo' : ''} · {fecha(c.desde)} al {fecha(c.hasta)} ({c.dias} d) · <b>{gs(c.total_gs)}</b>
        {c.descuento_gs > 0 ? <span className="text-carbon-500"> (−{c.descuento_pct}% plan)</span> : null}
      </p>
      {piezas.some((p) => p.imagen_path) &&
        piezas.map((p) => (
          <div key={p.id} className="space-y-1">
            <div className="relative overflow-hidden rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlAnuncio(p.imagen_path)} alt={p.titulo} className="max-h-48 w-full object-cover" />
              <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-[11px] font-bold text-violeta-700"><Sparkles className="h-3 w-3" /> Patrocinado</span>
            </div>
            {p.imagen_movil_path && (
              <a href={urlAnuncio(p.imagen_movil_path)} target="_blank" rel="noreferrer" className="text-[12px] font-bold text-violeta underline">Ver imagen para celular</a>
            )}
            {p.texto && <p className="text-[13px]">{p.texto}</p>}
            {p.enlace && <p className="break-all text-[12px] text-carbon-500">Enlace: {p.enlace}</p>}
          </div>
        ))}
      {prendas.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {prendas.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.id} src={urlFoto(p.fotos[0])} alt={p.titulo} title={p.titulo} className={`h-12 w-12 rounded-lg object-cover ${p.estado === 'activa' ? '' : 'opacity-40'}`} />
          ))}
        </div>
      )}
      {c.estado === 'pendiente_pago' && (
        <p className="text-[12px] text-carbon-500">{reservaVigente ? `Lugar reservado hasta ${fechaHora(c.reserva_hasta)}` : 'Reserva vencida (el lugar ya está libre)'}</p>
      )}
      {c.motivo && <p className="text-[12px] text-error">Motivo: {c.motivo}</p>}
      <p className="text-[12px] text-carbon-500">Creada el {fecha(c.creado_en)}{c.enviada_en ? ` · enviada ${fechaHora(c.enviada_en)}` : ''}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        {c.estado === 'en_revision' && (
          <>
            <BotonAccion accion={aprobarCampana} args={[c.id]} texto="Aprobar anuncio" clase="btn-acento h-9 px-4 text-[13px]" confirmar="¿Aprobar este anuncio? Se le pide el pago al anunciante." />
            <BotonAccion accion={rechazarCampana} args={[c.id]} texto="Pedir cambios" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="¿Qué tiene que cambiar?" />
          </>
        )}
        {['activa', 'programada'].includes(c.estado) && <BotonAccion accion={pausarAdmin} args={[c.id]} texto="Pausar" clase="btn-secundario h-9 px-3 text-[13px]" confirmar="¿Pausar esta campaña?" />}
        {c.estado === 'pausada' && !c.revision_denuncias && <BotonAccion accion={reanudarAdmin} args={[c.id]} texto="Reanudar" clase="btn-secundario h-9 px-3 text-[13px]" />}
        {['activa', 'programada', 'pausada'].includes(c.estado) && (
          <>
            <BotonAccion accion={suspenderCampana} args={[c.id, 'no']} texto="Suspender y devolver" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Motivo (sin culpa del anunciante: se le devuelven los días sin usar)" />
            <BotonAccion accion={suspenderCampana} args={[c.id, 'si']} texto="Suspender por incumplimiento" clase="btn-secundario h-9 px-3 text-[13px] text-error" pedirTexto="Qué incumplió (no corresponde reembolso)" />
          </>
        )}
        {['en_revision', 'pendiente_pago'].includes(c.estado) && (
          <BotonAccion accion={cancelarCampanaAdmin} args={[c.id]} texto="Cancelar" clase="btn-secundario h-9 px-3 text-[13px] text-error" confirmar="¿Cancelar esta campaña? Se libera el lugar." />
        )}
      </div>
    </div>
  );
}
