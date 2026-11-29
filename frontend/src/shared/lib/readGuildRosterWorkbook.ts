import type { Cell, Workbook } from 'exceljs';

export interface ImportRow {
  line: number;
  member_id?: string;
  name?: string;
  classes?: string;
  guild_tags?: string;
  cell_error?: string;
}

const columns = {
  'имя': 'name',
  'ник': 'name',
  'id участника': 'member_id',
  'классы': 'classes',
  'теги гильдии': 'guild_tags',
} as const;

function cellText(cell: Cell): string {
  const value = cell.value;
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (typeof value === 'object' && 'richText' in value) {
    return value.richText.map(({ text }) => text).join('').trim();
  }
  throw new Error('Замените формулу или специальное значение текстом.');
}

export function readGuildRosterWorkbook(workbook: Workbook): ImportRow[] {
  const sheet = workbook.getWorksheet('Состав') ?? workbook.worksheets[0];
  if (!sheet) throw new Error('В книге нет листов.');
  const headers = new Map<number, typeof columns[keyof typeof columns]>();
  sheet.getRow(1).eachCell((cell, position) => {
    const label = cellText(cell).toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(columns, label)) return;
    const key = columns[label as keyof typeof columns];
    if ([...headers.values()].includes(key)) throw new Error('В заголовке повторяется колонка «' + label + '».');
    headers.set(position, key);
  });
  if (![...headers.values()].includes('name')) throw new Error('Нужна колонка «Имя» в первой строке.');
  const rows: ImportRow[] = [];
  sheet.eachRow((row, line) => {
    if (line === 1) return;
    const entry: ImportRow = { line };
    for (const [position, field] of headers) {
      try {
        entry[field] = cellText(row.getCell(position));
      } catch (e) {
        entry.cell_error = e instanceof Error ? e.message : 'Ошибка ячейки.';
      }
    }
    if (Object.entries(entry).some(([key, value]) => key !== 'line' && value)) rows.push(entry);
    if (rows.length > 500) throw new Error('За раз можно импортировать до 500 строк.');
  });
  if (!rows.length) throw new Error('В таблице нет участников.');
  return rows;
}

export async function readGuildRosterFile(file: File): Promise<ImportRow[]> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Выберите книгу Excel в формате .xlsx.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Максимальный размер файла — 5 МБ.');
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  return readGuildRosterWorkbook(workbook);
}
