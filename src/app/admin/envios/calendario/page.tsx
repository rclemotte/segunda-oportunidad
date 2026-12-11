import { Trash2 } from 'lucide-react';
import { requerirAdmin } from '@/lib/sesion';
import { diaCorto } from '@/lib/envios';
import { agregarFeriado, guardarCalendario, quitarFeriado } from '../actions';

export const dynamic = 'force-dynamic';

export default async function CalendarioAdmin() {
  const { supabase } = await requerirAdmin();
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Asuncion' }).format(new Date());
  const [{ data: ajustes }, { data: feriados, error }, { data: proximo }] = await Promise.all([
    supabase.from('ajustes').select('clave, valor').in('clave', ['log_corte_hora', 'log_retira_sabado', 'log_retira_domingo', 'log_peso_max_kg']),
    supabase.from('feriados').select('*').gte('fecha', hoy).order('fecha'),
    supabase.rpc('log_proximo_retiro', {}),
  ]);
  if (error) return <p className="text-sm text-error">{error.message} (¿corriste la migración 0039?)</p>;
  const a = Object.fromEntries((ajustes ?? []).map((x) => [x.clave, Number(x.valor)]));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form action={guardarCalendario} className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Retiros</h2>
        <p className="text-carbon-500">
          Cuando el vendedor marca &quot;Paquete listo&quot; antes de la hora de corte, el retiro queda para ese mismo día operativo; después, para el siguiente.
          Hora de Asunción. Si hoy marcaran un paquete, el retiro sería el <b className="text-violeta">{diaCorto(proximo as string | null)}</b>.
        </p>
        <label className="block">
          <span className="etiqueta-campo">Hora de corte (0 a 23)</span>
          <input name="corte" type="number" min={0} max={23} defaultValue={a.log_corte_hora ?? 12} className="campo w-32" />
        </label>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="sabado" defaultChecked={(a.log_retira_sabado ?? 1) !== 0} className="h-4 w-4 accent-violeta" /> Retiran los sábados</label>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="domingo" defaultChecked={(a.log_retira_domingo ?? 0) !== 0} className="h-4 w-4 accent-violeta" /> Retiran los domingos</label>
        <label className="block">
          <span className="etiqueta-campo">Peso máximo de la tarifa fija (kg)</span>
          <input name="peso" inputMode="decimal" defaultValue={a.log_peso_max_kg ?? 5} className="campo w-32" />
          <span className="mt-1 block text-[12px] text-carbon-500">Paquetes más pesados quedan &quot;a cotizar&quot; y te avisamos.</span>
        </label>
        <button className="btn-primario h-11 px-5">Guardar</button>
      </form>

      <section className="tarjeta space-y-3 p-5 text-sm">
        <h2 className="text-lg font-extrabold text-violeta">Feriados y cierres</h2>
        <p className="text-carbon-500">Esos días no se programan retiros. Cargamos los feriados nacionales con su fecha de ley: si el Gobierno traslada alguno, corregilo acá.</p>
        <ul className="divide-y divide-violeta/10 rounded-2xl bg-fondo">
          {(feriados ?? []).map((f) => (
            <li key={f.fecha} className="flex items-center gap-2 p-2.5">
              <span className="w-24 font-bold">{diaCorto(f.fecha)}</span>
              <span className="flex-1">{f.nombre}{f.tipo === 'cierre' && <span className="ml-1 text-[12px] text-alerta">(cierre)</span>}</span>
              <form action={quitarFeriado}>
                <input type="hidden" name="fecha" value={f.fecha} />
                <button className="grid h-8 w-8 place-items-center rounded-full hover:bg-error-bg" aria-label="Quitar"><Trash2 className="h-4 w-4 text-error" /></button>
              </form>
            </li>
          ))}
        </ul>
        <form action={agregarFeriado} className="flex flex-wrap gap-2">
          <input name="fecha" type="date" required className="campo h-11 w-44" />
          <input name="nombre" required placeholder="Ej. Cierre por inventario" className="campo h-11 flex-1" />
          <select name="tipo" className="campo h-11 w-32"><option value="feriado">Feriado</option><option value="cierre">Cierre</option></select>
          <button className="btn-secundario h-11 px-4">Agregar</button>
        </form>
      </section>
    </div>
  );
}
