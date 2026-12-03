// 카메라 놓기. 화면을 모르는 순수 계산이라 node 에서 검사한다.
// 공이 노는 폭(VIEW_W)이 화면 폭에 꼭 맞고, 위아래는 화면 비율만큼 더 보인다. 땅은 늘 화면 아래쪽 같은 비율에 온다.
export const VIEW_W = 2.5;      // 화면 폭에 맞추는 세상의 폭(m)
export const PLANE_Z = 0.3;     // 공이 노는 깊이
const FOV = 28;                 // 좁은 시야각: 멀리서 당겨 찍어 선수의 위아래가 덜 일그러진다
const TILT = 7 * Math.PI / 180; // 조금 내려다본다. 선수 뒤로 잔디가 넓게 깔린다
export const GROUND = 0.13;     // 경기 중에 땅이 오는 높이(화면 아래에서 잰 비율)

export function fit(w, h, ground = GROUND) {
  const tall = VIEW_W * h / w, dist = tall / (2 * Math.tan(FOV * Math.PI / 360)), lookY = tall * (0.5 - ground);
  return { fov: FOV, look: [0, lookY, PLANE_Z], eye: [0, lookY + dist * Math.sin(TILT), PLANE_Z + dist * Math.cos(TILT)], pxPerM: w / VIEW_W };
}
