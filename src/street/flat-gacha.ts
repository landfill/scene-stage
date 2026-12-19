import { gacha } from './gacha';
import { caps, drawCharm } from './keycaps';
import { rng } from './layout';

// WebGL을 사용할 수 없는 사진 거리에서도 같은 손잡이와 배출 동작을 사용한다.
export function flatGacha(street: HTMLElement) {
  const machine = document.createElement('button');
  machine.id = 'dots-machine';
  machine.className = 'still-machine';
  machine.ariaLabel = '닷츠 키캡 뽑기';
  machine.title = '한 번 눌러 키캡 뽑기';
  machine.innerHTML = `<b>Dots</b><div class="still-drum"></div>
    <div class="still-samples"></div><i class="still-grip"></i><i class="still-tray"></i>
    <div class="still-ball" hidden><canvas width="200" height="200"></canvas></div>`;
  street.append(machine);
  const drum = machine.querySelector('.still-drum')!;
  const rnd = rng(185);
  for (let n = 0; n < 41; n++) {
    const ball = document.createElement('i');
    ball.style.cssText = `left:${(n % 7) * 14 + rnd() * 5 - 3}%;bottom:${Math.floor(n / 7) * 15 + rnd() * 5 - 4}%;transform:rotate(${rnd() * 120 - 60}deg);--cap:${caps[n % 4].color}`;
    drum.append(ball);
  }
  for (const cap of caps) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 200;
    drawCharm(canvas.getContext('2d')!, cap);
    machine.querySelector('.still-samples')!.append(canvas);
  }
  const grip = machine.querySelector<HTMLElement>('.still-grip')!;
  const ball = machine.querySelector<HTMLElement>('.still-ball')!;
  const ctx = ball.querySelector('canvas')!.getContext('2d')!;
  machine.onclick = () => {
    ctx.clearRect(0, 0, 200, 200);
    void gacha.play(street, {
      move(frame, index) {
        machine.style.transform = `translateX(${-33 * frame.close}%) scale(${1 + .48 * frame.close})`;
        grip.style.transform = `rotate(${frame.angle - .32}rad)`;
        if (frame.visible && ball.hidden) drawCharm(ctx, caps[index]);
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
