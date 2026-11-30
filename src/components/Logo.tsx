import Image from 'next/image';

type Props = { className?: string; conTexto?: boolean; claro?: boolean };

/** Logo de Pasamanos. `claro` = versión con letras blancas para fondos violetas. */
export function Logo({ className = '', conTexto = true, claro = false }: Props) {
  if (!conTexto) {
    return (
      <Image src="/marca/isotipo.png" alt="Pasamanos" width={297} height={256} className={`h-10 w-auto ${className}`} priority />
    );
  }
  return (
    <Image
      src={claro ? '/marca/logo-claro.png' : '/marca/logo.png'}
      alt="Pasamanos"
      width={763}
      height={160}
      className={`h-8 w-auto md:h-10 ${className}`}
      priority
    />
  );
}

/** Figura blanca del isotipo, para decorar fondos violetas. */
export function Figura({ className = '' }: { className?: string }) {
  return <Image src="/marca/figura-blanca.png" alt="" aria-hidden="true" width={258} height={228} className={className} />;
}
