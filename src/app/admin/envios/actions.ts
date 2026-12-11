'use server';

import { revalidatePath } from 'next/cache';
import { crearClienteServidor } from '@/lib/supabase/server';

export type DatosSucursal = {
  id: string;
  lat: number | null;
  lng: number | null;
  direccion: string;
  telefono: string;
  horarios: string;
  recibe_paquetes: boolean;
  entrega_mostrador: boolean;
  retiro_domicilio: boolean;
  entrega_domicilio: boolean;
  cobertura: string;
  restricciones: string;
  activo: boolean;
};

const coord = (n: number | null, min: number, max: number) => (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? Number(n.toFixed(6)) : null);

export async function guardarSucursal(d: DatosSucursal) {
  const supabase = crearClienteServidor();
  const { error } = await supabase
    .from('sucursales_envio')
    .update({
      lat: coord(d.lat, -28, -19),
      lng: coord(d.lng, -63, -54),
      direccion: d.direccion.trim().slice(0, 200),
      telefono: d.telefono.trim().slice(0, 40) || null,
      horarios: d.horarios.trim().slice(0, 200),
      recibe_paquetes: d.recibe_paquetes,
      entrega_mostrador: d.entrega_mostrador,
      retiro_domicilio: d.retiro_domicilio,
      entrega_domicilio: d.entrega_domicilio,
      cobertura: d.cobertura.trim().slice(0, 300),
      restricciones: d.restricciones.trim().slice(0, 300),
      activo: d.activo,
    })
    .eq('id', d.id);
  revalidatePath('/admin/envios', 'layout');
  revalidatePath('/checkout');
  return { error: error?.message };
}

export async function guardarCalendario(form: FormData) {
  const supabase = crearClienteServidor();
  const hora = Math.min(23, Math.max(0, Number(form.get('corte') ?? 12)));
  const peso = Math.min(100, Math.max(1, Number(String(form.get('peso') ?? '5').replace(',', '.')) || 5));
  const { error } = await supabase.from('ajustes').upsert([
    { clave: 'log_corte_hora', valor: hora },
    { clave: 'log_retira_sabado', valor: form.get('sabado') === 'on' ? 1 : 0 },
    { clave: 'log_retira_domingo', valor: form.get('domingo') === 'on' ? 1 : 0 },
    { clave: 'log_peso_max_kg', valor: peso },
  ]);
  if (error) throw new Error(error.message);
  revalidatePath('/admin/envios', 'layout');
}

export async function agregarFeriado(form: FormData) {
  const supabase = crearClienteServidor();
  const fecha = String(form.get('fecha') ?? '');
  const nombre = String(form.get('nombre') ?? '').trim().slice(0, 80);
  const tipo = form.get('tipo') === 'cierre' ? 'cierre' : 'feriado';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !nombre) throw new Error('Completá fecha y nombre');
  const { error } = await supabase.from('feriados').upsert({ fecha, nombre, tipo });
  if (error) throw new Error(error.message);
  revalidatePath('/admin/envios', 'layout');
}

export async function quitarFeriado(form: FormData) {
  const supabase = crearClienteServidor();
  const { error } = await supabase.from('feriados').delete().eq('fecha', String(form.get('fecha') ?? ''));
  if (error) throw new Error(error.message);
  revalidatePath('/admin/envios', 'layout');
}
