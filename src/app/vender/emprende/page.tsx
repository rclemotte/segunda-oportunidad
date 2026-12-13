import Link from 'next/link';
import { Boxes, ChevronRight, Gavel, Landmark, Package, ReceiptText, Rocket, Users } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { planDelVendedor } from '@/lib/planes';
import { urlFoto } from '@/lib/storage';
import { condicionesCortas, titularBeneficio, type Beneficio, type ProductoFinanciero } from '@/lib/financieras';
import { Aviso } from '@/components/ui/Aviso';
import { Titulo } from '@/components/ui/Titulo';
import { CalculadoraComerciante } from '@/components/emprende/CalculadoraComerciante';
import { ProductosFinancieros } from '@/components/emprende/ProductosFinancieros';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pasamanos Emprende' };

const PARA_COMERCIANTES = (b: Beneficio) =>
  ['comerciantes', 'mayorista'].includes(b.tipo) ||
  ['profesional', 'comerciantes'].includes(b.segmento ?? '') ||
  (b.modalidades ?? []).some((m) => ['mayoristas', 'lotes', 'colectivas'].includes(m));

/** Pasamanos Emprende (spec §12, §14, §15, §43, §46): financiá tu negocio con bancos y cooperativas. Pasamanos no presta. */
export default async function Emprende() {
  const { supabase, user } = await requerirSesion('/vender/emprende');
  const [{ data: vendedor }, { data: beneficios }, { data: productos, error }, { data: aj }] = await Promise.all([
    supabase.from('vendedores').select('perfil_id, plan, plan_vence_en').eq('perfil_id', user.id).maybeSingle(),
    supabase.rpc('beneficios_bancarios'),
    supabase.rpc('productos_financieros_para', { p_publico: 'comerciantes' }),
    supabase.from('ajustes').select('valor').eq('clave', 'fin_cuotas_visibles').maybeSingle(),
  ]);
  const { codigo, planes } = await planDelVendedor(supabase, vendedor);
  const esPro = codigo === 'pro';
  const cuotasVisibles = Number(aj?.valor ?? 0) === 1;
  const promos = ((beneficios ?? []) as Beneficio[]).filter(PARA_COMERCIANTES);
  const lista = (productos ?? []) as ProductoFinanciero[];

  const compras = [
    { href: '/mayoristas', i: Package, t: 'Mayoristas: reventa sin stock', d: 'Vendé productos de Pasamanos; nosotros entregamos y cobramos.' },
    { href: '/mayoristas/lotes', i: Boxes, t: 'Lotes y microlotes', d: 'Mercadería nueva, outlet y de temporada pasada por mayor.' },
    { href: '/mayoristas/lotes', i: Gavel, t: 'Remates y liquidaciones', d: 'Lotes surtidos de distintas marcas, modelos y talles.' },
    { href: '/mayoristas/lotes', i: Users, t: 'Compras colectivas', d: 'Sumate con otros revendedores para llegar al precio por volumen.' },
  ];

  return (
    <div className="contenedor max-w-4xl space-y-6 pt-4 md:pt-8">
      <Titulo titulo="Pasamanos Emprende" subtitulo="Abastecé tu negocio con la financiación de bancos y cooperativas" volver="/vender" />

      <section className="relative overflow-hidden rounded-[28px] bg-degrade-violeta px-6 py-7 text-white md:px-10">
        <div className="relative z-10 max-w-2xl space-y-2">
          <p className="flex items-center gap-2 text-sm font-bold text-lila"><Rocket className="h-4 w-4" /> Financiá tu negocio</p>
          <h2 className="text-2xl font-extrabold leading-tight md:text-3xl">Comprá mercadería, vendela de a poco y pagala en cuotas.</h2>
          <p className="text-sm text-white/75">
            Las cuotas y los créditos los dan las entidades financieras con sus propias condiciones. Pasamanos te muestra las opciones, te ayuda a
            hacer números y se encarga de la compra y el envío. No prestamos dinero ni evaluamos tu crédito.
          </p>
        </div>
        <Landmark className="absolute -right-6 -top-6 h-40 w-40 text-white/5" />
      </section>

      {!esPro && (
        <Aviso tipo="info">
          Las compras por mayor, los lotes y las campañas bancarias para comercios son del plan {planes.pro.nombre}. La calculadora y los productos de
          las entidades los podés usar igual. <Link href="/vender/suscripcion" className="font-bold underline">Ver planes</Link>
        </Aviso>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Compras que podés financiar</h2>
        {!cuotasVisibles && (
          <Aviso tipo="info">
            Por ahora las compras se pagan por transferencia. El pago con tarjeta en cuotas se habilita cuando Pasamanos tenga la pasarela de pago
            conectada; mientras, usá la calculadora para planificar.
          </Aviso>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {compras.map(({ href, i: Icono, t, d }) => (
            <Link key={t} href={href} className="tarjeta flex items-center gap-3 p-4 hover:bg-lavanda/30">
              <Icono className="h-6 w-6 shrink-0 text-violeta" />
              <div className="flex-1 text-sm">
                <p className="font-bold text-violeta">{t}</p>
                <p className="text-carbon-500">{d}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-carbon-300" />
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/mayoristas/pedidos" className="chip gap-1.5"><ReceiptText className="h-4 w-4" /> Mis pedidos mayoristas</Link>
          <Link href="/mayoristas/lotes/pedidos" className="chip gap-1.5"><ReceiptText className="h-4 w-4" /> Mis pedidos de lotes</Link>
          {esPro && <Link href="/vender/campanas-bancarias" className="chip gap-1.5"><Landmark className="h-4 w-4" /> Campañas bancarias para mi tienda</Link>}
        </div>
      </section>

      {promos.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-extrabold text-tinta">Beneficios para comerciantes</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {promos.map((b) => (
              <article key={b.id} className="tarjeta flex gap-3 p-4">
                {b.logo_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urlFoto(b.logo_path)} alt="" className="h-10 w-10 rounded-xl object-contain" />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lavanda text-violeta"><Landmark className="h-5 w-5" /></span>
                )}
                <div className="min-w-0 text-sm">
                  <p className="text-[12px] font-bold text-carbon-500">{b.entidad}</p>
                  <p className="font-extrabold text-violeta">{titularBeneficio(b)}</p>
                  <p>{b.nombre}</p>
                  <p className="text-[12px] text-carbon-500">{condicionesCortas(b).join(' · ')}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <CalculadoraComerciante />

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-tinta">Créditos y productos para tu negocio</h2>
        {error ? (
          <Aviso tipo="alerta">Esta sección todavía no está disponible.</Aviso>
        ) : (
          <ProductosFinancieros
            productos={lista}
            origen="emprende"
            vacio="Pronto vas a ver acá créditos comerciales, capital operativo y cuentas para tu negocio de los bancos y cooperativas que trabajan con Pasamanos."
          />
        )}
      </section>
    </div>
  );
}
