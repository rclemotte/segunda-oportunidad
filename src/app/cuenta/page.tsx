import Link from 'next/link';
import { BadgePercent, MessageCircle, Boxes, ChevronRight, FileText, LogOut, MapPin, Package, Ruler, ShieldCheck, Store, Truck, Sparkles, Landmark } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fecha, gs } from '@/lib/format';
import { ESTADOS_PAGO, nombrePlan } from '@/lib/catalogo';
import { Etiqueta } from '@/components/ui/Etiqueta';
import { Titulo } from '@/components/ui/Titulo';
import { Aviso } from '@/components/ui/Aviso';
import { salir } from '../ingresar/actions';
import { TuAhorro, type Ahorro } from '@/components/club/TuAhorro';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mi cuenta' };

export default async function Cuenta({ searchParams }: { searchParams: { contrasena?: string } }) {
  const { supabase, user, perfil } = await requerirSesion('/cuenta');
  const { data: trUsuario } = await supabase.from('transportadora_usuarios').select('perfil_id').eq('perfil_id', user.id).eq('activo', true).maybeSingle();
  const esTransportadora = !!trUsuario;
  const [{ data: compras }, { data: vendedor }, { data: ahorro }, { data: proveedor }] = await Promise.all([
    supabase
      .from('compras')
      .select('id, numero, total_gs, estado_pago, creado_en, pedidos(estado, pedido_items(foto))')
      .eq('comprador_id', user.id)
      .order('creado_en', { ascending: false })
      .limit(30),
    supabase.from('vendedores').select('alias').eq('perfil_id', user.id).maybeSingle(),
    supabase.rpc('mi_ahorro'),
    supabase.from('proveedores').select('id').eq('perfil_id', user.id).maybeSingle(),
  ]);

  return (
    <div className="contenedor max-w-3xl pt-4 md:pt-8">
      <Titulo titulo={`Hola, ${perfil?.nombre?.split(' ')[0] || 'bienvenido'}`} subtitulo={user.email ?? ''} />
      {searchParams.contrasena === 'ok' && (
        <div className="mb-4">
          <Aviso tipo="ok">Listo, tu contraseña nueva quedó guardada.</Aviso>
        </div>
      )}

      <TuAhorro ahorro={ahorro as Ahorro | null} compacto />

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/vender" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lila text-violeta">
            <Store className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">{vendedor ? `Mi tienda · ${vendedor.alias}` : 'Quiero vender'}</span>
            <span className="block text-[12px] text-carbon-500">
              {vendedor
                ? 'Ventas, saldo y prendas'
                : user.user_metadata?.plan_elegido
                  ? `Terminá tu registro de vendedor (plan ${nombrePlan(user.user_metadata.plan_elegido)})`
                  : 'Registrate como vendedor en 2 minutos'}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        {vendedor && (
          <Link href="/vender/datos" className="tarjeta flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
              <MapPin className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block font-bold text-violeta">Mis datos de vendedor</span>
              <span className="block text-[12px] text-carbon-500">Dirección de retiro, ubicación en el mapa y cuenta de cobro</span>
            </span>
            <ChevronRight className="h-5 w-5 text-carbon-300" />
          </Link>
        )}
        <Link href="/cuenta/club" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-violeta text-lila">
            <Sparkles className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Pasamanos Club</span>
            <span className="block text-[12px] text-carbon-500">
              {(perfil as { club_socio?: boolean } | null)?.club_socio ? 'Tus puntos, cupones y tiendas con descuento' : 'Unite gratis: descuentos, cupones y puntos'}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/cuenta/beneficios" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <Landmark className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Mis beneficios</span>
            <span className="block text-[12px] text-carbon-500">Tus bancos, sus promociones y todo lo que ahorrás</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/cuenta/tiendas" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <Store className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Tiendas que sigo</span>
            <span className="block text-[12px] text-carbon-500">Te avisamos cuando suben productos o historias nuevas</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/mensajes" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <MessageCircle className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Mensajes</span>
            <span className="block text-[12px] text-carbon-500">Tus consultas y los chats de tus compras y ventas</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/cuenta/ofertas" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <BadgePercent className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Mis ofertas</span>
            <span className="block text-[12px] text-carbon-500">Los precios que propusiste y sus respuestas</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/cuenta/preferencias" className={`tarjeta flex items-center gap-3 p-4 ${perfil?.ciudad ? '' : 'ring-2 ring-lila'}`}>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <Ruler className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Mis datos y talles</span>
            <span className="block text-[12px] text-carbon-500">
              {perfil?.ciudad ? `${perfil.ciudad} · fecha de nacimiento, talles y lo que te gusta` : 'Completá tu ubicación y tus talles'}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/proveedor" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <Boxes className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">{proveedor ? 'Panel de proveedor' : '¿Tenés mercadería por mayor?'}</span>
            <span className="block text-[12px] text-carbon-500">{proveedor ? 'Tus lotes y liquidaciones' : 'Importadores y distribuidores: liquidá lotes en Pasamanos'}</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/envios" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <Truck className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Pasamanos Envíos</span>
            <span className="block text-[12px] text-carbon-500">Envíos para tu comercio, o sumate como conductor</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        <Link href="/cuenta/contrato" className="tarjeta flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
            <FileText className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block font-bold text-violeta">Contrato</span>
            <span className="block text-[12px] text-carbon-500">Lo que aceptaste, cuándo y desde dónde. Descargalo.</span>
          </span>
          <ChevronRight className="h-5 w-5 text-carbon-300" />
        </Link>
        {esTransportadora && (
          <Link href="/transportadora" className="tarjeta flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-violeta text-lila">
              <Truck className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block font-bold text-violeta">Panel de envíos</span>
              <span className="block text-[12px] text-carbon-500">Retiros, estados y entregas de tu transportadora</span>
            </span>
            <ChevronRight className="h-5 w-5 text-carbon-300" />
          </Link>
        )}
        {(perfil?.rol === 'logistica' || perfil?.rol === 'admin') && (
          <Link href="/logistica" className="tarjeta flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-violeta text-lila">
              <Truck className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block font-bold text-violeta">Bandeja de logística</span>
              <span className="block text-[12px] text-carbon-500">Coordinar retiros y entregas por WhatsApp</span>
            </span>
            <ChevronRight className="h-5 w-5 text-carbon-300" />
          </Link>
        )}
        {perfil?.rol === 'admin' && (
          <Link href="/admin" className="tarjeta flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-violeta text-lila">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block font-bold text-violeta">Panel de administración</span>
              <span className="block text-[12px] text-carbon-500">Pagos, vendedores y pedidos</span>
            </span>
            <ChevronRight className="h-5 w-5 text-carbon-300" />
          </Link>
        )}
      </div>

      <h2 className="mb-3 mt-8 text-lg font-extrabold text-tinta">Mis compras</h2>
      {compras?.length ? (
        <ul className="space-y-3">
          {compras.map((c) => {
            const fotos = (c.pedidos ?? []).flatMap((p: { pedido_items: { foto: string | null }[] }) => p.pedido_items.map((i) => i.foto));
            const ep = ESTADOS_PAGO[c.estado_pago];
            return (
              <li key={c.id}>
                <Link href={`/cuenta/compras/${c.id}`} className="tarjeta flex items-center gap-3 p-4">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-lavanda text-violeta">
                    <Package className="h-5 w-5" />
                  </span>
                  <span className="flex-1">
                    <span className="block font-bold">Compra #{c.numero} · {gs(c.total_gs)}</span>
                    <span className="block text-[12px] text-carbon-500">
                      {fecha(c.creado_en)} · {fotos.length} {fotos.length === 1 ? 'prenda' : 'prendas'}
                    </span>
                  </span>
                  <Etiqueta tono={ep?.tono}>{ep?.nombre}</Etiqueta>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tarjeta p-5 text-sm text-carbon-500">Todavía no compraste nada. <Link href="/buscar" className="font-bold text-violeta">Explorá prendas →</Link></p>
      )}

      <form action={salir} className="mt-8">
        <button className="btn-secundario w-full">
          <LogOut className="h-4 w-4" /> Cerrar sesión
        </button>
      </form>
    </div>
  );
}
