// Master the score and the exact 450 shutter exposures into one seekable file.
import { access, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { frames, fps, duration, sampleRate } from './timeline.mjs';
import { cuts, posterFrame } from './cameras.mjs';

const musicCredit = [
  'Piano samples © Alexander Holm, Salamander Grand Piano V3',
  'https://archive.org/details/SalamanderGrandPianoV3',
  'CC BY 3.0 https://creativecommons.org/licenses/by/3.0/',
  'Project versions downmixed to mono, trimmed, faded, MP3 encoded, renamed and played through the original Web Audio graph.',
].join(' • ');

export function inspect(output) {
  const result = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-show_format', '-show_streams', '-of', 'json', output,
  ], { encoding: 'utf8' }));
  const [video, sound] = result.streams;
  if (!video || !sound) throw Error('Expected an image and a stereo track');
  const info = {
    bytes: Number(result.format.size), width: video.width, height: video.height,
    frames: Number(video.nb_frames), codec: video.codec_name, fps: video.avg_frame_rate,
    duration: Number(video.duration), audio: sound.codec_name, rate: Number(sound.sample_rate),
    channels: sound.channels, audioDuration: Number(sound.duration),
  };
  if (result.streams.length !== 2 || info.codec !== 'h264' || video.pix_fmt !== 'yuv420p' || info.frames !== frames ||
    info.fps !== fps + '/1' || info.duration !== duration || info.audio !== 'aac' || info.rate !== sampleRate ||
    info.audioDuration !== duration || info.channels !== 2 || Number(video.start_time) !== 0 || Number(sound.start_time) !== 0 ||
    result.format.tags?.composer !== 'Surroundyou' || result.format.tags?.artist !== 'Surroundyou' ||
    !result.format.tags?.comment?.includes(musicCredit))
    throw Error('Master failed inspection: ' + JSON.stringify(info));
  return info;
}

export async function encode(folder, source, width, output, type = 'master') {
  if (!Number.isInteger(width) || width < 64 || width > 4096 || width % 16 || !['proof', 'master'].includes(type))
    throw Error('Invalid output format');
  await access(output).then(() => { throw Error('Output exists'); }, e => { if (e.code !== 'ENOENT') throw e; });
  const audio = join(folder, 'grand.f32le');
  if ((await stat(audio)).size !== sampleRate * duration * 2 * 4) throw Error('Incomplete piano recording');
  const proof = type === 'proof', size = width + 'x' + (width * 9 / 16);
  const finish = spawn(join(folder, 'native', 'finish'), [source, String(width), '0', String(frames - 1), type],
    { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, OMP_NUM_THREADS: '2' } });
  const encoder = spawn('ffmpeg', [
    '-nostdin', '-v', 'warning', '-n',
    '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', size, '-framerate', String(fps), '-i', 'pipe:0',
    '-f', 'f32le', '-ar', String(sampleRate), '-ac', '2', '-i', audio,
    '-map', '0:v:0', '-map', '1:a:0',
    '-vf', 'scale=in_range=full:out_range=limited:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p',
    '-c:v', 'libx264', '-preset', proof ? 'medium' : 'slow', '-crf', proof ? '15' : '14', '-threads', '3',
    '-profile:v', 'high', '-level:v', '4.1', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    // Work in frame numbers. Rounding a time such as 359/30 up to microseconds
    // can move a forced seek point past the actual cut.
    '-g', String(fps * 2), '-forced-idr', '1', '-sc_threshold', '0',
    '-force_key_frames', 'expr:' + cuts.map(([frame]) => 'eq(n,' + frame + ')').join('+'),
    '-af', 'afade=t=in:st=0:d=0.065:curve=qsin,afade=t=out:st=14.53:d=0.47:curve=qsin',
    '-c:a', 'aac', '-b:a', '256k', '-ar', String(sampleRate), '-ac', '2', '-movflags', '+faststart',
    '-metadata', 'title=기억의 거리 · La rue des souvenirs | 24–28마디',
    '-metadata', 'artist=Surroundyou',
    '-metadata', 'composer=Surroundyou',
    '-metadata', 'album=88번가 피아노홀',
    '-metadata', 'comment=Original 3D performance study. Score 65.300–80.300 s. ' + musicCredit,
    output,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ready = Promise.all([once(finish, 'close'), once(encoder, 'close')]);
  encoder.stdin.on('error', () => finish.kill());
  finish.stdout.pipe(encoder.stdin);
  const codes = await ready.catch(error => {
    finish.kill();
    encoder.kill();
    throw error;
  });
  if (codes.some(([code]) => code !== 0)) throw Error('Encoding failed ' + JSON.stringify(codes));
  const result = inspect(output);
  if (result.width !== width || result.height !== width * 9 / 16) throw Error('Output dimensions changed');
  return result;
}

export function extractPoster(output, poster) {
  execFileSync('ffmpeg', [
    '-nostdin', '-v', 'error', '-n', '-ss', String(posterFrame / fps), '-i', output, '-map', '0:v:0', '-frames:v', '1',
    '-q:v', '2', '-update', '1', poster,
  ], { stdio: 'inherit' });
}
if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const [folder, source, width, output, type] = process.argv.slice(2);
  console.log(await encode(folder, source, Number(width), output, type));
}
