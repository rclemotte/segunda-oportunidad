// Ranking de usuarios más activos (0092): tipos y textos compartidos por la página y el CSV.

export type UsuarioActivo = {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  ciudad: string;
  es_vendedor: boolean;
  tienda: string;
  dias_activos: number;
  visitas: number;
  fichas: number;
  compras: number;
  publicaciones: number;
  ofertas: number;
  mensajes: number;
  ultimo_uso: string | null;
  puntaje: number;
};

export const PERIODOS_ACTIVOS = [7, 30, 90] as const;

export function diasValidos(v: string | undefined): number {
  return PERIODOS_ACTIVOS.find((p) => String(p) === v) ?? 30;
}

export function textoWhatsappActivo(u: Pick<UsuarioActivo, 'nombre'>): string {
  const nombre = (u.nombre || '').trim().split(/\s+/)[0];
  return `¡Hola${nombre ? ` ${nombre}` : ''}! Te escribimos de Pasamanos 💜 Vimos que sos de las personas que más usan la app y queríamos agradecerte. ¿Hay algo que te gustaría que mejoremos?`;
}
