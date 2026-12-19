// All time values below are score seconds. The player adds the 3.2 s prelude.
export const start = 65.3;
// Score time of the five original stills. The moving meshes use this pose
// to bind their geometry, UVs and the fully depressed damper pedal.
export const baseTime = 68.1;
export const fps = 30;
export const frames = 450;
export const duration = frames / fps;
export const sampleRate = 48000;
export const scoreAt = frame => (Math.round(start * fps) + frame) / fps;
export const clip = 'la-rue-des-souvenirs.mp4';
// Each setting applies up to the next cut. Extra rays are spent on the
// moving fingers, white key edges and reflections inside the piano.
export const master = { width: 1920, shutter: 165, samples: [[0, 96], [169, 64], [296, 96]] };
export const proof = { width: 768, shutter: 0, samples: [[0, 3]] };
