// 자동으로 누르기: 검사와 점검용. 공이 내려와 want(키의 비를 곱한 높이) 아래로 오면 누른다.
// 공이 가운데에서 벗어나 있으면 바깥쪽을 눌러 가운데로 돌려보낸다
import { tap, hitRadius } from './lifting.js';

export function botStep(g, want = 0.9) {
  const b = g.ball;
  if (g.phase !== 'play' || g.pending || b.vy > 0 || b.y > want * g.tall) return;
  tap(g, b.x + hitRadius(g.count) * Math.max(-0.9, Math.min(0.9, b.x / 0.6)), b.y);
}
