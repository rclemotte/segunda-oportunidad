import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { diaDelAnio, type FechaEspecial } from '@/lib/clientes';
import { fecha, fechaHora, gs } from '@/lib/format';
import { agruparDeudas, type CuotaPendiente } from '@/lib/negocio';
import { nombreMedio } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { BotonCliente } from '../FormCliente';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Cliente' };

type Venta = {
  id: string;
  numero: number;
  total_gs: number;
  medio_pago: string;
  anulada_en: string | null;
  creado_en: string;
  ventas_locales_items: { titulo: string; talle: string; cantidad: number }[];
};

export default async function FichaCliente({ params }: { params: { id: string } }) {
  const { supabase, user } = await requerirSesion('/vender/clientes');
  const [{ data: c }, { data: vData }, { data: qData }] = await Promise.all([
    supabase.from('clientes').select('*').eq('id', params.id).eq('vendedor_id', user.id).maybeSingle(),
    supabase
      .from('ventas_locales')
      .select('id, numero, total_gs, medio_pago, anulada_en, creado_en, ventas_locales_items(titulo, talle, cantidad)')
      .eq('cliente_id', params.id)
      .eq('vendedor_id', user.id)
      .order('creado_en', { ascending: false })
      .limit(200),
    supabase.rpc('cuotas_pendientes').eq('cliente_id', params.id),
  ]);
  if (!c) notFound();
  const ventas = (vData ?? []) as unknown as Venta[];
  const validas = ventas.filter((v) => !v.anulada_en);
  const debe = agruparDeudas((qData ?? []) as CuotaPendiente[]).reduce((s, d) => s + d.saldo_venta_gs, 0);
  const total = validas.reduce((s, v) => s + v.total_gs, 0);
  const talles = Array.from(new Set(validas.flatMap((v) => v.ventas_locales_items.map((i) => i.talle)).filter(Boolean)));
  const w = linkWhatsapp(c.telefono, `Hola ${c.nombre.split(' ')[0]}!`);

  const completa = 'cumple' in c;
  const fechas: FechaEspecial[] = completa ? [...(c.cumple ? [{ nombre: 'Cumpleaños', dia: c.cumple }] : []), ...c.fechas] : [];
  const ficha: [string, string][] = [
    ['Talles', [...(c.talles_ropa ?? []), ...(c.talles_calzado ?? []).map((t: string) => `calzado ${t}`)].join(', ')],
    ['Compró en talle', talles.join(', ')],
    ['Le gusta', (c.preferencias ?? []).join(', ')],
    ...fechas.map((f): [string, string] => [f.nombre, diaDelAnio(f.dia)]),
    ['Teléfono', [c.telefono, c.telefono2].filter(Boolean).join(' · ')],
    ['Ciudad', c.ciudad],
    ['CI o RUC', c.ci_ruc],
    ['Email', c.email],
    ['Promociones', completa && !c.acepta_promos ? 'No quiere recibir' : ''],
  ];
  const conDatos = ficha.filter(([, v]) => v);

  return (
    <div className="contenedor max-w-lg pt-4 md:pt-8">
      <Titulo titulo={c.nombre} subtitulo={validas.length ? `Cliente desde el ${fecha(validas[validas.length - 1].creado_en)}` : 'Todavía no te compró'} volver="/vender/clientes" />
      <dl className="tarjeta mb-3 grid grid-cols-[1fr_1.4fr_1.4fr] divide-x divide-violeta-100 p-3.5 text-center">
        {[['Compras', String(validas.length)], ['Total', gs(total)], ['Última', validas.length ? fecha(validas[0].creado_en) : '—']].map(([t, v]) => (
          <div key={t} className="min-w-0 px-1"><dt className="text-[11.5px] text-carbon-500">{t}</dt><dd className="whitespace-nowrap text-[clamp(12px,3.6vw,16px)] font-extrabold text-tinta">{v}</dd></div>
        ))}
      </dl>
      {debe > 0 && (
        <Link href="/vender/cobranzas" className="tarjeta mb-3 flex min-h-[48px] items-center gap-3 px-4 py-3 text-[14px]">
          <span className="flex-1">Te debe <b className="text-tinta">{gs(debe)}</b></span>
          <span className="font-bold text-violeta">Ver cuotas</span>
          <ChevronRight className="h-4 w-4 text-violeta" aria-hidden />
        </Link>
      )}
      <Link href={`/vender/caja/nueva?cliente=${c.id}`} className="btn w-full bg-lima text-violeta-800 hover:bg-lima-600">Registrar venta</Link>
      <div className={`mt-2 grid gap-2 ${w ? 'grid-cols-2' : ''}`}>
        <BotonCliente
          id={c.id}
          completa={completa}
          inicial={{ nombre: c.nombre, telefono: c.telefono, ci_ruc: c.ci_ruc, email: c.email, ciudad: c.ciudad, notas: c.notas, telefono2: c.telefono2 ?? '', cumple: c.cumple ?? '', fechas: c.fechas ?? [], talles_ropa: c.talles_ropa ?? [], talles_calzado: c.talles_calzado ?? [], preferencias: c.preferencias ?? [], acepta_promos: c.acepta_promos ?? true }}
        />
        {w && <a href={w} target="_blank" rel="noreferrer" className="btn-secundario"><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>}
      </div>
      <section className="tarjeta mt-3 p-4 text-[14px]" aria-label="Ficha">
        {conDatos.length > 0 && <dl className="space-y-2">{conDatos.map(([t, v], i) => <div key={`${t}${i}`} className="flex justify-between gap-4"><dt className="shrink-0 text-carbon-500">{t}</dt><dd className="min-w-0 break-words text-right font-bold text-tinta">{v}</dd></div>)}</dl>}
        {c.notas && <p className={`whitespace-pre-line text-carbon-500 ${conDatos.length ? 'mt-3 border-t border-violeta-100 pt-3' : ''}`}>{c.notas}</p>}
        {!conDatos.length && !c.notas && <p className="text-carbon-500">Tocá Editar para sumar sus talles, gustos y fechas especiales.</p>}
      </section>

      <h2 className="mb-3 mt-6 text-lg font-extrabold text-tinta">Historial de compras</h2>
      {ventas.length ? (
        <ul className="space-y-2">
          {ventas.map((v) => (
            <li key={v.id}>
              <Link href={`/vender/caja/venta/${v.id}`} className={`tarjeta flex items-center gap-3 p-3 text-sm ${v.anulada_en ? 'opacity-60' : ''}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">
                    {v.ventas_locales_items.map((i) => (i.cantidad > 1 ? `${i.cantidad}× ${i.titulo}` : i.titulo)).join(', ')}
                  </span>
                  <span className="text-[12px] text-carbon-500">#{v.numero} · {fechaHora(v.creado_en)} · {nombreMedio(v.medio_pago)}</span>
                </span>
                {v.anulada_en ? <Etiqueta tono="error">Anulada</Etiqueta> : <span className="font-extrabold text-violeta">{gs(v.total_gs)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-carbon-500">Todavía no tiene compras registradas.</p>
      )}
    </div>
  );
}
