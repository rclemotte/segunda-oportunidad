import { requerirSesion } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { nombreCategoria } from '@/lib/catalogo';
import { urlFoto } from '@/lib/storage';
import { nombreMercaderia, type LotePublico } from '@/lib/lotes';
import { Aviso } from '@/components/ui/Aviso';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Comprar } from './Comprar';

export const dynamic = 'force-dynamic';

export default async function LoteComprador({ params }: { params: { id: string } }) {
  const { supabase, perfil } = await requerirSesion(`/mayoristas/lotes/${params.id}`);
  const { data, error } = await supabase.rpc('lote_publico', { p_lote: params.id });
  if (error || !data) {
    return (
      <div className="contenedor max-w-3xl pt-4 md:pt-8">
        <Titulo titulo="Lote no disponible" volver="/mayoristas/lotes" />
        <Aviso tipo="alerta">{error?.message ?? 'Este lote ya no está disponible.'}</Aviso>
      </div>
    );
  }
  const l = data as LotePublico;
  // Retiro en sucursal: solo si está prendido en Admin → Envíos (salvo que sea la única forma del lote)
  const { data: conSucursal, error: errorTarifa } = await supabase.from('tarifas_envio').select('codigo').eq('codigo', 'multienvios_sucursal').eq('activo', true).maybeSingle();
  const sinSucursal = l.logistica.filter((x) => x !== 'multienvios_sucursal');
  if (!conSucursal && !errorTarifa && sinSucursal.length) l.logistica = sinSucursal;
  const vendido = Math.round(((l.cantidad_total - l.disponibles) * 100) / Math.max(l.cantidad_total, 1));

  return (
    <div className="contenedor max-w-6xl pt-4 md:pt-8">
      <Titulo titulo={l.nombre} subtitulo={`Lote #${l.numero} · ${nombreCategoria(l.categoria)}`} volver="/mayoristas/lotes" />
      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <div className="space-y-4">
          <div className="sin-scroll flex snap-x gap-2 overflow-x-auto">
            {l.fotos.map((f) => <img key={f} src={urlFoto(f)} alt="" className="aspect-[4/5] w-4/5 shrink-0 snap-start rounded-2xl bg-lavanda object-cover" />)}
          </div>
          <section className="tarjeta space-y-2 p-5 text-sm">
            <div className="flex flex-wrap gap-1">
              <Etiqueta tono="lima">{nombreMercaderia(l.estado_mercaderia)}</Etiqueta>
              {l.fecha_limite && <Etiqueta tono="alerta">Hasta el {fecha(l.fecha_limite)}</Etiqueta>}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-carbon/10"><div className="h-full bg-violeta" style={{ width: `${vendido}%` }} /></div>
            <p className="text-carbon-500">{l.disponibles.toLocaleString('es-PY')} de {l.cantidad_total.toLocaleString('es-PY')} unidades disponibles · {vendido}% vendido</p>
            {l.descripcion && <p className="whitespace-pre-line">{l.descripcion}</p>}
            {l.marcas.length > 0 && <p><b>Marcas:</b> {l.marcas.join(', ')}</p>}
            {l.talles.length > 0 && <p><b>Talles:</b> {l.talles.join(', ')}</p>}
            {l.colores.length > 0 && <p><b>Colores:</b> {l.colores.join(', ')}</p>}
            {l.garantia && <p><b>Garantía:</b> {l.garantia}</p>}
            <p className="text-[12px] text-carbon-500">Pasamanos intermedia la compra: no hay contacto directo con el proveedor ni retiro en su depósito.</p>
          </section>
        </div>
        <Comprar lote={l} inicial={{ nombre: perfil?.nombre ?? '', telefono: perfil?.telefono ?? '', ciudad: perfil?.ciudad ?? '', departamento: perfil?.departamento ?? '' }} />
      </div>
    </div>
  );
}
