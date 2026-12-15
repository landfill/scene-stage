import { expect, test } from '@playwright/test';
import { localizeRemoteSummary, onlineMatchRewards } from '../src/games/stepchase/engine/onlineRewards.ts';

const rewards = { baseGold: 200, baseStone: 3, perKillGold: 10, parTimeSec: 60 };
const win = { goldEarned: 230 + 20, stonesEarned: 3, killBonusGold: 20 };
const loss = { goldEarned: 90 + 20, stonesEarned: 1, killBonusGold: 20 };

function hostSummary(winner, hostRole) {
  const rewardsByRole = onlineMatchRewards(rewards, winner, 2);
  return {
    won: winner === hostRole,
    winner,
    reason: '',
    stageId: 1,
    mode: 'online_p2p',
    elapsedSec: 30,
    leaderStep: 40,
    chaserStep: 30,
    targetSteps: 100,
    kills: 2,
    maxCombo: 3,
    ...rewardsByRole[hostRole],
    distanceBonusGold: 0,
    timeBonusGold: 0,
    newlyUnlockedStage: null,
    rewardsByRole,
  };
}

test('@unit 온라인 대전 보상은 역할마다 승패에 맞게 계산한다', () => {
  expect(onlineMatchRewards(rewards, 'p2', 2)).toEqual({ p1: loss, p2: win });
  expect(onlineMatchRewards(rewards, 'p1', 2)).toEqual({ p1: win, p2: loss });
});

for (const [hostRole, guestRole] of [['p1', 'p2'], ['p2', 'p1']]) {
  test(`@unit 방장이 ${hostRole}일 때 참가자는 방장 승패와 상관없이 자기 보상을 저장한다`, () => {
    // 방장이 진 경우: 참가자는 승리 보상
    const hostLost = localizeRemoteSummary(hostSummary(guestRole, hostRole), guestRole);
    expect(hostLost).toMatchObject({ won: true, ...win });
    // 방장이 이긴 경우: 참가자는 패배 보상
    const hostWon = localizeRemoteSummary(hostSummary(hostRole, hostRole), guestRole);
    expect(hostWon).toMatchObject({ won: false, ...loss });
  });
}

test('@unit 역할별 보상이 없는 이전 버전 방장의 메시지는 받은 보상을 그대로 쓴다', () => {
  const { rewardsByRole, ...old } = hostSummary('p2', 'p1');
  expect(localizeRemoteSummary(old, 'p2')).toMatchObject({ won: true, ...loss });
});
