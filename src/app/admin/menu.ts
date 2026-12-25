/**
 * Mapa del panel de administración: 6 grupos → secciones → sub-pestañas.
 * La cuadrícula del inicio (AccesosAdmin, con un ícono por sección), el menú lateral (NavAdmin) y la barra de sub-pestañas (SubPestanas) salen de acá.
 * Una sub-pestaña puede llevar ?tab=… (o ?ver=…) para mostrar solo una parte de una página.
 */
export type SubPestana = { href: string; label: string; externo?: boolean };
export type Seccion = { label: string; href: string; externo?: boolean; soloSocios?: boolean; subs?: SubPestana[] };
export type Grupo = { id: string; label: string; secciones: Seccion[] };

export const MENU_ADMIN: Grupo[] = [
  {
    id: 'hoy',
    label: 'Hoy',
    secciones: [
      {
        label: 'Pagos por validar',
        href: '/admin/pagos',
        subs: [
          { href: '/admin/pagos', label: 'Compras' },
          { href: '/admin/suscripciones?tab=pagos', label: 'Suscripciones' },
          { href: '/admin/ads/pagos', label: 'Ads' },
          { href: '/admin/pasamanos-envios/pagos', label: 'Pasamanos Envíos' },
        ],
      },
      { label: 'Tareas', href: '/admin/tareas' },
      {
        label: 'Análisis del negocio',
        href: '/admin/analisis',
        subs: [
          { href: '/admin/analisis', label: 'Compras' },
          { href: '/admin/analisis?ver=ventas', label: 'Ventas' },
          { href: '/admin/analisis?ver=personas', label: 'Personas' },
          { href: '/admin/analisis?ver=vendedores', label: 'Tiendas' },
          { href: '/admin/analisis?ver=publicaciones', label: 'Publicaciones' },
        ],
      },
      { label: 'Actividad', href: '/admin/actividad' },
      {
        label: 'Usuarios',
        href: '/admin/usuarios',
        subs: [
          { href: '/admin/usuarios', label: 'Todos' },
          { href: '/admin/usuarios?ver=activos', label: 'Más activos' },
          { href: '/admin/usuarios?ver=estimado', label: 'Género estimado' },
          { href: '/admin/usuarios?ver=sin_genero', label: 'Sin género' },
          { href: '/admin/usuarios?ver=sin_edad', label: 'Sin fecha de nacimiento' },
          { href: '/admin/usuarios?ver=sin_cedula', label: 'Sin cédula' },
        ],
      },
      { label: 'Embudo de compra', href: '/admin/embudo' },
      { label: 'Espacio', href: '/admin/espacio' },
      {
        label: 'Alertas',
        href: '/admin/promociones?tab=alertas',
        subs: [
          { href: '/admin/promociones?tab=alertas', label: 'Descuentos' },
          { href: '/admin/club?tab=abusos', label: 'Posibles abusos del Club' },
          { href: '/admin/ads/denuncias', label: 'Denuncias de Ads' },
        ],
      },
    ],
  },
  {
    id: 'ventas',
    label: 'Ventas',
    secciones: [
      {
        label: 'Pedidos',
        href: '/admin/pedidos',
        subs: [
          { href: '/admin/pedidos', label: 'En curso' },
          { href: '/admin/pedidos?ver=todos', label: 'Todos' },
        ],
      },
      {
        label: 'Entregas',
        href: '/admin/entregas',
        subs: [
          { href: '/admin/entregas', label: 'Todas' },
          { href: '/admin/entregas?tab=reclamo', label: 'Reclamos' },
          { href: '/admin/entregas?tab=escalada', label: 'Escaladas' },
          { href: '/admin/entregas?tab=pendiente', label: 'Pendientes' },
          { href: '/admin/entregas?tab=informada', label: 'Esperando al comprador' },
          { href: '/admin/entregas?tab=revision', label: 'En revisión' },
          { href: '/admin/entregas?tab=plazos', label: 'Plazos y condiciones' },
        ],
      },
      { label: 'Carritos', href: '/admin/carritos' },
      { label: 'Ventas por vendedor', href: '/admin/ventas' },
    ],
  },
  {
    id: 'envios',
    label: 'Envíos',
    secciones: [
      {
        label: 'Envíos y tarifas',
        href: '/admin/envios',
        subs: [
          { href: '/admin/envios', label: 'Formas de envío' },
          { href: '/admin/envios/calendario', label: 'Horarios y feriados' },
          { href: '/admin/envios/sucursales', label: 'Sucursales' },
          { href: '/admin/envios/transportadoras', label: 'Transportadoras' },
        ],
      },
      {
        label: 'Transportadora',
        href: '/admin/envios/conciliacion',
        subs: [
          { href: '/admin/envios/conciliacion', label: 'Conciliación' },
          { href: '/admin/envios/reportes', label: 'Reportes' },
          { href: '/transportadora', label: 'Panel de transportadora', externo: true },
        ],
      },
      {
        label: 'Pasamanos Envíos',
        href: '/admin/pasamanos-envios',
        subs: [
          { href: '/admin/pasamanos-envios', label: 'Resumen y comercios' },
          { href: '/admin/pasamanos-envios/envios', label: 'Envíos' },
          { href: '/admin/pasamanos-envios/rutas', label: 'Rutas' },
          { href: '/admin/pasamanos-envios/conductores', label: 'Conductores' },
          { href: '/admin/pasamanos-envios/liquidaciones', label: 'Liquidaciones' },
          { href: '/admin/pasamanos-envios/siniestros', label: 'Siniestros y reserva' },
          { href: '/admin/pasamanos-envios/parametros', label: 'Parámetros' },
        ],
      },
      { label: 'Logística', href: '/logistica', externo: true },
    ],
  },
  {
    id: 'catalogo',
    label: 'Vendedores y catálogo',
    secciones: [
      {
        label: 'Vendedores',
        href: '/admin/vendedores',
        subs: [
          { href: '/admin/vendedores', label: 'Por aprobar' },
          { href: '/admin/vendedores?ver=todos', label: 'Todos' },
          { href: '/admin/vendedores?ver=suspendidos', label: 'Suspendidos' },
          { href: '/admin/vendedores?ver=fundadoras', label: 'Tiendas Fundadoras' },
          { href: '/admin/vendedores?ver=sin_edad', label: 'Sin edad' },
        ],
      },
      { label: 'Recordatorio a vendedores', href: '/admin/recordatorio' },
      {
        label: 'Mensajes',
        href: '/admin/mensajes',
        subs: [
          { href: '/admin/mensajes', label: 'Todas' },
          { href: '/admin/mensajes?tab=consultas', label: 'Consultas' },
          { href: '/admin/mensajes?tab=pedidos', label: 'Pedidos' },
          { href: '/admin/mensajes?tab=tapados', label: 'Con datos tapados' },
          { href: '/admin/mensajes?tab=personas', label: 'Intentos y bloqueos' },
          { href: '/admin/mensajes?tab=reportes', label: 'Reportes' },
        ],
      },
      {
        label: 'Prendas',
        href: '/admin/prendas',
        subs: [
          { href: '/admin/prendas', label: 'A revisar' },
          { href: '/admin/prendas?tab=publicadas', label: 'Publicadas' },
        ],
      },
      {
        label: 'Planes',
        href: '/admin/planes',
        subs: [
          { href: '/admin/planes', label: 'Planes' },
          { href: '/admin/planes?tab=prueba', label: 'Prueba gratis' },
          { href: '/admin/planes?tab=comision', label: 'Tope de comisión' },
        ],
      },
      { label: 'Suscripciones', href: '/admin/suscripciones' },
      {
        label: 'Mayoristas',
        href: '/admin/mayoristas',
        subs: [
          { href: '/admin/mayoristas', label: 'Reventa · catálogo' },
          { href: '/admin/mayoristas/pedidos', label: 'Reventa · pedidos' },
          { href: '/admin/mayoristas/lotes', label: 'Lotes y remates' },
          { href: '/admin/mayoristas/lotes/pedidos', label: 'Pedidos de lotes' },
          { href: '/admin/mayoristas/precios', label: 'Precios de lotes' },
          { href: '/admin/mayoristas/proveedores', label: 'Proveedores' },
          { href: '/admin/mayoristas/pagos', label: 'Pagos a proveedores' },
          { href: '/admin/mayoristas/reclamos', label: 'Reclamos y diferencias' },
        ],
      },
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    secciones: [
      {
        label: 'Promociones',
        href: '/admin/promociones',
        subs: [
          { href: '/admin/promociones', label: 'Presupuesto' },
          { href: '/admin/promociones?tab=aporte', label: 'Aporte' },
          { href: '/admin/promociones?tab=rentabilidad', label: 'Rentabilidad' },
          { href: '/admin/promociones?tab=ofertas', label: 'Ofertas de precio' },
          { href: '/admin/promociones?tab=automatizacion', label: 'Automatización' },
        ],
      },
      {
        label: 'Cupones',
        href: '/admin/cupones',
        subs: [
          { href: '/admin/cupones', label: 'De Pasamanos' },
          { href: '/admin/cupones?ver=tiendas', label: 'De tiendas' },
          { href: '/admin/cupones?ver=carrito', label: 'Carritos abandonados' },
          { href: '/admin/cupones?ver=nuevo', label: 'Nuevo cupón' },
        ],
      },
      {
        label: 'Club',
        href: '/admin/club',
        subs: [
          { href: '/admin/club', label: 'Resumen' },
          { href: '/admin/club?tab=solicitudes', label: 'Solicitudes' },
          { href: '/admin/club?tab=beneficios', label: 'Beneficios' },
          { href: '/admin/club?tab=tiendas', label: 'Tiendas Club' },
          { href: '/admin/club?tab=puntos', label: 'Puntos' },
          { href: '/admin/club?tab=invitaciones', label: 'Invitaciones' },
        ],
      },
      {
        label: 'Historias',
        href: '/admin/historias',
        subs: [
          { href: '/admin/historias', label: 'En el aire' },
          { href: '/admin/historias?ver=ocultas', label: 'Ocultas' },
          { href: '/admin/historias?ver=todas', label: 'Últimos 30 días' },
        ],
      },
      { label: 'Categorías del inicio', href: '/admin/categorias-inicio' },
      { label: 'Social', href: '/admin/social' },
      {
        label: 'Ads',
        href: '/admin/ads',
        subs: [
          { href: '/admin/ads', label: 'Resumen' },
          { href: '/admin/ads/campanas', label: 'Campañas' },
          { href: '/admin/ads/anunciantes', label: 'Anunciantes' },
          { href: '/admin/ads/espacios', label: 'Espacios y tarifas' },
          { href: '/admin/ads/paquetes', label: 'Paquetes' },
          { href: '/admin/ads/medicion', label: 'Medición' },
          { href: '/admin/ads/parametros', label: 'Parámetros' },
        ],
      },
    ],
  },
  {
    id: 'plata',
    label: 'Plata',
    secciones: [
      {
        label: 'Finanzas',
        href: '/admin/finanzas',
        soloSocios: true,
        subs: [
          { href: '/admin/finanzas', label: 'Movimientos' },
          { href: '/admin/finanzas?tab=gastos', label: 'Gastos fijos' },
          { href: '/admin/finanzas?tab=socios', label: 'Aportes de socios' },
          { href: '/admin/finanzas/reserva', label: 'Reserva' },
        ],
      },
      {
        label: 'Liquidaciones',
        href: '/admin/liquidaciones',
        subs: [
          { href: '/admin/liquidaciones', label: 'Autorizadas' },
          { href: '/admin/liquidaciones?tab=pendientes', label: 'Todavía no' },
          { href: '/admin/liquidaciones?tab=acreditadas', label: 'Acreditadas' },
        ],
      },
      {
        label: 'Cobros',
        href: '/admin/financieras/panel',
        subs: [
          { href: '/admin/financieras/panel', label: 'Panel financiero' },
          { href: '/admin/financieras/cobros', label: 'Cobros' },
          { href: '/admin/financieras/costos', label: 'Costos y rentabilidad' },
        ],
      },
      {
        label: 'Entidades financieras',
        href: '/admin/financieras',
        subs: [
          { href: '/admin/financieras', label: 'Entidades' },
          { href: '/admin/financieras/promociones', label: 'Promociones bancarias' },
          { href: '/admin/financieras/productos', label: 'Productos y referidos' },
          { href: '/beneficios', label: 'Ver Beneficios', externo: true },
        ],
      },
      {
        label: 'Reportes',
        href: '/admin/reportes',
        subs: [
          { href: '/admin/reportes', label: 'Ventas' },
          { href: '/admin/reportes?tab=margen', label: 'Descuentos y margen' },
          { href: '/admin/reportes?tab=promociones', label: 'Promociones' },
          { href: '/admin/reportes?tab=club', label: 'Club y cupones' },
          { href: '/admin/reportes?tab=carritos', label: 'Carritos' },
          { href: '/admin/ads/ingresos', label: 'Ingresos de Ads' },
        ],
      },
    ],
  },
];

/** Los grupos que ve esta persona (Finanzas es solo para los socios) */
export const gruposVisibles = (socio: boolean): Grupo[] =>
  MENU_ADMIN.map((g) => ({ ...g, secciones: g.secciones.filter((s) => socio || !s.soloSocios) })).filter((g) => g.secciones.length);

type Ubicacion = { grupo: Grupo; seccion: Seccion; sub: SubPestana | null };

/**
 * Busca dónde está la página actual. Gana la ruta más larga que coincide
 * (así /admin/financieras/panel no cae en /admin/financieras) y, a igual ruta,
 * la sub-pestaña cuyos parámetros (?tab=…) coinciden con la dirección.
 */
export function ubicar(ruta: string, params: URLSearchParams): Ubicacion | null {
  let mejor: (Ubicacion & { puntos: number }) | null = null;
  for (const grupo of MENU_ADMIN) {
    for (const seccion of grupo.secciones) {
      const candidatos: (SubPestana | null)[] = seccion.subs?.length ? seccion.subs : [null];
      for (const sub of candidatos) {
        const href = sub?.href ?? seccion.href;
        if (sub?.externo || (!sub && seccion.externo)) continue;
        const [camino, consulta = ''] = href.split('?');
        const coincide = ruta === camino || ruta.startsWith(camino + '/');
        if (!coincide) continue;
        const pedidos = new URLSearchParams(consulta);
        let ok = true;
        pedidos.forEach((v, k) => {
          if (params.get(k) !== v) ok = false;
        });
        if (!ok) continue;
        // Ruta exacta > ruta hija; más parámetros coincidentes > menos
        const puntos = camino.length * 100 + (ruta === camino ? 50 : 0) + Array.from(pedidos.keys()).length * 10;
        if (!mejor || puntos > mejor.puntos) mejor = { grupo, seccion, sub, puntos };
      }
    }
  }
  return mejor;
}
