import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FileSpreadsheet, Plus, Wallet, Printer } from 'lucide-react';
import type { EnvioPe } from '@/lib/enviosPropios';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { AvisoPrueba } from '@/components/enviosPropios/AvisoPrueba';
import { ajustesPe, miComercio } from './datos';
import { ListaEnvios } from './ListaEnvios';

export const metadata = { title: 'Mis envíos · Pasamanos Envíos' };

const GRUPOS: Record<string, string[]> = {
  activos: ['sin_ubicacion', 'cotizado', 'pago_pendiente', 'pagado', 'en_ruta', 'retirado', 'entrega_fallida', 'reembolso_pendiente'],
  entregados: ['entregado', 'devuelto'],
  cancelados: ['cancelado', 'reembolsado'],
};

export default async function MisEnvios({ searchParams }: { searchParams: { ver?: string } }) {
  const { supabase, comercio } = await miComercio('/envios/comercio/envios');
  if (!comercio || comercio.estado !== 'aprobado') redirect('/envios/comercio');
  const ver = searchParams.ver && GRUPOS[searchParams.ver] ? searchParams.ver : 'activos';
  const [{ data }, a] = await Promise.all([
    supabase.from('envios_pe').select('*').eq('comercio_id', comercio.id).in('estado', GRUPOS[ver]).order('creado_en', { ascending: false }).limit(300),
    ajustesPe(supabase),
  ]);
  const envios = (data ?? []) as EnvioPe[];
  const paraEtiquetar = envios.filter((e) => ['pagado', 'en_ruta'].includes(e.estado)).map((e) => e.id);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Titulo titulo="Mis envíos" subtitulo={comercio.nombre} volver="/envios/comercio" />
        <div className="flex flex-wrap gap-2">
          {paraEtiquetar.length > 0 && (
            <a href={`/api/etiqueta-pe/${paraEtiquetar.join(',')}`} target="_blank" rel="noreferrer" className="btn-secundario h-11 px-4 text-sm"><Printer className="h-4 w-4" /> Etiquetas ({paraEtiquetar.length})</a>
          )}
          <Link href="/envios/comercio/pagos" className="btn-secundario h-11 px-4 text-sm"><Wallet className="h-4 w-4" /> Pagos</Link>
          <Link href="/envios/comercio/envios/importar" className="btn-secundario h-11 px-4 text-sm"><FileSpreadsheet className="h-4 w-4" /> Cargar planilla</Link>
          <Link href="/envios/comercio/envios/nuevo" className="btn-acento h-11 px-4 text-sm"><Plus className="h-4 w-4" /> Nuevo envío</Link>
        </div>
      </div>
      {a.prueba && <div className="mb-4"><AvisoPrueba /></div>}
      <div className="mb-4 flex gap-2 text-sm">
        {Object.keys(GRUPOS).map((g) => (
          <Link key={g} href={`?ver=${g}`} className={`chip ${ver === g ? 'chip-activo' : ''}`}>{g[0].toUpperCase() + g.slice(1)}</Link>
        ))}
      </div>
      {envios.length ? (
        <ListaEnvios envios={envios} horasCot={a.horasCot} />
      ) : (
        <Vacio icono={Plus} titulo="No hay envíos acá" texto="Cargá un envío o subí una planilla con varios." accion={{ href: '/envios/comercio/envios/nuevo', label: 'Nuevo envío' }} />
      )}
    </>
  );
}
