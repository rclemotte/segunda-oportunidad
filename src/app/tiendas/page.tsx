import { MapPin, Store } from 'lucide-react';
import { consultarTiendas, mismaCiudad } from '@/lib/consultas';
import { ciudadDelComprador } from '@/lib/ciudad';
import { GrillaTiendas } from '@/components/TarjetaTienda';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { elegirCiudad } from './actions';
import { tiendasPatrocinadas } from '@/lib/anuncios';
import { obtenerSesion } from '@/lib/sesion';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tiendas' };

export default async function Tiendas({ searchParams }: { searchParams: { ciudad?: string } }) {
  // ?ciudad= (vacío) muestra todas; sin parámetro usa la ciudad recordada
  const ciudad = searchParams.ciudad !== undefined ? searchParams.ciudad.trim() : (await ciudadDelComprador()) ?? '';
  const perfil = process.env.NEXT_PUBLIC_SUPABASE_URL ? (await obtenerSesion()).perfil : null;
  const [todas, patrocinadas] = await Promise.all([consultarTiendas(), tiendasPatrocinadas({ departamento: perfil?.departamento || undefined })]);
  const ciudades = [...new Map(todas.map((t) => [t.ciudad.trim().toLowerCase(), t.ciudad.trim()])).values()].sort();
  const deTuCiudad = ciudad ? todas.filter((t) => t.premium && mismaCiudad(t.ciudad, ciudad)) : [];
  const resto = ciudad ? todas.filter((t) => mismaCiudad(t.ciudad, ciudad) && !t.premium) : todas;

  return (
    <div className="contenedor max-w-5xl pt-4 md:pt-8">
      <Titulo titulo="Tiendas" subtitulo="Conocé a quienes venden en Pasamanos" />

      <form action={elegirCiudad} className="tarjeta mb-6 flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-[200px] flex-1">
          <span className="etiqueta-campo flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> Tu ciudad</span>
          <input className="campo" name="ciudad" list="ciudades" defaultValue={ciudad} placeholder="Ej. San Lorenzo" />
          <datalist id="ciudades">
            {ciudades.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <button className="btn-primario h-12 px-5">Ver tiendas</button>
      </form>

      {/* Pasamanos Ads (0065): tiendas destacadas pagas, con su etiqueta */}
      {patrocinadas.length > 0 && (
        <section className="mb-8">
          <GrillaTiendas tiendas={patrocinadas} />
        </section>
      )}

      {ciudad && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-extrabold text-tinta">Tiendas destacadas en {ciudad}</h2>
          {deTuCiudad.length ? (
            <GrillaTiendas tiendas={deTuCiudad} />
          ) : (
            <p className="text-sm text-carbon-500">Todavía no hay tiendas destacadas en tu ciudad.</p>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl font-extrabold text-tinta">{ciudad ? `Otras tiendas en ${ciudad}` : 'Todas las tiendas'}</h2>
        {resto.length ? (
          <GrillaTiendas tiendas={resto} />
        ) : ciudad ? (
          <p className="text-sm text-carbon-500">
            No encontramos más tiendas en {ciudad}. <a href="/tiendas?ciudad=" className="font-bold text-violeta underline">Ver todas</a>
          </p>
        ) : (
          <Vacio icono={Store} titulo="Todavía no hay tiendas" texto="Las tiendas suscriptas aparecen acá." />
        )}
      </section>
    </div>
  );
}
