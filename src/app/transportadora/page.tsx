import Link from 'next/link';
import { Download, PackageSearch } from 'lucide-react';
import { requerirTransportadora } from '@/lib/sesion';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { BANDEJAS } from '@/lib/envios';
import { Vacio } from '@/components/ui/Vacio';
import { AutoRefresco } from '@/components/Semaforo';
import { sitioPublico } from '@/lib/entregasServidor';
import { cargarEnvios, estaAtrasado, hoyAsuncion, type Filtros } from './datos';
import { TarjetaEnvio } from './TarjetaEnvio';

export const dynamic = 'force-dynamic';

const ABIERTOS = ['solicitud_recibida', 'retiro_programado', 'retiro_iniciado', 'retirado', 'en_agencia', 'en_transito', 'en_agencia_destino', 'disponible_retiro', 'en_reparto', 'entrega_fallida', 'retrasado', 'extraviado', 'danado'];

export default async function PanelTransportadora({ searchParams }: { searchParams: Filtros }) {
  const { supabase, user, subrol } = await requerirTransportadora();
  const { envios: todos, error } = await cargarEnvios(supabase, searchParams);
  const hoy = hoyAsuncion();
  const atrasados = todos.filter((e) => estaAtrasado(e, hoy));
  const bandeja = BANDEJAS.find((b) => b.clave === searchParams.b);
  const envios =
    searchParams.b === 'atrasados' ? atrasados : bandeja ? todos.filter((e) => bandeja.estados.includes(e.estado)) : todos.filter((e) => ABIERTOS.includes(e.estado));
  const { data: sucursales } = await supabase.from('sucursales_envio').select('id, nombre').eq('activo', true).order('orden');

  // Fotos del embalaje y evidencias (URLs firmadas por 1 hora)
  const fotos = envios.flatMap((e) => e.paquete.fotos ?? []);
  const evid = envios.flatMap((e) => e.eventos.flatMap((ev) => ev.evidencia ?? []));
  const [f1, f2] = await Promise.all([
    fotos.length ? supabase.storage.from('envios').createSignedUrls(fotos, 3600) : Promise.resolve({ data: [] }),
    evid.length ? supabase.storage.from('entregas').createSignedUrls(evid, 3600) : Promise.resolve({ data: [] }),
  ]);
  const firmados: Record<string, string> = Object.fromEntries(
    [...(f1.data ?? []), ...(f2.data ?? [])].filter((x) => x.signedUrl && x.path).map((x) => [x.path as string, x.signedUrl]),
  );

  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...searchParams, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  const cuenta = (estados: string[]) => todos.filter((e) => estados.includes(e.estado)).length;

  return (
    <div>
      <AutoRefresco segundos={90} />

      <form className="tarjeta grid gap-2 p-3 text-sm sm:grid-cols-2 lg:grid-cols-8" action="/transportadora">
        {searchParams.b && <input type="hidden" name="b" value={searchParams.b} />}
        <input name="q" defaultValue={searchParams.q} placeholder="Código PM, guía, Nº pedido o nombre" className="campo h-10 lg:col-span-2" />
        <input name="desde" type="date" defaultValue={searchParams.desde} className="campo h-10" aria-label="Desde" />
        <input name="hasta" type="date" defaultValue={searchParams.hasta} className="campo h-10" aria-label="Hasta" />
        <select name="depto" defaultValue={searchParams.depto ?? ''} className="campo h-10" aria-label="Departamento">
          <option value="">Todos los departamentos</option>
          {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
        </select>
        <input name="ciudad" defaultValue={searchParams.ciudad} placeholder="Ciudad" className="campo h-10" />
        <select name="sucursal" defaultValue={searchParams.sucursal ?? ''} className="campo h-10" aria-label="Sucursal de destino">
          <option value="">Todas las sucursales</option>
          {(sucursales ?? []).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </select>
        <div className="flex gap-2">
          <select name="modalidad" defaultValue={searchParams.modalidad ?? ''} className="campo h-10 flex-1" aria-label="Modalidad">
            <option value="">Domicilio y sucursal</option>
            <option value="domicilio">A domicilio</option>
            <option value="sucursal">Retiro en sucursal</option>
          </select>
          <button className="btn-primario h-10 px-4">Filtrar</button>
        </div>
      </form>

      <nav className="sin-scroll -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        <Link href={`/transportadora${qs({ b: undefined })}`} className={`chip shrink-0 ${!searchParams.b ? 'chip-activo' : ''}`}>
          Pendientes ({todos.filter((e) => ABIERTOS.includes(e.estado)).length})
        </Link>
        {atrasados.length > 0 && (
          <Link href={`/transportadora${qs({ b: 'atrasados' })}`} className={`chip shrink-0 border-error text-error ${searchParams.b === 'atrasados' ? 'chip-activo' : ''}`}>
            Retiros atrasados ({atrasados.length})
          </Link>
        )}
        {BANDEJAS.map((b) => (
          <Link key={b.clave} href={`/transportadora${qs({ b: b.clave })}`} className={`chip shrink-0 ${searchParams.b === b.clave ? 'chip-activo' : ''}`}>
            {b.nombre} ({cuenta(b.estados)})
          </Link>
        ))}
        <a href={`/transportadora/exportar${qs({})}`} className="chip shrink-0"><Download className="mr-1 h-4 w-4" /> Exportar CSV</a>
      </nav>

      <div className="mt-4 space-y-4">
        {error && <p className="text-sm text-error">{error}</p>}
        {!envios.length && <Vacio icono={PackageSearch} titulo="No hay envíos en esta bandeja" texto="Cuando un vendedor marca su paquete como listo, la solicitud de retiro aparece acá." />}
        {envios.map((e) => (
          <TarjetaEnvio key={e.id} envio={e} subrol={subrol} usuarioId={user.id} firmados={firmados} atrasado={estaAtrasado(e, hoy)} sitio={sitioPublico()} />
        ))}
      </div>
    </div>
  );
}
