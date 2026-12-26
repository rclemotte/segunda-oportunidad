'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Camera, CheckCircle2, Landmark, Loader2, LocateFixed, Lock, User } from 'lucide-react';
import { crearClienteNavegador } from '@/lib/supabase/client';
import { comprimirImagen, idAleatorio } from '@/lib/imagen';
import { Aviso } from '@/components/ui/Aviso';
import { DEPARTAMENTOS } from '@/lib/catalogo';
import { guardarVendedor, type DatosVendedor } from './actions';
import { MapaPin } from '@/components/envios/Mapa';
import { coordsDeLink, linkMapa } from '@/lib/envios';
import { limitesFecha, limpiarFechaNacimiento } from '@/lib/edad';
import { formatearCedula, limpiarCedula } from '@/lib/cedula';
import { borrarBorrador, guardarBorrador, leerBorrador } from '@/lib/borradorVendedor';

type Inicial = Partial<Omit<DatosVendedor, 'ciFrentePath' | 'ciDorsoPath'>> & { tieneCi?: boolean };

const BANCOS = ['Banco Itaú', 'Banco Continental', 'Banco Basa', 'Ueno', 'Banco GNB', 'Banco Familiar', 'Banco Atlas', 'Sudameris', 'Visión Banco', 'Banco Río', 'Interfisa', 'Tigo Money', 'Billetera Personal', 'Otro'];

export function FormVendedor({
  usuarioId,
  inicial,
  edicion,
  planElegido,
}: {
  usuarioId: string;
  inicial: Inicial;
  edicion?: boolean;
  /** Plan pago que eligió al registrarse: al terminar va a activarlo (transferencia o prueba gratis) */
  planElegido?: string | null;
}) {
  const router = useRouter();
  const [paso, setPaso] = useState(1);
  const [d, setD] = useState({
    alias: inicial.alias ?? '',
    ciudad: inicial.ciudad ?? '',
    departamento: inicial.departamento ?? '',
    nombreCompleto: inicial.nombreCompleto ?? '',
    ciNumero: inicial.ciNumero ?? '',
    whatsapp: inicial.whatsapp ?? '',
    fechaNacimiento: inicial.fechaNacimiento ?? '',
    direccionRetiro: inicial.direccionRetiro ?? '',
    referenciaRetiro: inicial.referenciaRetiro ?? '',
    ubicacionRetiro: inicial.ubicacionRetiro ?? '',
    barrioRetiro: inicial.barrioRetiro ?? '',
    numeroRetiro: inicial.numeroRetiro ?? '',
    horariosRetiro: inicial.horariosRetiro ?? '',
    instruccionesRetiro: inicial.instruccionesRetiro ?? '',
    latRetiro: inicial.latRetiro ?? coordsDeLink(inicial.ubicacionRetiro)?.lat ?? null,
    lngRetiro: inicial.lngRetiro ?? coordsDeLink(inicial.ubicacionRetiro)?.lng ?? null,
    banco: inicial.banco ?? '',
    tipoCuenta: inicial.tipoCuenta ?? ('caja_ahorro' as DatosVendedor['tipoCuenta']),
    numeroCuenta: inicial.numeroCuenta ?? '',
    titular: inicial.titular ?? '',
    ciTitular: inicial.ciTitular ?? '',
  });
  // Lo que ya dio al registrarse se muestra resumido, no como campos para completar otra vez.
  // Con una sola palabra en el nombre falta el apellido: ahí sí se muestra el campo.
  const [resumir, setResumir] = useState(!edicion && !!limpiarCedula(inicial.ciNumero) && /\S\s+\S/.test((inicial.nombreCompleto ?? '').trim()));
  const ubicacionLista = !!inicial.ciudad?.trim() && !!inicial.departamento;
  const [frente, setFrente] = useState<File | null>(null);
  const [dorso, setDorso] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [ubicando, setUbicando] = useState(false);

  // Alta: lo que ya escribió queda en su celular por si cierra la página y vuelve (sin cédula ni cuenta de cobro)
  const recuperado = useRef(false);
  useEffect(() => {
    if (edicion) return;
    const b = leerBorrador(usuarioId);
    if (b) setD((x) => ({ ...x, ...b }));
    recuperado.current = true;
  }, [edicion, usuarioId]);
  useEffect(() => {
    if (!edicion && recuperado.current) guardarBorrador(usuarioId, d);
  }, [d, edicion, usuarioId]);

  // Cada paso arranca desde arriba, no donde quedó el botón del anterior
  const pasoVisto = useRef(paso);
  useEffect(() => {
    if (pasoVisto.current !== paso) window.scrollTo(0, 0);
    pasoVisto.current = paso;
  }, [paso]);

  function irA(p: number) {
    setError('');
    // La cuenta suele ser de la misma persona: se propone y se puede cambiar
    if (p === 3) setD((x) => ({ ...x, titular: x.titular || x.nombreCompleto, ciTitular: x.ciTitular || x.ciNumero }));
    setPaso(p);
  }

  function usarMiUbicacion() {
    if (!navigator.geolocation) return setError('Tu navegador no comparte la ubicación: pegá un link de Google Maps.');
    setUbicando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setD((x) => ({ ...x, ubicacionRetiro: linkMapa(pos.coords.latitude, pos.coords.longitude), latRetiro: pos.coords.latitude, lngRetiro: pos.coords.longitude }));
        setUbicando(false);
      },
      () => {
        setError('No pudimos tomar tu ubicación. Activá el permiso o pegá un link de Google Maps.');
        setUbicando(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });

  function validar(p: number) {
    if (p === 1) {
      if (!d.nombreCompleto.trim() || !d.ciNumero.trim() || !d.whatsapp.trim()) return 'Completá nombre, cédula y WhatsApp.';
      if (!edicion && !limpiarCedula(d.ciNumero)) return 'Escribí tu número de cédula solo con números, por ejemplo 4567890.';
      if (!edicion && d.whatsapp.replace(/\D/g, '').length < 9) return 'Escribí un celular válido, por ejemplo 0981 123 456.';
      if (!d.fechaNacimiento) return 'Completá tu fecha de nacimiento (como figura en la cédula).';
      if (limpiarFechaNacimiento(d.fechaNacimiento) === 'invalida') return 'Revisá tu fecha de nacimiento: tiene que ser como figura en la cédula.';
      if (!d.alias.trim() || !d.ciudad.trim() || !d.departamento) return 'Elegí un nombre de tienda, tu departamento y tu ciudad.';
      if (!d.direccionRetiro.trim()) return 'Escribí la dirección donde retiramos tus ventas.';
      if (!d.horariosRetiro.trim()) return 'Contanos qué días y en qué horario pueden pasar a retirar.';
      if (d.ubicacionRetiro.trim() && !/^https?:\/\//i.test(d.ubicacionRetiro.trim())) return 'La ubicación tiene que ser un link de Google Maps.';
      // La transportadora pide la ubicación del domicilio en el mapa para pasar a retirar
      if (d.latRetiro == null && !d.ubicacionRetiro.trim()) return 'Marcá en el mapa la puerta de tu casa (o tocá "Usar mi ubicación"): la transportadora la necesita para pasar a retirar.';
    }
    if (p === 2 && !inicial.tieneCi && (!frente || !dorso)) return 'Subí la foto de la cédula de frente y de dorso.';
    if (p === 3 && (!d.banco || !d.numeroCuenta.trim() || !d.titular.trim() || !d.ciTitular.trim())) return 'Completá los datos de la cuenta.';
    return '';
  }

  async function subir(archivo: File | null, lado: string) {
    if (!archivo) return null;
    const supabase = crearClienteNavegador();
    // Cédula: 1400 px y calidad 0,7 alcanza para leer números y la zona MRZ (~150-250 KB por foto)
    const blob = await comprimirImagen(archivo, 1400, 0.7);
    const path = `${usuarioId}/ci-${lado}-${idAleatorio()}.jpg`;
    const { error } = await supabase.storage.from('documentos').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) throw new Error('No pudimos subir la foto de la cédula: ' + error.message);
    return path;
  }

  async function finalizar() {
    const e = validar(3);
    if (e) return setError(e);
    setError('');
    setGuardando(true);
    try {
      const [ciFrentePath, ciDorsoPath] = await Promise.all([subir(frente, 'frente'), subir(dorso, 'dorso')]);
      const r = await guardarVendedor({ ...d, ciFrentePath, ciDorsoPath });
      if (r.error) throw new Error(r.error);
      borrarBorrador(usuarioId);
      router.push(
        edicion ? '/vender?guardado=1' : planElegido ? `/vender/suscripcion?plan=${planElegido}&nuevo=1` : '/vender/publicar?bienvenida=1',
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo salió mal');
      setGuardando(false);
    }
  }

  return (
    <div>
      <div className="mb-5 flex gap-2">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= paso ? 'bg-violeta' : 'bg-violeta/15'}`} />
        ))}
      </div>

      {paso === 1 && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-extrabold text-tinta"><User className="h-5 w-5" /> Tus datos</h2>
          {resumir && (
            <div className="rounded-2xl bg-lavanda/50 p-4 text-sm">
              <div className="mb-1 flex items-center justify-between gap-3">
                <p className="font-bold text-violeta">Ya tenemos de tu registro</p>
                <button type="button" className="text-[13px] font-bold text-violeta underline" onClick={() => setResumir(false)}>Cambiar</button>
              </div>
              <p>{d.nombreCompleto}</p>
              <p>Cédula {formatearCedula(limpiarCedula(d.ciNumero))}</p>
              {inicial.fechaNacimiento && <p>Nacimiento {inicial.fechaNacimiento.split('-').reverse().join('/')}</p>}
              {ubicacionLista && <p>Despachás desde {d.ciudad}, {d.departamento}</p>}
            </div>
          )}
          {!resumir && <Campo label="Nombre y apellido (como en la cédula)"><input className="campo" value={d.nombreCompleto} onChange={set('nombreCompleto')} /></Campo>}
          <div className="grid gap-3 sm:grid-cols-2">
            {!resumir && <Campo label="Número de cédula"><input className="campo" value={d.ciNumero} onChange={set('ciNumero')} inputMode="numeric" /></Campo>}
            <Campo label="Celular (WhatsApp)"><input className="campo" value={d.whatsapp} onChange={set('whatsapp')} inputMode="tel" placeholder="0981 123 456" /></Campo>
            {!(resumir && inicial.fechaNacimiento) && (
              <Campo label="Fecha de nacimiento (como en la cédula)">
                <input className="campo" type="date" value={d.fechaNacimiento} onChange={set('fechaNacimiento')} autoComplete="bday" min={limitesFecha().min} max={limitesFecha().max} />
              </Campo>
            )}
            <Campo label="Nombre de tu tienda (lo ven los compradores)"><input className="campo" value={d.alias} onChange={set('alias')} placeholder="Ej. El ropero de Mari" maxLength={30} /></Campo>
            {!(resumir && ubicacionLista) && (
              <>
                <Campo label="Ciudad desde donde despachás"><input className="campo" value={d.ciudad} onChange={set('ciudad')} placeholder="Ej. Lambaré" /></Campo>
                <Campo label="Departamento">
                  <select className="campo" value={d.departamento} onChange={set('departamento')}>
                    <option value="">Elegí…</option>
                    {DEPARTAMENTOS.map((x) => <option key={x}>{x}</option>)}
                  </select>
                </Campo>
              </>
            )}
          </div>
          <Campo label="Dirección donde retiramos tus ventas">
            <input className="campo" value={d.direccionRetiro} onChange={set('direccionRetiro')} placeholder="Calle, número y barrio" maxLength={200} />
          </Campo>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Número de casa (opcional)"><input className="campo" value={d.numeroRetiro} onChange={set('numeroRetiro')} placeholder="Ej. 1234 o s/n" maxLength={20} /></Campo>
            <Campo label="Barrio (opcional)"><input className="campo" value={d.barrioRetiro} onChange={set('barrioRetiro')} placeholder="Ej. San Vicente" maxLength={60} /></Campo>
          </div>
          <Campo label="Referencia (opcional)">
            <input className="campo" value={d.referenciaRetiro} onChange={set('referenciaRetiro')} placeholder="Casa de rejas verdes, frente a la plaza…" maxLength={200} />
          </Campo>
          <Campo label="Días y horarios en que pueden retirar">
            <input className="campo" value={d.horariosRetiro} onChange={set('horariosRetiro')} placeholder="Ej. Lunes a viernes de 8 a 17, sábados de 8 a 12" maxLength={120} />
          </Campo>
          <Campo label="Instrucciones para quien retira (opcional)">
            <input className="campo" value={d.instruccionesRetiro} onChange={set('instruccionesRetiro')} placeholder="Tocar timbre 2, preguntar por Ana…" maxLength={200} />
          </Campo>
          <div>
            <span className="etiqueta-campo">Ubicación en el mapa: mové el pin hasta tu puerta</span>
            <p className="text-[12px] text-carbon-500">La transportadora usa estos datos (nombre, WhatsApp, dirección, referencia y el punto en el mapa) para pasar a buscar tus ventas. Si estás en tu casa, tocá &quot;Usar mi ubicación&quot;.</p>
            <MapaPin
              lat={d.latRetiro}
              lng={d.lngRetiro}
              alto={240}
              onChange={(lat, lng) => setD((x) => ({ ...x, latRetiro: lat, lngRetiro: lng, ubicacionRetiro: linkMapa(lat, lng) }))}
            />
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn-secundario h-11 px-3 text-sm" onClick={usarMiUbicacion} disabled={ubicando}>
                {ubicando ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />} Usar mi ubicación
              </button>
              <input
                className="campo h-11 sm:flex-1"
                value={d.ubicacionRetiro}
                onChange={(e) => {
                  const c = coordsDeLink(e.target.value);
                  setD({ ...d, ubicacionRetiro: e.target.value, ...(c ? { latRetiro: c.lat, lngRetiro: c.lng } : {}) });
                }}
                placeholder="o pegá un link de Google Maps"
              />
            </div>
          </div>
          <Aviso tipo="protegido">Tu nombre, cédula, teléfono y dirección quedan con nosotros. El comprador solo ve tu ciudad, y el nombre de tu tienda si tenés suscripción.</Aviso>
        </section>
      )}

      {paso === 2 && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-extrabold text-tinta"><Camera className="h-5 w-5" /> Foto de la cédula</h2>
          <p className="text-sm text-carbon-500">La revisamos antes de liberar tu primer cobro. {inicial.tieneCi && 'Ya tenemos tu cédula: subí fotos nuevas solo si querés reemplazarlas.'}</p>
          <div className="grid grid-cols-2 gap-3">
            <FotoCi titulo="Frente" archivo={frente} onChange={setFrente} />
            <FotoCi titulo="Dorso" archivo={dorso} onChange={setDorso} />
          </div>
          <Aviso tipo="protegido">Se guardan en un archivo privado. Solo el equipo de Pasamanos puede verlas.</Aviso>
        </section>
      )}

      {paso === 3 && (
        <section className="tarjeta space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-extrabold text-tinta"><Landmark className="h-5 w-5" /> ¿Dónde te pagamos?</h2>
          <Campo label="Banco o billetera">
            <select className="campo" value={d.banco} onChange={set('banco')}>
              <option value="">Elegí…</option>
              {BANCOS.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Campo>
          <div className="flex gap-2">
            {[
              ['caja_ahorro', 'Caja de ahorro'],
              ['cuenta_corriente', 'Cuenta corriente'],
              ['billetera', 'Billetera'],
            ].map(([v, n]) => (
              <button key={v} type="button" onClick={() => setD({ ...d, tipoCuenta: v as DatosVendedor['tipoCuenta'] })} className={`chip ${d.tipoCuenta === v ? 'chip-activo' : ''}`}>
                {n}
              </button>
            ))}
          </div>
          <Campo label={d.tipoCuenta === 'billetera' ? 'Número de la billetera' : 'Número de cuenta'}><input className="campo" value={d.numeroCuenta} onChange={set('numeroCuenta')} inputMode="numeric" /></Campo>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Titular de la cuenta"><input className="campo" value={d.titular} onChange={set('titular')} /></Campo>
            <Campo label="Cédula o RUC del titular"><input className="campo" value={d.ciTitular} onChange={set('ciTitular')} /></Campo>
          </div>
          <div className="rounded-2xl bg-fondo p-4 text-[13px] text-carbon">
            <p className="mb-1 font-bold text-violeta">¿Cuándo cobro?</p>
            <ol className="list-decimal space-y-0.5 pl-4">
              <li>El comprador paga a Pasamanos.</li>
              <li>Te avisamos y despachás la prenda.</li>
              <li>Cuando el comprador la recibe, te transferimos lo vendido menos la comisión.</li>
            </ol>
          </div>
          {edicion && <Aviso tipo="alerta">Si cambiás la cuenta, la volvemos a verificar antes del próximo pago.</Aviso>}
        </section>
      )}

      {error && <div className="mt-4"><Aviso tipo="error">{error}</Aviso></div>}

      <div className="mt-5 flex gap-3">
        {paso > 1 && (
          <button className="btn-secundario" onClick={() => irA(paso - 1)} disabled={guardando}>Atrás</button>
        )}
        {paso < 3 ? (
          <button
            className="btn-primario flex-1"
            onClick={() => {
              const e = validar(paso);
              if (e) setError(e);
              else irA(paso + 1);
            }}
          >
            Siguiente
          </button>
        ) : (
          <button className="btn-primario flex-1" onClick={finalizar} disabled={guardando}>
            {guardando ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-4 w-4" />}
            {edicion ? 'Guardar cambios' : 'Crear mi cuenta de vendedor'}
          </button>
        )}
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="etiqueta-campo">{label}</span>
      {children}
    </label>
  );
}

function FotoCi({ titulo, archivo, onChange }: { titulo: string; archivo: File | null; onChange: (f: File | null) => void }) {
  const url = archivo ? URL.createObjectURL(archivo) : null;
  return (
    <label className={`relative flex aspect-[3/2] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl border-2 border-dashed ${archivo ? 'border-ok' : 'border-violeta/30 bg-lavanda/40'}`}>
      {url ? (
        <>
          <img src={url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
          <span className="relative flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[12px] font-bold text-ok"><CheckCircle2 className="h-4 w-4" /> {titulo} cargado</span>
        </>
      ) : (
        <>
          <Camera className="h-6 w-6 text-violeta" />
          <span className="text-sm font-bold text-violeta">{titulo}</span>
        </>
      )}
      <input type="file" accept="image/*" className="hidden" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
    </label>
  );
}
