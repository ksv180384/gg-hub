import type { WheelEntry } from './types';

// The sector and its legend use the room entry's identity, independent of order or theme.
const palette = [
  '#98c6b5',
  '#e6adbb',
  '#a4bfde',
  '#e8ca93',
  '#a7b897',
  '#beb2db',
  '#ecbba2',
  '#90bdc4',
  '#d3acc8',
  '#c1ce99',
  '#9daed4',
  '#e3ab95',
  '#a9cede',
  '#d7b38e',
  '#aca4ca',
  '#b7d5c2',
  '#d9becd',
];

export function segmentColor(entry: WheelEntry): string {
  let hash = 0;
  if (entry.kind === 'guild') {
    hash = entry.character_id;
  } else {
    for (const char of entry.id) {
      hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    }
  }
  return palette[hash % palette.length]!;
}
