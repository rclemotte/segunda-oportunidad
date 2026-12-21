import { fechaHora } from '@/lib/format';
import { BotonAccion } from '../Boton';
import { bloquearChat, desbloquearChat } from './actions';

export type Infraccion = { id: number; perfil_id: string; texto_original: string; tipos: string[]; creado_en: string };
export type Parte = { id: string; nombre: string; rol: string; bloqueado: boolean };

/** Lo que el filtro tapó (texto original, solo lo ve el admin) y los botones para bloquear a cada parte */
export function Infracciones({ infracciones, partes }: { infracciones: Infraccion[]; partes: Parte[] }) {
  const nombre = (id: string) => partes.find((p) => p.id === id)?.nombre ?? 'Alguien';
  return (
    <section className="tarjeta space-y-3 p-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {partes.map((p) => (
          <span key={p.id} className="flex items-center gap-2 rounded-xl bg-fondo px-3 py-1.5">
            <b>{p.nombre}</b> <span className="text-carbon-500">({p.rol})</span>
            {p.bloqueado ? (
              <BotonAccion accion={desbloquearChat} args={[p.id]} texto="Desbloquear" clase="btn-secundario h-8 px-3 text-[12px]" confirmar="¿Desbloquear el chat?" />
            ) : (
              <BotonAccion accion={bloquearChat} args={[p.id]} texto="Bloquear chat" clase="btn-secundario h-8 px-3 text-[12px]" pedirTexto="Motivo del bloqueo" />
            )}
          </span>
        ))}
      </div>
      <div>
        <p className="mb-1 font-bold text-tinta">Datos tapados en esta conversación ({infracciones.length})</p>
        {!infracciones.length ? (
          <p className="text-carbon-500">El filtro no tapó nada.</p>
        ) : (
          <ul className="space-y-1">
            {infracciones.map((i) => (
              <li key={i.id} className="rounded-xl bg-alerta-bg px-3 py-2">
                <span className="block text-[12px] text-alerta">{nombre(i.perfil_id)} · {i.tipos.join(', ')} · {fechaHora(i.creado_en)}</span>
                <span className="block text-carbon">{i.texto_original}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
