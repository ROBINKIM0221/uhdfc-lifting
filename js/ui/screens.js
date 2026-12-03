// 화면 위의 글자와 버튼. 경기장 그림(캔버스) 위에 얹는 DOM 이고, 누른 것은 밖에서 준 함수로 알린다.
import { PLAYERS, byNo } from '../data/players.js';
import { PARTS } from '../sim/lifting.js';

const POS = { FW: '공격수', MF: '미드필더', DF: '수비수', GK: '골키퍼' };
export const PART_KO = { head: '머리', shoulder: '어깨', chest: '가슴', knee: '무릎', instep: '발등', inside: '인사이드', outside: '아웃사이드', toe: '발끝' };

// 셔츠 그림. 몸판은 상의 색, 깃과 소매 끝은 줄 색이고, 세로 줄무늬가 있는 유니폼은 몸판 위에 긋는다
const SHIRT = 'M30 9 42 5Q50 14 58 5L70 9 95 27 83 45 72 37V95H28V37L17 45 5 27Z';
function shirtSvg(kit) {
  const stripes = kit.stripe
    ? `<clipPath id="cut-${kit.id}"><path d="${SHIRT}"/></clipPath><g clip-path="url(#cut-${kit.id})" fill="${kit.stripe}">${[4.5, 18.5, 32.5, 46.5, 60.5, 74.5, 88.5].map(x => `<rect x="${x}" width="7" height="100"/>`).join('')}</g>`
    : '';
  return `<svg class="shirt" viewBox="0 0 100 100" aria-hidden="true"><path d="${SHIRT}" fill="${kit.jersey}"/>${stripes}`
    + `<path d="M42 5Q50 14 58 5M93 30 85 42M7 30 15 42" fill="none" stroke="${kit.trim}" stroke-width="5" stroke-linecap="round"/>`
    + `<path d="${SHIRT}" fill="none" stroke="rgba(4,26,69,.28)" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
}

const icon = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IC = {
  sound: icon('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="on" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/><path class="off" d="m15.5 9.5 5 5m0-5-5 5"/>'),
  close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
  prev: icon('<path d="m14.5 5-7 7 7 7"/>'),
  next: icon('<path d="m9.5 5 7 7-7 7"/>'),
};
const LOGO = '<span>UHDFC</span>LIFTING';

const HTML = `
<section class="screen s-load">
  <img class="crest big" src="img/emblem.png" alt="울산 HD FC">
  <p class="logo">${LOGO}</p>
  <p class="note" data-id="load">불러오는 중</p>
  <button class="btn gold" data-act="reload" hidden>다시 시도</button>
</section>
<section class="screen s-home">
  <header class="bar">
    <span class="tag"><em>최고</em><b data-id="best"></b></span>
    <img class="crest" src="img/emblem.png" alt="울산 HD FC">
    <span class="right"><button class="round" data-act="sound" aria-label="소리 켜기·끄기">${IC.sound}</button></span>
  </header>
  <h1 class="logo">${LOGO}</h1>
  <div class="gap"></div>
  <div class="deck">
    <div class="plate">
      <button class="round" data-act="prev" aria-label="이전 선수">${IC.prev}</button>
      <div class="who"><img data-id="photo" alt="" width="52" height="52"><b data-id="no"></b><span><strong data-id="name"></strong><small data-id="pos"></small></span></div>
      <button class="round" data-act="next" aria-label="다음 선수">${IC.next}</button>
    </div>
    <div class="kits" data-id="kits" role="group" aria-label="유니폼"></div>
    <button class="btn gold big" data-act="start">시작</button>
    <p class="note">떨어지는 공을 눌러 차 올리세요</p>
  </div>
</section>
<section class="screen s-play">
  <header class="bar">
    <button class="round" data-act="home" aria-label="나가기">${IC.close}</button><span></span>
    <span class="right"><span class="tag"><em>최고</em><b data-id="best2"></b></span></span>
  </header>
  <p class="count" data-id="count" aria-live="polite">0</p>
  <p class="part" data-id="part"></p>
  <p class="hint" data-id="hint">떨어지는 공을 누르세요</p>
  <i class="arrow" data-id="arrow" hidden></i>
</section>
<section class="screen s-over">
  <div class="gap"></div>
  <div class="sheet">
    <p class="badge" data-id="badge">새 기록</p>
    <p class="score"><b data-id="score"></b><span>개</span></p>
    <p class="bestline" data-id="bestline"></p>
    <ul class="parts" data-id="parts"></ul>
    <button class="btn gold big" data-act="again">다시 하기</button>
    <div class="row"><button class="btn navy" data-act="share">기록 공유</button><button class="btn navy" data-act="home">선수 바꾸기</button></div>
  </div>
</section>
<section class="screen s-pause">
  <div class="sheet"><p class="title">잠깐 멈춤</p><button class="btn gold big" data-act="resume">계속하기</button></div>
</section>
<div class="confetti" data-id="confetti" aria-hidden="true"></div>`;

// on: { start, home, again, share, resume, sound, player(no), kit(id), reload } 누른 것을 알리는 함수들
export function createScreens(root, { store, on }) {
  root.innerHTML = HTML;
  const $ = id => root.querySelector(`[data-id="${id}"]`);
  const show = name => { root.dataset.screen = name; };
  const mute = () => { root.toggleAttribute('data-mute', !store.state.sound); };
  const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };   // 같은 움직임을 처음부터 다시

  function paintHome() {
    const p = byNo(store.state.player), worn = store.kitOf(p).id;
    $('best').textContent = store.state.best;
    $('photo').src = `img/card/${p.no}.jpg`;
    $('no').textContent = p.no; $('name').textContent = p.name; $('pos').textContent = POS[p.pos];
    $('kits').innerHTML = store.listOf(p).map(k => `<button data-act="kit" data-kit="${k.id}" aria-pressed="${k.id === worn}" aria-label="${k.name} 유니폼">${shirtSvg(k)}<span>${k.name}</span></button>`).join('');
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'prev' || act === 'next') {
      const i = PLAYERS.findIndex(p => p.no === store.state.player), n = PLAYERS.length;
      on.player(PLAYERS[(i + (act === 'next' ? 1 : n - 1)) % n].no); paintHome();
    } else if (act === 'kit') { on.kit(b.dataset.kit); paintHome(); }
    else if (act === 'sound') { on.sound(); mute(); }
    else on[act]();
  });
  mute();
  show('load');

  return {
    show,
    home() { paintHome(); show('home'); },
    play(best) { $('best2').textContent = best; $('count').textContent = '0'; $('part').textContent = ''; $('hint').hidden = false; $('arrow').hidden = true; show('play'); },
    setCount(n) { const el = $('count'); el.textContent = n; restart(el, 'pop'); $('hint').hidden = true; },
    // 짧은 알림(새 기록, 아직 높아요)을 잠깐 띄운다
    flash(text, gold = false) { const el = $('part'); el.textContent = text; el.classList.toggle('gold', gold); restart(el, 'show'); },
    // 공이 화면 위로 나갔을 때 그 밑에 띄우는 화살표. x 가 null 이면 감춘다
    arrow(x) { const el = $('arrow'); el.hidden = x === null; if (x !== null) el.style.left = `${x}px`; },
    // 누른 자리에 퍼지는 고리
    ripple(x, y, hit) {
      const r = root.getBoundingClientRect(), el = document.createElement('i');
      el.className = hit ? 'ripple hit' : 'ripple';
      el.style.left = `${x - r.left}px`; el.style.top = `${y - r.top}px`;
      el.addEventListener('animationend', () => el.remove());
      root.append(el);
    },
    result({ count, best, isBest, parts }) {
      $('score').textContent = count;
      $('badge').hidden = !isBest;
      $('bestline').textContent = isBest ? '최고 기록을 새로 썼어요' : `최고 기록 ${best}개`;
      $('parts').innerHTML = PARTS.filter(k => parts[k]).map(k => `<li>${PART_KO[k]}<b>${parts[k]}</b></li>`).join('');
      show('over');
      if (isBest) {
        const colors = ['#FFC72C', '#FFFFFF', '#0B4FD6', '#8CCBF2'];
        $('confetti').innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37 + 11) % 100}%;background:${colors[i % 4]};animation-delay:${(i % 9) * 0.07}s;animation-duration:${1.6 + (i % 5) * 0.22}s"></i>`).join('');
      }
    },
    clearConfetti() { $('confetti').innerHTML = ''; },
    fail(text) { $('load').textContent = text; root.querySelector('[data-act="reload"]').hidden = false; show('load'); },
  };
}
