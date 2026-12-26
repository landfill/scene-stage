import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
export type ViewName = 'piano' | 'bass' | 'vibes' | 'drums' | 'bells' | 'all';
export interface Show {
  scene: Scene;
  camera: PerspectiveCamera;
  update(t: number): void;
  direct(t: number, aspect: number): number;
  look(name: ViewName, aspect: number, yaw?: number, pitch?: number): void;
  size(width: number, height: number): void;
  render(t: number): void;
  dispose(): void;
}
export const DURATION: number;
export const SECTIONS: [bar: number, name: string][];
export const SECTION_TIMES: number[];
export const CUT_TIMES: number[];
export function barAt(t: number): number;
export const VIEWS: Record<ViewName, { name: string }>;
export function createShow(renderer: WebGLRenderer, base: string, options?: { samples?: number; still?: boolean; onLoad?(): void }): Promise<Show>;
