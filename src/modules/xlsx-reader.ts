export type XlsxSheet = { name: string; rows: string[][] };

type ZipFileEntry = {
  name: string;
  compression: number;
  compressedSize: number;
  localHeaderOffset: number;
};

const decoder = new TextDecoder('utf-8');

function readU16(view: DataView, offset: number): number { return view.getUint16(offset, true); }
function readU32(view: DataView, offset: number): number { return view.getUint32(offset, true); }

function directoryEntries(bytes: Uint8Array): ZipFileEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (readU32(view, offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('El archivo no contiene una estructura ZIP válida.');
  const count = readU16(view, eocd + 10);
  const directoryOffset = readU32(view, eocd + 16);
  const entries: ZipFileEntry[] = [];
  let offset = directoryOffset;
  for (let index = 0; index < count; index += 1) {
    if (readU32(view, offset) !== 0x02014b50) throw new Error('El índice interno del Excel está dañado.');
    const compression = readU16(view, offset + 10);
    const compressedSize = readU32(view, offset + 20);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    const localHeaderOffset = readU32(view, offset + 42);
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    entries.push({ name, compression, compressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function unzipEntry(bytes: Uint8Array, entry: ZipFileEntry): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (readU32(view, offset) !== 0x04034b50) throw new Error(`No se pudo leer ${entry.name} dentro del Excel.`);
  const nameLength = readU16(view, offset + 26);
  const extraLength = readU16(view, offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  const compressed = bytes.slice(dataStart, dataStart + entry.compressedSize);
  if (entry.compression === 0) return decoder.decode(compressed);
  if (entry.compression !== 8) throw new Error(`El Excel usa un método de compresión no compatible en ${entry.name}.`);
  if (typeof DecompressionStream === 'undefined') throw new Error('Este entorno no permite descomprimir libros Excel. Actualiza SIDE o Windows WebView/Electron.');
  try {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat));
    const output = await new Response(stream).arrayBuffer();
    return decoder.decode(output);
  } catch {
    throw new Error(`No se pudo descomprimir ${entry.name}. Guarda el libro nuevamente como .xlsx desde Excel.`);
  }
}

function xmlDocument(source: string, name: string): Document {
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`El componente ${name} del Excel no es XML válido.`);
  return doc;
}

function allText(node: Element | null): string {
  return node?.textContent?.trim() || '';
}

function cellColumnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() || 'A';
  let value = 0;
  for (const character of letters) value = value * 26 + character.charCodeAt(0) - 64;
  return Math.max(0, value - 1);
}

function parseSheet(source: string, sharedStrings: string[]): string[][] {
  const doc = xmlDocument(source, 'hoja');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const rows: string[][] = [];
  for (const rowNode of rowNodes) {
    const cells = Array.from(rowNode.getElementsByTagName('c'));
    const row: string[] = [];
    for (const cell of cells) {
      const reference = cell.getAttribute('r') || '';
      const index = cellColumnIndex(reference);
      const type = cell.getAttribute('t') || '';
      let value = '';
      if (type === 'inlineStr') {
        value = Array.from(cell.getElementsByTagName('t')).map(node => node.textContent || '').join('');
      } else {
        const raw = allText(cell.getElementsByTagName('v')[0] || null);
        if (type === 's') value = sharedStrings[Number(raw)] ?? '';
        else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
        else value = raw;
      }
      row[index] = value;
    }
    rows.push(row.map(value => value ?? ''));
  }
  return rows;
}

export async function readXlsxWorkbook(file: File): Promise<XlsxSheet[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Selecciona un archivo .xlsx. Los archivos .xls antiguos deben guardarse primero como Libro de Excel (.xlsx).');
  if (file.size > 15 * 1024 * 1024) throw new Error('El archivo supera el límite de 15 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = directoryEntries(bytes);
  const entryMap = new Map(entries.map(entry => [entry.name, entry]));
  const read = async (name: string): Promise<string> => {
    const entry = entryMap.get(name);
    return entry ? unzipEntry(bytes, entry) : '';
  };

  const workbookXml = await read('xl/workbook.xml');
  const relationshipsXml = await read('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relationshipsXml) throw new Error('No se reconoció la estructura de un libro .xlsx.');
  const workbook = xmlDocument(workbookXml, 'libro');
  const relationships = xmlDocument(relationshipsXml, 'relaciones');
  const relationTargets = new Map<string, string>();
  for (const relation of Array.from(relationships.getElementsByTagName('Relationship'))) {
    const id = relation.getAttribute('Id');
    const target = relation.getAttribute('Target');
    if (id && target) {
      const normalized = target.startsWith('/') ? target.slice(1) : target.startsWith('xl/') ? target : `xl/${target}`;
      relationTargets.set(id, normalized.replace(/\\/g, '/'));
    }
  }

  const sharedXml = await read('xl/sharedStrings.xml');
  const sharedStrings = sharedXml
    ? Array.from(xmlDocument(sharedXml, 'cadenas compartidas').getElementsByTagName('si')).map(item =>
      Array.from(item.getElementsByTagName('t')).map(node => node.textContent || '').join(''))
    : [];

  const sheets: XlsxSheet[] = [];
  for (const sheetNode of Array.from(workbook.getElementsByTagName('sheet'))) {
    const name = sheetNode.getAttribute('name') || `Hoja ${sheets.length + 1}`;
    const relationId = sheetNode.getAttribute('r:id') || sheetNode.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
    const target = relationTargets.get(relationId);
    if (!target) continue;
    const sheetXml = await read(target);
    if (sheetXml) sheets.push({ name, rows: parseSheet(sheetXml, sharedStrings) });
  }
  if (!sheets.length) throw new Error('El Excel no contiene hojas de cálculo legibles.');
  return sheets;
}

export function normalizeExcelHeader(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function excelDateToIso(value: string): string {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^\d+(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial > 20_000 && serial < 80_000) {
      const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000);
      return date.toISOString().slice(0, 10);
    }
  }
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}-${String(Number(iso[3])).padStart(2, '0')}`;
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${String(Number(dmy[2])).padStart(2, '0')}-${String(Number(dmy[1])).padStart(2, '0')}`;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
}

export function excelAmount(value: string): number {
  let text = String(value ?? '').trim().replace(/[^0-9,.-]/g, '');
  if (!text) return 0;
  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    if (comma > dot) text = text.replace(/\./g, '').replace(',', '.');
    else text = text.replace(/,/g, '');
  } else if (comma >= 0) {
    const decimals = text.length - comma - 1;
    text = decimals > 0 && decimals <= 2 ? text.replace(',', '.') : text.replace(/,/g, '');
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? Math.round((parsed + Number.EPSILON) * 100) / 100 : Number.NaN;
}
