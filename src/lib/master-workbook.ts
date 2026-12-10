export type MasterIssue = {
  severity: 'critical' | 'warning' | 'info';
  code: string;
  sheet: string;
  row: number | null;
  message: string;
};

export type MasterRow = {
  sheet: string;
  row: number;
  period: string | null;
  concept: string;
  values: Record<string, string | number | boolean | null>;
};

export type MasterMonth = {
  period: string;
  revenueBudget: number;
  revenueActual: number;
  expenseBudget: number;
  expenseActual: number;
  operatingBudget: number;
  operatingActual: number;
  productionBudget: number;
  productionActual: number;
  productionCapacity: number;
  downtimeHours: number;
  plannedHours: number;
  defects: number;
  defectRate: number | null;
  cashEnd: number | null;
  debtEnd: number | null;
};

export type MasterAnalysis = {
  classification: 'stable' | 'financial' | 'operational' | 'mixed' | 'data_quality' | 'insufficient';
  label: string;
  financialFlags: string[];
  operationalFlags: string[];
  criticalIssues: MasterIssue[];
  warnings: MasterIssue[];
  months: MasterMonth[];
  totals: {
    revenueBudget: number;
    revenueActual: number;
    expenseBudget: number;
    expenseActual: number;
    operatingBudget: number;
    operatingActual: number;
    productionBudget: number;
    productionActual: number;
    productionCapacity: number;
    downtimeHours: number;
    plannedHours: number;
    defects: number;
    defectRate: number | null;
    cashEnd: number | null;
    debtEnd: number | null;
  };
  recommendations: string[];
  method: string;
};

export type MasterWorkbookPreview = {
  fileName: string;
  fileSize: number;
  fileSha256: string;
  metadata: {
    company: string;
    sector: string;
    currency: string;
    periodStart: string;
    periodEnd: string;
    description: string;
  };
  rows: MasterRow[];
  analysis: MasterAnalysis;
  issues: MasterIssue[];
  sheetNames: string[];
};

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 2500;
const MAX_UNCOMPRESSED_BYTES = 80 * 1024 * 1024;
const REQUIRED_SHEETS = ['00_Resumen', '01_Ventas', '02_Produccion', '10_Presupuesto_Maestro'];
const DATA_SHEETS = [
  '01_Ventas', '02_Produccion', '03_Materia_Prima', '04_Mano_Obra',
  '05_Costos_Indirectos', '06_Inventarios', '07_Gastos_Operativos',
  '08_Financiamiento', '09_Flujo_Efectivo', '10_Presupuesto_Maestro',
  '11_Indicadores', '12_Supuestos_Riesgos',
];


type XlsxSheet = Array<Array<string | number | boolean | null>>;
type XlsxWorkbook = { SheetNames: string[]; Sheets: Record<string, XlsxSheet> };
type ZipEntry = { name: string; method: number; compressedSize: number; uncompressedSize: number; localOffset: number; flags: number };

function xmlUnescape(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return match;
  });
}

function xmlAttribute(attributes: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = attributes.match(new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(["'])([\\s\\S]*?)\\1`));
  return match ? xmlUnescape(match[2]) : null;
}

function tagBlocks(xml: string, tag: string): Array<{ attributes: string; inner: string }> {
  const safeTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<(?:(?:[A-Za-z_][\\w.-]*):)?${safeTag}\\b([^>]*?)(?:\\s*/>|>([\\s\\S]*?)<\\/(?:(?:[A-Za-z_][\\w.-]*):)?${safeTag}\\s*>)`, 'g');
  const result: Array<{ attributes: string; inner: string }> = [];
  for (const match of xml.matchAll(pattern)) result.push({ attributes: match[1] || '', inner: match[2] || '' });
  return result;
}

function xmlText(xml: string): string {
  return tagBlocks(xml, 't').map(item => xmlUnescape(item.inner.replace(/<[^>]+>/g, ''))).join('');
}

function normalizeZipPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function zipEntries(buffer: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const min = Math.max(0, bytes.length - 65557);
  let endOffset = -1;
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { endOffset = offset; break; }
  }
  if (endOffset < 0) throw new Error('El archivo no contiene una estructura ZIP válida. Usa un libro .xlsx sin protección por contraseña.');
  const disk = view.getUint16(endOffset + 4, true);
  const centralDisk = view.getUint16(endOffset + 6, true);
  const diskEntries = view.getUint16(endOffset + 8, true);
  const totalEntries = view.getUint16(endOffset + 10, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries || totalEntries === 0 || totalEntries === 0xffff || centralOffset === 0xffffffff) {
    throw new Error('El libro utiliza una variante ZIP no compatible. Guarda el archivo nuevamente como .xlsx estándar.');
  }
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let totalUncompressed = 0;
  let offset = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('El directorio interno del libro Excel está incompleto.');
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    if (nameStart + nameLength > view.byteLength) throw new Error('El directorio ZIP contiene un nombre de archivo incompleto.');
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('El libro utiliza ZIP64, que no es necesario para el límite de 10 MB de SIDE.');
    }
    totalUncompressed += uncompressedSize;
    if (uncompressedSize > MAX_UNCOMPRESSED_BYTES || totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('El contenido descomprimido del libro supera el límite seguro de 80 MB. Reduce el tamaño del archivo e inténtalo nuevamente.');
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset, flags });
    offset = nameStart + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function unzipEntry(buffer: ArrayBuffer, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.flags & 1) throw new Error('El libro Excel está cifrado o protegido con contraseña. Quita la protección del archivo antes de importarlo.');
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const offset = entry.localOffset;
  if (offset + 30 > view.byteLength || view.getUint32(offset, true) !== 0x04034b50) throw new Error(`No se pudo leer el contenido ZIP de ${entry.name}.`);
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) throw new Error(`El contenido de ${entry.name} está incompleto.`);
  const compressed = bytes.slice(dataStart, dataEnd);
  let result: Uint8Array;
  if (entry.method === 0) result = compressed;
  else if (entry.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este entorno no admite la lectura de libros Excel comprimidos. Actualiza SIDE o utiliza una versión reciente de Windows.');
    try {
      const stream = new Blob([compressed.buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      result = new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      throw new Error(`No se pudo descomprimir ${entry.name}. Guarda el libro nuevamente desde Excel como .xlsx estándar.`);
    }
  } else throw new Error(`El libro contiene un método de compresión no compatible en ${entry.name}.`);
  if (result.length !== entry.uncompressedSize) throw new Error(`La longitud de ${entry.name} no coincide con el directorio del libro.`);
  return result;
}

function excelColumnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() || '';
  let result = 0;
  for (const char of letters) result = result * 26 + char.charCodeAt(0) - 64;
  return result - 1;
}

function parseWorksheet(xml: string, sharedStrings: string[]): XlsxSheet {
  const matrix: XlsxSheet = [];
  for (const rowBlock of tagBlocks(xml, 'row')) {
    const rowNumber = Number(xmlAttribute(rowBlock.attributes, 'r')) || matrix.length + 1;
    if (rowNumber > MAX_ROWS + 20) break;
    const row: Array<string | number | boolean | null> = [];
    for (const cell of tagBlocks(rowBlock.inner, 'c')) {
      const reference = xmlAttribute(cell.attributes, 'r') || '';
      const column = excelColumnIndex(reference);
      if (column < 0 || column > 100) continue;
      const type = xmlAttribute(cell.attributes, 't') || '';
      const valueTag = tagBlocks(cell.inner, 'v')[0];
      const raw = valueTag ? xmlUnescape(valueTag.inner) : '';
      let value: string | number | boolean | null = null;
      if (type === 'inlineStr') value = xmlText(cell.inner);
      else if (type === 's') {
        const stringIndex = Number(raw);
        value = Number.isInteger(stringIndex) ? (sharedStrings[stringIndex] ?? null) : null;
      } else if (type === 'b') value = raw === '1';
      else if (type === 'str' || type === 'e') value = raw || null;
      else if (raw !== '') {
        const numeric = Number(raw);
        value = Number.isFinite(numeric) ? numeric : raw;
      }
      row[column] = value;
    }
    if (row.some(value => value !== null && value !== undefined && value !== '')) {
      Object.defineProperty(row, '__sideRowNumber', { value: rowNumber, enumerable: false });
      matrix.push(row);
    }
  }
  return matrix;
}

async function readXlsxWorkbook(buffer: ArrayBuffer): Promise<XlsxWorkbook> {
  const entries = zipEntries(buffer);
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  const decoder = new TextDecoder('utf-8');
  const readText = async (name: string): Promise<string> => {
    const entry = byName.get(name);
    if (!entry) throw new Error(`El libro no contiene el componente obligatorio ${name}.`);
    return decoder.decode(await unzipEntry(buffer, entry));
  };
  const workbookXml = await readText('xl/workbook.xml');
  const relationshipsXml = await readText('xl/_rels/workbook.xml.rels');
  const relationships = new Map<string, string>();
  for (const relation of tagBlocks(relationshipsXml, 'Relationship')) {
    const id = xmlAttribute(relation.attributes, 'Id');
    const target = xmlAttribute(relation.attributes, 'Target');
    if (id && target) relationships.set(id, normalizeZipPath(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
  }
  let sharedStrings: string[] = [];
  const sharedEntry = byName.get('xl/sharedStrings.xml');
  if (sharedEntry) {
    const sharedXml = decoder.decode(await unzipEntry(buffer, sharedEntry));
    sharedStrings = tagBlocks(sharedXml, 'si').map(item => xmlText(item.inner));
  }
  const workbook: XlsxWorkbook = { SheetNames: [], Sheets: {} };
  for (const sheet of tagBlocks(workbookXml, 'sheet')) {
    const name = xmlAttribute(sheet.attributes, 'name');
    const relationId = xmlAttribute(sheet.attributes, 'r:id');
    const path = relationId ? relationships.get(relationId) : null;
    if (!name || !path) continue;
    const entry = byName.get(path);
    if (!entry) throw new Error(`No se encontró el contenido de la hoja ${name}.`);
    const sheetXml = decoder.decode(await unzipEntry(buffer, entry));
    workbook.SheetNames.push(name);
    workbook.Sheets[name] = parseWorksheet(sheetXml, sharedStrings);
  }
  if (!workbook.SheetNames.length) throw new Error('No se encontraron hojas válidas en el libro Excel.');
  return workbook;
}

function sheetToJson(sheet: XlsxSheet): Array<Record<string, any>> {
  if (!sheet.length) return [];
  const headers = sheet[0].map(value => String(value ?? '').trim());
  const result: Array<Record<string, any>> = [];
  for (let index = 1; index < sheet.length; index += 1) {
    const source = sheet[index];
    const row: Record<string, any> = { __sideRowNumber: Number((source as any).__sideRowNumber) || index + 1 };
    headers.forEach((header, column) => { if (header) row[header] = source[column] ?? null; });
    if (Object.entries(row).some(([key, value]) => key !== '__sideRowNumber' && value !== null && value !== '')) result.push(row);
  }
  return result;
}

function normalizeKey(input: unknown): string {
  return String(input ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function toSerializable(value: any): string | number | boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('result' in value) return toSerializable(value.result);
    if ('text' in value && typeof value.text === 'string') return value.text;
    if ('richText' in value && Array.isArray(value.richText)) return value.richText.map((part: any) => part.text || '').join('');
    return JSON.stringify(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value).trim();
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).trim().replace(/[,$\s]/g, '').replace(/\((.*)\)/, '-$1');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function excelSerialPeriod(value: number): string | null {
  if (!Number.isFinite(value) || value <= 0 || value > 100000) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function asPeriod(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
  }
  const text = String(value ?? '').trim();
  const match = text.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (match) {
    const month = Number(match[2]);
    if (month >= 1 && month <= 12) return `${match[1]}-${String(month).padStart(2, '0')}`;
  }
  if (typeof value === 'number' && value > 20000 && value < 80000) return excelSerialPeriod(value);
  return null;
}

function pick(row: Record<string, any>, ...keys: string[]): any {
  for (const key of keys) {
    const value = row[normalizeKey(key)];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
}

function number(row: Record<string, any>, ...keys: string[]): number | null {
  return asNumber(pick(row, ...keys));
}

function collectSheetRows(workbook: XlsxWorkbook, sheetName: string, issues: MasterIssue[]): MasterRow[] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const values = sheetToJson(sheet);
  const output: MasterRow[] = [];
  values.forEach((source, index) => {
    const rowNumber = Number(source.__sideRowNumber) || index + 2;
    const normalized: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(source)) {
      if (key !== '__sideRowNumber') normalized[normalizeKey(key)] = toSerializable(value);
    }
    if (!Object.values(normalized).some(value => value !== null && value !== '')) return;
    const periodValue = pick(normalized, 'Periodo', 'Period', 'Mes');
    const period = periodValue === null ? null : asPeriod(periodValue);
    const concept = String(pick(normalized, 'Producto', 'Material', 'Area', 'Área', 'Concepto', 'Categoria', 'Categoría', 'Articulo', 'Artículo', 'Indicador', 'Factor') ?? sheetName).trim();
    if (DATA_SHEETS.indexOf(sheetName) < 9 && !period) {
      issues.push({ severity: 'critical', code: 'INVALID_PERIOD', sheet: sheetName, row: rowNumber, message: 'El periodo debe tener formato AAAA-MM o una fecha válida.' });
    }
    output.push({ sheet: sheetName, row: rowNumber, period, concept: concept || sheetName, values: normalized });
  });
  return output;
}

function readMetadata(workbook: XlsxWorkbook, issues: MasterIssue[]) {
  const sheet = workbook.Sheets['00_Resumen'];
  const rows = sheet ? sheetToJson(sheet) : [];
  const map: Record<string, any> = {};
  for (const row of rows) {
    const key = normalizeKey(row.Campo ?? row.campo ?? row.Campo_ ?? '');
    if (key) map[key] = toSerializable(row.Valor ?? row.valor ?? row.Value ?? row.value);
  }
  const metadata = {
    company: String(map.empresa || map.nombre_de_la_empresa || '').trim(),
    sector: String(map.sector || map.industria || '').trim(),
    currency: String(map.moneda || 'MXN').trim().toUpperCase(),
    periodStart: asPeriod(map.periodo_inicio || map.periodo_de_inicio || map.inicio) || '',
    periodEnd: asPeriod(map.periodo_fin || map.periodo_de_fin || map.fin) || '',
    description: String(map.descripcion || map.descripcion_de_la_empresa || '').trim(),
  };
  if (!metadata.company) issues.push({ severity: 'critical', code: 'MISSING_COMPANY', sheet: '00_Resumen', row: null, message: 'Falta el nombre de la empresa.' });
  if (!metadata.sector) issues.push({ severity: 'critical', code: 'MISSING_SECTOR', sheet: '00_Resumen', row: null, message: 'Falta el sector empresarial.' });
  if (!/^[A-Z]{3}$/.test(metadata.currency)) issues.push({ severity: 'critical', code: 'INVALID_CURRENCY', sheet: '00_Resumen', row: null, message: 'La moneda debe ser un código de tres letras, por ejemplo MXN, USD o EUR.' });
  if (!metadata.periodStart || !metadata.periodEnd || metadata.periodEnd < metadata.periodStart) {
    issues.push({ severity: 'critical', code: 'INVALID_RANGE', sheet: '00_Resumen', row: null, message: 'El periodo inicial y final deben existir y formar un intervalo válido.' });
  }
  return metadata;
}

function sumFor(rows: MasterRow[], sheet: string, period: string, field: string): number {
  return rows.filter(row => row.sheet === sheet && row.period === period)
    .reduce((total, row) => total + (number(row.values, field) ?? 0), 0);
}

function buildAnalysis(rows: MasterRow[], issues: MasterIssue[], metadata: MasterWorkbookPreview['metadata']): MasterAnalysis {
  const periods = [...new Set(rows.map(row => row.period).filter((value): value is string => !!value))].sort();
  const financialFlags: string[] = [];
  const operationalFlags: string[] = [];
  const months: MasterMonth[] = periods.map(period => {
    const salesRows = rows.filter(row => row.sheet === '01_Ventas' && row.period === period);
    const revenueBudget = salesRows.reduce((total, row) => total + (number(row.values, 'Ingresos presupuestados') ?? ((number(row.values, 'Unidades presupuestadas') ?? 0) * (number(row.values, 'Precio presupuestado') ?? 0))), 0);
    const revenueActual = salesRows.reduce((total, row) => total + (number(row.values, 'Ingresos reales') ?? ((number(row.values, 'Unidades reales') ?? 0) * (number(row.values, 'Precio real') ?? 0))), 0);

    const opExRows = rows.filter(row => row.sheet === '07_Gastos_Operativos' && row.period === period);
    const indirectRows = rows.filter(row => row.sheet === '05_Costos_Indirectos' && row.period === period);
    const materialRows = rows.filter(row => row.sheet === '03_Materia_Prima' && row.period === period);
    const laborRows = rows.filter(row => row.sheet === '04_Mano_Obra' && row.period === period);
    const financingRows = rows.filter(row => row.sheet === '08_Financiamiento' && row.period === period);

    const materialBudget = materialRows.reduce((total, row) => total + ((number(row.values, 'Consumo presupuestado') ?? number(row.values, 'Consumo') ?? 0) * (number(row.values, 'Costo unitario presupuestado') ?? 0)), 0);
    const materialActual = materialRows.reduce((total, row) => total + ((number(row.values, 'Consumo real') ?? number(row.values, 'Consumo') ?? 0) * (number(row.values, 'Costo unitario real') ?? number(row.values, 'Costo unitario presupuestado') ?? 0)), 0);
    const laborBudget = laborRows.reduce((total, row) => total + ((number(row.values, 'Horas presupuestadas') ?? 0) * (number(row.values, 'Tarifa hora presupuestada') ?? 0)), 0);
    const laborActual = laborRows.reduce((total, row) => total + ((number(row.values, 'Horas reales') ?? 0) * (number(row.values, 'Tarifa hora real') ?? number(row.values, 'Tarifa hora presupuestada') ?? 0)), 0);
    const indirectBudget = indirectRows.reduce((total, row) => total + (number(row.values, 'Presupuesto') ?? 0), 0);
    const indirectActual = indirectRows.reduce((total, row) => total + (number(row.values, 'Real') ?? 0), 0);
    const opExBudget = opExRows.reduce((total, row) => total + (number(row.values, 'Presupuesto') ?? 0), 0);
    const opExActual = opExRows.reduce((total, row) => total + (number(row.values, 'Real') ?? 0), 0);
    const interestBudget = financingRows.reduce((total, row) => total + (number(row.values, 'Intereses presupuestados') ?? 0), 0);
    const interestActual = financingRows.reduce((total, row) => total + (number(row.values, 'Intereses reales') ?? 0), 0);
    const expenseBudget = materialBudget + laborBudget + indirectBudget + opExBudget + interestBudget;
    const expenseActual = materialActual + laborActual + indirectActual + opExActual + interestActual;

    const productionRows = rows.filter(row => row.sheet === '02_Produccion' && row.period === period);
    const productionBudget = productionRows.reduce((total, row) => total + (number(row.values, 'Produccion presupuestada unidades') ?? number(row.values, 'Producción presupuestada (unidades)') ?? 0), 0);
    const productionActual = productionRows.reduce((total, row) => total + (number(row.values, 'Produccion real unidades') ?? number(row.values, 'Producción real (unidades)') ?? 0), 0);
    const productionCapacity = productionRows.reduce((total, row) => total + (number(row.values, 'Capacidad disponible unidades') ?? number(row.values, 'Capacidad disponible (unidades)') ?? 0), 0);
    const downtimeHours = productionRows.reduce((total, row) => total + (number(row.values, 'Horas de paro') ?? 0), 0);
    const plannedHours = productionRows.reduce((total, row) => total + (number(row.values, 'Horas disponibles') ?? number(row.values, 'Horas presupuestadas') ?? 0), 0);
    const defects = productionRows.reduce((total, row) => total + (number(row.values, 'Unidades defectuosas') ?? 0), 0);
    const defectRate = productionActual > 0 ? defects / productionActual : null;

    const cashRows = rows.filter(row => row.sheet === '09_Flujo_Efectivo' && row.period === period);
    const cashEndValues = cashRows.map(row => number(row.values, 'Saldo final real')).filter((v): v is number => v !== null);
    const cashEnd = cashEndValues.length ? cashEndValues.reduce((a, b) => a + b, 0) : null;
    const debtRows = rows.filter(row => row.sheet === '08_Financiamiento' && row.period === period);
    const debtEndValues = debtRows.map(row => number(row.values, 'Saldo deuda final')).filter((v): v is number => v !== null);
    const debtEnd = debtEndValues.length ? debtEndValues.reduce((a, b) => a + b, 0) : null;

    return {
      period, revenueBudget, revenueActual, expenseBudget, expenseActual,
      operatingBudget: revenueBudget - expenseBudget,
      operatingActual: revenueActual - expenseActual,
      productionBudget, productionActual, productionCapacity,
      downtimeHours, plannedHours, defects, defectRate, cashEnd, debtEnd,
    };
  });

  for (const month of months) {
    if (month.revenueBudget > 0 && month.revenueActual < month.revenueBudget * 0.9) {
      financialFlags.push(`${month.period}: ingresos reales más de 10% debajo del presupuesto.`);
    }
    if (month.expenseBudget > 0 && month.expenseActual > month.expenseBudget * 1.1) {
      financialFlags.push(`${month.period}: costos y gastos analizados más de 10% sobre el presupuesto.`);
    }
    if (month.cashEnd !== null && month.cashEnd < 0) financialFlags.push(`${month.period}: saldo final de efectivo negativo.`);
    if (month.productionBudget > 0 && month.productionActual < month.productionBudget * 0.9) {
      operationalFlags.push(`${month.period}: producción real más de 10% debajo del plan.`);
    }
    if (month.plannedHours > 0 && month.downtimeHours / month.plannedHours > 0.1) {
      operationalFlags.push(`${month.period}: horas de paro superiores al 10% de las horas disponibles.`);
    }
    if (month.defectRate !== null && month.defectRate > 0.05) {
      operationalFlags.push(`${month.period}: unidades defectuosas superiores al 5% de la producción real.`);
    }
  }

  const criticalIssues = issues.filter(issue => issue.severity === 'critical');
  const warnings = issues.filter(issue => issue.severity !== 'critical');
  const hasRows = rows.length > 0;
  const classification: MasterAnalysis['classification'] = criticalIssues.length
    ? 'data_quality'
    : !hasRows || !months.length
      ? 'insufficient'
      : financialFlags.length && operationalFlags.length
        ? 'mixed'
        : financialFlags.length
          ? 'financial'
          : operationalFlags.length
            ? 'operational'
            : 'stable';
  const labelMap: Record<MasterAnalysis['classification'], string> = {
    stable: 'Sin desviaciones críticas detectadas',
    financial: 'Señales de presión financiera',
    operational: 'Señales de ineficiencia operativa',
    mixed: 'Señales combinadas: finanzas y operaciones',
    data_quality: 'Inconsistencias que requieren validación',
    insufficient: 'Información insuficiente para clasificar',
  };
  const totals = months.reduce((sum, month) => ({
    revenueBudget: sum.revenueBudget + month.revenueBudget,
    revenueActual: sum.revenueActual + month.revenueActual,
    expenseBudget: sum.expenseBudget + month.expenseBudget,
    expenseActual: sum.expenseActual + month.expenseActual,
    operatingBudget: sum.operatingBudget + month.operatingBudget,
    operatingActual: sum.operatingActual + month.operatingActual,
    productionBudget: sum.productionBudget + month.productionBudget,
    productionActual: sum.productionActual + month.productionActual,
    productionCapacity: sum.productionCapacity + month.productionCapacity,
    downtimeHours: sum.downtimeHours + month.downtimeHours,
    plannedHours: sum.plannedHours + month.plannedHours,
    defects: sum.defects + month.defects,
    cashEnd: month.cashEnd ?? sum.cashEnd,
    debtEnd: month.debtEnd ?? sum.debtEnd,
  }), { revenueBudget: 0, revenueActual: 0, expenseBudget: 0, expenseActual: 0, operatingBudget: 0, operatingActual: 0, productionBudget: 0, productionActual: 0, productionCapacity: 0, downtimeHours: 0, plannedHours: 0, defects: 0, cashEnd: null as number | null, debtEnd: null as number | null });
  const defectRate = totals.productionActual > 0 ? totals.defects / totals.productionActual : null;
  const recommendations: string[] = classification === 'financial'
    ? ['Revisar cobranza, calendario de pagos y compromisos de corto plazo.', 'Identificar categorías que explican las desviaciones de gasto.', 'Preparar una proyección de caja basada en cobros y pagos documentados.']
    : classification === 'operational'
      ? ['Analizar causas de paro y capacidad efectiva por periodo.', 'Revisar consumo de materiales y tasa de defectos por producto.', 'Contrastar horas reales, estándar de producción y entregas.']
      : classification === 'mixed'
        ? ['Priorizar la liquidez y proteger las operaciones esenciales.', 'Separar costos incrementales de ineficiencias operativas.', 'Evaluar alternativas antes de reducir recursos críticos.']
        : classification === 'data_quality'
          ? ['Corregir y confirmar los registros marcados antes de emitir un diagnóstico empresarial.', 'Conservar el archivo original y documentar los ajustes realizados.']
          : classification === 'insufficient'
            ? ['Completar los periodos y áreas necesarios antes de emitir una clasificación.']
            : ['Mantener el seguimiento mensual y comparar resultados reales contra presupuesto.', 'Documentar cambios relevantes en costos, capacidad y demanda.'];

  return {
    classification, label: labelMap[classification], financialFlags: [...new Set(financialFlags)],
    operationalFlags: [...new Set(operationalFlags)], criticalIssues, warnings, months,
    totals: { ...totals, defectRate }, recommendations,
    method: 'Diagnóstico descriptivo basado en reglas y relaciones aritméticas del archivo. No demuestra causalidad ni constituye un pronóstico estadístico validado.',
  };
}

export async function parseMasterWorkbook(file: File): Promise<MasterWorkbookPreview> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('El archivo debe tener formato .xlsx. Los archivos XLSM y XLS antiguos no están admitidos.');
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw new Error('El archivo debe pesar entre 1 byte y 10 MB.');
  const buffer = await file.arrayBuffer();
  const workbook = await readXlsxWorkbook(buffer);
  if (workbook.SheetNames.length > 14) throw new Error('El libro contiene más de 14 hojas. Revisa la plantilla SIDE y elimina hojas adicionales.');
  const issues: MasterIssue[] = [];
  const missing = REQUIRED_SHEETS.filter(name => !workbook.Sheets[name]);
  for (const sheet of missing) issues.push({ severity: 'critical', code: 'MISSING_SHEET', sheet, row: null, message: `Falta la hoja obligatoria ${sheet}.` });
  const metadata = readMetadata(workbook, issues);
  const rows = DATA_SHEETS.flatMap(name => collectSheetRows(workbook, name, issues));
  if (rows.length > MAX_ROWS) throw new Error(`El libro contiene ${rows.length} filas de datos; el máximo admitido es ${MAX_ROWS}.`);
  const hasBusinessInputs = rows.some(row => {
    if (!['01_Ventas', '02_Produccion', '03_Materia_Prima', '04_Mano_Obra', '05_Costos_Indirectos', '06_Inventarios', '07_Gastos_Operativos', '08_Financiamiento', '09_Flujo_Efectivo', '11_Indicadores'].includes(row.sheet)) return false;
    return Object.entries(row.values).some(([key, value]) => {
      if (value === null || value === '' || value === 0) return false;
      if (['periodo', 'observaciones', 'fuente'].includes(key)) return false;
      return typeof value === 'number' || (typeof value === 'string' && value.trim().length > 0);
    });
  });
  if (!hasBusinessInputs) {
    issues.push({ severity: 'critical', code: 'NO_BUSINESS_DATA', sheet: '01_Ventas', row: null, message: 'El libro no contiene datos empresariales de entrada. Completa al menos una hoja de detalle antes de importar la plantilla.' });
  }

  const duplicateKeys = new Set<string>();
  for (const row of rows) {
    if (row.period && (row.period < metadata.periodStart || row.period > metadata.periodEnd)) {
      issues.push({ severity: 'warning', code: 'PERIOD_OUTSIDE_RANGE', sheet: row.sheet, row: row.row, message: `El periodo ${row.period} está fuera del intervalo declarado.` });
    }
    const key = `${row.sheet}|${row.period || ''}|${normalizeKey(row.concept)}`;
    if (duplicateKeys.has(key)) issues.push({ severity: 'warning', code: 'POSSIBLE_DUPLICATE', sheet: row.sheet, row: row.row, message: `Hay más de una fila para ${row.concept} en ${row.period || 'el mismo contexto'}. Verifica si son conceptos distintos.` });
    duplicateKeys.add(key);
  }

  for (const row of rows.filter(item => item.sheet === '02_Produccion')) {
    const produced = number(row.values, 'Produccion real unidades', 'Producción real (unidades)');
    const capacity = number(row.values, 'Capacidad disponible unidades', 'Capacidad disponible (unidades)');
    const defects = number(row.values, 'Unidades defectuosas');
    if (produced !== null && capacity !== null && produced > capacity) {
      issues.push({ severity: 'critical', code: 'PRODUCTION_EXCEEDS_CAPACITY', sheet: row.sheet, row: row.row, message: `La producción (${produced}) supera la capacidad disponible (${capacity}). Confirma unidades, periodo y capacidad.` });
    }
    if (produced !== null && defects !== null && defects > produced) {
      issues.push({ severity: 'critical', code: 'DEFECTS_EXCEED_PRODUCTION', sheet: row.sheet, row: row.row, message: 'Las unidades defectuosas superan la producción real.' });
    }
  }
  for (const row of rows.filter(item => item.sheet === '03_Materia_Prima')) {
    const opening = number(row.values, 'Inventario inicial');
    const purchases = number(row.values, 'Compras');
    const consumption = number(row.values, 'Consumo real', 'Consumo');
    const adjustments = number(row.values, 'Ajustes') ?? 0;
    const closing = number(row.values, 'Inventario final');
    if ([opening, purchases, consumption, closing].every(value => value !== null)) {
      const expected = opening! + purchases! - consumption! + adjustments;
      if (Math.abs(expected - closing!) > 0.01) issues.push({ severity: 'warning', code: 'MATERIAL_STOCK_MISMATCH', sheet: row.sheet, row: row.row, message: `El inventario final (${closing}) no coincide con inicial + compras - consumo + ajustes (${expected.toFixed(2)}).` });
      if (closing! < 0) issues.push({ severity: 'critical', code: 'NEGATIVE_MATERIAL_STOCK', sheet: row.sheet, row: row.row, message: 'El inventario final de materia prima es negativo.' });
    }
  }
  for (const row of rows.filter(item => item.sheet === '06_Inventarios')) {
    const opening = number(row.values, 'Inventario inicial');
    const entries = number(row.values, 'Entradas') ?? 0;
    const outputs = number(row.values, 'Salidas') ?? 0;
    const closing = number(row.values, 'Inventario final');
    if (closing !== null && closing < 0) {
      issues.push({ severity: 'critical', code: 'NEGATIVE_INVENTORY', sheet: row.sheet, row: row.row, message: 'El inventario final es negativo.' });
    }
    if (opening !== null && closing !== null) {
      const expected = opening + entries - outputs;
      if (Math.abs(expected - closing) > 0.01) {
        issues.push({ severity: 'warning', code: 'INVENTORY_ROLL_FORWARD_MISMATCH', sheet: row.sheet, row: row.row, message: `El inventario final (${closing}) no coincide con inicial + entradas - salidas (${expected.toFixed(2)}).` });
      }
    }
  }
  for (const row of rows.filter(item => item.sheet === '09_Flujo_Efectivo')) {
    const opening = number(row.values, 'Saldo inicial');
    const collections = number(row.values, 'Cobros') ?? 0;
    const otherIncome = number(row.values, 'Otros ingresos') ?? 0;
    const debtReceived = number(row.values, 'Deuda recibida') ?? 0;
    const supplierPayments = number(row.values, 'Pago proveedores') ?? 0;
    const payroll = number(row.values, 'Nomina pagada', 'Nómina pagada') ?? 0;
    const opEx = number(row.values, 'Gastos operativos pagados') ?? 0;
    const debtPaid = number(row.values, 'Deuda pagada') ?? 0;
    const closing = number(row.values, 'Saldo final real');
    if (opening !== null && closing !== null) {
      const expected = opening + collections + otherIncome + debtReceived - supplierPayments - payroll - opEx - debtPaid;
      if (Math.abs(expected - closing) > 1) issues.push({ severity: 'warning', code: 'CASH_FLOW_MISMATCH', sheet: row.sheet, row: row.row, message: `El saldo final real (${closing}) no coincide con el flujo calculado (${expected.toFixed(2)}). Verifica otros movimientos y el periodo.` });
    }
  }
  for (const row of rows.filter(item => item.sheet === '08_Financiamiento')) {
    const opening = number(row.values, 'Saldo deuda inicial');
    const newDebt = number(row.values, 'Deuda nueva') ?? 0;
    const paid = number(row.values, 'Principal pagado') ?? 0;
    const closing = number(row.values, 'Saldo deuda final');
    if (opening !== null && closing !== null) {
      const expected = opening + newDebt - paid;
      if (Math.abs(expected - closing) > 1) issues.push({ severity: 'warning', code: 'DEBT_BALANCE_MISMATCH', sheet: row.sheet, row: row.row, message: `El saldo de deuda final (${closing}) no coincide con saldo inicial + nueva deuda - principal pagado (${expected.toFixed(2)}).` });
      if (closing < 0) issues.push({ severity: 'critical', code: 'NEGATIVE_DEBT_BALANCE', sheet: row.sheet, row: row.row, message: 'El saldo de deuda final no puede ser negativo sin una explicación contable.' });
    }
  }
  // Reconciliar las cifras del presupuesto maestro contra las hojas de detalle.
  const periodsInDetail = [...new Set(rows.filter(row => row.sheet !== '10_Presupuesto_Maestro' && row.period).map(row => row.period as string))];
  for (const period of periodsInDetail) {
    const masterRows = rows.filter(row => row.sheet === '10_Presupuesto_Maestro' && row.period === period);
    const revenueMaster = masterRows.filter(row => String(pick(row.values, 'Naturaleza') ?? '').toLowerCase() === 'ingreso');
    const expenseMaster = masterRows.filter(row => String(pick(row.values, 'Naturaleza') ?? '').toLowerCase() === 'gasto');
    if (revenueMaster.length === 0) {
      issues.push({ severity: 'critical', code: 'MASTER_REVENUE_MISSING', sheet: '10_Presupuesto_Maestro', row: null, message: `Falta la línea de ingresos del presupuesto maestro para ${period}.` });
    }
    const masterRevenueBudget = revenueMaster.reduce((sum, row) => sum + (number(row.values, 'Presupuesto') ?? 0), 0);
    const masterRevenueActual = revenueMaster.reduce((sum, row) => sum + (number(row.values, 'Real') ?? 0), 0);
    const detailSales = rows.filter(row => row.sheet === '01_Ventas' && row.period === period);
    const detailRevenueBudget = detailSales.reduce((sum, row) => sum + (number(row.values, 'Ingresos presupuestados') ?? ((number(row.values, 'Unidades presupuestadas') ?? 0) * (number(row.values, 'Precio presupuestado') ?? 0))), 0);
    const detailRevenueActual = detailSales.reduce((sum, row) => sum + (number(row.values, 'Ingresos reales') ?? ((number(row.values, 'Unidades reales') ?? 0) * (number(row.values, 'Precio real') ?? 0))), 0);
    if (revenueMaster.length && (Math.abs(masterRevenueBudget - detailRevenueBudget) > 1 || Math.abs(masterRevenueActual - detailRevenueActual) > 1)) {
      issues.push({ severity: 'warning', code: 'MASTER_REVENUE_MISMATCH', sheet: '10_Presupuesto_Maestro', row: null, message: `Los ingresos del presupuesto maestro no coinciden con la hoja de ventas para ${period}.` });
    }
    if (expenseMaster.length) {
      const masterExpenseBudget = expenseMaster.reduce((sum, row) => sum + (number(row.values, 'Presupuesto') ?? 0), 0);
      const masterExpenseActual = expenseMaster.reduce((sum, row) => sum + (number(row.values, 'Real') ?? 0), 0);
      const detailMonth = buildAnalysis(rows, [], metadata).months.find(item => item.period === period);
      if (detailMonth && (Math.abs(masterExpenseBudget - detailMonth.expenseBudget) > 1 || Math.abs(masterExpenseActual - detailMonth.expenseActual) > 1)) {
        issues.push({ severity: 'warning', code: 'MASTER_EXPENSE_MISMATCH', sheet: '10_Presupuesto_Maestro', row: null, message: `Los costos y gastos del presupuesto maestro no coinciden con las hojas de detalle para ${period}.` });
      }
    }
  }

  // Comprobar continuidad mensual de efectivo y deuda cuando el periodo es consecutivo.
  const cashByPeriod = rows.filter(row => row.sheet === '09_Flujo_Efectivo' && row.period).sort((a, b) => String(a.period).localeCompare(String(b.period)));
  for (let index = 1; index < cashByPeriod.length; index += 1) {
    const previousClosing = number(cashByPeriod[index - 1].values, 'Saldo final real');
    const currentOpening = number(cashByPeriod[index].values, 'Saldo inicial');
    if (previousClosing !== null && currentOpening !== null && Math.abs(previousClosing - currentOpening) > 1) {
      issues.push({ severity: 'warning', code: 'CASH_PERIOD_CONTINUITY', sheet: '09_Flujo_Efectivo', row: cashByPeriod[index].row, message: `El saldo inicial de ${cashByPeriod[index].period} no coincide con el saldo final del periodo anterior.` });
    }
  }
  const debtByPeriod = rows.filter(row => row.sheet === '08_Financiamiento' && row.period).sort((a, b) => String(a.period).localeCompare(String(b.period)));
  for (let index = 1; index < debtByPeriod.length; index += 1) {
    const previousClosing = number(debtByPeriod[index - 1].values, 'Saldo deuda final');
    const currentOpening = number(debtByPeriod[index].values, 'Saldo deuda inicial');
    if (previousClosing !== null && currentOpening !== null && Math.abs(previousClosing - currentOpening) > 1) {
      issues.push({ severity: 'warning', code: 'DEBT_PERIOD_CONTINUITY', sheet: '08_Financiamiento', row: debtByPeriod[index].row, message: `El saldo inicial de deuda de ${debtByPeriod[index].period} no coincide con el saldo final del periodo anterior.` });
    }
  }

  const allowedSheets = ['00_Resumen', ...DATA_SHEETS];
  workbook.SheetNames.filter(name => !allowedSheets.includes(name)).forEach(name => {
    issues.push({ severity: 'info', code: 'IGNORED_SHEET', sheet: name, row: null, message: 'Esta hoja no forma parte de la estructura estándar y no se importará.' });
  });
  if (rows.length === 0) issues.push({ severity: 'critical', code: 'EMPTY_WORKBOOK', sheet: 'General', row: null, message: 'No hay filas de datos para analizar.' });

  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const fileSha256 = Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, '0')).join('');
  const analysis = buildAnalysis(rows, issues, metadata);
  return { fileName: file.name, fileSize: file.size, fileSha256, metadata, rows, analysis, issues, sheetNames: workbook.SheetNames };
}
