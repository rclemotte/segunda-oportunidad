import Link from 'next/link';
import { Boxes, MapPin, Phone } from 'lucide-react';
import { requerirTransportadora } from '@/lib/sesion';
import { fecha, fechaHora } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { ESTADOS_ENVIO_LOTE, type RetiroLote } from '@/lib/lotes';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { BotonRetiro, EstadoEnvio } from './Acciones';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Retiros de lotes mayoristas' };

const MOD: Record<string, string> = { domicilio: 'A domicilio', sucursal: 'Retira en sucursal', flete: 'Flete' };

export default async function RetirosLotes({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, interno } = await requerirTransportadora();
  const desde = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabase.rpc('tr_retiros_lote', { p_desde: desde });
  const todos = (data ?? []) as RetiroLote[];
  const ver = searchParams.ver ?? 'retirar';
  const abiertos = (r: RetiroLote) => r.envios.some((e) => !['entregado', 'cancelado'].includes(e.estado));
  const retiros = todos.filter((r) => (ver === 'retirar' ? r.estado === 'programado' : ver === 'camino' ? r.estado === 'retirado' && abiertos(r) : !abiertos(r)));

  const fotos = retiros.flatMap((r) => r.envios.flatMap((e) => e.fotos));
  const { data: firmadas } = fotos.length ? await supabase.storage.from('envios').createSignedUrls(fotos, 3600) : { data: [] };
  const url = Object.fromEntries((firmadas ?? []).map((f) => [f.path, f.signedUrl]));

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Lotes mayoristas: cada retiro es un depósito de proveedor con uno o más pedidos, cada uno embalado por separado con su código LT.
        {interno && ' Los fletes (sin transportadora) los coordina Logística.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {[['retirar', 'Para retirar'], ['camino', 'En camino'], ['cerrados', 'Entregados']].map(([v, t]) => (
          <Link key={v} href={`?ver=${v}`} className={`chip ${ver === v ? 'chip-activo' : ''}`}>{t}</Link>
        ))}
      </div>
      {error && <p className="text-sm text-error">{error.message}</p>}
      {!retiros.length && <Vacio icono={Boxes} titulo="No hay retiros en esta lista" />}
      {retiros.map((r) => {
        const listos = r.envios.filter((e) => e.estado === 'listo');
        const w = linkWhatsapp(r.deposito.telefono);
        return (
          <article key={r.id} className="tarjeta space-y-3 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-lg font-extrabold text-violeta">{r.codigo} · {fecha(r.fecha)}</p>
                <p className="font-bold">{r.deposito.nombre}{!r.transportadora_id && <span className="ml-2"><Etiqueta tono="alerta">Flete Pasamanos</Etiqueta></span>}</p>
                <p className="flex items-center gap-1 text-carbon-500"><MapPin className="h-4 w-4" />{[r.deposito.direccion, r.deposito.ciudad, r.deposito.departamento].filter(Boolean).join(', ')}</p>
                {r.deposito.referencia && <p className="text-carbon-500">{r.deposito.referencia}</p>}
                {r.deposito.telefono && (w ? <a href={w} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold text-violeta"><Phone className="h-4 w-4" />{r.deposito.telefono} ↗</a> : <p>{r.deposito.telefono}</p>)}
              </div>
              <div className="text-right">
                <p className="text-carbon-500">{r.envios.length} pedidos · {r.envios.reduce((a, e) => a + (e.paquetes ?? 0), 0)} paquetes · {r.envios.reduce((a, e) => a + Number(e.peso_kg ?? 0), 0).toLocaleString('es-PY')} kg</p>
                {r.estado === 'programado' && listos.length > 0 && <div className="mt-2"><BotonRetiro retiroId={r.id} n={listos.length} /></div>}
                {r.retirado_en && <p className="text-[12px] text-carbon-500">Retirado el {fechaHora(r.retirado_en)}</p>}
              </div>
            </div>
            <div className="space-y-2">
              {r.envios.map((e) => {
                const est = ESTADOS_ENVIO_LOTE[e.estado];
                const d = e.destinatario;
                return (
                  <div key={e.id} className="rounded-2xl bg-fondo p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-bold">{e.codigo} · {e.paquetes ?? '—'} paq. · {e.peso_kg ? `${String(e.peso_kg).replace('.', ',')} kg` : '—'}{e.dimensiones ? ` · ${e.dimensiones}` : ''} · {MOD[e.modalidad]}</p>
                      <Etiqueta tono={est.tono}>{est.nombre}</Etiqueta>
                    </div>
                    <p>Para <b>{d.nombre}</b> · CI {d.ci} · {d.telefono}</p>
                    <p className="text-carbon-500">{[d.direccion, d.ciudad, d.departamento].filter(Boolean).join(', ')}{d.referencia ? ` · ${d.referencia}` : ''}</p>
                    {e.nota_proveedor && <p className="text-[13px]">Nota del proveedor: {e.nota_proveedor}</p>}
                    {e.fotos.length > 0 && (
                      <div className="mt-1 flex gap-1">{e.fotos.map((f) => url[f] && <a key={f} href={url[f]} target="_blank" rel="noreferrer"><img src={url[f]} alt="" className="h-12 w-12 rounded-lg object-cover" /></a>)}</div>
                    )}
                    {!['preparando', 'listo', 'entregado', 'cancelado'].includes(e.estado) && (
                      <div className="mt-2"><EstadoEnvio envioId={e.id} modalidad={e.modalidad} estado={e.estado} guia={e.guia} /></div>
                    )}
                    {e.guia && <p className="text-[12px] text-carbon-500">Guía {e.guia}</p>}
                  </div>
                );
              })}
            </div>
          </article>
        );
      })}
    </div>
  );
}
