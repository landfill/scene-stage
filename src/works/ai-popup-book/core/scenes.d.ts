export interface SceneData {
  title: string;
  line: string;
  narr: string[];
  end?: boolean;
  [k: string]: unknown;
}
export const SC: SceneData[];
