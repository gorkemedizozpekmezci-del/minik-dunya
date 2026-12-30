/** Names for the animals, the same in every language. */
const NAMES = (
  'Pamuk Fındık Zeytin Boncuk Karamel Tarçın Limon Kestane Minnoş Badem Ponpon Çakıl Yonca Papatya ' +
  'Susam Mercan Bulut Kiraz Leblebi Duman Şeker Fıstık Çilek Kumru Benek Nane Safran Ceviz Damla ' +
  'Yıldız Poyraz Meltem Biber Kömür Vişne Tomurcuk Pıtırcık Mavi Kekik Çiğdem Lokum Zencefil Toprak ' +
  'Ayaz Defne Gofret Maviş Kınalı Sümbül Kuki Dut Reyhan Bal Şimşek Menekşe Gölge Pekmez Çınar Turta ' +
  'Güneş Sakız'
).split(' ');

function defaultName(id: number): string {
  // Neighbors in the order of the ids, such as brothers and sisters, get very different names.
  return NAMES[(id * 23) % NAMES.length] ?? '';
}

export type NameOf = (id: number) => string;

/** The name that the user gave to an animal, or its first one. */
export function createNameOf(names: ReadonlyMap<number, string>): NameOf {
  return (id) => names.get(id) ?? defaultName(id);
}
