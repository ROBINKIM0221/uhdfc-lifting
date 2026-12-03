// 장면: 경기장(잔디·광고판·관중석), 빛과 그림자, 공, 닿는 순간의 고리. 선수는 밖에서 만들어 scene 에 넣는다.
import * as THREE from './three.js';
import { fit, GROUND } from './fit.js';
import { usePainter } from './kit-paint.js';
import { R } from '../sim/lifting.js';

const IMG = new URL('../../img/', import.meta.url);
const BOARD_FONT = "700 44px 'Barlow Condensed', 'Arial Narrow', sans-serif";
const BOARDS = [['ULSAN HD FC', '#0B2A6B', '#FFFFFF'], ['VAMOS ULSAN', '#0B4FD6', '#FFFFFF'], ['SINCE 1983', '#0B2A6B', '#FFC72C']];
const FIELD = { near: 14, far: -15, strip: 4.2 };   // 잔디가 깔린 앞뒤 범위와 깎은 줄의 폭(m)
// 첫 화면과 결과 화면에서는 선수를 올려 잡아 아래에 버튼과 결과판 자리를 낸다
const FRAMES = { home: 0.4, over: 0.5, play: GROUND };

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 공 그림: 흰 바탕에 남색 조각 열두 개(정이십면체의 꼭짓점 자리). 돌 때 회전이 보이게 한다
function ballTexture() {
  const g = (1 + Math.sqrt(5)) / 2, spots = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) spots.push([0, a, b], [a, b, 0], [b, 0, a]);
  const unit = spots.map(([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; });
  return canvas(256, 128, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const lon = i / w * Math.PI * 2, lat = (j / h - 0.5) * Math.PI, x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon);
      let near = -1;
      for (const [a, b, d] of unit) near = Math.max(near, a * x + b * y + d * z);
      const ang = Math.acos(Math.min(1, near)), o = (j * w + i) * 4;
      const [r, gr, bl] = ang < 0.33 ? [14, 42, 110] : ang < 0.37 ? [150, 160, 178] : [248, 248, 244];
      img.data[o] = r; img.data[o + 1] = gr; img.data[o + 2] = bl; img.data[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  });
}

// 관중석: 좌석 줄마다 파란 옷의 관중이 앉아 있다. 공이 그 앞을 날아다니므로 밝기 차이를 작게 해 공이 묻히지 않게 한다
function standTexture() {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const SEAT = ['#0B3F9A', '#0D47A8', '#0A3688', '#0B3F9A', '#1250B8', '#0A3688', '#2A5FC4', '#5E7FC8'];
  const t = canvas(512, 256, (c, w, h) => {
    c.fillStyle = '#0A2F7A'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      c.fillStyle = 'rgba(4,20,60,0.45)'; c.fillRect(0, y + 6, w, 2);
      for (let x = (y / 8 % 2) * 3; x < w; x += 6) { c.fillStyle = SEAT[Math.floor(rnd() * SEAT.length)]; c.fillRect(x, y + 1, 5, 5); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 1.6);
  return t;
}

function boardTexture() {
  const paint = (c, w, h) => {
    const each = w / BOARDS.length;
    BOARDS.forEach(([text, bg, ink], i) => {
      c.fillStyle = bg; c.fillRect(i * each, 0, each, h);
      c.fillStyle = ink; c.font = BOARD_FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, (i + 0.5) * each, h / 2 + 3);
    });
  };
  const t = canvas(1024, 64, paint);
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(7, 1); t.anisotropy = 4;
  // 글꼴이 늦게 오면 그때 다시 그린다
  if (document.fonts) document.fonts.load(BOARD_FONT).then(() => { paint(t.image.getContext('2d'), 1024, 64); t.needsUpdate = true; }, () => {});
  return t;
}

function skyTexture() {
  return canvas(4, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1F6FD6'); g.addColorStop(0.55, '#6FB0EE'); g.addColorStop(1, '#B9D8F3');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

function buildStadium(scene, loader) {
  // 잔디: 깎은 방향이 엇갈린 줄. 사진 한 장을 두 가지 밝기로 번갈아 깐다
  const turf = loader.load(new URL('turf/grass.jpg', IMG).href);
  turf.colorSpace = THREE.SRGBColorSpace; turf.wrapS = turf.wrapT = THREE.RepeatWrapping; turf.anisotropy = 8;
  const tints = ['#ffffff', '#d9ecc9'].map(color => new THREE.MeshLambertMaterial({ map: turf, color }));
  for (let z = FIELD.near, i = 0; z > FIELD.far; z -= FIELD.strip, i++) {
    const geo = new THREE.PlaneGeometry(160, FIELD.strip).rotateX(-Math.PI / 2), uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 64, (uv.getY(k) + i) * 1.7);
    const strip = new THREE.Mesh(geo, tints[i % 2]);
    strip.position.z = z - FIELD.strip / 2; strip.receiveShadow = true;
    scene.add(strip);
  }
  const flat = (w, d, color, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color })); m.position.set(0, y, z); scene.add(m); return m; };
  flat(160, 0.14, '#F4F6F2', 0.012, FIELD.far + 1.6);      // 터치라인
  flat(160, 8, '#3B6FB8', 0.0, FIELD.far - 4);              // 트랙
  // 광고판
  const boards = new THREE.Mesh(new THREE.PlaneGeometry(160, 1.05), new THREE.MeshBasicMaterial({ map: boardTexture() }));
  boards.position.set(0, 0.53, FIELD.far - 1.2);
  // 관중석: 뒤로 갈수록 높아지는 비탈과 그 위의 지붕
  const stand = new THREE.Mesh(new THREE.PlaneGeometry(200, 34), new THREE.MeshLambertMaterial({ map: standTexture(), color: '#aab6cc' }));
  stand.position.set(0, 12.2, FIELD.far - 20); stand.rotation.x = -0.72;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(220, 1.4, 22), new THREE.MeshLambertMaterial({ color: '#D9E2EE' }));
  roof.position.set(0, 27.5, FIELD.far - 28); roof.rotation.x = 0.1;
  scene.add(boards, stand, roof);
}

// 화면 크기에 맞춰 그리고(resize), 누른 자리를 세상 좌표로 바꾸고(toWorld), 공을 놓고(setBall), 고리를 띄운다(ring)
export function createScene(el) {
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
  usePainter(renderer);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, 0.5, 220);
  scene.background = skyTexture();
  scene.fog = new THREE.Fog('#B9D8F3', 45, 190);
  scene.add(new THREE.HemisphereLight('#e2f1ff', '#4f8a45', 1.7));
  const sun = new THREE.DirectionalLight('#fff2d8', 3.1);
  sun.position.set(-3.2, 9, 5.5); sun.target.position.set(0, 0.8, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -2.8, right: 2.8, top: 2.6, bottom: -2.6, near: 1, far: 22 });
  scene.add(sun, sun.target);
  const loader = new THREE.TextureLoader();
  buildStadium(scene, loader);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.MeshLambertMaterial({ map: ballTexture() }));
  // 공 그림자는 빛 방향과 상관없이 공 바로 밑에 둔다: 공의 좌우 자리와 높이를 읽는 단서다
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#04200d', transparent: true, depthWrite: false }));
  blob.position.y = 0.02;
  scene.add(ball, blob);
  let spinX = 0, spinZ = 0;

  const rings = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, depthWrite: false }));
    m.visible = false; m.renderOrder = 5; m.userData.t = 1;
    scene.add(m);
    return m;
  });
  let nextRing = 0;

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3(), p = new THREE.Vector3();
  let ratio = Math.min(window.devicePixelRatio || 1, 2);
  let width = 1, height = 1, ground = FRAMES.home, groundTo = FRAMES.home;
  function aim() {
    const f = fit(width, height, ground);
    camera.fov = f.fov; camera.aspect = width / height;
    camera.position.set(...f.eye); camera.lookAt(...f.look);
    camera.updateProjectionMatrix();
  }

  return {
    scene, camera, renderer,
    resize() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      width = w; height = h;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      aim();
    },
    // 느린 기기: 그리는 점의 수를 한 단계 줄인다. 더 줄일 수 없으면 false
    slower() { if (ratio <= 1) return false; ratio = Math.max(1, ratio - 0.5); this.resize(); return true; },
    // 카메라 구도('home' | 'play' | 'over'). 부드럽게 옮겨 간다
    frame(name) { groundTo = FRAMES[name]; },
    // 화면에서 누른 자리 → 깊이 z 의 세상 좌표
    toWorld(clientX, clientY, z) {
      const r = el.getBoundingClientRect();
      ndc.set((clientX - r.left) / r.width * 2 - 1, 1 - (clientY - r.top) / r.height * 2);
      ray.setFromCamera(ndc, camera);
      plane.constant = -z;
      return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, y: hit.y } : null;
    },
    // 세상의 점 → 화면 자리(px). 화면 밖이면 범위를 벗어난 값이 나온다
    toScreen(x, y, z) {
      p.set(x, y, z).project(camera);
      return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height };
    },
    setBall(x, y, z, dt) {
      ball.position.set(x, y, z);
      ball.rotation.x += spinX * dt; ball.rotation.z += spinZ * dt;
      const k = Math.max(0, 1 - (y - R) / 3.2);
      blob.position.x = x; blob.position.z = z;
      blob.scale.setScalar(R * (1.9 - 0.8 * k));
      blob.material.opacity = 0.12 + 0.3 * k;
    },
    // 닿은 순간: 공이 도는 빠르기를 새로 정한다
    spin(vx) { spinX = -(5 + Math.random() * 5); spinZ = -vx * 5; },
    ring(x, y, z, color = '#ffffff') {
      const m = rings[nextRing++ % rings.length];
      m.position.set(x, y, z); m.material.color.set(color); m.userData.t = 0; m.visible = true;
    },
    render(dt) {
      if (Math.abs(groundTo - ground) > 1e-4) { ground += (groundTo - ground) * Math.min(1, dt * 6); aim(); }
      for (const m of rings) {
        if (!m.visible) continue;
        const t = m.userData.t += dt / 0.3;
        if (t >= 1) { m.visible = false; continue; }
        m.quaternion.copy(camera.quaternion);
        m.scale.setScalar(R * (1 + 1.5 * t)); m.material.opacity = 0.85 * (1 - t) ** 2;
      }
      renderer.render(scene, camera);
    },
  };
}
