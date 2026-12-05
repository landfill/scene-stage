export interface HoldemSave {
  n: number;
  stacks: number[];
  eliminated?: boolean;
  dealer: number;
  handNo: number;
  stats: unknown;
  log: unknown;
}
export function createHoldem(
  root: HTMLElement,
  opts: { audio: AudioContext; output: AudioNode; reducedMotion: boolean; saved: HoldemSave | null },
): { snapshot(): HoldemSave; glossOpen(): boolean; dispose(): void };
