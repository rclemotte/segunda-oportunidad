import { Inbox, Star } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { linkWhatsapp } from '@/lib/whatsapp';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Vacio } from '@/components/ui/Vacio';
import { BotonAccion } from '../Boton';
import { anularFalta, aprobarVendedor, hacerFundadora, levantarSuspension, rechazarVendedor, registrarFalta, verificarCuenta } from '../actions';
import { estadoSuspension, NOMBRE_SANCION, type Falta } from '@/lib/faltas';

type V = {
  perfil_id: string;
  alias: string;
  ciudad: string;
  estado_kyc: string;
  motivo_rechazo: string | null;
  creado_en: string;
  suspendido_hasta?: string | null;
  suspension_definitiva?: boolean | null;
  fundadora_desde?: string | null;
  fundadora_hasta?: string | null;
  vendedores_privado: { nombre_completo: string; ci_numero: string; whatsapp: string; ci_frente_path: string | null; ci_dorso_path: string | null } | null;
  cuentas_cobro: { banco: string; tipo_cuenta: string; numero_cuenta: string; titular: string; ci_titular: string; verificada: boolean } | null;
};

const TONO = { pendiente: 'alerta', aprobado: 'ok', rechazado: 'error' } as const;

export default async function VendedoresAdmin({ searchParams }: { searchParams: { ver?: string; q?: string } }) {
  const { supabase } = await requerirAdmin();
  let q = supabase
    .from('vendedores')
    .select('*, vendedores_privado(nombre_completo, ci_numero, whatsapp, ci_frente_path, ci_dorso_path), cuentas_cobro(banco, tipo_cuenta, numero_cuenta, titular, ci_titular, verificada)')
    .order('creado_en', { ascending: false });
  if (searchParams.ver === 'suspendidos') q = q.or(`suspension_definitiva.eq.true,suspendido_hasta.gt.${new Date().toISOString()}`);
  else if (searchParams.ver === 'fundadoras') q = q.not('fundadora_desde', 'is', null);
  else if (searchParams.ver !== 'todos') q = q.eq('estado_kyc', 'pendiente');
  const { data } = await q;
  const vendedores = (data ?? []) as unknown as V[];

  // Faltas (0030): si la migración no corrió, la consulta falla y no se muestran
  const { data: faltasData } = vendedores.length
    ? await supabase.from('faltas').select('*').in('vendedor_id', vendedores.map((v) => v.perfil_id)).order('creado_en', { ascending: false })
    : { data: [] };
  const faltasDe = (id: string) => ((faltasData ?? []) as Falta[]).filter((f) => f.vendedor_id === id);

  // Fotos de cédula: URLs firmadas de 10 minutos; cada apertura queda en auditoría
  const urls = await Promise.all(
    vendedores.map(async (v) => {
      const paths = [v.vendedores_privado?.ci_frente_path, v.vendedores_privado?.ci_dorso_path].filter(Boolean) as string[];
      if (!paths.length) return [];
      const { data } = await supabase.storage.from('documentos').createSignedUrls(paths, 600);
      await supabase.rpc('registrar_auditoria', { p_accion: 'ver_kyc', p_entidad: 'vendedores', p_entidad_id: v.perfil_id });
      return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
    }),
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-sm">
        <a href="/admin/vendedores" className={`chip ${searchParams.ver !== 'todos' ? 'chip-activo' : ''}`}>Por aprobar</a>
        <a href="/admin/vendedores?ver=todos" className={`chip ${searchParams.ver === 'todos' ? 'chip-activo' : ''}`}>Todos</a>
        <a href="/admin/vendedores?ver=suspendidos" className={`chip ${searchParams.ver === 'suspendidos' ? 'chip-activo' : ''}`}>Suspendidos</a>
        <a href="/admin/vendedores?ver=fundadoras" className={`chip ${searchParams.ver === 'fundadoras' ? 'chip-activo' : ''}`}>Tiendas Fundadoras</a>
      </div>
      {!vendedores.length && <Vacio icono={Inbox} titulo={searchParams.ver === 'suspendidos' ? 'No hay vendedores suspendidos' : searchParams.ver === 'fundadoras' ? 'Todavía no hay Tiendas Fundadoras' : 'No hay vendedores por aprobar'} />}
      {vendedores.map((v, i) => {
        const p = v.vendedores_privado;
        const c = v.cuentas_cobro;
        const w = linkWhatsapp(p?.whatsapp);
        const nombreCoincide = p && c && p.nombre_completo.trim().toLowerCase() === c.titular.trim().toLowerCase();
        const faltas = faltasDe(v.perfil_id);
        const vigentes = faltas.filter((f) => !f.anulada_en);
        const susp = estadoSuspension(v);
        return (
          <article key={v.perfil_id} className="tarjeta grid gap-4 p-5 md:grid-cols-[1fr_320px]">
            <div className="text-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-violeta">{v.alias}</h2>
                <Etiqueta tono={TONO[v.estado_kyc as keyof typeof TONO]}>{v.estado_kyc}</Etiqueta>
              </div>
              <p className="text-carbon-500">{v.ciudad} · desde {fecha(v.creado_en)}</p>
              {v.fundadora_desde && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-lima px-3 py-1 text-[12px] font-extrabold text-violeta">
                  <Star className="h-3.5 w-3.5" /> Tienda Fundadora · Profesional gratis hasta el {fecha(v.fundadora_hasta!)}
                </p>
              )}
              <dl className="mt-3 grid grid-cols-[130px_1fr] gap-y-1">
                <dt className="text-carbon-500">Nombre</dt><dd className="font-semibold">{p?.nombre_completo}</dd>
                <dt className="text-carbon-500">Cédula</dt><dd className="font-semibold">{p?.ci_numero}</dd>
                <dt className="text-carbon-500">WhatsApp</dt><dd>{w ? <a href={w} target="_blank" rel="noreferrer" className="font-semibold text-violeta underline">{p?.whatsapp}</a> : '—'}</dd>
                <dt className="text-carbon-500">Cuenta</dt>
                <dd className="font-semibold">
                  {c ? `${c.banco} · ${c.tipo_cuenta.replace('_', ' ')} · ${c.numero_cuenta}` : '—'}
                  {c && (c.verificada ? <span className="ml-2 text-ok">verificada</span> : <span className="ml-2 text-alerta">sin verificar</span>)}
                </dd>
                <dt className="text-carbon-500">Titular</dt><dd className="font-semibold">{c?.titular} · {c?.ci_titular}</dd>
              </dl>
              {c && !nombreCoincide && <p className="mt-2 text-[12px] font-bold text-alerta">Ojo: el titular de la cuenta no coincide con el nombre de la cédula.</p>}
              {v.motivo_rechazo && <p className="mt-2 text-error">Motivo del rechazo: {v.motivo_rechazo}</p>}
              {(faltas.length > 0 || susp.suspendido) && (
                <div className={`mt-3 rounded-2xl p-3 ${susp.suspendido ? 'bg-error-bg' : 'bg-alerta-bg'}`}>
                  <p className={`font-bold ${susp.suspendido ? 'text-error' : 'text-alerta'}`}>
                    {vigentes.length} {vigentes.length === 1 ? 'falta' : 'faltas'}
                    {susp.definitiva ? ' · suspensión definitiva' : susp.hasta ? ` · suspendido hasta el ${fecha(susp.hasta)}` : ''}
                  </p>
                  <ul className="mt-1 space-y-1 text-[12px]">
                    {faltas.map((f) => (
                      <li key={f.id} className={`flex flex-wrap items-center gap-2 ${f.anulada_en ? 'text-carbon-500 line-through' : ''}`}>
                        <span>{fecha(f.creado_en)} · {NOMBRE_SANCION[f.sancion]}{f.nota ? ` · ${f.nota}` : ''}</span>
                        {f.anulada_en ? (
                          <span className="no-underline">(anulada{f.anulada_motivo ? `: ${f.anulada_motivo}` : ''})</span>
                        ) : (
                          <BotonAccion accion={anularFalta} args={[f.id]} texto="Anular" clase="text-[12px] font-bold text-violeta underline" pedirTexto="¿Por qué se anula esta falta?" />
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {v.estado_kyc !== 'aprobado' && <BotonAccion accion={aprobarVendedor} args={[v.perfil_id]} texto="Aprobar vendedor" confirmar="¿Cédula legible y titular coincide?" />}
                {v.estado_kyc !== 'rechazado' && <BotonAccion accion={rechazarVendedor} args={[v.perfil_id]} texto="Rechazar" clase="btn-peligro h-10 px-4 text-sm" pedirTexto="Motivo (lo ve el vendedor):" />}
                {v.estado_kyc === 'aprobado' && c && !c.verificada && <BotonAccion accion={verificarCuenta} args={[v.perfil_id]} texto="Verificar nueva cuenta" />}
                {v.estado_kyc === 'aprobado' && <a href={`/admin/ventas/${v.perfil_id}`} className="btn-secundario h-10 px-4 text-sm">Ver ventas</a>}
                <BotonAccion
                  accion={registrarFalta}
                  args={[v.perfil_id]}
                  texto="Registrar falta"
                  clase="btn-secundario h-10 px-4 text-sm"
                  pedirTexto={`Falta ${vigentes.length + 1} de ${v.alias}: ${vigentes.length + 1 >= 3 ? 'suspensión definitiva' : vigentes.length + 1 === 2 ? 'suspensión de 7 días' : 'amonestación'}. ¿Qué pasó? (lo ve el vendedor)`}
                />
                {v.estado_kyc === 'aprobado' && !v.fundadora_desde && !susp.suspendido && (
                  <BotonAccion
                    accion={hacerFundadora}
                    args={[v.perfil_id]}
                    texto="Hacer Tienda Fundadora (60 días gratis)"
                    clase="btn-secundario h-10 px-4 text-sm"
                    confirmar={`¿Regalarle a ${v.alias} 60 días del plan Profesional? Se puede una sola vez por tienda y cuenta como su prueba gratis.`}
                  />
                )}
                {susp.suspendido && <BotonAccion accion={levantarSuspension} args={[v.perfil_id]} texto="Levantar suspensión" clase="btn-secundario h-10 px-4 text-sm" confirmar="¿Levantar la suspensión? Las faltas quedan como antecedente." />}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {urls[i].length ? urls[i].map((u, k) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-carbon/10">
                  <img src={u} alt={k === 0 ? 'Cédula frente' : 'Cédula dorso'} className="aspect-[3/2] w-full object-cover" />
                </a>
              )) : <p className="col-span-2 text-sm text-error">Sin fotos de cédula</p>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
