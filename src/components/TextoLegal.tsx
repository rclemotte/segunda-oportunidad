import { Fragment } from 'react';

/**
 * Muestra el Markdown simple de los textos legales (títulos #/##/###, párrafos, listas con - o 1.,
 * **negrita** y [links](url)). Los datos por completar entre corchetes se resaltan.
 */
export function TextoLegal({ texto }: { texto: string }) {
  const bloques: React.ReactNode[] = [];
  const lineas = texto.replace(/\r/g, '').split('\n');
  let parrafo: string[] = [];
  let lista: { ordenada: boolean; items: string[] } | null = null;

  const cerrarParrafo = () => {
    if (parrafo.length) {
      const k = bloques.length;
      bloques.push(
        <p key={k}>
          {parrafo.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {enLinea(l)}
            </Fragment>
          ))}
        </p>,
      );
      parrafo = [];
    }
  };
  const cerrarLista = () => {
    if (lista) {
      const k = bloques.length;
      const items = lista.items.map((it, i) => <li key={i}>{enLinea(it)}</li>);
      bloques.push(
        lista.ordenada ? (
          <ol key={k} className="list-decimal space-y-1 pl-6">{items}</ol>
        ) : (
          <ul key={k} className="list-disc space-y-1 pl-6">{items}</ul>
        ),
      );
      lista = null;
    }
  };

  for (const cruda of lineas) {
    const l = cruda.trimEnd();
    const titulo = /^(#{1,3})\s+(.*)$/.exec(l);
    const item = /^\s*(-|\d+\.)\s+(.*)$/.exec(l);
    if (!l.trim()) {
      cerrarParrafo();
      cerrarLista();
    } else if (titulo) {
      cerrarParrafo();
      cerrarLista();
      const k = bloques.length;
      const nivel = titulo[1].length;
      bloques.push(
        nivel === 1 ? (
          <h1 key={k} className="text-2xl font-extrabold text-violeta md:text-3xl">{enLinea(titulo[2])}</h1>
        ) : nivel === 2 ? (
          <h2 key={k} className="text-lg font-extrabold leading-snug text-violeta">{enLinea(titulo[2])}</h2>
        ) : (
          <h3 key={k} className="pt-3 font-extrabold text-violeta">{enLinea(titulo[2])}</h3>
        ),
      );
    } else if (item) {
      cerrarParrafo();
      const ordenada = item[1] !== '-';
      if (lista && lista.ordenada !== ordenada) cerrarLista();
      lista ??= { ordenada, items: [] };
      lista.items.push(item[2]);
    } else {
      cerrarLista();
      parrafo.push(l.trim());
    }
  }
  cerrarParrafo();
  cerrarLista();
  return <div className="space-y-3 text-[15px] leading-relaxed">{bloques}</div>;
}

function enLinea(texto: string): React.ReactNode[] {
  const partes: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|\[([^\]]+)\]/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) {
    if (m.index > ultimo) partes.push(texto.slice(ultimo, m.index));
    const k = partes.length;
    if (m[1] !== undefined) partes.push(<strong key={k}>{enLinea(m[1])}</strong>);
    else if (m[2] !== undefined) {
      const url = /^https?:\/\//.test(m[3]) ? m[3] : '#';
      partes.push(
        <a key={k} href={url} className="font-semibold text-violeta underline">
          {m[2]}
        </a>,
      );
    } else partes.push(<mark key={k} className="rounded bg-alerta-bg px-1 font-semibold text-alerta">[{m[4]}]</mark>);
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) partes.push(texto.slice(ultimo));
  return partes;
}
