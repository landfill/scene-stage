import type { HoldemSave } from './table.js';

export const HOLDEM_SAVE_KEY = 'scene-stage:holdem-table';

export function readHoldemSave(): HoldemSave | null {
  try {
    return JSON.parse(localStorage.getItem(HOLDEM_SAVE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function eliminatedAtTable() {
  const saved = readHoldemSave();
  return saved?.eliminated ?? (saved?.stacks?.[0] === 0);
}
