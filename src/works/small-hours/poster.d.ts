export interface Poster {
  duration: number;
  sections: [number, string][];
  show(t: number): { label: string; bar: number; ph: number };
}
export function createPoster(canvas: HTMLCanvasElement, reduce: () => boolean): Poster;
