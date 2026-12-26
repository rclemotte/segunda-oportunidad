'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useFormState, useFormStatus } from 'react-dom';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Aviso } from '@/components/ui/Aviso';
import { ErrorCampo } from '@/components/ui/ErrorCampo';
import { Logo } from '@/components/Logo';
import { ingresar, registrarse } from './actions';
import { ReenviarEmail } from './ReenviarEmail';
import { ElegirPerfil, type OpcionesPerfil, type Uso } from './ElegirPerfil';
import { CamposUbicacion, ElegirPreferencias } from '@/components/ElegirPreferencias';
import { limitesFecha } from '@/lib/edad';
import { validarAcceso, type ErroresAcceso } from '@/lib/validarAcceso';
import { GENEROS } from '@/lib/genero';
import { PREFERENCIAS_VACIAS, type Preferencias } from '@/lib/catalogo';

/** `campo`: el dato del paso 1 que hay que corregir. `cuentaExiste`: ofrece ingresar o recuperar la contraseña. `sinConfirmar`: email al que se le puede reenviar el link. */
type Estado = { error?: string; ok?: string; campo?: string; cuentaExiste?: boolean; sinConfirmar?: string } | undefined;

export function FormAcceso({
  modo,
  next,
  linkVencido = false,
  opciones,
}: {
  modo: 'ingresar' | 'registro';
  next: string;
  linkVencido?: boolean;
  /** Registro: planes para el paso 2 (comprador o vendedor con plan) */
  opciones?: OpcionesPerfil;
}) {
  const accion = modo === 'ingresar' ? ingresar : registrarse;
  const [estado, enviar] = useFormState<Estado, FormData>(accion as (s: Estado, fd: FormData) => Promise<Estado>, undefined);
  const form = useRef<HTMLFormElement>(null);
  // Registro en tres pasos: 1) datos de la cuenta y ubicación · 2) ¿comprar o vender? (y con qué plan)
  // · 3) talles e intereses (opcional, se puede saltear)
  const conPasos = modo === 'registro' && !!opciones;
  const [paso, setPaso] = useState<1 | 2 | 3>(1);
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_VACIAS);
  // Uso: solo comprar, solo vender o las dos cosas. Vender (o ambas) pide elegir plan.
  const [uso, setUso] = useState<Uso>('comprar');
  const [plan, setPlan] = useState(opciones?.planes[0]?.codigo ?? 'ninguno');
  const perfil = uso === 'comprar' ? 'comprador' : plan;

  // Los avisos se muestran en la página y no con el globo del navegador: el globo quedaba tapado por el
  // encabezado y puede no verse en el navegador interno de otras apps (Facebook, Instagram).
  const [errores, setErrores] = useState<ErroresAcceso>({});
  const [verClave, setVerClave] = useState(false);

  const campoPendiente = useRef<string | null>(null);

  function irAlCampo(nombre: string) {
    const el = form.current?.elements.namedItem(nombre);
    if (!(el instanceof HTMLElement)) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  }

  function datosCompletos() {
    if (!form.current) return false;
    const e = validarAcceso(new FormData(form.current), modo);
    flushSync(() => setErrores(e));
    const primero = Array.from(form.current.elements).find((x) => 'name' in x && e[(x as HTMLInputElement).name]);
    if (primero) irAlCampo((primero as HTMLInputElement).name);
    return !primero;
  }

  function siguiente() {
    if (paso === 1 && datosCompletos()) setPaso(2);
    else if (paso === 2) setPaso(3);
  }

  // Si la cuenta no se pudo crear por un dato del paso 1, se vuelve a ese paso y se marca el campo
  useEffect(() => {
    if (!estado?.campo || !estado.error) return;
    const { campo, error } = estado;
    campoPendiente.current = campo;
    setPaso(1);
    setErrores({ [campo]: error });
  }, [estado]);

  // Al cambiar de paso la pantalla arranca desde arriba (o en el campo a corregir), no donde quedó el paso anterior
  const pasoVisto = useRef(paso);
  useEffect(() => {
    const cambio = pasoVisto.current !== paso;
    pasoVisto.current = paso;
    if (campoPendiente.current && paso === 1) {
      irAlCampo(campoPendiente.current);
      campoPendiente.current = null;
    } else if (cambio) window.scrollTo(0, 0);
  }, [paso, errores]);

  function saltar() {
    flushSync(() => setPrefs(PREFERENCIAS_VACIAS));
    form.current?.requestSubmit();
  }

  const enPaso2 = conPasos && paso === 2;
  const enPaso3 = conPasos && paso === 3;
  const ancho = enPaso2 ? 'max-w-3xl' : enPaso3 ? 'max-w-xl' : 'max-w-md';

  return (
    <div className={`contenedor flex flex-col items-center pt-8 md:pt-14 ${ancho}`}>
      <Logo />
      <div className="tarjeta mt-6 w-full p-6">
        {enPaso3 ? (
          <>
            <button type="button" onClick={() => setPaso(2)} className="mb-2 inline-flex items-center gap-1 text-[13px] font-bold text-violeta">
              <ArrowLeft className="h-4 w-4" /> Volver
            </button>
            <h1 className="text-2xl font-extrabold text-tinta">Contanos qué te gusta</h1>
            <p className="mb-5 text-sm text-carbon-500">Así te mostramos primero lo que es de tu talle y te interesa. Es opcional y lo podés cambiar en Mi cuenta.</p>
          </>
        ) : enPaso2 ? (
          <>
            <button type="button" onClick={() => setPaso(1)} className="mb-2 inline-flex items-center gap-1 text-[13px] font-bold text-violeta">
              <ArrowLeft className="h-4 w-4" /> Volver a mis datos
            </button>
            <h1 className="text-2xl font-extrabold text-tinta">¿Cómo vas a usar Pasamanos?</h1>
            <p className="mb-5 text-sm text-carbon-500">Con la misma cuenta podés hacer las dos cosas. Si vas a vender, elegí tu plan (lo podés cambiar cuando quieras).</p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-extrabold text-tinta">{modo === 'ingresar' ? 'Ingresá' : 'Creá tu cuenta'}</h1>
            <p className="mb-5 text-sm text-carbon-500">
              {modo === 'ingresar' ? 'Para comprar, vender y seguir tus pedidos.' : 'Con una sola cuenta podés comprar y vender.'}
            </p>
          </>
        )}
        {conPasos && !estado?.ok && (
          <p className="-mt-3 mb-4 text-[12px] font-bold uppercase tracking-wide text-carbon-300">Paso {paso} de 3</p>
        )}
        {estado?.ok ? (
          <div className="space-y-3">
            <Aviso tipo="ok">{estado.ok}</Aviso>
            {estado.sinConfirmar && (
              <>
                <p className="text-[13px] text-carbon-500">¿No te llegó? Fijate en spam o pedí otro.</p>
                <ReenviarEmail email={estado.sinConfirmar} />
              </>
            )}
          </div>
        ) : (
          <form
            ref={form}
            action={enviar}
            noValidate
            className="space-y-3"
            onInput={(e) => {
              const { name } = e.target as HTMLInputElement;
              if (errores[name]) setErrores(({ [name]: _, ...resto }) => resto);
            }}
            onSubmit={(e) => {
              // Enter en los pasos 1 y 2 = Siguiente, no crear la cuenta todavía
              if (conPasos && paso < 3) {
                e.preventDefault();
                siguiente();
              } else if (!conPasos && !datosCompletos()) e.preventDefault();
            }}
          >
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="perfil" value={conPasos ? perfil : 'comprador'} />
            <input type="hidden" name="uso" value={conPasos ? uso : 'comprar'} />
            {/* Paso 1: se oculta (sin desmontar) para que los datos viajen con el formulario */}
            <div className={`space-y-3 ${conPasos && paso !== 1 ? 'hidden' : ''}`}>
            {linkVencido && !estado?.error && (
              <Aviso tipo="alerta">Ese link venció o ya se usó. Ingresá con tu email y contraseña: si falta activar tu cuenta, ahí mismo te mandamos otro.</Aviso>
            )}
            {modo === 'registro' && (
              <label className="block">
                <span className="etiqueta-campo">Nombre y apellido</span>
                <input name="nombre" className="campo" autoComplete="name" required aria-invalid={!!errores.nombre} />
                <ErrorCampo texto={errores.nombre} />
              </label>
            )}
            {modo === 'registro' && (
              <div className="space-y-2">
                <label className="block">
                  <span className="etiqueta-campo">Número de cédula</span>
                  <input name="ci_numero" className="campo" inputMode="numeric" required placeholder="Ej. 4567890" aria-invalid={!!errores.ci_numero} />
                  <ErrorCampo texto={errores.ci_numero} />
                </label>
                <label className="flex items-start gap-2.5 text-[13px]">
                  <input type="checkbox" name="ci_confirmo" required className="mt-0.5 h-4 w-4 shrink-0 accent-violeta" />
                  <span>Confirmo que este es mi número de cédula. Queda guardado en mi cuenta y no lo ve nadie más.</span>
                </label>
                <ErrorCampo texto={errores.ci_confirmo} />
              </div>
            )}
            <label className="block">
              <span className="etiqueta-campo">Email</span>
              <input name="email" type="email" className="campo" autoComplete="email" required aria-invalid={!!errores.email} />
              <ErrorCampo texto={errores.email} />
            </label>
            {estado?.cuentaExiste && errores.email && (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-bold text-violeta">
                <Link href={`/ingresar?next=${encodeURIComponent(next)}`} className="underline">Ingresar con ese email</Link>
                <Link href="/recuperar-contrasena" className="underline">Olvidé mi contraseña</Link>
              </p>
            )}
            {conPasos && <CamposUbicacion errores={errores} />}
            {conPasos && (
              <label className="block">
                <span className="etiqueta-campo">Fecha de nacimiento (opcional)</span>
                <input name="fecha_nacimiento" type="date" className="campo" autoComplete="bday" min={limitesFecha().min} max={limitesFecha().max} aria-invalid={!!errores.fecha_nacimiento} />
                <ErrorCampo texto={errores.fecha_nacimiento} />
                <span className="mt-1 block text-[12px] text-carbon-500">Nos ayuda a mostrarte lo que más te sirve. No la ve nadie más.</span>
              </label>
            )}
            {conPasos && (
              <label className="block">
                <span className="etiqueta-campo">Género (opcional)</span>
                <select name="genero" className="campo" defaultValue="">
                  <option value="">Elegí…</option>
                  {GENEROS.map((g) => (
                    <option key={g.valor} value={g.valor}>{g.nombre}</option>
                  ))}
                </select>
              </label>
            )}
            <div>
              <label htmlFor="clave" className="etiqueta-campo">Contraseña{modo === 'registro' && ' (8 caracteres o más)'}</label>
              <div className="relative">
              <input
                id="clave"
                name="password"
                type={verClave ? 'text' : 'password'}
                className="campo pr-12"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={!!errores.password}
                autoComplete={modo === 'ingresar' ? 'current-password' : 'new-password'}
                required
              />
                <button
                  type="button"
                  onClick={() => setVerClave((v) => !v)}
                  aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center text-carbon-500"
                >
                  {verClave ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              <ErrorCampo texto={errores.password} />
            </div>
            {modo === 'ingresar' && (
              <div className="-mt-1 text-right">
                <Link href="/recuperar-contrasena" className="text-[13px] font-bold text-violeta">
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
            )}
            {modo === 'registro' && (
              <label className="flex items-start gap-2.5 text-[13px]">
                <input type="checkbox" name="acepto" required className="mt-0.5 h-4 w-4 shrink-0 accent-violeta" />
                <span>
                  Leí y acepto el{' '}
                  <Link href="/contrato" target="_blank" className="font-bold text-violeta underline">
                    contrato de adhesión y términos de uso
                  </Link>{' '}
                  de Pasamanos.
                </span>
              </label>
            )}
            <ErrorCampo texto={errores.acepto} />
            </div>
            {enPaso2 && <ElegirPerfil opciones={opciones!} uso={uso} onUso={setUso} plan={plan} onPlan={setPlan} />}
            {enPaso3 && <ElegirPreferencias valor={prefs} onCambio={setPrefs} />}
            {modo !== 'ingresar' && (!conPasos || enPaso3) && (
              <div className="space-y-2 rounded-2xl bg-lavanda/50 p-3 text-[13px]">
                <label className="flex items-start gap-2.5">
                  <input type="checkbox" name="club" className="mt-0.5 h-4 w-4 accent-violeta" />
                  <span>
                    <b className="text-violeta">Unirme gratis a Pasamanos Club:</b> descuentos exclusivos en las Tiendas Club. Acepto las{' '}
                    <a href="/club/condiciones" target="_blank" className="font-bold text-violeta underline">
                      condiciones del Club
                    </a>
                    .
                  </span>
                </label>
                <label className="flex items-start gap-2.5">
                  <input type="checkbox" name="acepta_whatsapp" className="mt-0.5 h-4 w-4 accent-violeta" />
                  <span>Acepto recibir avisos de Pasamanos por WhatsApp (por ejemplo, si dejo prendas en el carrito).</span>
                </label>
              </div>
            )}
            {estado?.error && !estado.campo && <Aviso tipo="error">{estado.error}</Aviso>}
            {estado?.error && estado.sinConfirmar && <ReenviarEmail key={estado.sinConfirmar} email={estado.sinConfirmar} />}
            {conPasos && paso < 3 ? (
              <button type="button" onClick={siguiente} className="btn-primario w-full">
                Siguiente
              </button>
            ) : (
              <>
                <Boton
                  texto={modo === 'ingresar' ? 'Ingresar' : !conPasos || perfil === 'comprador' ? 'Crear cuenta' : `Crear cuenta y seguir con ${opciones!.planes.find((p) => p.codigo === perfil)?.nombre ?? 'el plan'}`}
                />
                {enPaso3 && (
                  <button type="button" onClick={saltar} className="w-full py-1 text-[13px] font-bold text-carbon-500">
                    Saltar este paso
                  </button>
                )}
              </>
            )}
          </form>
        )}
      </div>
      <p className="mt-5 text-sm text-carbon-500">
        {modo === 'ingresar' ? (
          <>
            ¿No tenés cuenta?{' '}
            <Link href={`/registro?next=${encodeURIComponent(next)}`} className="font-bold text-violeta">Registrate</Link>
          </>
        ) : (
          <>
            ¿Ya tenés cuenta?{' '}
            <Link href={`/ingresar?next=${encodeURIComponent(next)}`} className="font-bold text-violeta">Ingresá</Link>
          </>
        )}
      </p>
    </div>
  );
}

function Boton({ texto }: { texto: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn-primario w-full" disabled={pending}>
      {pending && <Loader2 className="h-5 w-5 animate-spin" />}
      {texto}
    </button>
  );
}
