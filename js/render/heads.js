// 선수 얼굴: 사진 컷아웃을 머리 모양으로 볼록한 판에 입힌다.
import * as THREE from './three.js';

// 얼굴 사진은 정사각형이고 머리가 한가운데 있다: 정수리가 위에서 8%, 턱이 78%.
// side: 사진 한 변이 머리 반폭의 몇 배인지, mid: 머리 가운데의 높이(아래에서 잰 비율).
// 사진 속 머리는 세로로 긴 타원이라 폭을 줄이고(slim) 세로·앞뒤로 늘리며(tall, deep), 그만큼 가운데를 올린다(rise)
const FACE = { side: 4.1, mid: 0.513, slim: 0.92, tall: 1.3, deep: 1.1, rise: 0.13 };

const DIR = new URL('../../img/head/', import.meta.url);
const pics = new Map();   // 선수 번호 → { img, ready }

// 컷아웃 하나를 받는다. 못 받으면 거절되고, 다음에 다시 받는다
export function loadFace(no) {
  let p = pics.get(no);
  if (!p) {
    const img = new Image();
    img.src = new URL(`${no}.png`, DIR).href;
    pics.set(no, p = { img });
    p.ready = img.decode().then(() => img, e => { pics.delete(no); throw e; });
  }
  return p.ready;
}

const heads = new Map();   // 선수 번호 → { geometry, material }
// 사진 머리. 앞으로 볼록한 판에 사진을 앞에서 비추듯 입히고, 머리 뼈와 같이 돈다.
// 사진에는 이미 빛이 들어 있으므로 장면의 빛을 또 받지 않게 한다: 고개를 숙여도 얼굴이 어두워지지 않는다.
// 뒤에는 머리카락 색 뒤통수를 받쳐 고개를 젖혀도 비어 보이지 않는다
export function photoHead(no, img, headR, hair) {
  let h = heads.get(no);
  if (!h) {
    const S = FACE.side * FACE.slim * headR, R = headR * FACE.slim, cy = headR * FACE.rise;
    const geometry = new THREE.PlaneGeometry(S, S, 32, 32).translate(0, cy + (0.5 - FACE.mid) * S, 0), p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / R, t = (p.getY(i) - cy) / (R * FACE.tall);
      p.setZ(i, R * FACE.deep * Math.sqrt(Math.max(0, 1 - u * u - t * t)));
    }
    geometry.computeVertexNormals();
    const map = new THREE.Texture(img);
    map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
    const back = new THREE.SphereGeometry(1, 20, 14).scale(R * 0.95, R * FACE.tall * 0.95, R * FACE.deep * 0.93).translate(0, cy, -R * 0.06);
    heads.set(no, h = {
      geometry, material: new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 }),
      back, backMaterial: new THREE.MeshLambertMaterial({ color: hair }),
    });
  }
  return h;
}
