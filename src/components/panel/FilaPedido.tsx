import Link from 'next/link';
import { urlFoto } from '@/lib/storage';

/** Un pedido en una línea: foto, qué es, un dato a la derecha y su estado abajo */
export function FilaPedido({ href, foto, titulo, dato, estado, nota }: { href: string; foto: string | null | undefined; titulo: string; dato: string; estado: React.ReactNode; nota: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 py-3">
        <img src={urlFoto(foto)} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-tinta">{titulo}</span>
            <b className="shrink-0 text-[13px] text-tinta">{dato}</b>
          </span>
          <span className="mt-1 flex items-center gap-2">
            <span className="shrink-0">{estado}</span>
            <span className="min-w-0 flex-1 truncate text-right text-[12px] text-carbon-500">{nota}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
