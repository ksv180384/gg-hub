import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { linkExternalAttendance, matchRosterNickname } from '../src/pages/guilds/[id]/events/attendance.ts';

test('manual attendance reconciliation preserves overrides and rejects a different name or duplicate visit', () => {
  const row = { external_name: 'Лиса', character_id: null, dkp_points_override: 7 };
  const attendance = [row];
  const member = { name: 'лиса', character_id: 9, dkp_coefficient: 2 };
  const linked = linkExternalAttendance(attendance, row, member);
  assert.deepEqual(linked, [{ external_name: null, character_id: 9, dkp_points_override: 7, dkp_coefficient: 2 }]);
  assert.equal(row.character_id, null);
  assert.equal(linkExternalAttendance(attendance, row, { ...member, name: 'Ворон' }), attendance);
  const duplicate = [...linked, row];
  assert.equal(linkExternalAttendance(duplicate, row, member), duplicate);
});

test('attendance by nickname only assigns an unambiguous roster member', () => {
  const fox = { name: 'Лиса', id: 1 };
  assert.equal(matchRosterNickname([fox], ' ЛИСА ').member, fox);
  assert.deepEqual(matchRosterNickname([fox, { name: 'лиса', id: 2 }], 'Лиса'), { member: undefined, ambiguous: true });
  assert.deepEqual(matchRosterNickname([fox], 'Гость'), { member: undefined, ambiguous: false });
});
import { readGuildRosterFile, readGuildRosterWorkbook } from '../src/shared/lib/readGuildRosterWorkbook.ts';

test('reads a real XLSX roster in export format and keeps source row numbers', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Описание');
  const sheet = book.addWorksheet('Состав');
  sheet.addRow(['Имя', 'Роль', 'Классы', 'Общие теги', 'Теги гильдии', 'ID участника']);
  sheet.getRow(3).values = ['  Лиса  ', 'Лидер', 'Маг', 'Личный', 'Рейд', 42];
  const buffer = await book.xlsx.writeBuffer();
  const rows = await readGuildRosterFile(new File([buffer], 'Состав.xlsx'));
  assert.deepEqual(rows, [{ line: 3, name: 'Лиса', classes: 'Маг', guild_tags: 'Рейд', member_id: '42' }]);
});

test('supports a one-column workbook and reports a formula in its own row', () => {
  const sheet = new ExcelJS.Workbook().addWorksheet('Sheet1');
  sheet.addRow(['Ник']);
  sheet.addRow(['Лиса']);
  sheet.addRow([{ formula: 'A2', result: 'Лиса' }]);
  const [fox, formula] = readGuildRosterWorkbook(sheet.workbook);
  assert.deepEqual(fox, { line: 2, name: 'Лиса' });
  assert.equal(formula.line, 3);
  assert.match(formula.cell_error, /формулу/);
});

test('rejects missing name column and duplicate headers', () => {
  const sheet = new ExcelJS.Workbook().addWorksheet('Состав');
  sheet.addRow(['Классы']);
  assert.throws(() => readGuildRosterWorkbook(sheet.workbook), /колонка «Имя»/);
  sheet.getRow(1).values = ['Имя', 'Ник'];
  assert.throws(() => readGuildRosterWorkbook(sheet.workbook), /повторяется/);
});
