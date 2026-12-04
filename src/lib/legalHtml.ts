// Versión HTML (texto plano) del Markdown de los textos legales, para descargar el contrato.
// Mismas reglas que components/TextoLegal.tsx.

export function escapar(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function enLinea(t: string): string {
  return escapar(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\[([^\]]+)\]/g, '<mark>[$1]</mark>');
}

export function markdownAHtml(texto: string): string {
  const out: string[] = [];
  let parrafo: string[] = [];
  let lista: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  const cerrarP = () => {
    if (parrafo.length) out.push(`<p>${parrafo.map(enLinea).join('<br>')}</p>`);
    parrafo = [];
  };
  const cerrarL = () => {
    if (lista) out.push(`<${lista.tag}>${lista.items.map((i) => `<li>${enLinea(i)}</li>`).join('')}</${lista.tag}>`);
    lista = null;
  };
  for (const cruda of texto.replace(/\r/g, '').split('\n')) {
    const l = cruda.trimEnd();
    const t = /^(#{1,3})\s+(.*)$/.exec(l);
    const it = /^\s*(-|\d+\.)\s+(.*)$/.exec(l);
    if (!l.trim()) {
      cerrarP();
      cerrarL();
    } else if (t) {
      cerrarP();
      cerrarL();
      out.push(`<h${t[1].length}>${enLinea(t[2])}</h${t[1].length}>`);
    } else if (it) {
      cerrarP();
      const tag = it[1] === '-' ? 'ul' : 'ol';
      if (lista && lista.tag !== tag) cerrarL();
      lista ??= { tag, items: [] };
      lista.items.push(it[2]);
    } else {
      cerrarL();
      parrafo.push(l.trim());
    }
  }
  cerrarP();
  cerrarL();
  return out.join('\n');
}
