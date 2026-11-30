export interface Motion {
  duration: number;
  render(t: number): void;
  setScale(s: number): void;
  cta(): { x: number; y: number; w: number; h: number } | null;
  setHover(h: boolean): void;
  pixelStage(at: number): HTMLCanvasElement;
}
export function createMotion(canvas: HTMLCanvasElement): Motion;
