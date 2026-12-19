import { rng } from './layout';

// 실물처럼 얇은 테두리 안쪽에 무광 은색 바탕과 음각 글자를 새긴다.
// 3D 거리와 사진 거리에서 같은 도안을 한 번만 그려 쓴다.
export const coinPixels = 256;
export function paintCoin(g: CanvasRenderingContext2D) {
  const r = coinPixels / 2;
  const metal = (colors: string[]) => {
    const gradient = g.createLinearGradient(60, 0, 196, coinPixels);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    return gradient;
  };
  const disc = (radius: number, color: string | CanvasGradient) => {
    g.beginPath();
    g.arc(r, r, radius, 0, 2 * Math.PI);
    g.fillStyle = color;
    g.fill();
  };
  disc(r, '#5b5750');
  disc(r - 2, metal(['#ffffff', '#d4d0c6', '#fffdf2', '#a9a69f']));
  disc(r - 7, metal(['#6c6a65', '#aaa79e', '#fbf8f1']));
  disc(r - 10, metal(['#f7f5e9', '#e7e4db', '#f9f7ed', '#d3d0c9']));
  g.font = 'bold 39px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#fffef7';
  g.fillText('ChatGPT', r + 1, r + 16);
  g.fillStyle = '#504c48';
  g.fillText('ChatGPT', r, r + 13);
  // 1픽셀 단위의 고운 입자. 조명에 따라 얼룩이 움직이지 않도록 고정한다.
  const random = rng(185);
  const pixels = g.getImageData(0, 0, coinPixels, coinPixels);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() - .5) * 44;
    data[i] += grain;
    data[i + 1] += grain;
    data[i + 2] += grain;
  }
  g.putImageData(pixels, 0, 0);
}
