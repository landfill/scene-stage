export function createLandscape(
  cv: HTMLCanvasElement,
  S: number[],
  E: number[],
): { resize(): void; draw(T: number, t: number): void };
