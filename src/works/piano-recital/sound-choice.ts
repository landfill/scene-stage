// 업라이트 녹음은 이 곡의 음역과 강약에 맞춰 편집했다. 다른 곡은 원래 피아노를 쓴다.
export const UPRIGHT_WORK = 'slow-afternoon-waltz';
export function pianoSound(slug: string, params: URLSearchParams) {
  const sound = params.get('piano');
  return slug === UPRIGHT_WORK && (sound === 'upright' || sound === 'grand-dry' || sound === 'upright-dry')
    ? sound : 'grand';
}
export type PianoSound = ReturnType<typeof pianoSound>;
