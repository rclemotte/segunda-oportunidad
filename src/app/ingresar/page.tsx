import { FormAcceso } from './FormAcceso';

export const metadata = { title: 'Ingresar' };

export default function Ingresar({ searchParams }: { searchParams: { next?: string; error?: string } }) {
  return <FormAcceso modo="ingresar" next={searchParams.next ?? '/'} linkVencido={searchParams.error === 'link'} />;
}
