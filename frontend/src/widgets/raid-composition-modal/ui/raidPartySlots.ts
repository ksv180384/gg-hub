// Existing compositions number slots down 50-row columns, and parties across 20 columns.
const columnHeight = 50;
export const raidBoardColumns = 20;
const pageSize = columnHeight * raidBoardColumns;

export function groupsPerPage(partySize: number): number {
  return Math.ceil(columnHeight / partySize) * raidBoardColumns;
}

export function groupForSlot(slot: number, partySize: number): number {
  const page = Math.floor(slot / pageSize);
  const column = Math.floor((slot % pageSize) / columnHeight);
  const block = Math.floor((slot % columnHeight) / partySize);
  return page * groupsPerPage(partySize) + block * raidBoardColumns + column + 1;
}

export function slotsInGroup(group: number, partySize: number): number[] {
  const index = (group - 1) % groupsPerPage(partySize);
  const page = Math.floor((group - 1) / groupsPerPage(partySize));
  const column = index % raidBoardColumns;
  const row = Math.floor(index / raidBoardColumns) * partySize;
  const first = page * pageSize + column * columnHeight + row;
  return Array.from({ length: Math.min(partySize, columnHeight - row) }, (_, i) => first + i);
}
