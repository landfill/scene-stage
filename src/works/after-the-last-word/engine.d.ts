export interface Poster {
  render(t: number): unknown;
  resize(width: number, height: number, dpr: number): void;
  whereText(t: number): string;
  setCamFixed(fixed: boolean): void;
  sections: { name: string; t: number }[];
  duration: number;
  musicEnd: number;
  dispose(): void;
}
export function createPoster(canvas: HTMLCanvasElement, score: unknown): Poster;
