import Link from 'next/link';
import { Flag, MessageCircle, ShieldAlert } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { urlFoto } from '@/lib/storage';
import { fechaHora } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../Boton';
import { bloquearChat, desbloquearChat, resolverReporte } from './actions';

export const dynamic = 'force-dynamic';

type Fila = {
  tipo: 'consulta' | 'pedido';
  id: string;
  titulo: string;
  foto: string | null;
  comprador: string;
  vendedor: string;
  ultimo_texto: string;
  ultimo_en: string;
  mensajes: number;
  tapados: number;
  reportes: number;
  ruta: string;
};
type Persona = { perfil_id: string; nombre: string; email: string | null; intentos: number; total: number; bloqueado: boolean; bloqueado_en: string | null; motivo: string | null; ultimo_intento: string | null };
type Reporte = { id: number; origen: string; ref_id: string; motivo: string; creado_en: string; resuelto_en: string | null; perfiles: { nombre: string } | null };

const FILTROS = ['todas', 'consultas', 'pedidos', 'tapados', 'reportes'];

/** Admin → Vendedores y catálogo → Mensajes (0087): todas las conversaciones, datos tapados, bloqueos y reportes */
export default async function MensajesAdmin({ searchParams }: { searchParams: { tab?: string; q?: string } }) {
  const { supabase } = await requerirAdmin();
  const tab = searchParams.tab ?? 'todas';

  if (tab === 'personas') {
    const { data, error } = await supabase.rpc('admin_chat_personas');
    if (error) return <Aviso tipo="alerta">Falta correr la migración 0087 en Supabase. ({error.message})</Aviso>;
    const personas = (data ?? []) as Persona[];
    return (
      <div className="space-y-3">
        <p className="text-sm text-carbon-500">Quienes intentaron pasar datos de contacto. Aviso al 3º intento, bloqueo del chat de consultas al 5º. Al desbloquear, los intentos vuelven a cero.</p>
        {!personas.length ? (
          <Vacio icono={ShieldAlert} titulo="Nadie intentó pasar datos de contacto" />
        ) : (
          <ul className="space-y-2">
            {personas.map((p) => (
              <li key={p.perfil_id} className="tarjeta flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-tinta">{p.nombre}</span>
                  <span className="block text-[12px] text-carbon-500">{p.email ?? 'sin email'} · {p.total} intentos en total{p.ultimo_intento ? ` · último ${fechaHora(p.ultimo_intento)}` : ''}</span>
                  {p.bloqueado && <span className="block text-[12px] text-error">Bloqueado {p.bloqueado_en ? fechaHora(p.bloqueado_en) : ''}: {p.motivo}</span>}
                </span>
                <Etiqueta tono={p.bloqueado ? 'error' : p.intentos >= 3 ? 'alerta' : 'gris'}>{p.bloqueado ? 'Bloqueado' : `${p.intentos} intentos`}</Etiqueta>
                {p.bloqueado ? (
                  <BotonAccion accion={desbloquearChat} args={[p.perfil_id]} texto="Desbloquear" clase="btn-secundario h-9 px-3 text-[13px]" confirmar="¿Desbloquear el chat? Los intentos vuelven a cero." />
                ) : (
                  <BotonAccion accion={bloquearChat} args={[p.perfil_id]} texto="Bloquear" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="Motivo del bloqueo" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  if (tab === 'reportes') {
    const { data, error } = await supabase.from('chat_reportes').select('id, origen, ref_id, motivo, creado_en, resuelto_en, perfiles:perfil_id(nombre)').order('creado_en', { ascending: false }).limit(100);
    if (error) return <Aviso tipo="alerta">Falta correr la migración 0087 en Supabase. ({error.message})</Aviso>;
    const reportes = (data ?? []) as unknown as Reporte[];
    return !reportes.length ? (
      <Vacio icono={Flag} titulo="No hay reportes" />
    ) : (
      <ul className="space-y-2">
        {reportes.map((r) => (
          <li key={r.id} className={`tarjeta flex flex-wrap items-center gap-3 p-3 text-sm ${r.resuelto_en ? 'opacity-60' : 'ring-2 ring-lila'}`}>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-tinta">{r.motivo}</span>
              <span className="block text-[12px] text-carbon-500">
                {r.perfiles?.nombre ?? 'Alguien'} · {r.origen === 'consulta' ? 'consulta' : 'chat de pedido'} · {fechaHora(r.creado_en)}
                {r.resuelto_en && ` · resuelto ${fechaHora(r.resuelto_en)}`}
              </span>
            </span>
            <Link href={`/admin/mensajes/${r.origen}/${r.ref_id}`} className="btn-secundario h-9 px-3 text-[13px]">Ver chat</Link>
            {!r.resuelto_en && <BotonAccion accion={resolverReporte} args={[String(r.id)]} texto="Resuelto" clase="btn-primario h-9 px-3 text-[13px]" />}
          </li>
        ))}
      </ul>
    );
  }

  const filtro = FILTROS.includes(tab) ? tab : 'todas';
  const { data, error } = await supabase.rpc('admin_conversaciones', { p_filtro: filtro, p_buscar: searchParams.q ?? null });
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0087 en Supabase. ({error.message})</Aviso>;
  const filas = (data ?? []) as Fila[];

  return (
    <div className="space-y-3">
      <form className="flex gap-2">
        {tab !== 'todas' && <input type="hidden" name="tab" value={tab} />}
        <input name="q" defaultValue={searchParams.q ?? ''} className="campo h-10 flex-1" placeholder="Buscar por prenda, comprador o tienda" />
        <button className="btn-secundario h-10 px-4 text-sm">Buscar</button>
      </form>
      {!filas.length ? (
        <Vacio icono={MessageCircle} titulo="No hay conversaciones" />
      ) : (
        <ul className="space-y-2">
          {filas.map((c) => (
            <li key={`${c.tipo}-${c.id}`}>
              <Link href={c.ruta} className="tarjeta flex items-center gap-3 p-3 text-sm">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-lavanda">
                  {c.foto && <img src={urlFoto(c.foto)} alt="" className="h-full w-full object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-tinta">{c.comprador} ↔ {c.vendedor}</span>
                    <Etiqueta tono="violeta">{c.tipo === 'consulta' ? 'Consulta' : 'Pedido'}</Etiqueta>
                    {c.tapados > 0 && <Etiqueta tono="alerta">{c.tapados} con datos tapados</Etiqueta>}
                    {c.reportes > 0 && <Etiqueta tono="error">Reportada</Etiqueta>}
                  </span>
                  <span className="block truncate text-[12px] text-carbon-500">{c.titulo} · {c.mensajes} mensajes · {fechaHora(c.ultimo_en)}</span>
                  <span className="block truncate text-[13px] text-carbon">{c.ultimo_texto}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
