import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const [suite, ...args] = process.argv.slice(2);
// 한쪽에만 매칭되는 파일·제목 필터, --list, 리포터 등은 한 호출로 처리한다.
const phases = suite === 'quick' ? ['unit'] : args.length ? ['all'] : ['unit', 'browser'];
for (const phase of phases) {
  const result = spawnSync(process.execPath, [cli, 'test', ...args], {
    stdio: 'inherit',
    env: { ...process.env, SCENE_TEST_SUITE: suite, SCENE_TEST_PHASE: phase },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
