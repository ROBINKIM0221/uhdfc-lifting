// 사람 모델(models/lifter.glb): 한 번 불러와 선수 한 명의 몸으로 쓴다.
// 옷 부위(꼭짓점의 part)마다 유니폼 색을 곱하고, 살색과 머리색을 선수에 맞춘다. 머리는 사진 머리로 바꿔 씌운다.
import * as THREE from './three.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { tint } from './colors.js';
import { kitMap } from './kit-paint.js';

export const SCALE = 0.0098;                  // 모델은 cm 로 되어 있다. 키 1.75m 쯤이 되게 줄인다
const BASE_CM = 175, BASE_BMI = 23;    // 그 크기일 때의 키와, 몸통 폭을 그대로 두는 체질량 지수
const BASE_SKIN = new THREE.Color('#c28d6c'), BASE_HAIR = new THREE.Color('#2a211b');   // 모델 그림의 살색과 머리색
const P = 'mixamorig5';
export const HEAD_R = 0.12;            // 사진 머리의 크기를 정하는 머리 반지름(m)
const HEAD_UP = 0.09;                  // 머리 뼈에서 사진 머리의 가운데까지(m)

let loading = null;
export const loadPlayer = () => (loading ||= new GLTFLoader().loadAsync(new URL('../../models/lifter.glb', import.meta.url).href)
  .then(g => ({ scene: g.scene, clips: g.animations }), e => { loading = null; throw e; }));

// 유니폼 색을 옷 부위마다 곱하는 재질. 부위: 0 살, 1 상의, 2 하의, 3 양말, 4 축구화, 5 머리카락
function kitMaterial(src) {
  const m = new THREE.MeshLambertMaterial({ map: src.map, normalMap: src.normalMap || null, transparent: src.transparent, alphaTest: src.alphaTest, side: THREE.FrontSide });
  m.userData.tints = Array.from({ length: 6 }, () => new THREE.Color(1, 1, 1));
  m.userData.skin = new THREE.Color(1, 1, 1);
  m.onBeforeCompile = shader => {
    shader.uniforms.tints = { value: m.userData.tints };
    shader.uniforms.skinTone = { value: m.userData.skin };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _part;\nvarying float vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = _part;')
      // 셔츠 밑단의 접힌 면은 아래를 향해 잔디 빛만 받아 얼룩처럼 어둡다. 옆을 향한 면처럼 빛을 받게 한다
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (_part > 0.5 && _part < 1.5 && position.y < 97.0 && objectNormal.y < 0.0) objectNormal = normalize(vec3(objectNormal.x, 0.15, objectNormal.z) + vec3(0.0, 0.0, 1e-4));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 tints[6];\nuniform vec3 skinTone;\nvarying float vPart;')
      // 유니폼 그림에서 투명한 상의 자리(반소매 밖의 팔)는 선수의 살색에 그림의 밝기만 곱해 칠한다
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= tints[int(vPart + 0.5)];\nif (int(vPart + 0.5) == 1) { diffuseColor.rgb = mix(skinTone * diffuseColor.rgb, diffuseColor.rgb, sampledDiffuseColor.a); diffuseColor.a = 1.0; }');
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}

const ratio = (hex, from) => { const c = new THREE.Color(hex); return c.setRGB(Math.min(1.6, c.r / from.r), Math.min(1.6, c.g / from.g), Math.min(1.6, c.b / from.b)); };

// 선수 한 명의 몸. loaded 는 loadPlayer() 가 준 것. 모델은 +Z(카메라 쪽)를 보고 선다
export function createBody(loaded) {
  const root = loaded.scene;
  root.scale.setScalar(SCALE);
  const bone = name => root.getObjectByName(P + name);
  const mats = [];
  let bodyMesh = null, atlas = null, wornKit = null;   // 옷 그림을 바꿔 끼우는 몸 그물, 모델 본래의 옷 그림, 지금 입은 유니폼
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.material = kitMaterial(o.material);
    if (o.name === 'body') { bodyMesh = o; atlas = o.material.map; }
    o.castShadow = true;
    o.frustumCulled = false;   // 자세에 따라 팔다리가 쉬는 자세의 둘레 밖으로 나간다
    mats.push(o.material);
  });
  const head = bone('Head');
  root.updateMatrixWorld(true);
  const faceRest = head.getWorldQuaternion(new THREE.Quaternion()).invert();   // 머리 뼈 → 앞(+Z)을 보는 얼굴. 쉬는 자세에서 잰다
  // 사진 머리: 모델 밖에 따로 두고 머리 뼈의 자리와 방향을 따라간다. 모델 밑에 달면 모델의 줄임과 체격 비율을 같이 받는다
  const face = new THREE.Mesh(), skull = new THREE.Mesh(), holder = new THREE.Group();
  holder.visible = false;
  holder.add(face, skull);
  face.castShadow = skull.castShadow = true;
  let tall = 1;

  return {
    root, bone, head, holder, clips: new Map(loaded.clips.map(c => [c.name, c])),
    get tall() { return tall; },
    // 옷, 살색·머리색, 키(cm)·몸무게(kg). 키만큼 늘이고, 같은 키에서 무거울수록 몸을 옆과 앞뒤로 넓힌다
    dress({ kit, skin, hair, cm = BASE_CM, kg = BASE_BMI * (BASE_CM / 100) ** 2 }) {
      tall = cm / BASE_CM;
      const wide = tall * Math.min(1.15, Math.max(0.9, Math.sqrt(kg / (cm / 100) ** 2 / BASE_BMI)));
      root.scale.set(SCALE * wide, SCALE * tall, SCALE * wide);
      const c = tint({ kit, skin, hair });
      // 살과 머리카락은 모델 그림의 색에서 선수의 색이 되도록 비율을 곱한다. 축구화는 그림 색 그대로 둔다
      const parts = [ratio(c.skin, BASE_SKIN), new THREE.Color(c.jersey), new THREE.Color(c.shorts), new THREE.Color(c.sock), new THREE.Color(1, 1, 1), ratio(c.hair, BASE_HAIR)];
      for (const m of mats) { m.userData.tints.forEach((t, i) => t.copy(parts[i])); m.userData.skin.set(c.skin); }
      // 유니폼 그림이 준비되면 바꿔 끼우고 옷 부위에는 색을 곱하지 않는다. 그 전에는 본래 그림에 색만 곱한다
      if (bodyMesh && wornKit !== kit.id) {
        wornKit = kit.id;
        bodyMesh.material.map = atlas;
        kitMap(kit, () => Promise.resolve({ geometry: bodyMesh.geometry, material: { map: atlas } })).then(tex => {
          if (!tex || wornKit !== kit.id) return;
          bodyMesh.material.map = tex;
          for (const i of [1, 2, 3]) bodyMesh.material.userData.tints[i].setRGB(1, 1, 1);
        });
      } else if (bodyMesh && bodyMesh.material.map !== atlas) for (const i of [1, 2, 3]) bodyMesh.material.userData.tints[i].setRGB(1, 1, 1);
    },
    // 사진 머리({ geometry, material, back, backMaterial })를 씌운다. 머리 뼈를 줄이면 모델의 얼굴과 머리카락이 한 점으로 모여 안 보인다
    setFace(h) {
      holder.visible = !!h;
      if (h) { face.geometry = h.geometry; face.material = h.material; skull.geometry = h.back; skull.material = h.backMaterial; }
      head.scale.setScalar(h ? 1e-3 : 1);
    },
    // 사진 머리를 머리 뼈의 자리와 방향에 놓는다. 뼈를 다 놓은 뒤에 부른다. holder 는 돌리거나 줄이지 않은 부모에 단다
    placeFace() {
      if (!holder.visible) return;
      head.getWorldQuaternion(holder.quaternion).multiply(faceRest);
      head.getWorldPosition(holder.position).add(up.set(0, HEAD_UP * tall, 0).applyQuaternion(holder.quaternion));
      holder.parent.worldToLocal(holder.position);
    },
  };
}
const up = new THREE.Vector3();
