'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/sesion';
import { enviarRecordatorios, SEGMENTOS, type Destinatario, type Segmento } from '@/lib/recordatorio';

const TITULO_CAMPANITA = '¡Gracias por confiar en Pasamanos!';
const TEXTO_CAMPANITA = 'Seguí publicando y renová tus publicaciones si siguen disponibles: vuelven al principio y más compradores las ven.';

function limpiar(segmento: string, asunto: string, mensaje: string) {
  const seg = (segmento in SEGMENTOS ? segmento : 'todos') as Segmento;
  const a = asunto.trim().slice(0, 120);
  const m = mensaje.trim().slice(0, 2000);
  if (!a || !m) throw new Error('Escribí el asunto y el mensaje');
  return { seg, a, m };
}

async function destinatarios(seg: Segmento) {
  const s = await requerirAdmin();
  const { data, error } = await s.supabase.rpc('admin_recordatorio_destinatarios', { p_segmento: seg });
  if (error) throw new Error(`Falta correr la migración 0080 en Supabase. (${error.message})`);
  return { ...s, lista: (data ?? []) as Destinatario[] };
}

/** Manda una sola copia al email del admin, armada con los datos del primer vendedor del grupo. */
export async function enviarPrueba(segmento: string, asunto: string, mensaje: string): Promise<{ ok?: string; error?: string }> {
  try {
    const { seg, a, m } = limpiar(segmento, asunto, mensaje);
    const { lista, user } = await destinatarios(seg);
    if (!user.email) return { error: 'Tu cuenta no tiene email' };
    const ejemplo: Destinatario = lista[0] ?? {
      id: user.id, alias: 'Tu tienda', nombre: '', email: user.email, telefono: null,
      activas: 0, vencidas: 2, por_vencer: 1, vendidas: 0, ultima_publicacion: null,
    };
    const r = await enviarRecordatorios([ejemplo], a, m, user.email);
    if (r.error) return { error: r.error };
    return { ok: `Te mandamos la prueba a ${user.email} (con los datos de ${ejemplo.alias}).` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo mandar la prueba' };
  }
}

/** Envío real: campanita a todos los del grupo + email a los que tienen email. */
export async function enviarRecordatorio(segmento: string, asunto: string, mensaje: string): Promise<{ ok?: string; error?: string }> {
  try {
    const { seg, a, m } = limpiar(segmento, asunto, mensaje);
    const { lista, supabase } = await destinatarios(seg);
    if (!lista.length) return { error: 'No hay vendedores en este grupo' };
    const r = await enviarRecordatorios(lista, a, m);
    const { error } = await supabase.rpc('admin_recordatorio_registrar', {
      p_segmento: seg,
      p_asunto: a,
      p_mensaje: m,
      p_titulo: TITULO_CAMPANITA,
      p_texto: TEXTO_CAMPANITA,
      p_ids: lista.map((d) => d.id),
      p_emails_enviados: r.enviados,
    });
    revalidatePath('/admin/recordatorio');
    if (error) return { error: `Se mandaron ${r.enviados} emails pero no se pudo anotar el envío: ${error.message}` };
    if (r.error) return { error: `Aviso en la campanita para ${lista.length}. ${r.error}` };
    return { ok: `Listo: ${r.enviados} emails enviados y aviso en la campanita para ${lista.length} vendedores.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo enviar' };
  }
}
