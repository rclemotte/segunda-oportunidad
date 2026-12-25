import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertTriangle, Clock, PackageCheck, Scale, Shirt, Truck, Undo2, Warehouse } from 'lucide-react';
import { PASOS_LOGISTICA, SEMAFORO_MIN, nombreEnvio } from '@/lib/catalogo';
import type { RetiroLote } from '@/lib/lotes';
import { alerta, pendiente, type Insignias } from '@/lib/panelVendedor';
import { porSemanas } from '@/lib/semanas';
import { contarTareas } from '@/lib/tareas';
import { Semaforo } from '@/components/Semaforo';
import { ActualizarSolo } from '@/components/vendedor/ActualizarSolo';
import { AvisosPanel, type AvisoPanel } from '@/components/vendedor/AvisosPanel';
import { Barra } from '@/components/vendedor/Desglose';
import { VentasSemanales } from '@/components/vendedor/VentasSemanales';
import { FilaPedido } from '@/components/panel/FilaPedido';
import { Numeros, periodoElegido } from '@/components/panel/Numeros';
import { Seccion } from '@/components/panel/Seccion';
import { TarjetaPanel } from '@/components/panel/TarjetaPanel';
import { AccesosLogistica } from './AccesosLogistica';
import type { PedidoLogistica } from './tipos';

const DIA = 86400000;
/** pedidos_logistica devuelve hasta esta cantidad, los más nuevos */
const TOPE = 200;
/** Días en camino desde los que un pedido se marca como demorado */
const DIAS_EN_CAMINO = 3;

const diaPy = (t: string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date(t));

function duracion(ms: number) {
  const h = ms / 3600_000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  return h < 48 ? `${Math.round(h)} h` : `${(h / 24).toLocaleString('es-PY', { maximumFractionDigits: 1 })} días`;
}

/** Inicio de Logística: qué hay que mover ahora, cómo vienen las entregas y los accesos a cada paso. */
export async function InicioLogistica({
  supabase,
  nombre,
  esAdmin,
  enCurso,
  conEntrega,
  porPagar,
  periodo,
  error,
}: {
  supabase: SupabaseClient;
  nombre: string;
  esAdmin: boolean;
  enCurso: PedidoLogistica[];
  conEntrega: PedidoLogistica[];
  /** Vendedores con saldo para transferir (solo administradores) */
  porPagar: number;
  periodo?: string;
  error?: string;
}) {
  const ahora = Date.now();
  const dias = periodoElegido(periodo);
  const [{ data: ent }, tareas, { count: incidencias }, { data: retiros }] = await Promise.all([
    supabase.rpc('pedidos_logistica', { p_estados: ['entregado'] }),
    contarTareas(supabase),
    supabase.from('incidencias').select('id', { count: 'exact', head: true }).gte('creado_en', new Date(ahora - dias * DIA).toISOString()),
    supabase.rpc('tr_retiros_lote', { p_desde: diaPy(ahora - 30 * DIA) }),
  ]);

  const entregados = ((ent ?? []) as PedidoLogistica[]).filter((p) => p.entregado_en);
  const delPeriodo = entregados.filter((p) => new Date(p.entregado_en!).getTime() >= ahora - dias * DIA);
  const promedio = delPeriodo.length ? delPeriodo.reduce((s, p) => s + new Date(p.entregado_en!).getTime() - new Date(p.creado_en).getTime(), 0) / delPeriodo.length : null;
  // Con el tope lleno, un período largo puede quedar incompleto
  const recortado = (ent?.length ?? 0) >= TOPE;

  const cuenta = (estado: string) => enCurso.filter((p) => p.estado === estado).length;
  const espera = (p: PedidoLogistica) => ahora - new Date(p.estado_desde).getTime();
  const porMover = enCurso.filter((p) => p.estado !== 'en_camino').sort((a, b) => a.estado_desde.localeCompare(b.estado_desde));
  const demorados = porMover.filter((p) => espera(p) >= SEMAFORO_MIN.rojo * 60_000).length;
  const caminoLargo = enCurso.filter((p) => p.estado === 'en_camino' && espera(p) >= DIAS_EN_CAMINO * DIA).length;
  // Entregas que necesitan a alguien: un problema o una evidencia sin mirar
  const entregasPorVer = conEntrega.filter((p) => ['escalada', 'reclamo', 'pendiente'].includes(p.entrega!.estado) || !p.entrega!.evidencia_verificada).length;
  const conProblema = conEntrega.filter((p) => ['escalada', 'reclamo'].includes(p.entrega!.estado)).length;

  const insignias: Insignias = {
    coordinar_vendedor: pendiente(cuenta('coordinar_vendedor')),
    coordinar_comprador: pendiente(cuenta('coordinar_comprador')),
    generar_envio: pendiente(cuenta('generar_envio')),
    en_camino: alerta(caminoLargo > 0),
    entrega: pendiente(entregasPorVer),
    transportadora: pendiente((tareas?.atrasados ?? 0) + (tareas?.cotizar ?? 0)),
    incidencias: alerta((tareas?.incidencias ?? 0) > 0),
    lotes: pendiente(((retiros ?? []) as RetiroLote[]).filter((r) => r.estado === 'programado').length),
    pagos: pendiente(porPagar),
  };

  const avisos: AvisoPanel[] = [];
  if (error) avisos.push({ id: 'error', tipo: 'error', texto: error });
  if (conProblema)
    avisos.push({ id: 'problema', tipo: 'error', href: '/logistica?paso=entrega', texto: <><b>{conProblema === 1 ? '1 entrega tiene un reclamo' : `${conProblema} entregas tienen un reclamo`}</b> del comprador o espera a Pasamanos.</> });
  if (tareas?.atrasados)
    avisos.push({ id: 'atrasados', tipo: 'alerta', href: '/transportadora?b=atrasados', texto: <><b>{tareas.atrasados === 1 ? '1 retiro atrasado' : `${tareas.atrasados} retiros atrasados`}</b> de la transportadora.</> });
  if (caminoLargo)
    avisos.push({ id: 'camino', tipo: 'alerta', href: '/logistica?paso=en_camino', texto: <><b>{caminoLargo === 1 ? '1 pedido lleva' : `${caminoLargo} pedidos llevan`} más de {DIAS_EN_CAMINO} días en camino.</b> Consultá si ya llegó.</> });
  if (tareas?.cotizar)
    avisos.push({ id: 'cotizar', tipo: 'info', href: esAdmin ? '/admin/tareas' : '/transportadora', texto: <><b>{tareas.cotizar === 1 ? '1 paquete pesado' : `${tareas.cotizar} paquetes pesados`}</b> sin tarifa: hay que cotizar el envío.</> });
  if (tareas?.sin_preparar)
    avisos.push({ id: 'preparar', tipo: 'info', href: '/transportadora?b=preparando', texto: <><b>{tareas.sin_preparar === 1 ? '1 paquete sigue' : `${tareas.sin_preparar} paquetes siguen`} sin preparar</b> después de 48 horas.</> });

  const { recientes, semanas } = porSemanas(entregados, ahora, (p) => p.entregado_en!, () => 1);
  const formas = new Map<string, number>();
  for (const p of recientes) formas.set(nombreEnvio(p.metodo_envio), (formas.get(nombreEnvio(p.metodo_envio)) ?? 0) + 1);
  const envios = Array.from(formas).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const urgentes = porMover.slice(0, 5);

  return (
    <div className="contenedor max-w-4xl pt-3 md:pt-8">
      <ActualizarSolo generado={ahora} />
      <TarjetaPanel
        rotulo="Logística"
        nombre={nombre.split(' ')[0] || 'Pasamanos'}
        icono={Truck}
        pendientes={demorados}
        textoPendientes={demorados === 1 ? 'demorado' : 'demorados'}
        principal={{ titulo: 'Pedidos en curso', valor: String(enCurso.length) }}
        accion={{ texto: 'Ver pedidos', href: '/logistica?paso=curso' }}
        datos={[
          ['Por coordinar', String(porMover.length)],
          ['En camino', String(cuenta('en_camino'))],
          ['Entregas hoy', String(entregados.filter((p) => diaPy(p.entregado_en!) === diaPy(ahora)).length)],
        ]}
      />

      <AvisosPanel avisos={avisos} />

      <Seccion id="urgentes" titulo="Los que más esperan" nota={`Cada paso tiene ${SEMAFORO_MIN.rojo} minutos como máximo`} ver={porMover.length > urgentes.length ? { texto: 'Ver todos', href: '/logistica?paso=curso' } : undefined}>
        {urgentes.length ? (
          <ul className="tarjeta divide-y divide-violeta-100 px-3.5">
            {urgentes.map((p) => (
              <FilaPedido
                key={p.id}
                href={`/logistica?paso=${p.estado}#p-${p.id}`}
                foto={p.items[0]?.foto}
                titulo={`#${p.compra_numero} · ${p.items.map((i) => i.titulo).join(', ')}`}
                dato={PASOS_LOGISTICA.find((x) => x.estado === p.estado)?.corto ?? ''}
                estado={<Semaforo desde={p.estado_desde} etiqueta="" />}
                nota={`${nombreEnvio(p.metodo_envio)} · ${p.vendedor_ciudad} a ${p.direccion?.ciudad ?? '—'}`}
              />
            ))}
          </ul>
        ) : (
          <p className="tarjeta p-4 text-[13px] text-carbon-500">No hay nada por coordinar. Cuando se aprueba un pago, el pedido aparece acá.</p>
        )}
      </Seccion>

      <AccesosLogistica insignias={insignias} esAdmin={esAdmin} />

      <Numeros
        base="/logistica"
        dias={dias}
        datos={[
          { titulo: 'Tiempo promedio', valor: promedio === null ? '—' : duracion(promedio), icono: Clock, href: '/logistica?paso=entregados' },
          { titulo: 'Entregados', valor: String(delPeriodo.length), icono: PackageCheck, href: '/logistica?paso=entregados' },
          { titulo: 'Prendas', valor: String(delPeriodo.reduce((s, p) => s + p.items.length, 0)), icono: Shirt, href: '/logistica?paso=entregados' },
          { titulo: 'Incidencias', valor: String(incidencias ?? 0), icono: AlertTriangle, href: '/transportadora?b=incidencias' },
        ]}
        nota={recortado ? `Entregados, prendas y tiempo promedio cuentan las últimas ${TOPE} entregas.` : undefined}
        tituloDetalles="Transportadora"
        detalles={[
          { titulo: 'Retiros atrasados', nota: 'tenían fecha de retiro y no se hicieron', valor: String(tareas?.atrasados ?? 0), icono: Truck, href: '/transportadora?b=atrasados' },
          { titulo: 'Paquetes sin preparar', nota: 'más de 48 horas esperando al vendedor', valor: String(tareas?.sin_preparar ?? 0), icono: Warehouse, href: '/transportadora?b=preparando' },
          { titulo: 'Envíos a cotizar', nota: 'paquetes más pesados que la tarifa', valor: String(tareas?.cotizar ?? 0), icono: Scale, href: esAdmin ? '/admin/tareas' : '/transportadora' },
          { titulo: 'Devoluciones con reembolso pendiente', nota: 'el comprador espera su dinero', valor: String(tareas?.reembolsos ?? 0), icono: Undo2, href: '/transportadora?b=devoluciones' },
        ]}
      />

      <Seccion id="entregas-semana" titulo="Entregas por semana" nota="Últimas 8 semanas" ver={{ texto: 'Ver más', href: '/logistica?paso=entregados' }}>
        {recientes.length ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1.5fr_1fr]">
            <VentasSemanales semanas={semanas} medida="entregas" />
            <div className="tarjeta p-4">
              <h3 className="mb-2 text-[14px] font-extrabold text-tinta">Formas de envío más usadas</h3>
              <ul className="space-y-2.5">
                {envios.map(([forma, n]) => (
                  <li key={forma} className="text-[13px]">
                    <span className="flex justify-between gap-2"><span className="min-w-0 truncate text-carbon-500">{forma}</span><b className="text-tinta">{n}</b></span>
                    <Barra parte={n / envios[0][1]} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className="tarjeta p-4 text-[13px] text-carbon-500">Todavía no hay entregas en las últimas 8 semanas.</p>
        )}
      </Seccion>
    </div>
  );
}
