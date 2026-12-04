import Link from 'next/link';
import { Download, FileText, Settings } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { gs } from '@/lib/format';
import { fechaCorta, type Factura } from '@/lib/facturacion';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Facturas' };

/** Mes 'aaaa-mm' (por defecto, el actual en Paraguay) */
function mesValido(m?: string) {
  if (m && /^\d{4}-\d{2}$/.test(m)) return m;
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
}
function correrMes(m: string, delta: number) {
  const [a, mm] = m.split('-').map(Number);
  return new Date(Date.UTC(a, mm - 1 + delta, 1)).toISOString().slice(0, 7);
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export default async function Facturas({ searchParams }: { searchParams: { mes?: string } }) {
  const { supabase, user } = await requerirSesion('/vender/facturas');
  const mes = mesValido(searchParams.mes);
  const [a, m] = mes.split('-').map(Number);
  const { data } = await supabase
    .from('facturas')
    .select('*')
    .eq('vendedor_id', user.id)
    .gte('fecha', `${mes}-01`)
    .lt('fecha', `${correrMes(mes, 1)}-01`)
    .order('fecha', { ascending: false })
    .order('numero', { ascending: false });
  const facturas = (data ?? []) as Factura[];
  const validas = facturas.filter((f) => !f.anulada_en);
  const total = validas.reduce((s, f) => s + f.total_gs, 0);
  const iva = validas.reduce((s, f) => s + f.iva_10_gs + f.iva_5_gs, 0);

  return (
    <div className="contenedor max-w-4xl pt-4 md:pt-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Facturas" subtitulo="Facturas emitidas y libro de ventas" volver="/vender" />
        <div className="flex gap-2">
          <Link href="/vender/facturacion" className="btn-secundario h-10 px-4 text-sm"><Settings className="h-4 w-4" /> Timbrado</Link>
          <a href={`/vender/facturas/libro?mes=${mes}`} className="btn-primario h-10 px-4 text-sm"><Download className="h-4 w-4" /> Libro de ventas</a>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <Link href={`/vender/facturas?mes=${correrMes(mes, -1)}`} className="chip">←</Link>
        <span className="chip chip-activo capitalize">{MESES[m - 1]} {a}</span>
        <Link href={`/vender/facturas?mes=${correrMes(mes, 1)}`} className="chip">→</Link>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi titulo="Facturado" valor={gs(total)} nota={`${validas.length} facturas`} />
        <Kpi titulo="IVA incluido" valor={gs(iva)} />
        <Kpi titulo="Anuladas" valor={String(facturas.length - validas.length)} />
      </div>

      {facturas.length ? (
        <ul className="space-y-2">
          {facturas.map((f) => (
            <li key={f.id}>
              <Link href={`/vender/facturas/${f.id}`} className={`tarjeta flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-lavanda/40 ${f.anulada_en ? 'opacity-60' : ''}`}>
                <FileText className="h-5 w-5 text-violeta" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{f.numero_completo} · {f.cliente_razon_social}</p>
                  <p className="text-[12px] text-carbon-500">{fechaCorta(f.fecha)} · RUC {f.cliente_ruc} · timbrado {f.timbrado}</p>
                </div>
                <b className="text-violeta">{gs(f.total_gs)}</b>
                {f.anulada_en && <Etiqueta tono="error">Anulada</Etiqueta>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Vacio icono={FileText} titulo="No hay facturas en este mes" texto="Las emitís desde cada venta del punto de venta." />
      )}
    </div>
  );
}
