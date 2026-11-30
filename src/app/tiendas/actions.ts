'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { COOKIE_CIUDAD } from '@/lib/ciudad';

export async function elegirCiudad(formData: FormData) {
  const ciudad = String(formData.get('ciudad') ?? '').trim().slice(0, 60);
  if (ciudad) cookies().set(COOKIE_CIUDAD, encodeURIComponent(ciudad), { maxAge: 60 * 60 * 24 * 365, path: '/' });
  else cookies().delete(COOKIE_CIUDAD);
  redirect(ciudad ? `/tiendas?ciudad=${encodeURIComponent(ciudad)}` : '/tiendas?ciudad=');
}
