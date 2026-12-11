import Link from 'next/link';
import { Bell } from 'lucide-react';
import { requerirSesion } from '@/lib/sesion';
import { fechaHora } from '@/lib/format';
import { Titulo } from '@/components/ui/Titulo';
import { Vacio } from '@/components/ui/Vacio';
import { MarcarLeidos } from './MarcarLeidos';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Avisos' };

type Aviso = { id: string; titulo: string; texto: string; ruta: string | null; leida_en: string | null; creado_en: string };

export default async function Avisos() {
  const { supabase, user } = await requerirSesion('/cuenta/avisos');
  const { data } = await supabase
    .from('notificaciones')
    .select('id, titulo, texto, ruta, leida_en, creado_en')
    .eq('usuario_id', user.id)
    .order('creado_en', { ascending: false })
    .limit(60);
  const avisos = (data ?? []) as Aviso[];
  const sinLeer = avisos.some((a) => !a.leida_en);

  return (
    <div className="contenedor max-w-2xl pt-4 md:pt-8">
      <Titulo titulo="Avisos" volver="/cuenta" />
      {sinLeer && <MarcarLeidos />}
      {!avisos.length ? (
        <Vacio icono={Bell} titulo="No tenés avisos" texto="Acá te avisamos de tus compras y ventas." />
      ) : (
        <ul className="space-y-2">
          {avisos.map((a) => {
            const cuerpo = (
              <>
                <div className="flex items-start gap-2">
                  {!a.leida_en && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-violeta" />}
                  <p className="flex-1 font-bold text-violeta">{a.titulo}</p>
                  <span className="shrink-0 text-[11px] text-carbon-500">{fechaHora(a.creado_en)}</span>
                </div>
                {a.texto && <p className="mt-1 text-sm text-carbon-500">{a.texto}</p>}
              </>
            );
            return (
              <li key={a.id}>
                {a.ruta ? (
                  <Link href={a.ruta} className={`tarjeta block p-4 ${a.leida_en ? '' : 'ring-2 ring-lima'}`}>{cuerpo}</Link>
                ) : (
                  <div className={`tarjeta p-4 ${a.leida_en ? '' : 'ring-2 ring-lima'}`}>{cuerpo}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
