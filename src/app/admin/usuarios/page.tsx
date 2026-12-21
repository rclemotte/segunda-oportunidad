import Link from 'next/link';
import { Users } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { fecha } from '@/lib/format';
import { Aviso } from '@/components/ui/Aviso';
import { Vacio } from '@/components/ui/Vacio';
import { FechaNacimiento } from '../vendedores/FechaNacimiento';
import { BotonEstimar, GeneroAdmin } from './GeneroAdmin';
import { MasActivos } from './MasActivos';
import { diasValidos } from '@/lib/usuariosActivos';

export const dynamic = 'force-dynamic';

const POR_PAGINA = 40;
const FILTROS = [
  { ver: '', nombre: 'Todos' },
  { ver: 'activos', nombre: 'Más activos' },
  { ver: 'estimado', nombre: 'Género estimado (revisar)' },
  { ver: 'sin_genero', nombre: 'Sin género' },
  { ver: 'sin_edad', nombre: 'Sin fecha de nacimiento' },
] as const;

type U = {
  id: string;
  nombre: string;
  email: string | null;
  ciudad?: string | null;
  creado_en: string;
  fecha_nacimiento: string | null;
  genero: string | null;
  genero_origen: string | null;
};

/** Admin → Usuarios (0091): revisar y corregir género y fecha de nacimiento de cada persona */
export default async function UsuariosAdmin({ searchParams }: { searchParams: { ver?: string; q?: string; pag?: string; dias?: string } }) {
  const { supabase } = await requerirAdmin();
  const ver = FILTROS.some((f) => f.ver === searchParams.ver) ? searchParams.ver! : '';
  const texto = (searchParams.q ?? '').trim().slice(0, 60);
  if (ver === 'activos') {
    return (
      <div className="space-y-4">
        <nav className="flex flex-wrap gap-2">
          {FILTROS.map((f) => (
            <Link key={f.ver} href={f.ver ? `/admin/usuarios?ver=${f.ver}` : '/admin/usuarios'} className={`chip ${f.ver === ver ? 'chip-activo' : ''}`}>
              {f.nombre}
            </Link>
          ))}
        </nav>
        <MasActivos dias={diasValidos(searchParams.dias)} />
      </div>
    );
  }
  const pag = Math.max(1, Number(searchParams.pag) || 1);

  let q = supabase
    .from('perfiles')
    .select('id, nombre, email, ciudad, creado_en, fecha_nacimiento, genero, genero_origen', { count: 'exact' })
    .eq('rol', 'usuario')
    .order('creado_en', { ascending: false });
  if (ver === 'estimado') q = q.eq('genero_origen', 'estimado');
  else if (ver === 'sin_genero') q = q.is('genero', null);
  else if (ver === 'sin_edad') q = q.is('fecha_nacimiento', null);
  if (texto) {
    const t = texto.replace(/[%,()]/g, ' ');
    q = q.or(`nombre.ilike.%${t}%,email.ilike.%${t}%`);
  }
  const { data, error, count } = await q.range((pag - 1) * POR_PAGINA, pag * POR_PAGINA - 1);
  if (error) return <Aviso tipo="alerta">Falta correr las migraciones 0090 y 0091 en Supabase. ({error.message})</Aviso>;
  const usuarios = (data ?? []) as U[];
  const total = count ?? usuarios.length;

  const link = (cambios: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    const v: Record<string, string | number | undefined> = { ver, q: texto, ...cambios };
    if (v.ver) u.set('ver', String(v.ver));
    if (v.q) u.set('q', String(v.q));
    if (v.pag && Number(v.pag) > 1) u.set('pag', String(v.pag));
    const s = u.toString();
    return `/admin/usuarios${s ? `?${s}` : ''}`;
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-carbon-500">
        Género y fecha de nacimiento de cada persona. Lo que eligió la persona dice &quot;lo eligió&quot; y siempre gana. El género &quot;estimado por el nombre&quot; es una
        suposición: revisalo y tocá Confirmar o corregilo. A los vendedores podés mirarles la cédula en{' '}
        <Link href="/admin/vendedores?ver=sin_edad" className="font-bold text-violeta underline">Vendedores → Sin edad</Link>.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => (
          <Link key={f.ver} href={link({ ver: f.ver, pag: 1 })} className={`chip ${f.ver === ver ? 'chip-activo' : ''}`}>
            {f.nombre}
          </Link>
        ))}
        <span className="flex-1" />
        <BotonEstimar />
      </div>

      <form className="flex gap-2" action="/admin/usuarios">
        {ver && <input type="hidden" name="ver" value={ver} />}
        <input name="q" defaultValue={texto} className="campo h-10 flex-1" placeholder="Buscar por nombre o email" />
        <button className="btn-secundario h-10 px-4 text-sm">Buscar</button>
      </form>

      <p className="text-[12px] text-carbon-500">{total.toLocaleString('es-PY').replace(/,/g, '.')} personas</p>

      {!usuarios.length ? (
        <Vacio icono={Users} titulo="No hay personas en esta lista" />
      ) : (
        <ul className="tarjeta divide-y divide-violeta-100">
          {usuarios.map((u) => (
            <li key={u.id} className="grid gap-2 p-4 text-sm md:grid-cols-[1fr_auto_auto] md:items-center md:gap-4">
              <div className="min-w-0">
                <p className="truncate font-bold">{u.nombre || 'Sin nombre'}</p>
                <p className="truncate text-[12px] text-carbon-500">
                  {u.email || 'sin email'}
                  {u.ciudad ? ` · ${u.ciudad}` : ''} · desde {fecha(u.creado_en)}
                </p>
              </div>
              <GeneroAdmin key={`${u.id}-${u.genero}-${u.genero_origen}`} perfilId={u.id} genero={u.genero} origen={u.genero_origen} />
              <FechaNacimiento key={`${u.id}-${u.fecha_nacimiento}`} perfilId={u.id} inicial={u.fecha_nacimiento} />
            </li>
          ))}
        </ul>
      )}

      {(pag > 1 || pag * POR_PAGINA < total) && (
        <nav className="flex items-center justify-center gap-3 pt-2 text-sm">
          {pag > 1 && <Link href={link({ pag: pag - 1 })} className="btn-secundario h-10 px-4">← Anteriores</Link>}
          <span className="text-carbon-500">Página {pag}</span>
          {pag * POR_PAGINA < total && <Link href={link({ pag: pag + 1 })} className="btn-secundario h-10 px-4">Siguientes →</Link>}
        </nav>
      )}
    </div>
  );
}
