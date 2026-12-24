/**
 * Une el carrito de este navegador con el guardado en la cuenta (0035) sin revivir lo eliminado.
 * `base` = lo último en que los dos coincidían. Lo que estaba en la base y falta en un lado, se quitó ahí.
 * Sin base (primer ingreso en este navegador) no se quita nada: se suman los dos.
 */
export function compararCarritos(local: string[], cuenta: string[], base: string[] | null) {
  const b = new Set(base ?? []);
  const l = new Set(local);
  const c = new Set(cuenta);
  return {
    /** Agregadas desde otro dispositivo: hay que sumarlas acá */
    sumar: cuenta.filter((id) => !l.has(id) && !b.has(id)),
    /** Quitadas (o compradas) desde otro dispositivo: hay que sacarlas de acá */
    sacar: local.filter((id) => !c.has(id) && b.has(id)),
  };
}
