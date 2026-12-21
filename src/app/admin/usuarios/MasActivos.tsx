import Link from 'next/link';
import { Download, MessageCircle, Trophy } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { Vacio } from '@/components/ui/Vacio';
import { PERIODOS_ACTIVOS, textoWhatsappActivo, type UsuarioActivo } from '@/lib/usuariosActivos';

const n = (x: unknown) => Number(x) || 0;
/** 6/12 19:14, hora de Paraguay */
function corto(iso: string) {
  return new Intl.DateTimeFormat('es-PY', { timeZone: 'America/Asuncion', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
    .replace(',', '');
}

/** Admin → Usuarios → Más activos (0092): ranking por actividad en el período */
export async function MasActivos({ dias }: { dias: number }) {
  const { supabase } = await requerirAdmin();
  const { data, error } = await supabase.rpc('admin_usuarios_activos', { p_dias: dias });
  if (error) return <Aviso tipo="alerta">Falta correr la migración 0092 en Supabase. ({error.message})</Aviso>;
  const lista = (data ?? []) as UsuarioActivo[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {PERIODOS_ACTIVOS.map((p) => (
          <Link key={p} href={`/admin/usuarios?ver=activos&dias=${p}`} className={`chip ${p === dias ? 'chip-activo' : ''}`}>
            Últimos {p} días
          </Link>
        ))}
        <a href={`/admin/usuarios/csv?dias=${dias}`} className="chip ml-auto gap-1">
          <Download className="h-4 w-4" /> Descargar Excel (CSV)
        </a>
      </div>
      <p className="text-[12px] text-carbon-500">
        Puntaje: compra 10 · publicación u oferta 3 · día activo 2 · visita, prenda vista y mensaje 1. Las visitas y prendas vistas por persona se cuentan desde que
        se corrió la migración 0092; los días activos, desde el 19/12. Una visita es volver a la web después de 30 minutos sin usarla. Solo cuenta a quien entra con
        sesión iniciada.
      </p>
      {!lista.length ? (
        <Vacio icono={Trophy} titulo="Todavía no hay actividad en este período" />
      ) : (
        <div className="tarjeta overflow-x-auto p-0">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-violeta-100 text-left text-[11px] leading-tight text-carbon-500">
                <th className="px-2 py-2 font-semibold">#</th>
                <th className="px-2 py-2 font-semibold">Persona</th>
                <th className="px-1.5 py-2 text-right font-semibold">Puntaje</th>
                <th className="px-1.5 py-2 text-right font-semibold" title="Días activos">Días</th>
                <th className="px-1.5 py-2 text-right font-semibold">Visitas</th>
                <th className="px-1.5 py-2 text-right font-semibold" title="Prendas vistas">Vistas</th>
                <th className="px-1.5 py-2 text-right font-semibold">Compras</th>
                <th className="px-1.5 py-2 text-right font-semibold" title="Publicaciones">Publicó</th>
                <th className="px-1.5 py-2 text-right font-semibold">Ofertas</th>
                <th className="px-1.5 py-2 text-right font-semibold" title="Mensajes">Msjs</th>
                <th className="px-2 py-2 font-semibold">Último uso</th>
                <th className="px-2 py-2 font-semibold"><span className="sr-only">WhatsApp</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {lista.map((u, i) => {
                const wa = linkWhatsapp(u.telefono, textoWhatsappActivo(u));
                return (
                  <tr key={u.id}>
                    <td className="px-2 py-2 font-bold text-carbon-500">{i + 1}</td>
                    <td className="max-w-[180px] px-2 py-2">
                      <p className="truncate font-bold">{u.nombre || 'Sin nombre'}</p>
                      <p className="truncate text-[11px] text-carbon-500">
                        {u.es_vendedor ? `Vende${u.tienda ? ` · ${u.tienda}` : ''}` : 'Compra'}
                        {u.ciudad ? ` · ${u.ciudad}` : ''}
                      </p>
                    </td>
                    <td className="px-1.5 py-2 text-right font-extrabold text-violeta">{n(u.puntaje)}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.dias_activos) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.visitas) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.fichas) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.compras) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.publicaciones) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.ofertas) || '·'}</td>
                    <td className="px-1.5 py-2 text-right">{n(u.mensajes) || '·'}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-[12px] text-carbon-500">{u.ultimo_uso ? corto(u.ultimo_uso) : '—'}</td>
                    <td className="px-2 py-2">
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          className="grid h-8 w-8 place-items-center rounded-full bg-[#25D366] text-white"
                          aria-label={`WhatsApp a ${u.nombre}`}
                          title="Escribir por WhatsApp"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-carbon-300" title="Sin teléfono">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
