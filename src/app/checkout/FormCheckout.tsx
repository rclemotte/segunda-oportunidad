'use client';

import { useEffect, useMemo, useState } from 'react';
import { etiquetaAlias, type CuentaTransferencia } from '@/lib/transferencia';
import { useRouter } from 'next/navigation';
import { Bike, Car, Check, Coins, Handshake, Copy, FileCheck2, Gift, IdCard, Landmark, LocateFixed, Loader2, Lock, MapPin, Package, Phone, Store, Ticket, Truck, Upload, X } from 'lucide-react';
import { pts } from '@/lib/club';
import { useTienda } from '@/components/TiendaProvider';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { type SucursalEnvio } from '@/lib/multienvios';
import { gs } from '@/lib/format';
import { ComparadorBancos } from './ComparadorBancos';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { crearCompra } from './actions';
import { MapaPin } from '@/components/envios/Mapa';
import { coordsDeLink, linkMapa } from '@/lib/envios';
import { calcularGrupos } from '@/lib/descuentos';
import { useCotizacion, useDescuentos } from '@/lib/useDescuentos';
import { formatearCedula, limpiarCedula } from '@/lib/cedula';

type Tarifa = {
  codigo: string;
  nombre: string;
  descripcion: string;
  precio_gs: number;
  precio_variable?: boolean;
  mismo_departamento?: boolean;
  max_km?: boolean;
  aliado?: string | null;
  requiere_sucursal?: boolean;
};
type Cuenta = CuentaTransferencia;

const ICONOS: Record<string, typeof Truck> = {
  entrega_en_mano: Handshake,
  moto_bolt: Bike,
  uber_envios: Car,
  transportadora: Truck,
  multienvios_domicilio: Truck,
  multienvios_sucursal: Store,
  delivery: Truck,
  encomienda: Package,
  retiro: Store,
};

export function FormCheckout({
  usuarioId,
  tarifas,
  sucursales,
  cuenta,
  nombreInicial,
  telefonoInicial,
  departamentoInicial = 'Central',
  ciudadInicial = '',
  cedulaGuardada = null,
}: {
  usuarioId: string;
  tarifas: Tarifa[];
  sucursales: SucursalEnvio[];
  cuenta: Cuenta;
  nombreInicial: string;
  telefonoInicial: string;
  departamentoInicial?: string;
  ciudadInicial?: string;
  /** Cédula ya confirmada (0097); si no hay, se pide una sola vez acá */
  cedulaGuardada?: string | null;
}) {
  const { carrito, vaciar, listo } = useTienda();
  const router = useRouter();
  const [paso, setPaso] = useState<1 | 2>(1);
  const [elegido, setElegido] = useState('');
  const [nombre, setNombre] = useState(nombreInicial);
  const [telefono, setTelefono] = useState(telefonoInicial);
  const [dir, setDir] = useState({ departamento: departamentoInicial, ciudad: ciudadInicial, barrio: '', calle: '', referencia: '' });
  const [sucursalId, setSucursalId] = useState('');
  // Datos que pide la transportadora para admitir y entregar el paquete
  const [reciboYo, setReciboYo] = useState(true);
  const [recibe, setRecibe] = useState({ nombre: '', ci: cedulaGuardada ?? '', telefono: '' });
  const [miCedula, setMiCedula] = useState('');
  const [confirmoCedula, setConfirmoCedula] = useState(false);
  // Observaciones para el repartidor de la transportadora (las pide su formulario de entrega)
  const [observaciones, setObservaciones] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [ubicando, setUbicando] = useState(false);
  const [errUbicacion, setErrUbicacion] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState('');

  const idsVendedores = useMemo(() => Array.from(new Set(carrito.map((i) => i.vendedor_id))), [carrito]);
  const vendedores = idsVendedores.length;
  // El comprador elige cualquier envío sin límite de distancia (0100); si está lejos o al vendedor le falta el pin, solo se avisa
  const coords = coordsDeLink(ubicacion);
  const [verMapa, setVerMapa] = useState(false);
  const [cerca, setCerca] = useState<{ ok: boolean; km_max: number; vendedores_sin_pin: number; vendedores_lejos: number } | null>(null);
  const idsPrendas = carrito.map((i) => i.id).join(',');
  useEffect(() => {
    if (!coords || !idsPrendas) {
      setCerca(null);
      return;
    }
    const t = setTimeout(() => {
      crearClienteNavegador()
        .rpc('entrega_local_posible', { p_prendas: idsPrendas.split(','), p_lat: coords.lat, p_lng: coords.lng })
        .then(({ data }) => setCerca((data as typeof cerca) ?? null));
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords?.lat, coords?.lng, idsPrendas]);
  const esLocal = (t: Tarifa) => !!(t.max_km || t.mismo_departamento);
  const hayLocales = tarifas.some(esLocal);
  // Sin opción marcada de entrada: la elige el comprador (salvo que haya una sola)
  const tarifa = tarifas.find((t) => t.codigo === elegido) ?? (tarifas.length === 1 ? tarifas[0] : undefined);
  const metodo = tarifa?.codigo ?? '';
  const variable = !!tarifa?.precio_variable;
  const enSucursal = !!tarifa?.requiere_sucursal;
  const local = !!tarifa && esLocal(tarifa);
  const enMano = metodo === 'entrega_en_mano';
  const multi = tarifa?.aliado === 'multienvios';
  const destinatario = reciboYo ? { nombre, ci: recibe.ci, telefono } : recibe;
  const sucursal = sucursales.find((s) => s.id === sucursalId);
  // Sucursales agrupadas por departamento, primero las del departamento del comprador
  const gruposSucursales = useMemo(() => {
    const grupos = new Map<string, SucursalEnvio[]>();
    for (const s of sucursales) grupos.set(s.departamento, [...(grupos.get(s.departamento) ?? []), s]);
    return Array.from(grupos.entries()).sort(([a], [b]) => (a === dir.departamento ? -1 : b === dir.departamento ? 1 : 0));
  }, [sucursales, dir.departamento]);

  // Descuento por cantidad de cada tienda: mismo cálculo que crear_compra (0026)
  const { escalones, listo: descuentosListos } = useDescuentos(idsVendedores);
  // Lo calcula la base (cotizar_carrito, igual que crear_compra); si no responde, el cálculo local
  const { cotizacion, listo: cotizacionLista } = useCotizacion(carrito.map((i) => i.id));
  const base = cotizacion ?? calcularGrupos(carrito, escalones);

  // Cupón y puntos (0036): los calcula la base con el mismo cálculo que crear_compra
  const [cupon, setCupon] = useState('');
  const [cuponTexto, setCuponTexto] = useState('');
  const [usarPuntos, setUsarPuntos] = useState(false);
  const [puntos, setPuntos] = useState<{ saldo: number; valor_gs: number; activo: boolean } | null>(null);
  const [ben, setBen] = useState<Beneficios | null>(null);
  const [benListo, setBenListo] = useState(true);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('cupon');
    if (c) {
      setCupon(c.toUpperCase());
      setCuponTexto(c.toUpperCase());
    }
    crearClienteNavegador()
      .rpc('mis_puntos')
      .then(({ data }) => {
        const f = (data as { saldo: number; valor_gs: number; activo: boolean }[] | null)?.[0];
        if (f) setPuntos({ saldo: Number(f.saldo) || 0, valor_gs: Number(f.valor_gs) || 0, activo: !!f.activo });
      });
  }, []);
  useEffect(() => {
    // Siempre: además del cupón y los puntos que usa, dice cuántos puntos gana el socio (0046)
    if (!idsPrendas) {
      setBen(null);
      setBenListo(true);
      return;
    }
    let vigente = true;
    setBenListo(false);
    crearClienteNavegador()
      .rpc('cotizar_checkout', { p_prendas: idsPrendas.split(','), p_cupon: cupon || null, p_usar_puntos: usarPuntos })
      .then(({ data, error }) => {
        if (!vigente) return;
        setBen(error || !data || !('bruto' in (data as object)) ? null : (data as Beneficios));
        setBenListo(true);
      });
    return () => {
      vigente = false;
    };
  }, [idsPrendas, cupon, usarPuntos]);
  const cuponOk = !!cupon && ben?.cupon_msg === 'ok';
  const cuponParcial = !!cupon && ben?.cupon_msg === 'El cupón se aplicó en parte';
  const puntosOk = usarPuntos && ben?.puntos_msg === 'ok';
  const subtotal = ben ? Number(ben.bruto) : base.bruto;
  const descuento = ben ? Number(ben.bruto) - Number(ben.neto) : base.descuento;
  // Envío que pagan las Tiendas Club para socios (0044): lo calcula la base con el mismo cálculo que crear_compra
  const ciudadEnvio = enSucursal ? sucursal?.ciudad ?? '' : dir.ciudad;
  const deptoEnvio = enSucursal ? sucursal?.departamento ?? '' : dir.departamento;
  const [envioClub, setEnvioClub] = useState<{ bonificado: number; tiendas: { alias: string; bonificado: number; beneficio: string | null }[] } | null>(null);
  useEffect(() => {
    if (!idsPrendas || !metodo || variable) {
      setEnvioClub(null);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      crearClienteNavegador()
        .rpc('envio_checkout', { p_prendas: idsPrendas.split(','), p_tarifa: metodo, p_ciudad: ciudadEnvio, p_departamento: deptoEnvio, p_cupon: cuponOk || cuponParcial ? cupon : null })
        .then(({ data, error }) => {
          if (vigente) setEnvioClub(error || !data ? null : (data as typeof envioClub));
        });
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsPrendas, metodo, variable, ciudadEnvio, deptoEnvio, cupon, cuponOk, cuponParcial]);
  const envioTiendas = Math.max(0, Number(envioClub?.bonificado) || 0);
  const envio = (tarifa?.precio_gs ?? 0) * vendedores;
  const total = subtotal - descuento + envio - envioTiendas;

  if (!listo) return null;
  if (!carrito.length) {
    return <Vacio icono={Package} titulo="No hay nada para pagar" texto="Tu carrito está vacío." accion={{ href: '/buscar', label: 'Explorar prendas' }} />;
  }

  function validarPaso1() {
    if (!nombre.trim()) return 'Escribí tu nombre';
    if (telefono.replace(/\D/g, '').length < 9) return 'Escribí un celular válido (ej. 0981 123 456)';
    if (!cedulaGuardada) {
      if (!limpiarCedula(miCedula)) return 'Escribí tu número de cédula (solo números)';
      if (!confirmoCedula) return 'Confirmá que ese es tu número de cédula';
    }
    if (!metodo) return 'Elegí cómo querés recibirlo';
    if (enSucursal) {
      if (!sucursal) return 'Elegí la sucursal de la transportadora donde vas a retirar';
    } else if (!enMano && (!dir.ciudad.trim() || !dir.calle.trim())) return 'Completá ciudad y dirección';
    if (local && !coords) return 'Marcá tu ubicación en el mapa';
    if (multi) {
      if (!destinatario.nombre.trim()) return `Escribí el nombre de quien ${enSucursal ? 'retira' : 'recibe'} el paquete`;
      if (!/^\d{5,9}$/.test(destinatario.ci.replace(/\D/g, ''))) return `Escribí la cédula de quien ${enSucursal ? 'retira' : 'recibe'} el paquete (solo números)`;
      if (destinatario.telefono.replace(/\D/g, '').length < 9) return `Escribí el celular de quien ${enSucursal ? 'retira' : 'recibe'} el paquete`;
      if (!enSucursal && !ubicacion.trim()) return 'Marcá tu ubicación en el mapa';
    }
    return '';
  }

  // Antes de mostrar los datos para transferir: que nadie pague por una prenda que ya se vendió o que es suya
  async function irAPagar() {
    const e = validarPaso1();
    setError(e);
    if (e) return;
    setRevisando(true);
    const { data, error: errConsulta } = await crearClienteNavegador().from('catalogo').select('id, estado, vendedor_id').in('id', carrito.map((i) => i.id));
    setRevisando(false);
    if (errConsulta) return setError('No pudimos revisar tu carrito. Volvé a probar en un momento.');
    const propias = carrito.filter((i) => i.vendedor_id === usuarioId);
    if (propias.length) return setError(`No podés comprar tu propia prenda: ${propias.map((i) => i.titulo).join(', ')}. Sacala del carrito para seguir.`);
    const vivas = new Set((data ?? []).filter((p) => p.estado === 'activa').map((p) => p.id));
    const faltan = carrito.filter((i) => !vivas.has(i.id));
    if (faltan.length) return setError(`Ya no está disponible: ${faltan.map((i) => i.titulo).join(', ')}. Sacala del carrito para seguir.`);
    setPaso(2);
    window.scrollTo({ top: 0 });
  }

  function usarMiUbicacion() {
    setErrUbicacion('');
    if (!navigator.geolocation) {
      setErrUbicacion('Tu navegador no comparte la ubicación: pegá un link de Google Maps.');
      return;
    }
    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setUbicacion(linkMapa(latitude, longitude));
        setUbicando(false);
      },
      () => {
        setErrUbicacion('No pudimos tomar tu ubicación. Activá el permiso o pegá un link de Google Maps.');
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function confirmar() {
    setError('');
    if (!archivo) {
      setError('Adjuntá el comprobante de la transferencia');
      return;
    }
    setEnviando(true);
    try {
      const supabase = crearClienteNavegador();
      const esPdf = archivo.type === 'application/pdf';
      const blob = esPdf ? archivo : await comprimirImagen(archivo, 1800, 0.85);
      const path = `${usuarioId}/${idAleatorio()}.${esPdf ? 'pdf' : 'jpg'}`;
      const { error: errSubida } = await supabase.storage
        .from('comprobantes')
        .upload(path, blob, { contentType: esPdf ? 'application/pdf' : 'image/jpeg' });
      if (errSubida) throw new Error('No pudimos subir el comprobante: ' + errSubida.message);

      const r = await crearCompra({
        prendas: carrito.map((i) => i.id),
        metodoEnvio: metodo,
        nombre,
        telefono,
        ...(!cedulaGuardada ? { ci: limpiarCedula(miCedula) ?? '' } : {}),
        direccion: {
          ...(enSucursal && sucursal
            ? { ...dir, barrio: '', calle: '', ciudad: sucursal.ciudad, departamento: sucursal.departamento, sucursal_id: sucursal.id }
            : dir),
          ...(multi
            ? {
                recibe_nombre: destinatario.nombre.trim(),
                recibe_ci: destinatario.ci.replace(/\D/g, ''),
                recibe_telefono: destinatario.telefono.trim(),
                ...(!enSucursal ? { ubicacion: ubicacion.trim(), observaciones: observaciones.trim().slice(0, 200) } : {}),
              }
            : {}),
          // Pin del comprador: lo usan las entregas que coordinan por el chat y el repartidor
          ...(coords && !enSucursal ? { lat: coords.lat, lng: coords.lng, ubicacion: ubicacion.trim() } : {}),
        },
        comprobantePath: path,
        cupon: cuponOk || cuponParcial ? cupon : '',
        usarPuntos: puntosOk,
      });
      if (!r.ok) throw new Error(r.error);
      vaciar();
      router.replace(`/cuenta/compras/${r.id}?nueva=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal');
      setEnviando(false);
    }
  }

  return (
    <>
      <Titulo
        titulo={paso === 1 ? 'Entrega' : 'Pago'}
        subtitulo={`Paso ${paso} de 2`}
        volver={paso === 1 ? '/carrito' : undefined}
      />
      <div className="mb-5 flex gap-2">
        <span className="h-1.5 flex-1 rounded-full bg-violeta" />
        <span className={`h-1.5 flex-1 rounded-full ${paso === 2 ? 'bg-violeta' : 'bg-violeta/15'}`} />
      </div>

      {paso === 1 ? (
        <div className="space-y-5">
          <section className="tarjeta space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-extrabold text-tinta">
              <MapPin className="h-4 w-4" /> ¿Dónde lo recibís?
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Departamento">
                <select className="campo" value={dir.departamento} onChange={(e) => setDir({ ...dir, departamento: e.target.value })}>
                  {DEPARTAMENTOS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </Campo>
              <Campo label="Ciudad">
                <input className="campo" value={dir.ciudad} onChange={(e) => setDir({ ...dir, ciudad: e.target.value })} placeholder="Ej. San Lorenzo" />
              </Campo>
              {!enSucursal && (
                <>
              <Campo label="Barrio">
                <input className="campo" value={dir.barrio} onChange={(e) => setDir({ ...dir, barrio: e.target.value })} />
              </Campo>
              <Campo label="Calle y número">
                <input className="campo" value={dir.calle} onChange={(e) => setDir({ ...dir, calle: e.target.value })} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo label="Referencia (opcional)">
                  <input className="campo" value={dir.referencia} onChange={(e) => setDir({ ...dir, referencia: e.target.value })} placeholder="Casa de rejas verdes, frente a la plaza…" />
                </Campo>
              </div>
                </>
              )}
            </div>
            {(!enSucursal || hayLocales) && (
              <div className="space-y-2 border-t border-carbon/10 pt-3">
                <span className="etiqueta-campo">Ubicación en el mapa{enSucursal ? ' (opcional)' : ''}</span>
                <p className="text-[12px] text-carbon-500">
                  Marcala una sola vez: con este pin el repartidor o el motorista sabe dónde llevarte el paquete.
                </p>
                <button type="button" className="btn-secundario h-10 px-3 text-sm" onClick={usarMiUbicacion} disabled={ubicando}>
                  {ubicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />} Usar mi ubicación
                </button>
                {errUbicacion && <p className="text-[12px] text-error">{errUbicacion}</p>}
                <MapaPin lat={coords?.lat ?? null} lng={coords?.lng ?? null} alto={240} onChange={(lat, lng) => setUbicacion(linkMapa(lat, lng))} />
                {coords ? (
                  <p className="flex items-center gap-1.5 text-[12px] text-carbon-500">
                    <Check className="h-4 w-4 text-ok" /> Ubicación marcada. Si no es exacta, arrastrá el pin.
                  </p>
                ) : ubicacion.trim() ? (
                  <p className="flex items-center gap-1.5 text-[12px] text-carbon-500">
                    <Check className="h-4 w-4 text-ok" /> Guardamos tu link de Google Maps.
                  </p>
                ) : (
                  <p className="text-[12px] text-carbon-500">Tocá el mapa donde querés recibirlo o usá tu ubicación.</p>
                )}
                {verMapa ? (
                  <input
                    className="campo h-10 text-sm"
                    value={ubicacion}
                    onChange={(e) => setUbicacion(e.target.value)}
                    placeholder="Pegá el link de Google Maps"
                  />
                ) : (
                  <button type="button" className="text-[12px] font-bold text-violeta underline" onClick={() => setVerMapa(true)}>
                    ¿Preferís pegar un link de Google Maps?
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="tarjeta space-y-3 p-5">
            <h2 className="font-extrabold text-tinta">¿Cómo te lo enviamos?</h2>
            <p className="text-[12px] text-carbon-500">Elegí la opción que prefieras.</p>
            {tarifas.map((t) => {
              const Icono = ICONOS[t.codigo] ?? Truck;
              const activo = metodo === t.codigo;
              return (
                <button
                  key={t.codigo}
                  type="button"
                  onClick={() => setElegido(t.codigo)}
                  className={`flex w-full items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition ${activo ? 'border-violeta bg-lavanda/50' : 'border-carbon/10'}`}
                >
                  <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${activo ? 'border-violeta' : 'border-carbon/20'}`}>
                    {activo && <span className="h-2.5 w-2.5 rounded-full bg-violeta" />}
                  </span>
                  <Icono className="h-5 w-5 text-violeta" />
                  <span className="flex-1">
                    <span className="block font-bold">
                      {t.nombre}
                    </span>
                    <span className="block text-[12px] text-carbon-500">{t.descripcion}</span>
                  </span>
                  <span className={`text-right text-sm font-extrabold ${t.precio_gs || t.precio_variable ? 'text-violeta' : 'text-ok'}`}>
                    {t.precio_variable ? 'Según distancia' : t.precio_gs ? gs(t.precio_gs) : 'Gratis'}
                  </span>
                </button>
              );
            })}
            {enSucursal && (
              <div className="rounded-2xl bg-fondo p-3">
                <Campo label="Sucursal de la transportadora donde retirás">
                  <select className="campo" value={sucursalId} onChange={(e) => setSucursalId(e.target.value)}>
                    <option value="">Elegí una sucursal…</option>
                    {gruposSucursales.map(([depto, lista]) => (
                      <optgroup key={depto} label={depto}>
                        {lista.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre.startsWith(s.ciudad) ? s.nombre : `${s.ciudad} · ${s.nombre}`}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </Campo>
                {sucursal && (
                  <p className="mt-2 text-[12px] text-carbon-500">
                    {sucursal.direccion || sucursal.ciudad}
                    {sucursal.telefono && ` · Tel. ${sucursal.telefono}`}
                  </p>
                )}
                <p className="mt-2 text-[12px] text-carbon-500">
                  Te avisamos por WhatsApp cuando llegue para que lo retires.
                </p>
              </div>
            )}
            {local && !!cerca?.vendedores_lejos && (
              <Aviso tipo="alerta">
                Estás a más de {cerca.km_max} km {vendedores > 1 ? 'de algún vendedor' : 'del vendedor'}.{' '}
                {enMano ? 'Tené en cuenta el viaje hasta el punto de encuentro.' : `El viaje en ${tarifa?.nombre} puede salir caro o no estar disponible.`} Podés elegirlo igual.
              </Aviso>
            )}
            {local && !enMano && !!cerca?.vendedores_sin_pin && (
              <Aviso>
                {vendedores > 1 ? 'Algún vendedor' : 'El vendedor'} todavía no marcó su punto de retiro en el mapa. Se lo pedimos cuando aprobemos tu pago y lo vas a ver en el chat del pedido.
              </Aviso>
            )}
            {vendedores > 1 && tarifa && (tarifa.precio_gs > 0 || variable) && (
              <Aviso>Tu carrito tiene prendas de {vendedores} vendedores: son {vendedores} envíos.</Aviso>
            )}
            {variable && (
              <Aviso>
                El costo de {tarifa?.nombre} depende de la distancia: te lo confirmamos por WhatsApp y se lo pagás al motorista al recibir. No se suma a la transferencia.
              </Aviso>
            )}
            {enMano && (
              <Aviso>
                Después de que aprobemos el pago se abre el chat del pedido para que acuerden con {vendedores > 1 ? 'cada vendedor' : 'el vendedor'} el lugar y la hora. Al recibir, dale tu código de entrega.
              </Aviso>
            )}
            <p className="text-[12px] text-carbon-500">El envío siempre lo paga el comprador.</p>
          </section>

          <section className="tarjeta space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-extrabold text-tinta">
              <Phone className="h-4 w-4" /> Tus datos de contacto
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nombre y apellido">
                <input className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" />
              </Campo>
              <Campo label="Celular (WhatsApp)">
                <input className="campo" value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="0981 123 456" />
              </Campo>
            </div>
            <p className="text-[12px] text-carbon-500">Te escribimos a este número para confirmar el pago y coordinar la entrega.</p>
            {cedulaGuardada ? (
              <p className="text-sm">
                <span className="text-carbon-500">Tu cédula:</span> <b>{formatearCedula(cedulaGuardada)}</b>
              </p>
            ) : (
              <div className="space-y-2 rounded-2xl bg-lavanda/50 p-3">
                <Campo label="Tu número de cédula">
                  <input
                    className="campo"
                    value={miCedula}
                    onChange={(e) => {
                      setMiCedula(e.target.value);
                      // Si lo recibe la misma persona, la cédula de quien recibe es la suya
                      if (reciboYo) setRecibe((r) => ({ ...r, ci: e.target.value }));
                    }}
                    inputMode="numeric"
                    placeholder="Ej. 4567890"
                  />
                </Campo>
                <label className="flex items-start gap-2.5 text-[13px]">
                  <input type="checkbox" checked={confirmoCedula} onChange={(e) => setConfirmoCedula(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-violeta" />
                  <span>Confirmo que este es mi número de cédula. Se guarda en mi cuenta y no lo vuelvo a escribir.</span>
                </label>
              </div>
            )}
          </section>

          {multi && (
            <section className="tarjeta space-y-3 p-5">
              <h2 className="flex items-center gap-2 font-extrabold text-tinta">
                <IdCard className="h-4 w-4" /> ¿Quién {enSucursal ? 'retira' : 'recibe'} el paquete?
              </h2>
              <p className="text-[12px] text-carbon-500">La transportadora necesita estos datos para despachar y entregar tu compra.</p>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={reciboYo} onChange={(e) => setReciboYo(e.target.checked)} className="h-4 w-4 accent-violeta" />
                {enSucursal ? 'Lo retiro yo' : 'Lo recibo yo'}
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {!reciboYo && (
                  <>
                    <Campo label="Nombre y apellido">
                      <input className="campo" value={recibe.nombre} onChange={(e) => setRecibe({ ...recibe, nombre: e.target.value })} />
                    </Campo>
                    <Campo label="Celular (WhatsApp)">
                      <input className="campo" value={recibe.telefono} onChange={(e) => setRecibe({ ...recibe, telefono: e.target.value })} inputMode="tel" placeholder="0981 123 456" />
                    </Campo>
                  </>
                )}
                <Campo label="Número de cédula">
                  <input className="campo" value={recibe.ci} onChange={(e) => setRecibe({ ...recibe, ci: e.target.value })} inputMode="numeric" placeholder="Ej. 4567890" />
                </Campo>
              </div>
              {!enSucursal && (
                <Campo label="Observaciones para el repartidor (opcional)">
                  <input
                    className="campo"
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                    maxLength={200}
                    placeholder="Ej. si no estoy, recibe el encargado del local"
                  />
                </Campo>
              )}
              <p className="text-[12px] text-carbon-500">Estos datos solo los ve el equipo de Pasamanos que coordina tu envío.</p>
            </section>
          )}


          <section className="tarjeta space-y-3 p-5">
            <h2 className="flex items-center gap-2 font-extrabold text-tinta">
              <Ticket className="h-4 w-4" /> Cupón de descuento
            </h2>
            {cupon && (cuponOk || cuponParcial) ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-ok-bg px-4 py-3 text-sm">
                <span className="font-bold text-ok">
                  {cupon} · −{gs(Number(ben?.cupon_gs ?? 0))}
                  {cuponParcial && <span className="block text-[12px] font-normal">Se aplicó en parte</span>}
                </span>
                <button type="button" className="grid h-8 w-8 place-items-center rounded-full text-carbon-500 hover:bg-white" onClick={() => { setCupon(''); setCuponTexto(''); }} aria-label="Quitar cupón">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <input
                    className="campo flex-1 uppercase"
                    value={cuponTexto}
                    onChange={(e) => setCuponTexto(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30))}
                    placeholder="Escribí tu código"
                  />
                  <button type="button" className="btn-secundario px-5" onClick={() => setCupon(cuponTexto)} disabled={!cuponTexto || !benListo}>
                    {!benListo && cupon ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Aplicar'}
                  </button>
                </div>
                {cupon && benListo && ben?.cupon_msg && ben.cupon_msg !== 'ok' && <p className="text-[13px] font-semibold text-error">{ben.cupon_msg}</p>}
              </>
            )}
            {puntos && puntos.activo && puntos.saldo > 0 && (
              <label className="flex items-center justify-between gap-3 rounded-2xl bg-lavanda/60 px-4 py-3">
                <span className="flex items-start gap-2 text-sm">
                  <Gift className="mt-0.5 h-4 w-4 shrink-0 text-violeta" />
                  <span>
                    <span className="block font-bold text-violeta">Usar mis puntos ({puntos.saldo.toLocaleString('es-PY').replace(/,/g, '.')} = {gs(puntos.valor_gs)})</span>
                    <span className="block text-[12px] text-carbon-500">
                      {puntosOk
                        ? `Usás ${Number(ben?.puntos ?? 0).toLocaleString('es-PY').replace(/,/g, '.')} puntos: −${gs(Number(ben?.puntos_gs ?? 0))}`
                        : usarPuntos && benListo && ben?.puntos_msg
                          ? ben.puntos_msg
                          : 'Hasta el 10% de cada compra de Gs. 100.000 o más, en la tienda que te dio los puntos. 1 punto = Gs. 1.'}
                    </span>
                  </span>
                </span>
                <input type="checkbox" className="h-5 w-5 accent-violeta" checked={usarPuntos} onChange={(e) => setUsarPuntos(e.target.checked)} />
              </label>
            )}
          </section>

          <Resumen sinEnvio={!tarifa} subtotal={subtotal} descuento={descuento} envio={envio} total={total} n={carrito.length} variable={variable} vendedores={vendedores} cuponGs={cuponOk || cuponParcial ? Number(ben?.cupon_gs ?? 0) : 0} puntosGs={puntosOk ? Number(ben?.puntos_gs ?? 0) : 0} envioClub={envioTiendas} ganaPuntos={Number(ben?.gana_puntos ?? 0)} />
          {/* Beneficios bancarios estimados (0054): no cambian el total */}
          {benListo && (
            <ComparadorBancos
              prendas={idsPrendas}
              mercaderiaGs={subtotal - descuento}
              envioGs={variable ? 0 : Math.max(envio - envioTiendas, 0)}
              usaMultiplica={Number(ben?.descuento_tiendas ?? 0) > 0 || Number(ben?.aporte ?? 0) > 0}
              usaClub={Number(ben?.gana_puntos ?? 0) > 0 || envioTiendas > 0}
              usaCupon={cuponOk || cuponParcial}
            />
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button
            className="btn-primario w-full"
            onClick={irAPagar}
            disabled={revisando}
          >
            {revisando && <Loader2 className="h-5 w-5 animate-spin" />}
            Elegir forma de pago
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <Resumen subtotal={subtotal} descuento={descuento} envio={envio} total={total} n={carrito.length} variable={variable} vendedores={vendedores} cuponGs={cuponOk || cuponParcial ? Number(ben?.cupon_gs ?? 0) : 0} puntosGs={puntosOk ? Number(ben?.puntos_gs ?? 0) : 0} envioClub={envioTiendas} ganaPuntos={Number(ben?.gana_puntos ?? 0)} />

          <section className="tarjeta space-y-4 p-5">
            <h2 className="flex items-center gap-2 font-extrabold text-tinta">
              <Landmark className="h-5 w-5" /> Transferencia bancaria
            </h2>
            <p className="text-sm text-carbon-500">
              Transferí <b className="text-violeta">{gs(total)}</b> a esta cuenta de Pasamanos y adjuntá el comprobante.
              {cuenta.alias && ' Desde tu banco o billetera podés transferir directo al alias.'}
            </p>
            <dl className="divide-y divide-carbon/5 rounded-2xl bg-fondo px-4 text-sm">
              {cuenta.alias && <DatoCuenta k={etiquetaAlias(cuenta)} v={cuenta.alias} copiable />}
              <DatoCuenta k="Banco" v={cuenta.banco} />
              <DatoCuenta k="Titular" v={cuenta.titular} />
              <DatoCuenta k="Número de cuenta" v={cuenta.numero} copiable />
              <DatoCuenta k="CI / RUC" v={cuenta.documento} copiable />
              <DatoCuenta k="Monto" v={String(total)} mostrar={gs(total)} copiable />
            </dl>

            <label
              className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${archivo ? 'border-ok bg-ok-bg' : 'border-violeta/30 hover:bg-lavanda/50'}`}
            >
              {archivo ? <FileCheck2 className="h-7 w-7 text-ok" /> : <Upload className="h-7 w-7 text-violeta" />}
              <span className="text-sm font-bold text-violeta">{archivo ? archivo.name : 'Adjuntar comprobante'}</span>
              <span className="text-[12px] text-carbon-500">{archivo ? 'Tocá para cambiarlo' : 'Captura de pantalla o PDF de tu banco o billetera'}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
              />
            </label>

            <Aviso tipo="protegido">
              Le pagás a Pasamanos, nunca directo al vendedor. Validamos tu transferencia, avisamos al vendedor y le pagamos recién cuando recibís tu prenda.
            </Aviso>
          </section>

          {error && <Aviso tipo="error">{error}</Aviso>}
          <div className="flex gap-3">
            <button className="btn-secundario" onClick={() => setPaso(1)} disabled={enviando}>
              Atrás
            </button>
            <button className="btn-primario flex-1" onClick={confirmar} disabled={enviando || !archivo || !descuentosListos || !cotizacionLista || !benListo}>
              {enviando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-4 w-4" />}
              {enviando ? 'Enviando…' : `Confirmar compra · ${gs(total)}`}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="etiqueta-campo">{label}</span>
      {children}
    </label>
  );
}

function Resumen({
  subtotal,
  descuento,
  envio,
  total,
  n,
  variable,
  vendedores,
  cuponGs = 0,
  puntosGs = 0,
  envioClub = 0,
  ganaPuntos = 0,
  sinEnvio = false,
}: {
  subtotal: number;
  descuento: number;
  envio: number;
  total: number;
  n: number;
  variable: boolean;
  vendedores: number;
  cuponGs?: number;
  puntosGs?: number;
  envioClub?: number;
  ganaPuntos?: number;
  /** Todavía no eligió la forma de entrega */
  sinEnvio?: boolean;
}) {
  const tiendas = descuento - cuponGs - puntosGs;
  return (
    <section className="tarjeta space-y-2 p-5 text-sm">
      <div className="flex justify-between">
        <span className="text-carbon-500">{n} {n === 1 ? 'prenda' : 'prendas'}</span>
        <span className="font-semibold">{gs(subtotal)}</span>
      </div>
      {tiendas > 0 && (
        <div className="flex justify-between">
          <span className="text-carbon-500">Descuentos</span>
          <span className="font-semibold text-ok">−{gs(tiendas)}</span>
        </div>
      )}
      {cuponGs > 0 && (
        <div className="flex justify-between">
          <span className="text-carbon-500">Cupón</span>
          <span className="font-semibold text-ok">−{gs(cuponGs)}</span>
        </div>
      )}
      {puntosGs > 0 && (
        <div className="flex justify-between">
          <span className="text-carbon-500">Pagado con puntos</span>
          <span className="font-semibold text-ok">−{gs(puntosGs)}</span>
        </div>
      )}
      <div className="flex justify-between">
        <span className="text-carbon-500">Envío{vendedores > 1 ? ` (${vendedores} tiendas)` : n > 1 ? ' (un solo paquete)' : ''}</span>
        <span className="font-semibold">{sinEnvio ? 'Elegí cómo' : variable ? 'Al motorista' : envio ? gs(envio) : 'Gratis'}</span>
      </div>
      {envioClub > 0 && !variable && (
        <div className="flex justify-between">
          <span className="text-carbon-500">{envioClub >= envio ? 'Envío gratis Club' : 'Envío Club'} (lo paga la tienda)</span>
          <span className="font-semibold text-ok">−{gs(envioClub)}</span>
        </div>
      )}
      <div className="flex justify-between border-t border-carbon/5 pt-3 text-lg font-extrabold text-violeta">
        <span>Total</span>
        <span>{gs(total)}</span>
      </div>
      {ganaPuntos > 0 && (
        <p className="flex items-start gap-2 rounded-2xl bg-lavanda/60 px-3 py-2 text-[12px] text-violeta">
          <Coins className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>Ganás {pts(ganaPuntos)}</b> con esta compra por ser socio del Club. Los podés usar 7 días después de recibirla, en la misma tienda.
          </span>
        </p>
      )}
    </section>
  );
}

function DatoCuenta({ k, v, mostrar, copiable }: { k: string; v: string; mostrar?: string; copiable?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-carbon-500">{k}</dt>
      <dd className="flex items-center gap-2 text-right font-bold">
        {mostrar ?? (v || '—')}
        {copiable && v && (
          <button
            type="button"
            className="grid h-7 w-7 place-items-center rounded-lg text-violeta hover:bg-lavanda"
            onClick={() => {
              navigator.clipboard?.writeText(v);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            }}
            aria-label={`Copiar ${k}`}
          >
            {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
        )}
      </dd>
    </div>
  );
}

/** Resultado de public.cotizar_checkout (0036) */
type Beneficios = {
  bruto: number;
  descuento_tiendas: number;
  aporte: number;
  cupon_gs: number;
  cupon_pasamanos_gs: number;
  puntos_gs: number;
  puntos: number;
  neto: number;
  cupon_msg: string;
  puntos_msg: string;
  saldo_puntos: number;
  /** Puntos Club que gana con esta compra (0046) */
  gana_puntos?: number;
};
