import { coinPixels, paintCoin } from './dots-coin';
import { gacha } from './gacha';
import { caps, charmUrl } from './keycaps';
import { rng } from './layout';

// WebGL을 사용할 수 없는 사진 거리에서도 같은 투입·회전·배출 동작을 사용한다.
export function flatGacha(street: HTMLElement) {
  const machine = document.createElement('button');
  machine.id = 'dots-machine';
  machine.className = 'still-machine';
  machine.ariaLabel = 'Dots 닷츠 키캡 뽑기';
  machine.title = '한 번 눌러 키캡 뽑기';
  machine.innerHTML = `<b>Dots</b><div class="still-drum"></div>
    <div class="still-samples"></div><i class="still-grip"></i><i class="still-tray"></i>
    <i class="still-slot"></i><canvas class="still-coin" width="${coinPixels}" height="${coinPixels}" aria-hidden="true" hidden></canvas>
    <div class="still-ball" hidden><img alt=""></div>`;
  street.append(machine);
  const drum = machine.querySelector('.still-drum')!;
  const rnd = rng(185);
  for (let n = 0; n < 30; n++) {
    const ball = document.createElement('i');
    const row = Math.floor(n / 6);
    ball.style.left = (n % 6) * 17 + (row % 2 ? 2 : -5) + rnd() * 3 + '%';
    ball.style.bottom = row * 21 + rnd() * 6 - 5 + '%';
    ball.style.setProperty('--lean', rnd() * 110 - 55 + 'deg');
    ball.style.setProperty('--charm', `url("${charmUrl(caps[n % caps.length])}")`);
    drum.append(ball);
  }
  for (const cap of caps) {
    const image = new Image();
    image.alt = '';
    image.src = charmUrl(cap);
    machine.querySelector('.still-samples')!.append(image);
  }
  const coin = machine.querySelector<HTMLCanvasElement>('.still-coin')!;
  const face = coin.getContext('2d');
  if (face) paintCoin(face);
  const grip = machine.querySelector<HTMLElement>('.still-grip')!;
  const ball = machine.querySelector<HTMLElement>('.still-ball')!;
  const image = ball.querySelector('img')!;
  machine.onclick = () => {
    void gacha.play(street, {
      move(frame, index) {
        machine.style.transform = `translateX(${-33 * frame.close}%) scale(${1 + .48 * frame.close})`;
        const token = frame.coin;
        coin.hidden = !token;
        if (token) {
          const { approach, lift, twist, tilt, insert, size } = token;
          const left = 1 - approach;
          const scale = size * (1 + 1.45 * left);
          coin.style.transform = `translate(-50%, -50%) translate(${-35 * left}cqw, ${-72 * lift}cqw) scale(${scale * (1 - .82 * tilt) * (1 - insert)}, ${scale}) rotate(${twist}rad)`;
        }
        grip.style.transform = `rotate(${frame.angle - .32}rad)`;
        if (frame.visible && ball.hidden) image.src = charmUrl(caps[index]);
        ball.hidden = !frame.visible;
        ball.style.bottom = (frame.y - .11) * 100 / 2.73 - (frame.depth - .62) * 8 + '%';
        ball.style.transform = `scale(${1 + (frame.depth - .62) * .68}) rotate(${(frame.depth - 1.35) * 5}rad)`;
      },
      origin() {
        const rect = ball.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      },
    });
  };
  return machine;
}
