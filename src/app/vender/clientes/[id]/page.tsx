import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { agruparDeudas, type CuotaPendiente } from '@/lib/negocio';
import { nombreMedio } from '@/lib/ventaLocal';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { FormCliente } from '../FormCliente';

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

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo={c.nombre} subtitulo="Ficha del cliente" volver="/vender/clientes" />
        {w && (
          <a href={w} target="_blank" rel="noreferrer" className="btn-secundario h-10 px-4 text-sm">
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </a>
        )}
      </div>
      <div className="mb-5 grid grid-cols-3 gap-3">
        <Kpi titulo="Compras" valor={String(validas.length)} />
        <Kpi titulo="Total" valor={gs(total)} />
        <Kpi titulo="Talles que compró" valor={talles.join(', ') || '—'} />
      </div>

      {debe > 0 && (
        <Link href="/vender/cobranzas" className="tarjeta mb-5 flex min-h-[48px] items-center gap-3 px-4 py-3 text-[14px]">
          <span className="flex-1">Te debe <b className="text-tinta">{gs(debe)}</b></span>
          <span className="font-bold text-violeta">Ver cuotas</span>
          <ChevronRight className="h-4 w-4 text-violeta" aria-hidden />
        </Link>
      )}
      <Link href={`/vender/caja/nueva?cliente=${c.id}`} className="btn-primario mb-5 w-full">Registrar venta</Link>

      <FormCliente
        id={c.id}
        inicial={{ nombre: c.nombre, telefono: c.telefono, ci_ruc: c.ci_ruc, email: c.email, ciudad: c.ciudad, notas: c.notas }}
      />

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
