import { Store } from 'lucide-react';
import { urlFoto } from '@/lib/storage';

/** Foto de perfil de la tienda (0068) o, si no subió, la inicial de su nombre. */
export function AvatarTienda({ alias, foto, className = '' }: { alias: string; foto?: string | null; className?: string }) {
  if (foto) return <img src={urlFoto(foto)} alt={alias} className={`shrink-0 object-cover ${className}`} />;
  return (
    <span className={`grid shrink-0 place-items-center font-extrabold uppercase ${className}`}>
      {alias.trim().charAt(0) || <Store className="h-5 w-5" />}
    </span>
  );
}
