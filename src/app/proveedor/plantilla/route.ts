import { PLANTILLA_CSV } from '@/lib/lotes';

export function GET() {
  return new Response('﻿' + PLANTILLA_CSV, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="plantilla-inventario-pasamanos.csv"',
    },
  });
}
