/**
 * Marcas conocidas de Perfumes y Relojes, las más buscadas primero. Son sugerencias para que
 * todos escriban la marca igual: el vendedor puede poner cualquier otra. El filtro de Explorar no
 * sale de acá, sino de las marcas que tienen algo publicado (vista marcas_catalogo).
 */
const MARCAS_POR_CATEGORIA: Record<string, readonly string[]> = {
  perfumes: [
    'Lattafa', 'Carolina Herrera', 'Paco Rabanne', 'Dior', 'Chanel', 'Armaf', 'Versace', 'Jean Paul Gaultier', 'Giorgio Armani', 'Antonio Banderas',
    'Yves Saint Laurent', 'Dolce & Gabbana', 'Calvin Klein', 'Hugo Boss', 'Lancôme', 'Givenchy', 'Gucci', 'Burberry', 'Bvlgari', 'Azzaro',
    'Montblanc', 'Ralph Lauren', 'Lacoste', 'Tommy Hilfiger', 'Issey Miyake', 'Kenzo', 'Nina Ricci', 'Narciso Rodriguez', 'Hermès', 'Prada',
    'Valentino', 'Viktor & Rolf', 'Mugler', 'Tom Ford', 'Creed', 'Jo Malone', 'Marc Jacobs', 'Chloé', 'Cacharel', 'Guerlain',
    'Elizabeth Arden', 'Estée Lauder', 'Clinique', 'Davidoff', 'Diesel', 'Moschino', 'Michael Kors', 'Coach', 'Guess', 'Lanvin',
    'Loewe', 'Maison Margiela', 'Maison Francis Kurkdjian', 'Parfums de Marly', 'Xerjoff', 'Mancera', 'Montale', 'Nautica', 'Perry Ellis', 'Halloween',
    'Ariana Grande', 'Britney Spears', 'Paris Hilton', 'Shakira', "Victoria's Secret", 'Bath & Body Works',
    'Afnan', 'Al Haramain', 'Rasasi', 'Maison Alhambra', 'Fragrance World', 'French Avenue', 'Orientica', 'Khadlaj', 'Ajmal', 'Swiss Arabian', 'Ard Al Zaafaran', 'Zimaya', 'Bharara', 'Rayhaan',
    'Natura', 'O Boticário', 'Avon', 'Eudora', 'Jequiti', 'Ésika', "L'Bel", 'Cyzone', 'Yanbal', 'Zara',
  ],
  relojes: [
    'Casio', 'G-Shock', 'Citizen', 'Seiko', 'Orient', 'Fossil', 'Michael Kors', 'Tommy Hilfiger', 'Apple', 'Samsung',
    'Xiaomi', 'Garmin', 'Huawei', 'Amazfit', 'Fitbit', 'Baby-G', 'Tissot', 'Swatch', 'Guess', 'Invicta',
    'Technos', 'Mondaine', 'Lince', 'Orient Star', 'Champion', 'Q&Q', 'Timex', 'Diesel', 'Armani Exchange', 'Emporio Armani',
    'Calvin Klein', 'Daniel Wellington', 'Skagen', 'Bulova', 'Festina', 'Lotus', 'Lacoste', 'Hugo Boss', 'Puma', 'Adidas',
    'Curren', 'Skmei', 'Naviforce', 'Pagani Design', 'Victorinox', 'Swiss Army', 'Nautica', 'Luminox', 'Suunto', 'Polar',
    'Hamilton', 'Longines', 'Rado', 'Mido', 'Certina', 'Oris', 'TAG Heuer', 'Tudor', 'Omega', 'Rolex', 'Cartier', 'Breitling', 'Montblanc',
  ],
};

export function marcasConocidas(categoria: string): readonly string[] {
  return MARCAS_POR_CATEGORIA[categoria] ?? [];
}

/** Para comparar marcas sin importar mayúsculas, acentos ni espacios de más ("hermes" = "Hermès") */
export function claveMarca(m: string) {
  return m.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
