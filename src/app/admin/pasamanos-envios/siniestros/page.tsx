import { requerirAdmin } from '@/lib/sesion';
import { fechaHora, gs } from '@/lib/format';
import { ESTADOS_SINIESTRO_PE, ORIGEN_PAGO_SINIESTRO, TIPOS_SINIESTRO, type SiniestroPe } from '@/lib/enviosPropios';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { BotonAccion } from '../../Boton';
import { ajustarReserva, resolverSiniestro } from '../actions';
import { Resolver } from './Resolver';

export const dynamic = 'force-dynamic';

type Fila = SiniestroPe & { envios_pe: { codigo: string; valor_declarado_gs: number; comercios_logisticos: { nombre: string } | null } | null; conductores: { nombre: string; apellido: string } | null };
type Mov = { id: number; tipo: 'aporte' | 'uso' | 'ajuste'; monto_gs: number; nota: string; creado_en: string };

export default async function Siniestros() {
  const { supabase } = await requerirAdmin();
  const [{ data, error }, { data: mv }, { data: tot }] = await Promise.all([
    supabase.from('siniestros_pe').select('*, envios_pe(codigo, valor_declarado_gs, comercios_logisticos(nombre)), conductores(nombre, apellido)').order('creado_en', { ascending: false }).limit(200),
    supabase.from('reserva_pe').select('id, tipo, monto_gs, nota, creado_en').neq('tipo', 'aporte').order('creado_en', { ascending: false }).limit(50),
    supabase.from('reserva_pe').select('tipo, monto_gs'),
  ]);
  if (error) return <Aviso tipo="error">Falta correr la migración 0062 en Supabase ({error.message}).</Aviso>;
  const sins = (data ?? []) as Fila[];
  const movs = (mv ?? []) as Mov[];
  const todos = (tot ?? []) as Pick<Mov, 'tipo' | 'monto_gs'>[];
  const saldo = todos.reduce((s, m) => s + Number(m.monto_gs), 0);
  const aportes = todos.filter((m) => m.tipo === 'aporte');
  const abiertos = sins.filter((s) => s.estado === 'abierto' || s.estado === 'en_revision');

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <Kpi titulo="Reserva de contingencia" valor={gs(saldo)} nota="Solo registro: no mueve dinero" />
        <Kpi titulo="Aportes por paquete" valor={gs(aportes.reduce((s, m) => s + Number(m.monto_gs), 0))} nota={`${aportes.length} paquetes entregados`} />
        <Kpi titulo="Reclamos abiertos" valor={String(abiertos.length)} nota={gs(abiertos.reduce((s, x) => s + x.monto_reclamado_gs, 0)) + ' reclamados'} />
        <div className="tarjeta space-y-2 p-4">
          <p className="text-[12px] font-semibold text-carbon-500">Mover la reserva a mano</p>
          <BotonAccion accion={ajustarReserva} args={[]} texto="Ajustar reserva" clase="btn-secundario h-9 px-3 text-[13px]" pedirTexto="Monto y motivo, por ejemplo: 500000 aporte inicial" />
        </div>
      </div>
      {saldo < 0 && <Aviso tipo="error">La reserva quedó en negativo: los reclamos pagados superan lo apartado.</Aviso>}

      <div className="tarjeta overflow-x-auto p-0">
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="text-left text-[12px] text-carbon-500"><th className="p-3">Reclamo</th><th>Envío</th><th>Tipo</th><th>Qué pasó</th><th>Reclamado</th><th>Conductor</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {sins.map((s) => (
              <tr key={s.id} className="border-t border-carbon/5 align-top">
                <td className="p-3 font-bold text-violeta">{s.codigo}<span className="block text-[11px] font-normal text-carbon-500">{fechaHora(s.creado_en)} · {s.reportado_por}</span></td>
                <td>{s.envios_pe?.codigo}<span className="block text-[12px] text-carbon-500">{s.envios_pe?.comercios_logisticos?.nombre} · declarado {gs(s.envios_pe?.valor_declarado_gs ?? 0)}</span></td>
                <td>{TIPOS_SINIESTRO[s.tipo] ?? s.tipo}</td>
                <td className="max-w-[260px] text-[13px]">{s.descripcion}{s.fotos.length > 0 && <span className="block text-[11px] text-carbon-500">{s.fotos.length} fotos (en el expediente)</span>}</td>
                <td>{gs(s.monto_reclamado_gs)}</td>
                <td className="text-[13px]">{s.conductores ? `${s.conductores.nombre} ${s.conductores.apellido}` : '—'}</td>
                <td>
                  <Etiqueta tono={ESTADOS_SINIESTRO_PE[s.estado].tono}>{ESTADOS_SINIESTRO_PE[s.estado].nombre}</Etiqueta>
                  {s.estado === 'pagado' && <span className="mt-1 block text-[11px] text-carbon-500">{gs(s.monto_pagado_gs)} · {ORIGEN_PAGO_SINIESTRO[s.pagado_desde ?? ''] ?? ''} · op. {s.referencia_pago}</span>}
                  {s.resolucion && <span className="mt-1 block max-w-[200px] text-[11px] text-carbon-500">{s.resolucion}</span>}
                </td>
                <td className="space-y-1 py-2 pr-3 text-right">
                  <a href={`/api/expediente-pe/${s.envio_id}`} target="_blank" rel="noreferrer" className="block text-[12px] font-bold text-violeta">Expediente PDF</a>
                  {s.estado === 'abierto' && <BotonAccion accion={resolverSiniestro} args={[s.id, 'en_revision']} texto="Lo estoy revisando" clase="block w-full text-[12px] font-bold text-violeta" />}
                  {(s.estado === 'abierto' || s.estado === 'en_revision') && <Resolver id={s.id} reclamado={s.monto_reclamado_gs} />}
                </td>
              </tr>
            ))}
            {!sins.length && <tr><td colSpan={8} className="p-5 text-carbon-500">No hay reclamos.</td></tr>}
          </tbody>
        </table>
      </div>

      {movs.length > 0 && (
        <section className="tarjeta p-5">
          <h2 className="mb-2 font-extrabold text-violeta">Usos y ajustes de la reserva</h2>
          <ul className="space-y-1 text-sm">
            {movs.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 border-t border-carbon/5 pt-1">
                <span>{m.tipo === 'uso' ? 'Uso' : 'Ajuste'} · {m.nota}<span className="ml-2 text-[12px] text-carbon-500">{fechaHora(m.creado_en)}</span></span>
                <span className={`font-bold ${m.monto_gs < 0 ? 'text-error' : 'text-ok'}`}>{gs(m.monto_gs)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
