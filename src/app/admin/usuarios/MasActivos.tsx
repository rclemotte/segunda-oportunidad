import Link from 'next/link';
import { Download, Trophy } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fechaHora } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Aviso } from '@/components/ui/Aviso';
import { Vacio } from '@/components/ui/Vacio';
import { PERIODOS_ACTIVOS, textoWhatsappActivo, type UsuarioActivo } from '@/lib/usuariosActivos';

const n = (x: unknown) => Number(x) || 0;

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
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-violeta-100 text-left text-[12px] text-carbon-500">
                <th className="px-3 py-2 font-semibold">#</th>
                <th className="px-3 py-2 font-semibold">Persona</th>
                <th className="px-3 py-2 text-right font-semibold">Puntaje</th>
                <th className="px-3 py-2 text-right font-semibold">Días activos</th>
                <th className="px-3 py-2 text-right font-semibold">Visitas</th>
                <th className="px-3 py-2 text-right font-semibold">Prendas vistas</th>
                <th className="px-3 py-2 text-right font-semibold">Compras</th>
                <th className="px-3 py-2 text-right font-semibold">Publicó</th>
                <th className="px-3 py-2 text-right font-semibold">Ofertas</th>
                <th className="px-3 py-2 text-right font-semibold">Mensajes</th>
                <th className="px-3 py-2 font-semibold">Último uso</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon/5">
              {lista.map((u, i) => {
                const wa = linkWhatsapp(u.telefono, textoWhatsappActivo(u));
                return (
                  <tr key={u.id}>
                    <td className="px-3 py-2 font-bold text-carbon-500">{i + 1}</td>
                    <td className="max-w-[220px] px-3 py-2">
                      <p className="truncate font-bold">{u.nombre || 'Sin nombre'}</p>
                      <p className="truncate text-[12px] text-carbon-500">
                        {u.es_vendedor ? `Vende${u.tienda ? ` · ${u.tienda}` : ''}` : 'Compra'}
                        {u.ciudad ? ` · ${u.ciudad}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-right font-extrabold text-violeta">{n(u.puntaje)}</td>
                    <td className="px-3 py-2 text-right">{n(u.dias_activos) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.visitas) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.fichas) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.compras) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.publicaciones) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.ofertas) || '·'}</td>
                    <td className="px-3 py-2 text-right">{n(u.mensajes) || '·'}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-[12px] text-carbon-500">{u.ultimo_uso ? fechaHora(u.ultimo_uso) : '—'}</td>
                    <td className="px-3 py-2">
                      {wa && (
                        <a href={wa} target="_blank" rel="noreferrer" className="chip">
                          WhatsApp
                        </a>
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
