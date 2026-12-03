// 몸에 칠하는 색.
import * as THREE from './three.js';

// 어두운 옷 색은 빛과 톤 매핑을 거치며 화면에서 남색으로 가라앉는다. 밝기가 DARK 아래인 색만, 모자란 만큼의 LIFT 를 올린다
const DARK = 0.5, LIFT = 0.35;
export function lift(hex) {
  const c = new THREE.Color(hex), { h, s, l } = c.getHSL({}, THREE.SRGBColorSpace);
  return l >= DARK ? hex : `#${c.setHSL(h, s, l + (DARK - l) * LIFT, THREE.SRGBColorSpace).getHexString()}`;
}

// 옷감(상의, 줄무늬, 하의, 양말)만 화면에 맞게 밝히고 등번호와 줄 색은 그대로 둔다
export function tint({ kit, skin = '#efc7a2', hair = '#16171b' }) {
  const c = { ...kit, skin, hair };
  for (const key of ['jersey', 'stripe', 'shorts', 'sock']) if (c[key]) c[key] = lift(c[key]);
  return c;
}
