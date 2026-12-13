import { Aviso } from '@/components/ui/Aviso';

export function AvisoPrueba() {
  return (
    <Aviso tipo="alerta">
      <b>Pasamanos Envíos está en modo prueba.</b> Ya podés registrarte, pero todavía no transportamos mercadería real ni cobramos
      envíos: estamos terminando el seguro y la revisión legal. Te avisamos cuando arranquemos.
    </Aviso>
  );
}
