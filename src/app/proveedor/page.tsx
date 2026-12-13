import Link from 'next/link';
import { Boxes, ClipboardCheck, Plus, Truck, Users } from 'lucide-react';
import { fecha, gs } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { ESTADOS_LOTE, type Lote } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Kpi } from '@/components/ui/Kpi';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { FormProveedor } from './FormProveedor';
import { miProveedor } from './datos';

export default async function PanelProveedor() {
  const { supabase, proveedor } = await miProveedor();

  if (!proveedor || proveedor.estado !== 'aprobado') {
    const pasos = [
      { i: Boxes, t: 'Cargá tus lotes', d: 'Mercadería variada: no hace falta que sea todo del mismo modelo, talle o color. Podés subir el inventario desde Excel.' },
      { i: Users, t: 'Lo compran comerciantes', d: 'Tiendas y revendedores de Pasamanos compran el lote completo, paquetes o se juntan en compras colectivas.' },
      { i: Truck, t: 'Preparás y despachamos', d: 'Vos armás los paquetes; la transportadora los retira de tu depósito.' },
      { i: ClipboardCheck, t: 'Cobrás lo que pediste', d: 'Recibís tu precio neto cuando el comprador confirma que recibió.' },
    ];
    return (
      <>
        <Titulo titulo="Vendé tus lotes en Pasamanos" subtitulo="Para importadores, distribuidores, fábricas y tiendas con stock para liquidar" />
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {pasos.map(({ i: Icono, t, d }) => (
            <div key={t} className="tarjeta p-4 text-sm">
              <Icono className="h-6 w-6 text-violeta" />
              <p className="mt-2 font-bold text-violeta">{t}</p>
              <p className="text-carbon-500">{d}</p>
            </div>
          ))}
        </div>
        {proveedor?.estado === 'pendiente' && (
          <div className="mb-4">
            <Aviso tipo="alerta">Recibimos tu solicitud. Te avisamos cuando la aprobemos (normalmente en 1 día hábil). Mientras tanto podés corregir tus datos.</Aviso>
          </div>
        )}
        {proveedor?.estado === 'rechazado' && (
          <div className="mb-4">
            <Aviso tipo="error">Necesitamos que corrijas tu solicitud: {proveedor.motivo}</Aviso>
          </div>
        )}
        {proveedor?.estado === 'suspendido' ? (
          <Aviso tipo="error">Tu cuenta de proveedor está suspendida{proveedor.motivo ? `: ${proveedor.motivo}` : ''}. Escribinos para resolverlo.</Aviso>
        ) : (
          <FormProveedor inicial={proveedor} textoBoton={proveedor ? 'Guardar cambios' : 'Enviar solicitud'} />
        )}
      </>
    );
  }

  const { data } = await supabase.from('lotes').select('*').eq('proveedor_id', proveedor.id).order('creado_en', { ascending: false });
  const lotes = (data ?? []) as Lote[];
  const activos = lotes.filter((l) => l.estado === 'aprobado');
  const { data: env } = await supabase.from('envios_lote').select('id').eq('proveedor_id', proveedor.id).eq('estado', 'preparando');
  const porPreparar = env?.length ?? 0;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Titulo titulo={proveedor.nombre} subtitulo="Panel de proveedor mayorista" />
        <div className="flex flex-wrap gap-2">
          <Link href="/proveedor/pedidos" className="btn-secundario h-11 px-4 text-sm"><Truck className="h-4 w-4" /> Pedidos para preparar</Link>
          <Link href="/proveedor/cobros" className="btn-secundario h-11 px-4 text-sm">Cobros</Link>
          <Link href="/proveedor/datos" className="btn-secundario h-11 px-4 text-sm">Mis datos</Link>
          <Link href="/proveedor/financiacion" className="btn-secundario h-11 px-4 text-sm">Financiación</Link>
          <Link href="/proveedor/lotes/nuevo" className="btn-acento h-11 px-4 text-sm"><Plus className="h-4 w-4" /> Nuevo lote</Link>
        </div>
      </div>

      {porPreparar > 0 && (
        <Link href="/proveedor/pedidos" className="mb-4 block">
          <Aviso tipo="alerta"><b>Tenés {porPreparar} {porPreparar === 1 ? 'pedido' : 'pedidos'} para preparar.</b> Armalos y marcalos como listos para programar el retiro →</Aviso>
        </Link>
      )}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi titulo="Lotes aprobados" valor={String(activos.length)} />
        <Kpi titulo="En revisión" valor={String(lotes.filter((l) => l.estado === 'en_revision').length)} />
        <Kpi titulo="Unidades publicadas" valor={activos.reduce((a, l) => a + l.cantidad_total, 0).toLocaleString('es-PY')} />
        <Kpi titulo="Para corregir" valor={String(lotes.filter((l) => l.estado === 'rechazado').length)} />
      </div>

      {lotes.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {lotes.map((l) => (
            <Link key={l.id} href={`/proveedor/lotes/${l.id}`} className="tarjeta flex gap-3 p-3">
              <img src={urlFoto(l.fotos[0])} alt="" className="h-24 w-20 shrink-0 rounded-xl bg-lavanda object-cover" />
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-violeta">#{l.numero} · {l.nombre}</p>
                  <Etiqueta tono={ESTADOS_LOTE[l.estado].tono}>{ESTADOS_LOTE[l.estado].nombre}</Etiqueta>
                </div>
                <p className="text-carbon-500">{nombreCategoria(l.categoria)} · {l.cantidad_total.toLocaleString('es-PY')} unidades</p>
                <p className="text-carbon-500">
                  {l.neto_completo_gs ? `Lote completo ${gs(l.neto_completo_gs)}` : l.neto_unidad_gs ? `${gs(l.neto_unidad_gs)} por unidad` : 'Sin precio'}
                  {l.fecha_limite ? ` · hasta el ${fecha(l.fecha_limite)}` : ''}
                </p>
                {l.estado === 'rechazado' && l.motivo && <p className="mt-1 text-[12px] font-semibold text-error">Corregir: {l.motivo}</p>}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Vacio icono={Boxes} titulo="Todavía no cargaste lotes" texto="Cargá tu primer lote con fotos, condiciones y el inventario (podés subirlo desde Excel)." accion={{ href: '/proveedor/lotes/nuevo', label: 'Cargar mi primer lote' }} />
      )}
    </>
  );
}
