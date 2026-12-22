/* ============================================================
   EDIT : 너와 나의 편집점 — 유저용 게임 사이트 (Firebase Firestore 실시간 DB)
   팔레트 : 미연시 · 유저용 (관리자 기능·코드 없음)
   ============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, signInAnonymously, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot,
  collection, query, where, runTransaction, addDoc
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import {
  PACKS, DEFAULT_SETTINGS, DEFAULT_CHARS, emptyUnlocks, calcVoiceCost
} from "./defaults.js";

/* ---------- Firebase 프로젝트 (atelier-select · miyeonsi_* 네임스페이스만 사용) ---------- */
const firebaseConfig = {
  apiKey: "AIzaSyAOREa3LeiJUOWNmZ9IxvPck3CQTOZ-hhA",
  authDomain: "atelier-select.firebaseapp.com",
  projectId: "atelier-select",
  storageBucket: "atelier-select.firebasestorage.app",
  messagingSenderId: "962177254631",
  appId: "1:962177254631:web:300486c8f0617a5f67ce42"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ---------- 상태 ---------- */
let uid = null;
let state = {
  slates: 3,
  settings: { ...DEFAULT_SETTINGS },
  unlocks: emptyUnlocks(),
  progress: {},
  chars: DEFAULT_CHARS,
  orders: []
};

let activeCharId = state.chars[0]?.id || 'haru';
let selectedPackId = 'p5';
let currentSubTab = 'story';
let lastView = 'home';

const $ = id => document.getElementById(id);

/* ---------- 유틸 ---------- */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function fmtTime(ms) {
  if (!ms) return '';
  try { return new Date(Number(ms)).toLocaleString('ko-KR'); } catch { return String(ms); }
}
function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}
function showModal({ title, msg, imgSrc, buttons }) {
  $('modalTitle').textContent = title || '';
  $('modalMsg').textContent = msg || '';
  if (imgSrc) { $('modalImg').src = imgSrc; $('modalImg').style.display = 'block'; }
  else { $('modalImg').style.display = 'none'; }
  const actions = $('modalActions'); actions.innerHTML = '';
  buttons.forEach(b => {
    const btn = document.createElement('button');
    btn.className = 'btn sm ' + (b.cls || ''); btn.textContent = b.label;
    btn.onclick = () => { closeModal(); if (b.onClick) b.onClick(); };
    actions.appendChild(btn);
  });
  $('modalBack').classList.add('open');
}
function closeModal() { $('modalBack').classList.remove('open'); }
$('modalBack').addEventListener('click', (e) => { if (e.target === $('modalBack')) closeModal(); });

/* ---------- Firestore: 사용자 문서 보장 ---------- */
async function ensureUserDoc(uid) {
  const ref = doc(db, 'miyeonsi_users', uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return;
  const now = Date.now();
  await setDoc(ref, {
    slates: 3,
    baseSlates: 3,
    unlocks: emptyUnlocks(),
    progress: {},
    createdAt: now,
    updatedAt: now
  });
}

function subscribeUser() {
  onSnapshot(doc(db, 'miyeonsi_users', uid), (snap) => {
    if (!snap.exists()) return;
    const d = snap.data();
    state.slates = Number(d.slates || 0);
    state.unlocks = d.unlocks || emptyUnlocks();
    state.progress = d.progress || {};
    renderTop();
    renderAll();
  }, (e) => console.warn('[miyeonsi] user snapshot', e));
}

function subscribeSettings() {
  onSnapshot(doc(db, 'miyeonsi_settings', 'global'), (snap) => {
    state.settings = snap.exists() ? { ...DEFAULT_SETTINGS, ...snap.data() } : { ...DEFAULT_SETTINGS };
    renderTop();
    if ($('viewShop').classList.contains('active')) renderShop();
  }, (e) => console.warn('[miyeonsi] settings snapshot', e));
}

function subscribeChars() {
  onSnapshot(collection(db, 'miyeonsi_chars'), (snap) => {
    const arr = snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id }));
    if (arr.length) {
      arr.sort((a, b) => ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || String(a.id).localeCompare(String(b.id)));
      state.chars = arr;
    } else {
      state.chars = DEFAULT_CHARS;
    }
    if (!state.chars.find(c => c.id === activeCharId) && state.chars.length) activeCharId = state.chars[0].id;
    renderAll();
  }, (e) => console.warn('[miyeonsi] chars snapshot', e));
}

function subscribeOrders() {
  if (!uid) return;
  const q = query(collection(db, 'miyeonsi_orders'), where('uid', '==', uid));
  onSnapshot(q, (snap) => {
    const arr = snap.docs.map(d => {
      const v = d.data();
      return {
        id: d.id, depositor: v.depositor, count: v.count, price: v.price,
        status: v.status, createdAt: v.createdAt, created_at: fmtTime(v.createdAt)
      };
    });
    arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    state.orders = arr.slice(0, 50);
    if ($('viewShop').classList.contains('active')) renderShop();
  }, (e) => console.warn('[miyeonsi] orders snapshot', e));
}

/* ---------- 구매/해금 계산 ---------- */
function getChar(id) { return state.chars.find(c => c.id === id) || state.chars[0]; }

function computeSpend(ud, payload) {
  const c = getChar(payload.charId);
  if (!c) throw new Error('char_not_found');
  const unlocks = ud.unlocks || emptyUnlocks();
  const category = payload.category;
  let cost = 0, bucket = '', key = '', title = '';

  if (category === 'route') {
    cost = Math.max(0, Number(c.entryCost ?? 1));
    if (unlocks.routes && unlocks.routes[c.id]) return { already: true };
    bucket = 'routes'; key = c.id; title = payload.itemTitle || '루트 입장';
  } else if (category === 'clue') {
    cost = Math.max(0, Number(c.clueCost ?? 1));
    if (unlocks.clues && unlocks.clues[c.id]) return { already: true };
    bucket = 'clues'; key = c.id; title = payload.itemTitle || '히든 루트 단서';
  } else if (category === 'gallery') {
    const item = (c.gallery || []).find(g => g.id === payload.itemId);
    if (!item) throw new Error('item_not_found');
    cost = Math.max(0, Number(item.cost ?? 2));
    if (unlocks.gallery && unlocks.gallery[item.id]) return { already: true };
    bucket = 'gallery'; key = item.id; title = item.title || payload.itemTitle;
  } else if (category === 'voice') {
    const item = (c.voices || []).find(v => v.id === payload.itemId);
    if (!item) throw new Error('item_not_found');
    cost = calcVoiceCost(item.seconds);
    if (unlocks.voices && unlocks.voices[item.id]) return { already: true };
    bucket = 'voices'; key = item.id; title = `${item.title} (${item.seconds}초)`;
  } else {
    throw new Error('invalid_category');
  }
  return { already: false, cost, bucket, key, title, charId: c.id, charName: c.name, category };
}

async function spendTx(payload) {
  const userRef = doc(db, 'miyeonsi_users', uid);
  const res = await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('user_doc_missing');
    const ud = snap.data();
    const info = computeSpend(ud, payload);
    if (info.already) return { already: true };

    const have = Number(ud.slates || 0);
    if (have < info.cost) {
      const e = new Error('insufficient_slates');
      e.code = 'INSUFFICIENT';
      e.needed = info.cost; e.balance = have;
      throw e;
    }
    const unlocks = ud.unlocks || emptyUnlocks();
    const nextUnlocks = {
      routes: { ...(unlocks.routes || {}) },
      clues: { ...(unlocks.clues || {}) },
      gallery: { ...(unlocks.gallery || {}) },
      voices: { ...(unlocks.voices || {}) }
    };
    nextUnlocks[info.bucket][info.key] = true;

    tx.update(userRef, { slates: have - info.cost, unlocks: nextUnlocks, updatedAt: Date.now() });
    if (info.cost > 0) {
      const logRef = doc(collection(db, 'miyeonsi_spend_logs'));
      tx.set(logRef, {
        uid, charId: info.charId, charName: info.charName, category: info.category,
        itemTitle: info.title, slates: info.cost, settled: false, settlementId: null, createdAt: Date.now()
      });
    }
    return { spent: info.cost, slates: have - info.cost, unlocks: nextUnlocks };
  });
  if (!res.already) {
    state.slates = res.slates;
    state.unlocks = res.unlocks;
  }
  return res;
}

function confirmSpend(cost, title, desc, payload, onOk) {
  if (state.slates < cost) {
    showModal({
      title: '슬레이트가 부족해요',
      msg: `${desc}\n필요: ${cost}개 / 현재 보유: ${state.slates}개\n충전 상점으로 이동할까요?`,
      buttons: [{ label: '닫기', cls: 'ghost' }, { label: '충전하러 가기', onClick: () => switchView('shop') }]
    });
    return;
  }
  showModal({
    title,
    msg: `${desc}\n슬레이트 ${cost}개가 소모됩니다. (보유: ${state.slates}개 → ${state.slates - cost}개)`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      {
        label: `${cost}개 사용하기`, onClick: async () => {
          if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
          try {
            const res = await spendTx(payload);
            renderTop();
            if (res.already) { toast('이미 해금된 항목이에요.'); }
            if (onOk) onOk(res);
          } catch (e) {
            if (e && e.code === 'INSUFFICIENT') {
              showModal({
                title: '슬레이트가 부족해요',
                msg: `필요: ${e.needed}개 / 보유: ${e.balance}개\n충전 상점으로 이동할까요?`,
                buttons: [{ label: '닫기', cls: 'ghost' }, { label: '충전하러 가기', onClick: () => switchView('shop') }]
              });
            } else {
              console.error(e);
              toast('처리에 실패했어요.');
            }
          }
        }
      }
    ]
  });
}

/* ---------- 렌더 ---------- */
function renderTop() {
  const t = state.settings?.title || 'EDIT : 너와 나의 편집점';
  $('headerTitle').textContent = t;
  $('heroTitle').textContent = t;
  document.title = t;
  $('slateBalance').textContent = state.slates;
}

function switchView(name) {
  if (name !== 'shop') lastView = name;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  if (name === 'home') { $('viewHome').classList.add('active'); renderHome(); }
  if (name === 'play') { $('viewPlay').classList.add('active'); renderPlay(); }
  if (name === 'shop') { $('viewShop').classList.add('active'); renderShop(); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderAll() {
  renderTop();
  if ($('viewHome').classList.contains('active')) renderHome();
  if ($('viewPlay').classList.contains('active')) renderPlay();
  if ($('viewShop').classList.contains('active')) renderShop();
}

function renderHome() {
  $('charCountLabel').textContent = `현재 ${state.chars.length}명`;
  const grid = $('charGrid');
  grid.innerHTML = '';
  state.chars.forEach(c => {
    const unlocked = !!state.unlocks?.routes?.[c.id];
    const card = document.createElement('article');
    card.className = 'char-card';
    card.innerHTML = `
      <div class="char-thumb">
        <img src="${c.avatar || 'assets/dj-haru-normal.png'}" alt="${esc(c.name)}">
        <span class="char-tag">${esc(c.tag || 'EDIT DJ')}</span>
        <span class="char-status ${unlocked ? 'unlocked' : ''}">${unlocked ? '입장 완료' : `슬레이트 ${c.entryCost}개`}</span>
      </div>
      <div class="char-body">
        <div class="char-name-row">
          <h3 class="char-name">${esc(c.name)}</h3>
          <span class="char-role">${esc(c.role || '')}</span>
        </div>
        <p class="char-desc">${esc(c.description || '')}</p>
        <div class="char-quote">"${esc(c.quote || '')}"</div>
        <button class="char-cta">${unlocked ? '이야기 이어가기 ▶' : `슬레이트 ${c.entryCost}개로 입장하기`}</button>
      </div>
    `;
    card.addEventListener('click', () => {
      activeCharId = c.id;
      if (unlocked || (c.entryCost || 0) <= 0) {
        switchView('play');
      } else {
        confirmSpend(c.entryCost, `${c.name} 루트 입장`, `「${c.name}」 루트를 처음 열려면 슬레이트가 필요해요.`,
          { charId: c.id, category: 'route', itemId: c.id, itemTitle: `${c.name} 루트 입장` },
          () => { toast(`${c.name} 루트가 열렸어요!`); switchView('play'); }
        );
      }
    });
    grid.appendChild(card);
  });
}

function ensureProg(cid) {
  if (!state.progress) state.progress = {};
  if (!state.progress[cid]) state.progress[cid] = { scene: 0, aff: 20 };
  return state.progress[cid];
}
function pushProg(cid, p) {
  state.progress = { ...(state.progress || {}), [cid]: { scene: p.scene, aff: p.aff } };
  if (!uid) return;
  updateDoc(doc(db, 'miyeonsi_users', uid), { progress: state.progress, updatedAt: Date.now() }).catch(() => {});
}

function renderPlay() {
  const c = getChar(activeCharId);
  if (!c) return;
  $('playCharHeader').textContent = c.name;
  document.querySelectorAll('[data-sub]').forEach(b => b.classList.toggle('active', b.dataset.sub === currentSubTab));
  $('subStory').style.display = currentSubTab === 'story' ? 'block' : 'none';
  $('subGallery').style.display = currentSubTab === 'gallery' ? 'block' : 'none';
  $('subVoice').style.display = currentSubTab === 'voice' ? 'block' : 'none';
  if (currentSubTab === 'story') renderStory(c);
  if (currentSubTab === 'gallery') renderGallery(c);
  if (currentSubTab === 'voice') renderVoices(c);
}

function renderStory(c) {
  const p = ensureProg(c.id);
  const hasClue = !!state.unlocks?.clues?.[c.id];
  const scenes = (c.scenes && c.scenes.length) ? c.scenes : [{ bg: 'normal', place: '방송실', speaker: c.name, text: c.quote || '반가워!', isEnd: true }];
  const idx = Math.min(Math.max(0, p.scene), scenes.length - 1);
  const sc = scenes[idx];

  $('vnBg').src = sc.bg === 'rooftop' ? (c.rooftopBg || 'assets/bg-rooftop.png') : (c.normalBg || 'assets/bg-campus.png');
  $('vnSprite').src = c.avatar || 'assets/dj-haru-normal.png';
  $('sceneLabel').textContent = sc.place || '고등학교 방송실';
  $('speakerName').textContent = sc.speaker || c.name;
  $('dialogueText').textContent = sc.text || '';
  $('affinityFill').style.width = `${Math.min(100, p.aff)}%`;
  $('affinityText').textContent = p.aff;

  const clueEl = $('clueNotice');
  if (hasClue) {
    clueEl.style.display = 'flex';
    clueEl.innerHTML = `<span><strong>히든 단서 해금됨</strong><br>${esc(c.clueText || '')}</span>`;
  } else {
    clueEl.style.display = 'flex';
    clueEl.innerHTML = `<span><strong>히든 루트 단서</strong>가 숨겨져 있어요.</span><button class="btn sm" id="unlockClueBtn">슬레이트 ${c.clueCost || 1}개로 보기</button>`;
    const ub = $('unlockClueBtn');
    if (ub) ub.onclick = () => confirmSpend(c.clueCost || 1, '히든 루트 단서 해금', `「${c.name}」의 숨겨진 대본 단서를 열까요?`,
      { charId: c.id, category: 'clue', itemId: c.id, itemTitle: '히든 루트 단서' },
      () => { toast('히든 루트 단서가 열렸어요!'); renderStory(c); }
    );
  }

  const endEl = $('endingContainer');
  if (sc.isEnd) {
    let endType = '노말 엔딩';
    if (hasClue && p.aff >= 60) endType = '히든 엔딩 · 비밀 주파수';
    else if (p.aff >= 40) endType = '해피 엔딩 · 방과 후의 약속';
    endEl.style.display = 'block';
    endEl.innerHTML = `
      <div class="ending-card">
        <h3>${endType}</h3>
        <p class="muted" style="margin-bottom:12px;">최종 호감도 ${p.aff}점 · 비공개 컷과 보이스 룸도 열어 보세요!</p>
        <div class="row" style="justify-content:center;">
          <button class="btn sm ghost" id="endToGallery">비공개 컷 보기</button>
          <button class="btn sm" id="endToVoice">보이스 룸</button>
          <button class="btn sm ok" id="endReplay">다시 플레이</button>
        </div>
      </div>
    `;
    $('endToGallery').onclick = () => { currentSubTab = 'gallery'; renderPlay(); };
    $('endToVoice').onclick = () => { currentSubTab = 'voice'; renderPlay(); };
    $('endReplay').onclick = () => { p.scene = 0; p.aff = 20; pushProg(c.id, p); renderStory(c); };
  } else {
    endEl.style.display = 'none';
  }

  const choiceBox = $('vnChoices');
  choiceBox.innerHTML = '';
  const hasChoices = Array.isArray(sc.choices) && sc.choices.length > 0;
  $('dialogueNext').style.display = (!hasChoices && !sc.isEnd) ? 'inline' : 'none';

  if (hasChoices) {
    sc.choices.forEach(ch => {
      const btn = document.createElement('button');
      const lockedClue = ch.requiresClue && !hasClue;
      btn.className = 'choice-btn' + (ch.requiresClue ? ' hidden-clue' : '');
      btn.innerHTML = `<span>${esc(ch.text)}</span><span>${lockedClue ? `🔒 ${c.clueCost || 1}` : '›'}</span>`;
      btn.onclick = () => {
        if (lockedClue) {
          confirmSpend(c.clueCost || 1, '히든 선택지 해금', '히든 단서를 열면 이 선택지를 고를 수 있어요.',
            { charId: c.id, category: 'clue', itemId: c.id, itemTitle: '히든 루트 단서' },
            () => { p.aff = Math.min(100, p.aff + (ch.aff || 0)); p.scene = ch.next ?? idx + 1; pushProg(c.id, p); toast('히든 루트로 진입했어요!'); renderStory(c); }
          );
          return;
        }
        p.aff = Math.min(100, p.aff + (ch.aff || 0));
        p.scene = ch.next ?? idx + 1;
        pushProg(c.id, p);
        renderStory(c);
      };
      choiceBox.appendChild(btn);
    });
  }
  $('dialogueBox').onclick = () => {
    if (hasChoices || sc.isEnd) return;
    p.scene = sc.next ?? Math.min(scenes.length - 1, idx + 1);
    pushProg(c.id, p);
    renderStory(c);
  };
}

function renderGallery(c) {
  const grid = $('galleryGrid'); grid.innerHTML = '';
  (c.gallery || []).forEach(item => {
    const isOpen = (item.cost || 0) <= 0 || !!state.unlocks?.gallery?.[item.id];
    const card = document.createElement('div');
    card.className = 'gallery-item' + (isOpen ? '' : ' locked');
    card.innerHTML = `
      <img src="${item.src || c.avatar}" alt="${esc(item.title)}">
      ${isOpen ? `<div class="gallery-caption">${esc(item.title)}</div>`
               : `<div class="gallery-overlay"><strong style="font-size:14px;">${esc(item.title)}</strong><span style="font-size:12.5px;">슬레이트 ${item.cost}개로 잠금 해제</span></div>`}
    `;
    card.onclick = () => {
      if (isOpen) showModal({ title: item.title, msg: item.desc || '', imgSrc: item.src || c.avatar, buttons: [{ label: '닫기' }] });
      else confirmSpend(item.cost, '비공개 컷 잠금 해제', `「${item.title}」 일러스트를 영구 소장할까요?`,
        { charId: c.id, category: 'gallery', itemId: item.id, itemTitle: item.title },
        () => { toast('비공개 컷이 열렸어요!'); renderGallery(c); }
      );
    };
    grid.appendChild(card);
  });
}

function renderVoices(c) {
  const listEl = $('voiceList'); listEl.innerHTML = '';
  const list = c.voices || [];
  if (!list.length) { listEl.innerHTML = '<p class="muted">등록된 음성 파일이 없어요.</p>'; return; }
  list.forEach(v => {
    const cost = calcVoiceCost(v.seconds);
    const isOpen = !!state.unlocks?.voices?.[v.id];
    const card = document.createElement('div');
    card.className = 'voice-card';
    card.innerHTML = `
      <div class="voice-top">
        <div>
          <div class="voice-title">${esc(v.title)}</div>
          <div class="voice-meta">${v.seconds}초 · 필요 슬레이트 ${cost}개${v.note ? ` · ${esc(v.note)}` : ''}</div>
        </div>
        ${isOpen ? '<span class="status-chip approved">해금 완료</span>' : `<button class="btn sm" data-vunlock="${v.id}">슬레이트 ${cost}개</button>`}
      </div>
      ${isOpen ? (v.src ? `<audio controls preload="metadata" src="${v.src}"></audio>` : `<div class="muted">해금 완료!</div>`) : ''}
    `;
    const btn = card.querySelector('[data-vunlock]');
    if (btn) btn.onclick = () => confirmSpend(cost, '보이스 파일 잠금 해제', `「${v.title}」 (${v.seconds}초) 음성을 열까요?\n(규칙: 10초당 슬레이트 1개)`,
      { charId: c.id, category: 'voice', itemId: v.id, itemTitle: v.title },
      () => { toast('보이스 파일이 열렸어요!'); renderVoices(c); }
    );
    listEl.appendChild(card);
  });
}

function renderShop() {
  $('bankInfoText').textContent = state.settings?.bank || '';
  const grid = $('packGrid'); grid.innerHTML = '';
  PACKS.forEach(pk => {
    const unit = Math.round(pk.price / pk.count).toLocaleString();
    const card = document.createElement('div');
    card.className = 'pack-card' + (selectedPackId === pk.id ? ' selected' : '');
    card.innerHTML = `<div class="pack-count">슬레이트 ${pk.count}개</div><div class="pack-price">${pk.price.toLocaleString()}원</div><div class="pack-unit">개당 ${unit}원 · ${pk.label}</div>`;
    card.onclick = () => { selectedPackId = pk.id; renderShop(); };
    grid.appendChild(card);
  });
  const listEl = $('shopOrderList');
  if (!state.orders?.length) { listEl.innerHTML = '<p class="muted" style="margin-top:8px;">아직 충전 요청 내역이 없어요.</p>'; return; }
  listEl.innerHTML = state.orders.map(o => `
    <div class="order-item">
      <div><strong>${esc(o.depositor)}</strong> · 슬레이트 ${o.count}개 (${Number(o.price).toLocaleString()}원)<div class="muted" style="font-size:12px;">${esc(o.created_at)}</div></div>
      <span class="status-chip ${esc(o.status)}">${o.status === 'pending' ? '입금 대기' : o.status === 'approved' ? '충전 완료' : '취소됨'}</span>
    </div>
  `).join('');
}

$('submitOrderBtn').addEventListener('click', async () => {
  const dep = $('depositorInput').value.trim();
  if (!dep) { toast('입금자명을 입력해 주세요.'); return; }
  if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  const pk = PACKS.find(p => p.id === selectedPackId) || PACKS[1];
  try {
    await addDoc(collection(db, 'miyeonsi_orders'), {
      uid, depositor: dep, count: pk.count, price: pk.price, status: 'pending', createdAt: Date.now()
    });
    $('depositorInput').value = '';
    toast('입금 확인 요청이 접수됐어요!');
  } catch (e) {
    console.error(e);
    toast('요청 중 오류가 났어요.');
  }
});

$('goHomeBtn').onclick = () => switchView('home');
$('openShopBtn').onclick = () => switchView('shop');
$('backFromPlayBtn').onclick = () => switchView('home');
$('backFromShopBtn').onclick = () => switchView(lastView);
$('resetRouteBtn').onclick = () => {
  const p = ensureProg(activeCharId); p.scene = 0; p.aff = 20; pushProg(activeCharId, p);
  renderStory(getChar(activeCharId)); toast('처음 장면으로 돌아왔어요.');
};
document.querySelectorAll('[data-sub]').forEach(b => b.addEventListener('click', () => { currentSubTab = b.dataset.sub; renderPlay(); }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });

/* ---------- 부팅: 익명 로그인 → 내 문서 보장 → 실시간 구독 ---------- */
renderAll();
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    try {
      await signInAnonymously(auth);
    } catch (e) {
      console.error('[miyeonsi] anonymous sign-in failed', e);
      toast('연결에 실패했어요. 잠시 후 새로고침해 주세요.');
    }
    return;
  }
  uid = user.uid;
  try {
    await ensureUserDoc(uid);
  } catch (e) {
    console.error('[miyeonsi] ensureUserDoc', e);
  }
  subscribeUser();
  subscribeSettings();
  subscribeChars();
  subscribeOrders();
});
