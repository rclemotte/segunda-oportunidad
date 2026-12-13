/**
 * Distancia por calle entre dos puntos.
 * Con ORS_API_KEY (OpenRouteService, clave gratis) usa su ruteo en auto. Sin clave, o si el servicio no
 * responde, estima con la línea recta × factor (y queda marcado como "estimada").
 */
export type Distancia = { km: number; min: number; fuente: 'ors' | 'estimada' };

export function kmLineaRecta(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = (g: number) => (g * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export async function distanciaPorCalle(lat1: number, lng1: number, lat2: number, lng2: number, factorEstimado = 1.35): Promise<Distancia> {
  const clave = process.env.ORS_API_KEY;
  if (clave) {
    try {
      const r = await fetch('https://api.openrouteservice.org/v2/directions/driving-car', {
        method: 'POST',
        headers: { Authorization: clave, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ coordinates: [[lng1, lat1], [lng2, lat2]] }),
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      });
      if (r.ok) {
        const j = (await r.json()) as { routes?: { summary?: { distance?: number; duration?: number } }[] };
        const s = j.routes?.[0]?.summary;
        if (s && typeof s.distance === 'number') {
          return { km: Math.round(s.distance / 10) / 100, min: Math.round((s.duration ?? 0) / 6) / 10, fuente: 'ors' };
        }
      } else {
        console.error('ORS', r.status, (await r.text()).slice(0, 200));
      }
    } catch (e) {
      console.error('ORS', (e as Error).message);
    }
  }
  const recta = kmLineaRecta(lat1, lng1, lat2, lng2);
  const km = Math.round(recta * Math.max(1, factorEstimado) * 100) / 100;
  return { km, min: Math.round((km / 25) * 60 * 10) / 10, fuente: 'estimada' };
}

/** Link para navegar con Google Maps (gratis, sin clave). */
export function linkNavegar(lat: number, lng: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}
