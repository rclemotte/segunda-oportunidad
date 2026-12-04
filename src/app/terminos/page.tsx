import { redirect } from 'next/navigation';

// Los términos ahora son el contrato de adhesión
export default function Terminos() {
  redirect('/contrato');
}
