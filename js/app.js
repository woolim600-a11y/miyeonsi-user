/* ============================================================
   팔레트 : 미연시 — 유저용 게임 사이트 (프로토타입 v4 · Firebase Firestore 실시간 DB)
   v4 반영: 슬레이트 + 인게임 코인(출근 알바) · MBTI 상성 · 기억 체크 · 랜덤 히든 대사
            · 세이브 아이템/질문권/호감도 조건 아이템 · 엔딩 8종 · 일러스트 등급 컬렉션
            · 보이스 샵 · 굿즈샵 커트라인 · DLC/시즌 · DJ 입점 플랫폼
   ============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth, signInAnonymously, onAuthStateChanged, signOut,
  signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
  GoogleAuthProvider, EmailAuthProvider,
  linkWithCredential, linkWithPopup, signInWithPopup, signInWithCredential
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot,
  collection, query, where, orderBy, limit, runTransaction, addDoc
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import {
  BRAND, DEFAULT_SLATES, PACKS, DEFAULT_SETTINGS, DEFAULT_CHARS, emptyUnlocks, calcVoiceCost, safeTitle,
  MBTI_LIST, HARU_MBTI, KYODOL_MBTI, charMbtiOf, compatOf, ENDINGS, KYODOL_ENDINGS, endingById, CARDS, KYODOL_CARDS, cardById, CARD_TIERS,
  LIMITED_NOTICE, VOICE_CLIPS, KYODOL_VOICE_CLIPS, KYODOL_TOUCH_REACTIONS, KYODOL_LIPSYNC_CLIPS, ALL_VOICE_CLIPS, voiceClipById, GOODS_ITEMS, GOODS_THRESHOLDS, GOODS_THRESHOLDS_NOTE, DLC_ITEMS,
  ITEM_PRICES, MAX_SAVE_SLOTS, MBTI_CHANGE_MAX, MBTI_CHANGE_COST, COIN_JOB,
  ITEM_AFF_MIN, ITEM_COIN_COST, MONEY_ENDING_COINS, HIDDEN_LINE_COST, CARD_UNLOCK_COST,
  EPILOGUE_ENDINGS, ENDING_RANKS
} from "./defaults.js?v=v2_41";
import { HARU_STORY } from "./story-haru.js?v=v2_41";
import { KYODOL_STORY } from "./story-kyodol.js?v=v2_41";
import { vnAudio } from "./audio.js?v=v2_41";
import { POV_CARDS, XOVER_POV_CARDS } from "./pov.js?v=v2_41";
import { XOVER_EPILOGUE } from "./story-xover.js?v=v2_41";
import { DEDUCTIONS, DEDUCTION_TARGETS, TARGET_NOTE, TARGET_CONFIRMED, MEMO_CLUES, clueTargetOf, GLOSSARY } from "./deductions.js?v=v2_41";
import { CHOICE_DIRS, CHOICE_DIR_ORDER, choiceDirOf, choiceDirsOf } from "./choice-dirs.js?v=v2_41";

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
let currentUser = null;
let subscribedUid = null;
let unsubUser = null;
let unsubOrders = null;
let globalSubsStarted = false;
let authMode = 'login';
let authBusy = false;
let afterAuthTarget = null;
let state = {
  slates: DEFAULT_SLATES,
  settings: { ...DEFAULT_SETTINGS },
  unlocks: emptyUnlocks(),
  progress: {},
  chars: DEFAULT_CHARS,
  orders: []
};

let activeCharId = state.chars[0]?.id || 'haru';
let collectionCharId = null;
let selectedPackId = 'p5';
let currentView = 'home';
let lastView = 'home';
let collectionTab = 'endings';
let collectionNoteFilter = 'all'; // v2.37 — 도감 「인물 노트」 캐릭터 필터('all' | 'haru' | 'kyodol')
let jobTimer = null;

const $ = id => document.getElementById(id);
/* v2.15 — 탭 대정리: DLC·시즌 삭제 · entry/feedback → 고객센터(viewSupport) 통합 · shop(충전)은 상단 + 시트로 진입 (탭 없음) */
const VIEW_IDS = { home: 'viewHome', story: 'viewStory', play: 'viewPlay', collection: 'viewCollection', voice: 'viewVoice', goods: 'viewGoods', support: 'viewSupport', shop: 'viewShop' };
/* v2.16 — #215 홈 상단 4대메뉴: 홈 · 스토리(서브탭 스토리|도감) · 샵(서브탭 보이스 샵|굿즈샵) · 고객센터(내부 탭 입점 안내|제보·게시판).
   대메뉴 [스토리]를 누르면 서브탭이 보이는 스토리 허브(viewStory)로 열리고, [샵]은 보이스 샵으로 바로 열린다.
   기존 라우팅 이름(play/collection/voice/goods/support)은 그대로 두고, 현재 뷰에서 대메뉴·서브탭을 파생시킨다(하위 호환). */
const MAIN_TAB_OF_VIEW = { home: 'home', story: 'play', play: 'play', collection: 'play', voice: 'voice', goods: 'voice', support: 'support', shop: '' };
const SUB_GROUP_OF_VIEW = { story: 'story', play: 'story', collection: 'story', voice: 'shop', goods: 'shop' };
const SUB_TAB_OF_VIEW = { story: 'play', play: 'play', collection: 'collection', voice: 'voice', goods: 'goods' };
let supportTab = 'entry'; // 고객센터 미니 탭: entry(스트리머 입점안내) | feedback(제보·게시판)
const TIER_KEY = { '노말': 'normal', '에픽': 'epic', '레전더리': 'legend' };
const TYPE_KEY = { '배드': 'bad', '히든': 'hidden', '노말': 'normal', '맥스': 'max' };
/* 냉담한 선택(호감도 하락 선택지) 누적 한도 — 이 이상 쌓이면 배드엔딩 직전 장면(d6_4)을 호감도만으로 자동 통과하지 못한다 */
const COLD_EDGE_LIMIT = 2;
/* 장면 감정 톤(v2.4) — 동일 구도에서 명도·채도·온도·그레인을 전환하는 tone 키. 장면 데이터에 tone이 없으면 무보정 */
const TONE_KEYS = ['tense', 'cold', 'warm'];
function toneClassOf(sc) { return sc && TONE_KEYS.includes(sc.tone) ? ` tone-${sc.tone}` : ''; }

/* 아날로그 라디오 주파수 배지(v2.5 · #46) — 극야 전용. 장면 tone을 다이얼 조율 상태로 매핑하고, 장면이 바뀔 때 조율 스윕을 재생 */
const RF_TUNE_LABEL = { clear: '수신 양호', tense: '노이즈', cold: '이탈', warm: '포근' };
const RF_TUNE_MHZ = { clear: '10.0', tense: '10.0', cold: '9.7', warm: '10.2' };
let rfTuneTimer = 0;
function updateRadioFreqChip(c, sc, tone, scId) {
  const rf = $('radioFreqChip');
  if (!rf) return;
  const isGeukya = !!c && c.id === 'haru';
  rf.hidden = !isGeukya;
  if (!isGeukya) return;
  const tune = TONE_KEYS.includes(tone) ? tone : 'clear';
  rf.dataset.tune = tune;
  const st = $('rfStatus'); if (st) st.textContent = RF_TUNE_LABEL[tune];
  const mh = $('rfMhz'); if (mh) mh.textContent = RF_TUNE_MHZ[tune];
  if (rf.dataset.scene === String(scId)) return;
  rf.dataset.scene = String(scId);
  rf.classList.remove('is-tuning');
  void rf.offsetWidth; // 리플로우 유도 — 조율 스윕 애니메이션 재시작
  rf.classList.add('is-tuning');
  clearTimeout(rfTuneTimer);
  rfTuneTimer = setTimeout(() => rf.classList.remove('is-tuning'), 620);
}

/* ---------- 스토리·캐릭터 데이터 레지스트리 (극야 = haru · 쿄돌 = kyodol) ---------- */
const STORIES = { haru: HARU_STORY, kyodol: KYODOL_STORY };
/* 서사 v2 — 진행 상태 마이그레이션 기준 버전 (story 객체의 version) */
const STORY_V2 = 2;
/* 두 루트의 이름·부제 (홈·플레이 헤더·챕터 맵 표기용 · DB 문서와 무관하게 고정) */
const ROUTE_META = {
  haru: { label: '심야 주파수 10PM', sub: '12분의 목격자', desc: '「심야 주파수 10PM」 — 사월의 밤, 22시 12분. 청취자 1의 정체를 쫓는 오디오 미스터리.' },
  kyodol: { label: '열두 번째 서가', sub: '낙엽 장서록', desc: '「열두 번째 서가」 — 시월의 도서관, 폐쇄를 앞둔 서고. 무엇이 기록되었는지를 묻는 청춘 반전 드라마.' }
};
function routeMetaOf(cid) { return ROUTE_META[cid] || ROUTE_META.haru; }
function storyOf(cid) { return STORIES[cid] || HARU_STORY; }
function hasStory(cid) { return !!STORIES[cid]; }
function endingsOf(cid) { return cid === 'kyodol' ? KYODOL_ENDINGS : ENDINGS; }
function cardsOf(cid) { return cid === 'kyodol' ? KYODOL_CARDS : CARDS; }
function allCards() { return [...CARDS, ...KYODOL_CARDS]; }
function cardPrefix(cid) { return cid === 'kyodol' ? 'k_' : ''; }
function collectionCid() {
  if (collectionCharId && hasStory(collectionCharId)) return collectionCharId;
  if (hasStory(activeCharId)) return activeCharId;
  return 'haru';
}

/* ---------- 유틸 ---------- */
/* 일러스트·배경 교체 캐시 버스트 — DB·localStorage에 저장된 옛 경로(?v=geukya1/2/3 …)에도 최신 버전을 강제 적용 */
const GEUKYA_V = 'geukya7'; // v2.29 — PNG→WebP 경량화(q90 · 알파 무손실) 반영 캐시 버스트
const KYODOL_V = 'kyodol10'; // v2.29 — PNG→WebP 경량화(q90 · 알파 무손실) 반영 캐시 버스트
const BG_V = 'v2_29'; // v2.29 — 배경 WebP 캐시 버스트(assets 불변 캐시)
function geukyaV(u) {
  if (typeof u !== 'string') return u;
  // v2.27 — 구 대표 컷(dj-haru-normal)은 홈 카드·클리어 초상에서도 신규 화풍 기준 컷으로 통일 (Firestore miyeonsi_chars 저장 경로 포함)
  // v2.29 — 배포에서 구 PNG를 제거했으므로 DB·localStorage에 저장된 옛 .png 경로도 .webp + 최신 버전으로 정규화한다
  const s = u.replace(/^assets\/dj-haru-normal\.(?:png|webp)(?:\?[^#]*)?/, 'assets/geukya-default.webp');
  return s
    .replace(/^(assets\/(?:dj-haru-(?:normal|secret)|geukya-[a-z]+))\.(?:png|webp)(?:\?[^#]*)?/, `$1.webp?v=${GEUKYA_V}`)
    .replace(/^(assets\/(?:kyodol-[a-z]+))\.(?:png|webp)(?:\?[^#]*)?/, `$1.webp?v=${KYODOL_V}`)
    .replace(/^(assets\/(?:bg-[a-z-]+))\.(?:png|webp)(?:\?[^#]*)?/, `$1.webp?v=${BG_V}`);
}

/* ---------- 캐릭터별 표정 세트 6종 (864×1152 · 투명 PNG 컷아웃) — 장면 태그 + 대사 문맥 연동 ---------- */
const CHAR_EXPR = {
  haru: {
    name: '극야',
    expr: {
      default:   `assets/geukya-default.webp?v=${GEUKYA_V}`,
      cold:      `assets/geukya-cold.webp?v=${GEUKYA_V}`,
      sleepy:    `assets/geukya-sleepy.webp?v=${GEUKYA_V}`,
      smirk:     `assets/geukya-smirk.webp?v=${GEUKYA_V}`,
      flustered: `assets/geukya-flustered.webp?v=${GEUKYA_V}`,
      hidden:    `assets/geukya-hidden.webp?v=${GEUKYA_V}`,
      /* v2.15 — 상황별 각도 일러스트(1팀장 아사 제작): 살짝 고개 숙인/내려다보는 각도 · 시선 회피·생각·긴장 대사에 line.expr로 선택 전환 */
      angleLookdown: `assets/geukya-lookdown.webp?v=${GEUKYA_V}`,
    },
    /* 장면 표정 태그(img) → 6종 매핑 */
    tag: { normal: 'default', smile: 'smirk', blush: 'flustered', serious: 'cold', secret: 'hidden', night: 'hidden', sad: 'cold' },
    /* 대사 문맥 보정 — 뚜렷한 단서가 있을 때만 장면 태그를 덮어쓴다 */
    cues: [
      ['hidden',    /비공개|히든|심야|자정|속삭|단둘이|남몰래/],
      ['sleepy',    /하품|졸(?:려|린|음)|나른|피곤|잠이|눈꺼풀|꾸벅|몽롱|밤새(?:웠|우)|자야/],
      ['flustered', /당황|헉|빨개|붉어|놀라|깜짝|흔들|부들|쩔쩔|얼레벌레|어버버|으아|멈칫|뭐야, 그 대답|심장이 (?:쿵|두근)|얼굴이 (?:빨|붉)/],
      ['smirk',     /ㅋ|ㅎㅎ|히죽|장난|놀려|능글|의미심장|쿡|쓱 웃|웃으며|웃었|미소/],
      ['cold',      /차갑|냉정|싸늘|진지|단호|가차|노려|낮게|흐려|침묵|무섭|딱 잘라/],
    ],
    alphaExcept: 'hidden',
  },
  kyodol: {
    name: '쿄돌',
    /* v2.14 — 새 기준 일러스트 기반 교복 표정 6종 (default·smile·shy→blush·pout·strict·surprised) */
    expr: {
      default:   `assets/kyodol-default.webp?v=${KYODOL_V}`,
      smile:     `assets/kyodol-smile.webp?v=${KYODOL_V}`,
      blush:     `assets/kyodol-blush.webp?v=${KYODOL_V}`,
      pout:      `assets/kyodol-pout.webp?v=${KYODOL_V}`,
      strict:    `assets/kyodol-strict.webp?v=${KYODOL_V}`,
      surprised: `assets/kyodol-surprised.webp?v=${KYODOL_V}`,
      /* 기존 스토리(img: serious)·POV(pov.js expr: serious)·구 키 호환 — 같은 new strict 컷 */
      serious:   `assets/kyodol-strict.webp?v=${KYODOL_V}`,
      angry:     `assets/kyodol-strict.webp?v=${KYODOL_V}`,
      /* v2.15 — 상황별 각도 일러스트(1팀장 아사 제작): 살짝 3/4 측면 각도 · 시선 회피·망설임·생각 대사에 line.expr로 선택 전환 */
      angle3q:   `assets/kyodol-threequarter.webp?v=${KYODOL_V}`,
    },
    tag: { normal: 'default', smile: 'smile', blush: 'blush', serious: 'strict', secret: 'smile', night: 'default', sad: 'pout', pout: 'pout', angry: 'strict', surprised: 'surprised' },
    cues: [
      ['surprised', /놀라|깜짝|헉|어\?|뭐라고|화들짝|눈이 커|눈을 크게/],
      ['strict',    /진지하게|심각|단호|냉정|낮게|흐려|침묵|화가 나|화났|짜증|엄하게|지적/],
      ['blush',     /빨개|붉어|얼굴을 붉히|귀 끝이 (?:붉|빨)|쩔쩔|어버버|멈칫|심장이 (?:쿵|두근)|부끄|홍조/],
      ['pout',      /흥,|흥\.|삐(?:친|쳐|짐)|토라|투덜|시무룩|새침/],
      ['smile',     /ㅋ|ㅎㅎ|히죽|장난|놀려|능글|의미심장|싱긋|방긋|웃으며|웃었|미소|…풉/],
    ],
    alphaExcept: null,
  }
};
function charExpr(cid) { return CHAR_EXPR[cid] || CHAR_EXPR.haru; }
function exprForLine(cid, sc, line) {
  const cf = charExpr(cid);
  const base = cf.tag[sc?.img || 'normal'] || 'default';
  if (line?.expr && cf.expr[line.expr]) return line.expr;
  if (line && line.who === cf.name && line.text) {
    for (const [k, re] of cf.cues) if (re.test(line.text)) return k;
  }
  return base;
}
function applyCharExpr(cid, expr) {
  const el = $('vnSprite'); if (!el) return;
  const cf = charExpr(cid);
  const key = cf.expr[expr] ? expr : 'default';
  if (el.dataset.expr === key && el.dataset.char === cid) return;
  el.dataset.expr = key; el.dataset.char = cid;
  el.className = 'sprite';
  void el.offsetWidth;
  el.src = cf.expr[key];
  el.classList.add(`expr-${key}`, 'expr-swap');
  // 극야 06-hidden(심야 부스 프레임)만 카드 프레임 유지 · 나머지 투명 배경 컷아웃은 실루엣 드롭섀도우만
  if (key !== cf.alphaExcept) el.classList.add('vn-sprite--alpha');
}
/* 표정 세트 프리로드 — 표정 전환 시 깜빡임 방지
   v2.29 — 홈 첫 로드에서 두 캐릭터 14컷(구 PNG 약 10.7MB)을 전부 받던 것을, 플레이 진입 시 현재 캐릭터 세트만 받도록 지연(CWV) */
const _preloadedExpr = new Set();
function preloadCharExprs(cid) {
  if (_preloadedExpr.has(cid)) return;
  const cf = CHAR_EXPR[cid];
  if (!cf) return;
  _preloadedExpr.add(cid);
  Object.values(cf.expr).forEach(s => { const im = new Image(); im.src = s; });
}
/* v2.26 · v2.30 주석 정리 — `memory`라는 이름은 코드에서 서로 다른 세 뜻으로 쓰인다(이름만 같고 데이터·저장 키는 그대로, v2.30은 주석만 정리):
     ① 장면 `sc.memory`        — 회상 시점 스탬프 문자열(예: '3년 전 · 10월 31일') · 이 함수가 읽는 값 · v2.26 세피아 사진 모드 트리거
     ② 선택지 `ch.memory`      — 기억 체크(sc.memoryCheck) 선택지의 정답 표시 'correct' | 'wrong' · choiceIsRight()·renderChoices()·sceneChoices()
     ③ 진행 플래그 `p.flags.memory` — 마지막 기억 체크 결과를 남기는 저장 키('correct' | 'wrong' | null) · 세이브 스키마의 일부라 키명 변경 금지
     (+ DOM 장식 속성 `stageEl.dataset.memory` = ①의 스탬프 사본 · 저장 데이터 아님) */
function memoryStampOf(sc) {
  if (!sc || typeof sc !== 'object') return '';
  // ① 장면 전용 sc.memory(회상 시점 문자열)만 읽는다 — ②·③과 혼동 금지
  return typeof sc.memory === 'string' ? sc.memory.trim() : '';
}
/* v2.26 — 지문/속마음(괄호 독백) 줄 판정: 주인공 '나'의 괄호로만 감싼 줄은 이름표를 숨기고 이탤릭 서술로 보여 준다 */
function isInnerLine(line) {
  if (!line || line.who !== '나') return false;
  const t = String(line.text || '').trim();
  // v2.29 — 반각 (…) 외에 전각 괄호 （…）로 감싼 지문도 같은 이탤릭 서술로 안전 대응
  return (t.startsWith('(') && t.endsWith(')')) || (t.startsWith('（') && t.endsWith('）'));
}
/* v2.33 — "괄호형 행동 지시" 나레이터 지문 판정(30회차 · 『Golden Hour』 이식):
   나레이터 줄 전체를 괄호 (…)／（…）로 감싼 연출 지문 1줄(예 `(수첩을 펼쳐, 지금까지 모은 관찰 단서를 다시 살펴보자.)`).
   주인공 '나'의 괄호 속마음(isInnerLine · 이탤릭)과 구분해, 이름표 없이 왼쪽 얇은 선이 있는
   절제된 연출 지문 톤(.is-dir · 비이탤릭 세리프)으로 보여 준다. 컷·단어 컷·말풍선과는 배타. */
function isStageDirLine(line) {
  if (!line || line.who !== '나레이터') return false;
  const t = String(line.text || '').trim();
  return (t.startsWith('(') && t.endsWith(')')) || (t.startsWith('（') && t.endsWith('）'));
}
/* v2.34 — 테이프·방송·녹음 줄 인라인 파형 배지(31회차 · 아사 30차 『Room 404 Has No Key』 $0 이식):
   극야 루트(story-haru.js)의 기존 줄 가운데 방송·녹음·테이프 맥락에만 데이터 표시 `signal`을 달아 두고,
   대사창 첫 줄 왼쪽에 4막대 파형 배지(.tape-wave)를 인라인으로 보여 준다. 문장·데이터 리라이트 0.
   - kind: 'onair'(전파 송출 · 빨간불 · 주파수 멘트) · 'rec'(마이크 테스트 · 녹음 · 재생) · 'tape'(테이프 청취)
   - 쿄돌 루트는 기록·장부·만년필 맥락이라 파형을 붙이지 않는다(cid !== 'haru' → 항상 '').
   - 컷(.is-cut)·한 단어 컷(.is-word)·연출 지문(.is-dir)·말풍선(.is-bubble)과는 배타. */
const SIGNAL_KINDS = { onair: '전파 송출', rec: '녹음', tape: '테이프' };
function signalKindOf(cid, line) {
  if (cid !== 'haru' || !line || typeof line !== 'object') return '';
  const k = line.signal;
  return (typeof k === 'string' && Object.prototype.hasOwnProperty.call(SIGNAL_KINDS, k)) ? k : '';
}
/* v2.34 — 파형 배지 정리(대사창 클래스·데이터 속성·배지 요소) — 정지 컷·무응답·스토리 없음·화면 이탈에서 호출 */
function hideDialogueSignal() {
  const dbox = $('dialogueBox');
  if (dbox) { dbox.classList.remove('is-signal'); delete dbox.dataset.signal; }
  const tw = $('dialogueTapeWave');
  if (tw) { tw.hidden = true; tw.dataset.kind = ''; }
}
/* v2.37 — 「나레이션 라벨」: 일반 나레이터 대사(.dialogue.is-narrator 중 연출 지문·컷·한 단어 컷·말풍선·침묵 반응이 아닌
   서술 줄)의 빈 #speakerName 자리에 표시하는 루트/장르 고정 소형 대문자 라벨(33차 아사 『After Hours: Second Light』 $0 이식).
   캐릭터 이름표·주인공 호칭(.is-mine)·연출 지문(.is-dir)과 배타 — 데이터·로직 변경 없이 텍스트/CSS만. */
const NARRATION_LABELS = { haru: 'NIGHT BROADCAST', kyodol: 'AUTUMN LIBRARY' };
function narrationLabelOf(cid) {
  return (typeof cid === 'string' && Object.prototype.hasOwnProperty.call(NARRATION_LABELS, cid)) ? NARRATION_LABELS[cid] : '';
}
/* v2.40 — 「화자 스포트라이트 디밍」 판정(순수 조회 · 36회차 아사 『The Midnight Key』 보너스 제안 $0 이식):
   대사창에서 인물이 직접 말하는 일반 대사 줄(line.who가 캐릭터·주인공 '나')일 때만 true.
   나레이터 · 속마음/지문(isInnerLine) · 연출 지문(isStageDirLine) · 말풍선 · 침묵 줄 · 엔딩은 false. */
function speakerSpotlightOn(line, opts) {
  if (!line || typeof line !== 'object') return false;
  const o = opts || {};
  if (o.ended || o.bubble || o.silence) return false;
  if (line.who === '나레이터') return false;
  if (isInnerLine(line) || isStageDirLine(line)) return false;
  return true;
}
/* v2.17 — "한 줄 컷" 내레이션 판정(14차 이식 아이디어): line.cut === true(명시) 또는 6자 이하의 짧은 나레이터 한 줄(예: g1_1 「톡.」) */
function isCutLine(line) {
  if (!line || typeof line !== 'object') return false;
  if (line.cut === true) return true;
  if (line.cut === false) return false;
  const t = String(line.text || '').trim();
  return line.who === '나레이터' && t.length > 0 && t.length <= 6;
}
/* v2.23 — "한 단어 컷" 판정(20차 Wishkeeper's Bargain 이식): 컷 줄 중 앞뒤 문장부호·줄표를 걷어낸 알맹이가
   공백·쉼표 없는 한 단어(1~4자)인 줄. 예: 「톡.」 「철컥.」 「딸깍.」 「— 정적.」 「두근.」
   두 단어 이상 문장 컷(「귀 끝이 붉다.」 「사각, 사각.」)와 구분해 더 큰 글자·박동 연출을 따로 입힌다. */
function isWordCutLine(line) {
  if (!isCutLine(line)) return false;
  const t = String(line.text || '').trim().replace(/^[…—–\-]+/, '').replace(/[….,!?~·'"()「」]+$/, '').trim();
  if (!t || /[\s,]/.test(t)) return false;
  return t.length >= 1 && t.length <= 4;
}
/* v2.23 — 선택지 조건 공용 툴팁 바 (20차 라이브 v2.22 관찰 ②: 2번째 이후 선택지 호버 툴팁이 위 선택지 버튼과 겹침)
   - 조건 문구(.cb-cond)는 접근성(aria-describedby)을 위해 버튼 안에 그대로 두고,
     보이는 툴팁은 선택지 묶음 바로 위의 공용 바(#choiceCondTip) 하나로 모은다 → 어떤 선택지 위치에서도 다른 버튼을 가리지 않는다.
   - 호버·포커스·ⓘ 탭(.cond-open)으로 뜨는 동작과 문구는 기존과 동일. */
function choiceCondTipEl() { return document.getElementById('choiceCondTip'); }
function positionChoiceCondTip() {
  const tip = choiceCondTipEl(); const box = $('vnChoices');
  const host = tip && tip.parentElement;
  if (!tip || !box || !host) return;
  // v2.29.1 — 선택지는 다시 대사창 위. 툴팁 바는 #vnChoices 실측으로 선택지 묶음 바로 위에 띄운다.
  const hr = host.getBoundingClientRect(), cr = box.getBoundingClientRect();
  if (!hr.height || !cr.height) return;
  // v2.33 — '다시 살펴보기' 버튼이 보이면 선택지 바로 위가 아니라 그 버튼 위로 올려 겹치지 않게 한다
  let anchorTop = cr.top;
  const rcWrap = $('recheckWrap');
  if (rcWrap && !rcWrap.hidden) {
    const rb = rcWrap.getBoundingClientRect();
    if (rb.height > 0) anchorTop = Math.min(anchorTop, rb.top);
  }
  // v2.33.1 — 속마음 훅 밴드(#choiceHook · v2.32)가 보이면 툴팁을 그 위로 올려 훅을 가리지 않게 한다(30차 P3 관찰)
  const hookBand = $('choiceHook');
  if (hookBand && !hookBand.hidden) {
    const hb = hookBand.getBoundingClientRect();
    if (hb.height > 0) anchorTop = Math.min(anchorTop, hb.top);
  }
  tip.style.bottom = `${Math.max(0, Math.round(hr.bottom - anchorTop + 9))}px`;
}
function hideChoiceCondTip() {
  const tip = choiceCondTipEl();
  if (!tip) return;
  tip.hidden = true; tip.textContent = ''; tip.style.bottom = '';
}
function showChoiceCondTip(cond, num) {
  const tip = choiceCondTipEl();
  if (!tip || !cond) return;
  collapseRecheckPanel(); // v2.33 — 선택지 조건 툴팁 바가 '다시 살펴보기' 패널과 겹치지 않게 패널을 접는다
  // v2.24 — 어느 선택지의 조건인지 공용 바에 번호를 병기한다 (예: `1번 선택지 ⓘ 호감도 60 이상 · 성공 분기`)
  const n = Math.round(Number(num) || 0);
  const numHtml = n > 0 ? `<span class="cct-num">${n}번 선택지</span>` : '';
  tip.innerHTML = `<span class="cct-ic" aria-hidden="true">ⓘ</span>${numHtml}<span class="cct-text">${esc(cond)}</span>`;
  tip.hidden = false;
  positionChoiceCondTip();
}
/* v2.24 — 말풍선 누적 고백 컷 (21차 EVERMORE-EVERMELL 이식):
   장면 줄에 bubbles 배열이 있으면 한 번에 문단을 띄우지 않고, 클릭·키마다 짧은 말풍선을 한 칸씩 쌓는다.
   v2.28 — 중복 문장 제거: 말풍선 문장은 무대 위 #vnBubbleStack 에만 쌓고, 하단 대사창은 같은 문장을 다시 쓰지 않고
           진행 안내(`말풍선 2 / 4` + `다음 말풍선 ▾`)만 남긴다. LOG 에는 원문 한 줄(line.text)이 한 번만 기록된다.
   - SKIP · ⏭ 선택지 점프 · prefers-reduced-motion(vnDraftMotionOk=false)에서는 남은 말풍선을 즉시 전부 펼친다.
   - 대사창 등장 정지 컷(.is-beat) 분기와는 별개라 충돌하지 않고, 말풍선 줄에서는 .is-cut/.is-word를 강제로 끈다. */
let vnBubbles = null;
function renderVnBubbles(list, idx, who) {
  const box = $('vnBubbleStack');
  if (!box) return;
  if (!Array.isArray(list) || !list.length) {
    box.hidden = true; box.innerHTML = ''; box.removeAttribute('data-who'); box.removeAttribute('data-count'); box.removeAttribute('data-total');
    return;
  }
  box.hidden = false;
  const whoTxt = String(who || '');
  if (box.dataset.who !== whoTxt) box.dataset.who = whoTxt;
  box.setAttribute('aria-label', whoTxt ? `${whoTxt} 말풍선 대사` : '말풍선 대사'); // v2.28 — 말풍선 레이어가 대사 본문을 낭독
  const want = Math.max(1, Math.min(list.length, (Number(idx) || 0) + 1));
  const have = box.children.length;
  if (have > want) box.innerHTML = '';
  for (let i = box.children.length; i < want; i++) {
    const b = document.createElement('div');
    b.className = 'vn-bubble' + (i === want - 1 ? ' is-latest' : '') + (i >= have ? ' bub-in' : '');
    b.textContent = list[i];
    box.appendChild(b);
  }
  Array.prototype.forEach.call(box.children, (el, i) => el.classList.toggle('is-latest', i === want - 1));
  box.dataset.count = String(want);
  box.dataset.total = String(list.length);
}
function finishBubbleLine() {
  if (!vnBubbles || vnBubbles.idx >= vnBubbles.total - 1) return;
  vnBubbles.idx = vnBubbles.total - 1;
  if (currentView === 'play') renderPlay();
}
/* v2.24 — "선택 전 스쳐 본 횟수" 기억 (21차 EVERMORE-EVERMELL 이식 · 안전 범위 카운터):
   선택지 화면에서 실제로 고르지 않은 다른 답 위에 시선(호버·포커스)이 머문 개수를 세어
   캐릭터별 localStorage(miyeonsi_skim_v1_${cid})에 누적한다. 챕터 수(38/37)·엔딩 DP와 무관한 순수 기록이며,
   선택 직후 정지 컷 문구(choiceSkimBeatLine)와 최종 YES/NO 선택 토스트에만 짧게 반영한다. */
const SKIM_KEY_PREFIX = 'miyeonsi_skim_v1_';
let vnSkimKey = '', vnSkimHover = new Set(), vnLastSkimInfo = { skim: 0, visits: 1, picks: 0 };
function skimKeyOf(cid) { return `${SKIM_KEY_PREFIX}${cid}`; }
function loadSkimStore(cid) {
  try {
    const raw = localStorage.getItem(skimKeyOf(cid));
    const s = raw ? JSON.parse(raw) : null;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return { total: 0, picks: 0, scenes: {} };
    const scenes = {};
    if (s.scenes && typeof s.scenes === 'object' && !Array.isArray(s.scenes)) {
      Object.keys(s.scenes).forEach(k => { if (isStorySceneId(cid, k)) scenes[k] = clampSafeInt(s.scenes[k], 0, 999, 0); });
    }
    return { total: clampSafeInt(s.total, 0, 99999, 0), picks: clampSafeInt(s.picks, 0, 9999, 0), scenes };
  } catch (e) { return { total: 0, picks: 0, scenes: {} }; }
}
function saveSkimStore(cid, s) {
  try { localStorage.setItem(skimKeyOf(cid), JSON.stringify(s)); } catch (e) { /* noop */ }
}
function skimReset(key) {
  if (vnSkimKey !== key) { vnSkimKey = key; vnSkimHover = new Set(); }
}
function skimHover(idx) { if (idx >= 0) vnSkimHover.add(idx); }
function recordChoiceSkim(cid, scId, chosenIdx) {
  const skim = Array.from(vnSkimHover).filter(i => i !== chosenIdx).length;
  const st = loadSkimStore(cid);
  const visits = (st.scenes[scId] || 0) + 1;
  st.total = clampSafeInt(st.total + skim, 0, 99999, 0);
  st.picks = clampSafeInt(st.picks + 1, 0, 9999, 0);
  st.scenes[scId] = clampSafeInt(visits, 0, 999, 0);
  saveSkimStore(cid, st);
  vnSkimHover = new Set();
  vnLastSkimInfo = { skim, visits, picks: st.picks };
  return vnLastSkimInfo;
}
function clearSkimStore(cid) { try { localStorage.removeItem(skimKeyOf(cid)); } catch (e) { /* noop */ } }
/* v2.26 — 스침 기억 문구를 짧은 머리말로 축약(22차 관찰: 티어 문구와 병기하면 70~80자로 길어짐).
   choiceBeatText()가 티어 문구 앞에 ` — `로 이어 한 줄 정지 컷에 들어가게 한다. */
function choiceSkimBeatLine(info) {
  const skim = Number(info && info.skim) || 0;
  const visits = Number(info && info.visits) || 1;
  if (skim >= 3) return `…다른 답 ${skim}번 스침`;
  if (skim === 2) return '…다른 답 두 번 스침';
  if (skim === 1) return '…다른 답 한 번 스침';
  if (visits >= 2) return '…다시 마주한 선택';
  return '';
}
function skimToast(info) {
  const skim = Number(info && info.skim) || 0;
  if (skim > 0) toast(`👀 다른 답을 ${skim}번 스쳤지만, 대답은 하나예요.`);
}
/* v2.17 — 선택 반응(react) 연속 줄에서 선택 직후 지정한 교복 표정(expr)을 다음 줄까지 이어 간다 */
function reactExprAt(lines, idx) {
  if (!Array.isArray(lines)) return '';
  const start = Math.min(idx, lines.length - 1);
  for (let i = start; i >= 0; i--) {
    const e = lines[i] && lines[i].expr;
    if (e) return e;
  }
  return '';
}
const DEFAULT_AVATAR = `assets/geukya-default.webp?v=${GEUKYA_V}`;

/* ---------- 장면 배경 매핑 (캐릭터 기본 배경 normalBg·rooftopBg 외 추가 배경 키) ---------- */
const BG_EXTRA = {
  convenience: `assets/bg-convenience.webp?v=${BG_V}`,   // 극야 편의점 장면(야간)
  store: `assets/bg-store-day.webp?v=${BG_V}`,           // 쿄돌 점심시간 매점(낮)
  gate: `assets/bg-autumn-gate.webp?v=${BG_V}`,          // 쿄돌 교문 앞(가을 노을)
  festival: `assets/bg-festival-autumn.webp?v=${BG_V}`,  // 쿄돌 축제 전야 교정(가을)
  library: `assets/bg-autumn-library.webp?v=${BG_V}`     // v2 크로스오버 · 도서관 열람실(기존 배경 재사용)
};
function sceneBgFor(c, sc) {
  // v2.29 — DB에 저장된 옛 .png 배경 경로도 geukyaV가 .webp + 최신 버전으로 정규화
  if (sc?.bg === 'rooftop') return geukyaV(c.rooftopBg) || `assets/bg-rooftop.webp?v=${BG_V}`;
  if (sc?.bg && BG_EXTRA[sc.bg]) return BG_EXTRA[sc.bg];
  return geukyaV(c.normalBg) || `assets/bg-campus.webp?v=${BG_V}`;
}

/* ---------- 가상 시간대 배지 — 장면 mood·배경·장소 맥락으로 짧은 시간대 칩 ---------- */
function sceneTimeOf(sc) {
  if (!sc) return null;
  const place = String(sc.place || '');
  const title = String(sc.title || '');
  if (sc.bg === 'festival' || /축제/.test(place)) {
    return /전야/.test(title)
      ? { key: 'festival', icon: '🍂', label: '축제 전야' }
      : { key: 'festival', icon: '🍂', label: '축제' };
  }
  switch (sc.mood) {
    case 'morning': return { key: 'morning', icon: '🌅', label: '아침' };
    case 'noon': return { key: 'noon', icon: '🌤', label: '점심' };
    case 'sunset': return { key: 'sunset', icon: '🌆', label: '노을' };
    case 'dusk': return { key: 'dusk', icon: '🌇', label: '방과 후' };
    case 'night': return { key: 'night', icon: '🌙', label: '밤' };
    case 'rain': return { key: 'rain', icon: '🌧', label: '비 오는 방과 후' };
    case 'convenience': return { key: 'noon', icon: '🌤', label: '점심' };
    default: return { key: 'noon', icon: '🌤', label: '점심' };
  }
}
function applySceneTimeChip(sc) {
  const el = $('sceneTimeChip'); if (!el) return;
  const t = sceneTimeOf(sc);
  if (!t) { el.style.display = 'none'; el.textContent = ''; el.removeAttribute('data-time'); return; }
  el.style.display = '';
  el.textContent = `${t.icon} ${t.label}`;
  el.dataset.time = t.key;
  el.title = `가상 시간대 · ${t.label}`;
}

/* ---------- v2.32 — 장면 시간·장소 스탬프 한 줄(29회차 · 『Nine years』 시간·장소 스탬프 이식) ----------
   새 씬(또는 시간·장소가 바뀌는 씬)에 들어올 때 무대 상단 안전 영역에 `◇ 요일 · 장소 · 시간대` 한 줄을
   약 2초 은은하게 페이드 인/아웃(#scenePlaceStamp · pointer-events:none · aria-hidden)으로 보여 준다.
   데이터는 새로 만들지 않고 기존 #sceneTimeChip(sceneTimeOf)과 sc.place 를 그대로 재사용한다.
   예: place '도서관 게시판 · 목요일' + mood noon → '목요일 · 도서관 게시판 · 점심' */
function sceneStampWhenWord(w, timeLabel) {
  const s = String(w || '').trim();
  if (!s) return false;
  if (/^(월|화|수|목|금|토|일)요일$/.test(s)) return true;
  if (/^\d{1,2}:\d{2}$/.test(s)) return true;
  if (/^\d{1,2}시(\s*\d{1,2}분)?$/.test(s)) return true;
  if (/^\d{1,2}분$/.test(s)) return true;
  if (/^\d{1,2}월$/.test(s) || /^\d{1,2}일$/.test(s)) return true;
  return !!(timeLabel && s.includes(timeLabel));
}
function sceneStampTextOf(sc) {
  if (!sc || typeof sc !== 'object') return '';
  const raw = String(sc.place || '').trim().split(/\s*·\s*/).map(s => s.trim()).filter(Boolean);
  const mainPlace = raw[0] || '';
  const t = sceneTimeOf(sc); // #sceneTimeChip 과 같은 시간대 판정
  let time = t ? String(t.label || '') : '';
  const when = [];
  raw.slice(1).forEach(seg => {
    const words = seg.split(/\s+/).filter(Boolean);
    if (!words.length || !words.every(w => sceneStampWhenWord(w, time))) return; // 부제(? 재미·설명)는 넣지 않는다
    words.forEach(w => {
      if (time && w.includes(time)) { time = w; return; } // '점심시간' 처럼 시간대 말이 붙어 있으면 시간 자리로
      when.push(w);
    });
  });
  const whenText = when.join(' ');
  const timeInWhen = !!(time && when.includes(time)); // '10월 31일 밤' 처럼 때 안에 이미 들어간 시간대는 겹치므로 뺀다
  return [whenText, mainPlace, timeInWhen ? '' : time].filter(Boolean).join(' · ');
}
const SCENE_STAMP_MS = 2000; // 표시 유지(페이드 인 .35s + 유지 + 페이드 아웃 .38s)
/* v2.34 — 스탬프 재진입 억제(30차 P3 관찰 ②): `charId:sceneId` 기준으로 '직전에 실제로 표시한 장면'을 기억해
   홈→이어하기로 같은 장면에 다시 들어오면 같은 스탬프를 중복 표시하지 않는다.
   - `sceneStampKey`     : 마지막으로 실제로 표시한 장면 키(`${cid}:${scId}`) · 플레이 뷰 이탈·탭 내 새로고침에도 유지
   - `sceneStampPending` : 카드 뒤 지연 표시를 기다리는 장면 키(표시 전 이탈·장면 변경 시 비움)
   새 장면 진입·캐릭터 전환(키의 cid가 다름)·처음부터 다시하기(sessionStorage 키 삭제)에서만 다시 뜬다.
   v2.36 — 같은 탭에서 새로고침(F5)해도 같은 장면 스탬프가 다시 뜨지 않도록 sessionStorage(`miyeonsi_stamp_key_v1`)에 보관한다.
   sessionStorage를 쓸 수 없는 환경(사생활 보호 모드 등)에서는 메모리 변수만으로 동작한다. */
const SCENE_STAMP_STORE_KEY = 'miyeonsi_stamp_key_v1';
function loadSceneStampKey() {
  try { return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SCENE_STAMP_STORE_KEY)) || ''; } catch (e) { return ''; }
}
let sceneStampKey = loadSceneStampKey(), sceneStampPending = '', sceneStampDelayTimer = null, sceneStampTimer = null, sceneStampFadeTimer = null;
function persistSceneStampKey(k) {
  sceneStampKey = k || '';
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (sceneStampKey) sessionStorage.setItem(SCENE_STAMP_STORE_KEY, sceneStampKey);
    else sessionStorage.removeItem(SCENE_STAMP_STORE_KEY);
  } catch (e) {}
}
function hideScenePlaceStamp() {
  clearTimeout(sceneStampDelayTimer); clearTimeout(sceneStampTimer); clearTimeout(sceneStampFadeTimer);
  sceneStampDelayTimer = sceneStampTimer = sceneStampFadeTimer = null;
  sceneStampPending = ''; // v2.34 — 대기 중 표시가 취소됐으니 '표시한 장면'으로 기록하지 않는다
  const el = $('scenePlaceStamp'); if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
  el.innerHTML = '';
}
/* 상단 안전 영역 배치 — HUD 아래에서 시작해, 가로로 겹치는 히든 배너·단서 토스트·사운드 캡션·회상 스탬프의 아래로 내린다 */
function positionScenePlaceStamp(el) {
  const stage = $('stageBox'); if (!stage || !el) return;
  const sr = stage.getBoundingClientRect();
  const hud = stage.querySelector('.vn-hud');
  let top = hud ? Math.round(hud.getBoundingClientRect().bottom - sr.top + 8) : 66;
  const me = el.getBoundingClientRect();
  ['hiddenNotice', 'clueGainToast', 'soundCaption', 'memoryStamp'].forEach(id => {
    const o = $(id); if (!o || o.hidden) return;
    if (o.style && o.style.display === 'none') return;
    const r = o.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) return;
    if (r.right <= me.left || r.left >= me.right) return; // 가로로 겹치지 않으면 그대로 둔다(데스크톱 좌우 캡션·스탬프)
    const below = Math.round(r.bottom - sr.top + 8);
    if (below > top) top = below;
  });
  el.style.top = `${Math.max(56, top)}px`;
}
function showScenePlaceStamp(cid, sc) {
  if (currentView !== 'play' || !sc || vnUiHidden) return false;
  const el = $('scenePlaceStamp'); if (!el) return false;
  const text = sceneStampTextOf(sc);
  if (!text) return false;
  el.innerHTML = `<span class="sps-mark" aria-hidden="true">◇</span><span class="sps-text">${esc(text)}</span>`;
  el.hidden = false;
  positionScenePlaceStamp(el);
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(sceneStampTimer); clearTimeout(sceneStampFadeTimer);
  sceneStampTimer = setTimeout(() => {
    sceneStampTimer = null;
    el.classList.remove('show');
    sceneStampFadeTimer = setTimeout(() => { sceneStampFadeTimer = null; el.hidden = true; el.innerHTML = ''; }, 380);
  }, SCENE_STAMP_MS);
  return true;
}
/* 새 장면 진입 시 호출 — 챕터 타이틀 카드·장면 전환 카드가 먼저 뜨면 그 카드가 끝난 뒤에 이어서 띄운다(겹침 0) */
function scheduleScenePlaceStamp(cid, scId, sc, delayMs) {
  clearTimeout(sceneStampDelayTimer); sceneStampDelayTimer = null;
  clearTimeout(sceneStampTimer); clearTimeout(sceneStampFadeTimer);
  const stampKey = `${cid}:${scId}`; // v2.34 — 재진입 억제 기준 키(charId:sceneId)
  const cancelPending = () => { if (sceneStampPending === stampKey) sceneStampPending = ''; };
  const run = () => {
    sceneStampDelayTimer = null;
    if (currentView !== 'play' || activeCharId !== cid || vnUiHidden) { cancelPending(); return; }
    const p2 = state.progress && state.progress[cid];
    if (!p2 || p2.scene !== scId || p2.ended) { cancelPending(); return; } // 기다리는 사이 다른 장면으로 넘어갔으면 띄우지 않는다
    if (showScenePlaceStamp(cid, sc)) persistSceneStampKey(stampKey); // v2.34 — 실제로 표시한 장면만 기억 · v2.36 — sessionStorage에도 보관(새로고침 중복 억제)
    cancelPending();
  };
  if (delayMs > 0) sceneStampDelayTimer = setTimeout(run, delayMs);
  else run();
}

/* ---------- v2.39 — 장 경계 '책갈피' 한 줄 (35차 아사 『AFTER SCHOOL LIBRARY』 $0 이식 아이디어 ② 변형) ----------
   장(G1~G7 · K1~K7)이 바뀌어 그 장의 첫 장면에 들어올 때, 챕터 타이틀 카드(1.34초)와 장면 시간·장소 스탬프(2초)가
   끝난 뒤 무대 상단 안전 영역에 그 장의 책갈피 한 줄을 약 2.2초 은은하게 보여 준다.
   - 루트 톤 구분: 극야 = 밤 방송 주파수(📻 · 쿨 블루) / 쿄돌 = 가을 도서관 책갈피(🔖 · 웜 앰버)
   - 스포일러 없는 짧은 한 줄(CHAPTER_SUMMARIES 와 별개 데이터 · 진행·호감도·flags·저장값 변경 0)
   - 장면 스탬프(#scenePlaceStamp)와는 시점을 이어 띄우고(겹침 0), 단서 토스트·신뢰 토스트·히든 배너 등은
     이미 떠 있는 책갈피 아래로 내려간다 · pointer-events none · aria-hidden · reduced-motion 전환 없음 */
const CHAPTER_BOOKMARK_MS = 2200; // 페이드 인 .4s + 유지 + 페이드 아웃 .42s
const CHAPTER_BOOKMARKS = {
  haru: {
    G1: '첫 주파수 · 밤 10시의 스튜디오',
    G2: '0호 테이프 · 3년 전 주파수가 돌아오다',
    G3: '12초의 잡음 · 비 오는 주파수',
    G4: '창가의 목격자 · 주파수 너머의 누군가',
    G5: '세 번의 질문 · 밤 10시의 답',
    G6: '열두 번째 서가 · 주파수가 닿는 곳',
    G7: '청취자 0의 밤 · 마지막 전파'
  },
  kyodol: {
    K1: '첫 책갈피 · 낙엽 장서록의 점심시간',
    K2: '반납되지 않은 책 · 10월 31일의 책갈피',
    K3: '비 오는 낭독회 · 우산 한 자루',
    K4: '폐쇄 통보문 · 마지막 장서록의 밤',
    K5: '기록 대조 · 책갈피 속 세 가지 질문',
    K6: '봉인 전날 · 열두 번째 서가의 반송 메모',
    K7: '10월 31일의 장서록 · 마지막 책갈피'
  }
};
function chapterBookmarkOf(cid, sc) {
  const m = (typeof cid === 'string' && Object.prototype.hasOwnProperty.call(CHAPTER_BOOKMARKS, cid)) ? CHAPTER_BOOKMARKS[cid] : null;
  const ch = (sc && sc.ch) ? String(sc.ch) : '';
  return (m && ch && Object.prototype.hasOwnProperty.call(m, ch)) ? m[ch] : '';
}
function chapterBookmarkMarkOf(cid) { return cid === 'kyodol' ? '🔖' : '📻'; }
let chapterBookmarkDelayTimer = null, chapterBookmarkTimer = null, chapterBookmarkFadeTimer = null, chapterBookmarkPending = '';
function hideChapterBookmark() {
  clearTimeout(chapterBookmarkDelayTimer); clearTimeout(chapterBookmarkTimer); clearTimeout(chapterBookmarkFadeTimer);
  chapterBookmarkDelayTimer = chapterBookmarkTimer = chapterBookmarkFadeTimer = null;
  chapterBookmarkPending = '';
  const el = $('chapterBookmark'); if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
  el.innerHTML = '';
}
/* 상단 안전 영역 배치 — HUD 아래에서 시작해, 가로로 겹치는 다른 상단 요소가 있으면 그 아래로 내린다 */
function positionChapterBookmark(el) {
  const stage = $('stageBox'); if (!stage || !el) return;
  const sr = stage.getBoundingClientRect();
  const hud = stage.querySelector('.vn-hud');
  let top = hud ? Math.round(hud.getBoundingClientRect().bottom - sr.top + 8) : 66;
  const me = el.getBoundingClientRect();
  ['hiddenNotice', 'clueGainToast', 'soundCaption', 'memoryStamp', 'scenePlaceStamp', 'trustLineToast'].forEach(id => {
    const o = $(id); if (!o || o.hidden) return;
    if (o.style && o.style.display === 'none') return;
    const r = o.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) return;
    if (r.right <= me.left || r.left >= me.right) return; // 가로로 겹치지 않으면 그대로 둔다
    const below = Math.round(r.bottom - sr.top + 8);
    if (below > top) top = below;
  });
  el.style.top = `${Math.max(56, top)}px`;
}
function showChapterBookmark(cid, sc) {
  if (currentView !== 'play' || !sc || vnUiHidden) return false;
  const el = $('chapterBookmark'); if (!el) return false;
  const text = chapterBookmarkOf(cid, sc);
  if (!text) return false;
  const wc = weekCountdownOf(sc); // v2.41 — 7일 카운트다운 헤더(D-6 ~ D-DAY · 순수 조회)
  el.dataset.route = cid === 'kyodol' ? 'kyodol' : 'haru';
  el.innerHTML = `<span class="cbk-mark" aria-hidden="true">${chapterBookmarkMarkOf(cid)}</span><span class="cbk-text">${esc(text)}</span>` +
    (wc ? `<span class="cbk-day">${esc(wc.label)}</span>` : '');
  el.hidden = false;
  positionChapterBookmark(el);
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(chapterBookmarkTimer); clearTimeout(chapterBookmarkFadeTimer);
  chapterBookmarkTimer = setTimeout(() => {
    chapterBookmarkTimer = null;
    el.classList.remove('show');
    chapterBookmarkFadeTimer = setTimeout(() => { chapterBookmarkFadeTimer = null; el.hidden = true; el.innerHTML = ''; }, 420);
  }, CHAPTER_BOOKMARK_MS);
  return true;
}
/* 장 첫 진입 시 호출 — 챕터 카드·장면 스탬프가 끝난 뒤에 이어서 띄운다(겹침 0 · 그 사이 장면이 바뀌면 취소) */
function scheduleChapterBookmark(cid, scId, sc, delayMs) {
  clearTimeout(chapterBookmarkDelayTimer); chapterBookmarkDelayTimer = null;
  clearTimeout(chapterBookmarkTimer); clearTimeout(chapterBookmarkFadeTimer);
  const key = `${cid}:${scId}`;
  chapterBookmarkPending = key;
  const run = () => {
    chapterBookmarkDelayTimer = null;
    if (currentView !== 'play' || activeCharId !== cid || vnUiHidden) { chapterBookmarkPending = ''; return; }
    const p2 = state.progress && state.progress[cid];
    if (!p2 || p2.scene !== scId || p2.ended) { chapterBookmarkPending = ''; return; }
    showChapterBookmark(cid, sc);
    chapterBookmarkPending = '';
  };
  if (delayMs > 0) chapterBookmarkDelayTimer = setTimeout(run, delayMs);
  else run();
}

/* ---------- v2.18 — 장면 전환 전면 카드(15차 이식 아이디어) + 히든 대사 배너 상단 배치(15차 지적) ----------
   - showSceneTransition: 새 장면에 들어올 때 '시간·장소'를 #215 퍼스널컬러 톤의 전면 카드로 1.3초 짧게 보여 준다.
     포인터를 막지 않는 장식 레이어(pointer-events:none · aria-hidden)라 대사 진행·선택지 터치에 영향이 없다.
   - positionHiddenNotice: 랜덤 히든 대사 배너를 하단 대사·선택지 터치 영역에서 떼어 상단 HUD 바로 아래에 앉힌다.
   - v2.19 — 장면 전환 카드는 '스토리 진행으로 새 장면에 들어올 때'만 띄운다. goScene()을 통한 실제 진행(다음 줄→다음 장면·
     선택지 결과·침묵 반응 후)에서만 sceneCardAllow를 세우고, 저장 슬롯 불러오기·이어하기 복귀·새로고침 후 재개·챕터 맵
     이동(opts.card=false)·프롤로그 스킵(opts.card=false)·되감기에서는 억제한다. renderStory가 허용 플래그를 한 번만 소비한다. */
let sceneCardKey = '', sceneCardTimer = null, sceneCardAllow = false;
let playEnteredJustNow = false; // v2.31 — 홈·스토리에서 플레이로 막 들어온 첫 렌더(챕터 타이틀 카드 허용 플래그 · renderStory가 1회 소비)
function hideSceneTransition() {
  clearTimeout(sceneCardTimer); sceneCardTimer = null;
  sceneCardAllow = false; // v2.19 — 화면 이탈·불러오기·초기화 시 대기 중인 허용 플래그도 함께 내린다
  const el = $('sceneTransition'); if (!el) return;
  el.classList.remove('show'); el.innerHTML = '';
}
function showSceneTransition(cid, sc) {
  if (currentView !== 'play' || !sc || vnUiHidden) return;
  hideScenePlaceStamp(); // v2.32 — 앞 장면의 시간·장소 스탬프가 전환 카드와 겹쳐 보이지 않게 먼저 정리
  hideChapterBookmark(); // v2.39 — 앞 장의 책갈피 한 줄도 새 장면 전환 카드와 겹치지 않게 정리
  const el = $('sceneTransition'); if (!el) return;
  const c = getChar(cid);
  const place = String(sc.place || '').trim();
  const raw = place.split(/\s*·\s*/);
  const mainPlace = raw[0] || place || (c?.name || '');
  let sub = raw.slice(1).join(' · ');
  const t = sceneTimeOf(sc);
  let timeText = t ? `${t.icon} ${t.label}` : '';
  // '점심시간'·'10월 31일 밤'처럼 부제에 시간 말이 이미 들어 있으면 시간 칩에 그 말을 그대로 싣는다
  if (sub && t && sub.includes(t.label)) { timeText = `${t.icon} ${sub}`; sub = ''; }
  const route = [c?.name, sc.title].filter(Boolean).join(' · ');
  el.dataset.persona = PERSONA_ACCENT[cid] ? cid : 'haru';
  el.innerHTML = `<div class="st-card">
      ${route ? `<span class="st-route">${esc(route)}</span>` : ''}
      <strong class="st-place">${esc(mainPlace)}</strong>
      <span class="st-rule" aria-hidden="true"></span>
      ${(timeText || sub) ? `<span class="st-meta">${timeText ? `<span class="st-time">${esc(timeText)}</span>` : ''}${sub ? `<span class="st-sub">${esc(sub)}</span>` : ''}</span>` : ''}
    </div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(sceneCardTimer);
  sceneCardTimer = setTimeout(() => { el.classList.remove('show'); el.innerHTML = ''; }, 1350);
}
function positionHiddenNotice(el) {
  if (!el) return;
  const stage = $('stageBox'); const hud = stage?.querySelector('.vn-hud');
  if (!stage || !hud) return;
  const sr = stage.getBoundingClientRect(), hr = hud.getBoundingClientRect();
  el.style.top = `${Math.max(56, Math.round(hr.bottom - sr.top + 6))}px`;
}

/* ---------- v2.31 — 챕터 타이틀 카드(28회차 · 『Rainy Night Visitor』 CHAPTER 카드 이식) ----------
   장이 바뀌는 첫 진입에만 CHAPTER n + 장 제목을 1.3초 페이드 인/아웃으로 보여 준다(클릭 시 즉시 스킵).
   prefers-reduced-motion이면 띄우지 않고 즉시 숨긴다(vnDraftMotionOk). 이때는 일반 장면 전환 카드도 겹치지 않게 건너뛴다. */
const CHAPTER_CARD_MS = 1000; // 페이드 인 .34s + 유지 + 페이드 아웃 .34s ≈ 1.34초 표시
let chapterCardTimer = null, chapterCardFadeTimer = null;
function chapterNumOf(sc) {
  const n = Number(String((sc && sc.ch) || '').replace(/[^0-9]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/* ---------- v2.41 — 「7일 카운트다운 헤더」 (37회차 아사 『Cafelov』 $0 이식 아이디어 ②) ----------
   현재 장(day 1~7 · G1~G7 / K1~K7)에서 파생한 남은 날 배지 — D-6 ~ D-1 · D-DAY.
   새 데이터·저장값 없이 장면의 day/ch만 읽는 순수 조회(스포일러 0 · 진행/호감도/flags 무변경).
   표시 자리: HUD 라우트 칩 옆(데스크톱) · 관찰 노트 헤더 배지 · 장 경계 책갈피 끝 · ≡ 드로어 장면 정보. */
const WEEK_DAYS = 7;
function weekCountdownOf(sc) {
  if (!sc || typeof sc !== 'object') return null;
  let day = Number(sc.day);
  if (!Number.isFinite(day) || day < 1) day = chapterNumOf(sc); // day가 없으면 ch(G1~G7 / K1~K7)에서 파생
  if (!Number.isFinite(day) || day < 1) return null;
  day = Math.min(WEEK_DAYS, Math.floor(day));
  const left = WEEK_DAYS - day;
  return {
    day, total: WEEK_DAYS, left,
    label: left <= 0 ? 'D-DAY' : `D-${left}`,
    dayLabel: `Day ${day}/${WEEK_DAYS}`,
    title: `7일 카운트다운 · Day ${day}/${WEEK_DAYS} · ${left <= 0 ? '마지막 날' : `${left}일 남음`}`
  };
}
function applyWeekDayChip(sc) {
  const el = $('hudDayChip'); if (!el) return;
  const wc = weekCountdownOf(sc);
  if (!wc) { el.hidden = true; el.removeAttribute('data-day'); return; }
  el.hidden = false;
  el.dataset.day = String(wc.day);
  el.title = wc.title;
  const t = $('hudDayText');
  if (t) t.textContent = wc.label;
}
function chapterTitleOf(sc) {
  const raw = String((sc && sc.title) || '').trim();
  const i = raw.indexOf(' · ');
  return i >= 0 ? raw.slice(i + 3).trim() : raw; // '제4장 · 폐쇄 통보문' → '폐쇄 통보문'
}
function hideChapterTitleCard() {
  clearTimeout(chapterCardTimer); clearTimeout(chapterCardFadeTimer);
  chapterCardTimer = null; chapterCardFadeTimer = null;
  const el = $('chapterCard'); if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
  el.innerHTML = '';
}
function showChapterTitleCard(cid, sc) {
  if (currentView !== 'play' || !sc || vnUiHidden) return false;
  hideScenePlaceStamp(); // v2.32 — 앞 장면의 시간·장소 스탬프가 챕터 카드와 겹쳐 보이지 않게 먼저 정리
  hideChapterBookmark(); // v2.39 — 앞 장의 책갈피 한 줄이 새 챕터 카드와 겹치지 않게 정리(아래에서 다시 예약)
  if (!vnDraftMotionOk()) { hideChapterTitleCard(); return false; } // reduced-motion: 즉시 숨김
  const el = $('chapterCard'); if (!el) return false;
  const n = chapterNumOf(sc);
  if (!n) return false;
  const route = routeMetaOf(cid).label || '';
  el.innerHTML = `<div class="ch-card"><span class="ch-kicker">CHAPTER ${n}</span><span class="ch-rule" aria-hidden="true"></span><strong class="ch-title">${esc(chapterTitleOf(sc) || sc.title || '')}</strong>${route ? `<span class="ch-route">${esc(route)}</span>` : ''}</div>`;
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(chapterCardTimer); clearTimeout(chapterCardFadeTimer);
  chapterCardTimer = setTimeout(() => {
    chapterCardTimer = null;
    el.classList.remove('show');
    chapterCardFadeTimer = setTimeout(() => { chapterCardFadeTimer = null; el.hidden = true; el.innerHTML = ''; }, 420);
  }, CHAPTER_CARD_MS);
  return true;
}

/* ---------- 장면 메타: 세부 챕터(Ch.1-1 · Ch.1-2 …) + 전체 진행률 (캐릭터별 캐시) ----------
   기존 39장면을 줄이지 않고, 메인 경로 기준으로 각 챕터 안의 파트 번호를 매긴다.
   오답 분기 노드(d5_w*, d5_bad)는 직전 파트 번호에 b를 붙여 표시. */
function buildSceneMeta(story) {
  const scenes = story.scenes;
  const seq = Object.keys(scenes);
  const meta = {};
  const chOf = id => scenes[id].ch || `Ch.${scenes[id].day || 1}`;
  const mainPath = [];
  const seen = new Set();
  let cur = story.start;
  while (cur && scenes[cur] && !seen.has(cur)) {
    seen.add(cur);
    const sc = scenes[cur];
    // v2.23 — 첫인상 감상 선택 인터루드(sc.interlude)는 본편 파트 번호를 차지하지 않고 통과만 한다
    //         (직전 파트에 b를 붙인 보조 라벨 「G1-1b」로 매김 → 기존 G1-2~G1-4 라벨 유지)
    if (!sc.interlude) mainPath.push(cur);
    let nxt = sc.next || null;
    if (!nxt && Array.isArray(sc.choices)) {
      const ch = sc.choices.find(x => x.next) || null;
      nxt = ch ? ch.next : null;
    }
    cur = nxt;
  }
  const chCount = {};
  mainPath.forEach(id => {
    const ch = chOf(id); chCount[ch] = (chCount[ch] || 0) + 1;
    meta[id] = { label: `${ch}-${chCount[ch]}`, sub: chCount[ch], ch };
  });
  let guard = 0;
  while (Object.keys(meta).length < seq.length && guard++ < 6) {
    seq.forEach(id => {
      if (meta[id]) return;
      const ch = chOf(id);
      for (const pid of seq) {
        if (!meta[pid] || chOf(pid) !== ch) continue;
        const ps = scenes[pid];
        const outs = new Set();
        if (ps.next) outs.add(ps.next);
        (ps.choices || []).forEach(x => { if (x.next) outs.add(x.next); });
        if (outs.has(id)) {
          const pl = meta[pid];
          meta[id] = { label: pl.branch ? pl.label : `${pl.label}b`, sub: pl.sub, ch, branch: true };
          return;
        }
      }
    });
  }
  seq.forEach(id => {
    if (meta[id]) return;
    const ch = chOf(id); chCount[ch] = (chCount[ch] || 0) + 1;
    meta[id] = { label: `${ch}-${chCount[ch]}`, sub: chCount[ch], ch };
  });
  seq.forEach((id, i) => { meta[id].index = i + 1; meta[id].total = seq.length; });
  return { seq, meta };
}
const SCENE_INFO_CACHE = {};
function sceneInfoOf(cid) {
  if (!SCENE_INFO_CACHE[cid]) SCENE_INFO_CACHE[cid] = buildSceneMeta(storyOf(cid));
  return SCENE_INFO_CACHE[cid];
}

/* ---------- 챕터 타임라인(챕터 맵) — 캐릭터별 열람 장면 기록 · localStorage 키에 charId 분리 ----------
   - 열람한 장면을 localStorage(`miyeonsi_chapter_seen_v1_${charId}`)에 저장해 캐릭터 간 기록을 격리한다.
   - 챕터 카드: 열람 장면 수 / 전체 장면 수 · 달성률 · 장면 노드 · 「이동」 점프 / 미열람 챕터는 제목 없이 잠금 표시(스포일러 방지) */
const CHAPTER_SEEN_PREFIX = 'miyeonsi_chapter_seen_v1_';
const chapterSeenCache = {};
const CHAPTER_GROUPS_CACHE = {};
function chapterSeenKey(cid) { return `${CHAPTER_SEEN_PREFIX}${cid}`; }
function loadChapterSeen(cid) {
  if (chapterSeenCache[cid]) return chapterSeenCache[cid];
  const seen = {};
  try {
    const raw = localStorage.getItem(chapterSeenKey(cid));
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && obj.seen && typeof obj.seen === 'object') {
      Object.keys(obj.seen).forEach(k => { if (obj.seen[k] && isStorySceneId(cid, k)) seen[k] = true; });
    }
  } catch (e) { console.warn('[miyeonsi] chapter seen load', e); }
  chapterSeenCache[cid] = seen;
  return seen;
}
function persistChapterSeen(cid) {
  try {
    localStorage.setItem(chapterSeenKey(cid), JSON.stringify({ seen: chapterSeenCache[cid] || {}, updatedAt: Date.now() }));
  } catch (e) { console.warn('[miyeonsi] chapter seen save', e); }
}
/* 크로스오버 접점 장면 — 열람 시 서버(progress.meta.xover)에도 시각을 남겨 기기 변경 후에도 해금을 유지한다 */
const XOVER_SCENES = new Set([
  'haru:g1_1', 'haru:g2_5', 'haru:g4_3', 'haru:g4_5', 'haru:g5_6', 'haru:g6_2',
  'kyodol:k1_1', 'kyodol:k2_4', 'kyodol:k4_3', 'kyodol:k4_5', 'kyodol:k5_6', 'kyodol:k6_2'
]);
function markSceneSeen(cid, scId) {
  if (!cid || !scId || !hasStory(cid)) return;
  if (!isStorySceneId(cid, scId)) return;
  const xk = `${cid}:${scId}`;
  if (XOVER_SCENES.has(xk)) {
    const xo = { ...(metaRaw().xover || {}) };
    if (!xo[xk]) {
      xo[xk] = Date.now();
      setMeta({ xover: xo }, { silent: true });
      persistXoverCache();
      saveProgress();
    }
  }
  const seen = loadChapterSeen(cid);
  if (seen[scId]) return;
  seen[scId] = true;
  persistChapterSeen(cid);
  if (cid === activeCharId && $('vnMapBack')?.classList.contains('open')) renderChapterMap();
}
function clearChapterSeen(cid) {
  chapterSeenCache[cid] = {};
  try { localStorage.removeItem(chapterSeenKey(cid)); } catch (e) { console.warn('[miyeonsi] chapter seen clear', e); }
}
/* v2.31 — 이 챕터에 열람한 장면이 하나라도 있는가(챕터 첫 진입 판정 · 캐릭터별 localStorage 격리) */
function chapterSeenAny(cid, chKey) {
  if (!cid || !chKey || !hasStory(cid)) return false;
  const seen = loadChapterSeen(cid);
  const scs = storyOf(cid).scenes || {};
  return Object.keys(scs).some(id => seen[id] && (scs[id].ch || `Ch.${scs[id].day || 1}`) === chKey);
}
/* ---------- 스마트 기독 스킵(읽은 줄 기록) — v2.9 · 백로그 #75 · Katawa Shoujo 참고 ----------
   - "지나간 줄"을 캐릭터별로 localStorage(`miyeonsi_readlines_v1_${charId}`)에 장면별 읽은 줄 수({ 장면ID: n })로 저장한다.
   - 줄을 실제로 넘겨 다음 줄·다음 장면으로 갔을 때(또는 선택·침묵으로 장면을 마쳤을 때) 그 줄이 '읽음'으로 기록된다.
   - SKIP은 이 기록에 있는 줄만 빠르게 넘기고, 처음 보는 줄(또는 새 장면 첫 줄)이 나오면 자동으로 멈춘다.
   - ⏭ 선택지 점프로 지나친 줄은 읽음으로 기록하지 않는다(나중에 직접 읽을 새 대사로 남는다). */
const READLINE_PREFIX = 'miyeonsi_readlines_v1_';
const readLineCache = {};
function readLineKey(cid) { return `${READLINE_PREFIX}${cid}`; }
function loadReadLines(cid) {
  if (readLineCache[cid]) return readLineCache[cid];
  const out = {};
  try {
    const raw = localStorage.getItem(readLineKey(cid));
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && obj.read && typeof obj.read === 'object') {
      Object.keys(obj.read).slice(0, 120).forEach(k => {
        if (!isStorySceneId(cid, k)) return;
        const n = Math.floor(Number(obj.read[k]) || 0);
        if (n > 0) out[k] = Math.min(80, n);
      });
    }
  } catch (e) { console.warn('[miyeonsi] readlines load', e); }
  readLineCache[cid] = out;
  return out;
}
function persistReadLines(cid) {
  try { localStorage.setItem(readLineKey(cid), JSON.stringify({ read: readLineCache[cid] || {}, updatedAt: Date.now() })); }
  catch (e) { console.warn('[miyeonsi] readlines save', e); }
}
function isLineRead(cid, scId, li) {
  if (!hasStory(cid) || !isStorySceneId(cid, scId)) return false;
  const n = Math.floor(Number(li) || 0);
  if (n < 0) return false;
  return n < (loadReadLines(cid)[scId] || 0);
}
function markLineRead(cid, scId, li) {
  if (!cid || !scId || !hasStory(cid) || !isStorySceneId(cid, scId)) return;
  const n = Math.floor(Number(li) || 0);
  if (n < 0 || n > 80) return;
  const map = loadReadLines(cid);
  if ((map[scId] || 0) > n) return;
  map[scId] = n + 1;
  persistReadLines(cid);
}
function clearReadLines(cid) {
  readLineCache[cid] = {};
  try { localStorage.removeItem(readLineKey(cid)); } catch (e) { console.warn('[miyeonsi] readlines clear', e); }
}
/* 게이트(unlockIf) 해금판을 실제로 열람했음을 기록 — 잠금판만 본 경우와 구분한다 (XO-3 해금 기준) */
function markSceneUnlocked(cid, scId) {
  if (!cid || !scId || !hasStory(cid)) return;
  if (!isStorySceneId(cid, scId)) return;
  const key = `${cid}:${scId}_u`;
  const xo = { ...(metaRaw().xover || {}) };
  if (xo[key]) return;
  xo[key] = Date.now();
  setMeta({ xover: xo }, { silent: true });
  persistXoverCache();
  saveProgress();
}
function xseenUnlocked(cid, scId) {
  if (!cid || !scId) return false;
  const xo = metaRaw().xover || {};
  return !!xo[`${cid}:${scId}_u`];
}

/* ============================================================
   서사 v2 — 크로스오버 게이트 · 관찰 단서 · 추리(확정) · 에필로그
   ============================================================ */
const XOVER_KEY = 'miyeonsi_xover_v1';

/* 장면 열람 여부 — 로컬(localStorage) + 서버(progress.meta.xover) 이중 기록을 모두 본다 */
function xseen(cid, scId) {
  if (!cid || !scId) return false;
  const seen = loadChapterSeen(cid);
  if (seen[scId]) return true;
  const xo = metaRaw().xover || {};
  return !!xo[`${cid}:${scId}`];
}
/* xover 로컬 캐시(없으면 만들지 않음 · 진단용) */
function loadXoverCache() {
  try {
    const raw = localStorage.getItem(XOVER_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    return isPlainObj(obj) ? obj : {};
  } catch { return {}; }
}
function persistXoverCache() {
  try { localStorage.setItem(XOVER_KEY, JSON.stringify({ xo: metaRaw().xover || {}, deduced: metaRaw().deduced || {}, updatedAt: Date.now() })); } catch (e) { console.warn('[miyeonsi] xover cache', e); }
}

/* 등급 비교 — TRUE > GOOD > NORMAL > BAD. HIDDEN은 확률로 GOOD 대신 나오는 상위 등급이므로
   「GOOD 이상」 판정에서는 GOOD과 같은 자리로 인정한다 (EP-X 「GOOD 이상」 안내와 일치) */
function bestRankOf(cid) {
  const got = getMeta().endings || {};
  let best = -1;
  endingsOf(cid).forEach(e => {
    if (!got[e.id]) return;
    const r = e.rank || 'NORMAL';
    const i = r === 'HIDDEN' ? ENDING_RANKS.indexOf('GOOD') : ENDING_RANKS.indexOf(r);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  });
  return best;
}
function rankAtLeast(cid, rank) {
  const want = ENDING_RANKS.indexOf(rank);
  const best = bestRankOf(cid);
  return want >= 0 && best >= 0 && best <= want;
}
/* 세이브 JSON 검증용 — 게임 상태를 건드리지 않고 endings 맵만으로 「GOOD 이상(히든 포함)」을 판정 */
function rankOkInEndings(cid, endingsMap) {
  if (!isPlainObj(endingsMap)) return false;
  const goodIdx = ENDING_RANKS.indexOf('GOOD');
  return endingsOf(cid).some(e => {
    if (!endingsMap[e.id]) return false;
    const r = e.rank || 'NORMAL';
    const i = r === 'HIDDEN' ? goodIdx : ENDING_RANKS.indexOf(r);
    return i >= 0 && i <= goodIdx;
  });
}

/* 파생 플래그 (설계서 6.3 R-01~R-10) */
function xflags() {
  const f = {
    xo1_open: xseen('haru', 'g2_5') && xseen('kyodol', 'k2_4'),
    g4_3_unlock: xseen('kyodol', 'k1_1'),
    k4_3_unlock: xseen('haru', 'g1_1'),
    // XO-3 완료 = 양 루트에서 수신기 해금판(g6_2/k6_2)을 실제로 열람 — 잠금판 열람만으로는 개방하지 않는다
    xo3_complete: xseenUnlocked('haru', 'g6_2') && xseenUnlocked('kyodol', 'k6_2')
  };
  f.g6_2_unlock = f.xo1_open && xseen('kyodol', 'k4_5');
  f.k6_2_unlock = f.xo1_open && xseen('haru', 'g4_5');
  f.crossover_pov_x_unlock = f.xo3_complete && xseen('haru', 'g5_6') && xseen('kyodol', 'k5_6');
  f.pov_x_seen = povXSeen();
  f.epx_open = rankAtLeast('haru', 'GOOD') && rankAtLeast('kyodol', 'GOOD') && f.pov_x_seen;
  return f;
}
/* unlockIf 식 평가 — `a_seen && b_seen`, `xo1_open && kyodol_k4_5_seen` 형태만 허용 */
function gateOk(expr) {
  if (!expr) return true;
  const f = xflags();
  const tokenVal = (raw) => {
    const t = String(raw || '').trim();
    if (!t) return true;
    const dm = /^deduced:(haru|kyodol):([A-Z-]+)$/.exec(t);
    if (dm) return deduced(dm[1], dm[2]);
    const m = /^(haru|kyodol)_([a-z0-9_]+)_seen$/.exec(t);
    if (m) return xseen(m[1], m[2]);
    return !!f[t];
  };
  return String(expr).split('||').some(group => group.split('&&').every(tok => tokenVal(tok)));
}

/* ---------- 관찰 단서 · 추리(확정) ---------- */
function clueStore(p) {
  if (!p.flags || typeof p.flags !== 'object') p.flags = {};
  if (!isPlainObj(p.flags.clues)) p.flags.clues = {};
  if (!isPlainObj(p.flags.memos)) p.flags.memos = {};
  return p.flags;
}
function hasClue(p, id) { return !!(p && p.flags && isPlainObj(p.flags.clues) && p.flags.clues[id]); }
function acquireClue(cid, clue, p) {
  if (!clue || !clue.id) return false;
  if (!p) p = ensureProg(cid);
  const flags = clueStore(p);
  if (flags.clues[clue.id]) return false;
  flags.clues[clue.id] = 1;
  if (clueTargetOf(clue.id) === 'M') flags.memos[clue.id] = 1;
  saveProgress();
  // v2.31 — 단서 획득 피드백: 상단 다크+골드 글래스 토스트 1줄 + HUD 카운터(정적 하네스에는 이 함수가 없어 기존 toast로 폴백)
  if (typeof showClueGainFeedback === 'function') showClueGainFeedback(cid, clue, p);
  else toast(`📓 관찰 단서 — ${clue.label}`);
  return true;
}
function clueIdsOf(p) {
  if (!p || !isPlainObj(p.flags) || !isPlainObj(p.flags.clues)) return [];
  return Object.keys(p.flags.clues).filter(k => p.flags.clues[k]);
}
function clueCountOf(p, target) {
  return clueIdsOf(p).filter(id => clueTargetOf(id) === target).length;
}
/* v2.31 — 관찰 단서 진행(n/전체) — 관찰 노트 「수집 n/total」과 같은 정의(메모·크로스오버 제외). 캐릭터별 격리 */
function clueProgressOf(cid, p) {
  const cat = clueCatalogOf(cid);
  const isNote = id => !['M', 'X'].includes(clueTargetOf(id));
  const total = Object.keys(cat).filter(isNote).length;
  const got = clueIdsOf(p).filter(k => cat[k] && isNote(k)).length;
  return { got, total };
}
/* v2.31 — 상단 HUD 관찰 단서 카운터(현재 루트 전용) */
function updateClueCounter(cid, p) {
  const chip = $('hudClueChip'); if (!chip) return;
  const cg = clueProgressOf(cid, p || ensureProg(cid));
  if (!cg.total) { chip.hidden = true; return; }
  chip.hidden = false;
  const num = $('hudClueNum'); if (num) num.textContent = cg.got;
  const tot = $('hudClueTotal'); if (tot) tot.textContent = cg.total;
  chip.classList.toggle('is-complete', cg.got >= cg.total);
  chip.title = `이 루트에서 모은 관찰 단서 ${cg.got} / ${cg.total} · 관찰 노트에서 추리`;
}
/* ---------- v2.31 — 단서 획득 토스트(28회차 · 『Rainy Night Visitor』 이식) ----------
   단서를 처음 얻는 순간 플레이 무대 상단 중앙(HUD 바로 아래 · 히든 대사 배너가 떠 있으면 그 아래)에
   다크+골드 글래스 1줄 `🔍 단서 획득 · 라벨 n/전체`를 2.2초 띄운다. v2.15 정중앙 단서 카드(toast.clue-toast)를 대체.
   pointer-events:none(대사·선택지 터치를 막지 않음) · reduced-motion에서는 페이드 없이 정지 표시. */
const CLUE_GAIN_TOAST_MS = 2200;
let clueGainTimer = null, clueGainFadeTimer = null;
function hideClueGainToast() {
  clearTimeout(clueGainTimer); clearTimeout(clueGainFadeTimer);
  clueGainTimer = null; clueGainFadeTimer = null;
  const el = $('clueGainToast'); if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
  el.textContent = '';
}
function positionClueGainToast(el) {
  const stage = $('stageBox'); if (!stage || !el) return;
  const sr = stage.getBoundingClientRect();
  const hud = stage.querySelector('.vn-hud');
  let top = hud ? Math.round(hud.getBoundingClientRect().bottom - sr.top + 8) : 66;
  const hn = $('hiddenNotice');
  if (hn && hn.style.display !== 'none' && hn.getBoundingClientRect().height > 0) {
    const nb = Math.round(hn.getBoundingClientRect().bottom - sr.top + 8);
    if (nb > top) top = nb;
  }
  // v2.32 — 장면 시간·장소 스탬프가 머무는 중이면 그 아래로 내려 겹치지 않게 한다
  const sp = $('scenePlaceStamp');
  if (sp && !sp.hidden && sp.getBoundingClientRect().height > 0) {
    const sb = Math.round(sp.getBoundingClientRect().bottom - sr.top + 8);
    if (sb > top) top = sb;
  }
  // v2.39 — 장 경계 '책갈피' 한 줄이 머무는 중이면 그 아래로 내려 겹치지 않게 한다
  const bm = $('chapterBookmark');
  if (bm && !bm.hidden && bm.getBoundingClientRect().height > 0) {
    const bb = Math.round(bm.getBoundingClientRect().bottom - sr.top + 8);
    if (bb > top) top = bb;
  }
  el.style.top = `${Math.max(56, top)}px`;
}
function showClueGainFeedback(cid, clue, p) {
  if (!clue || !clue.id) return;
  const pp = p || ensureProg(cid);
  updateClueCounter(cid, pp);
  updateDrawerSceneInfo();
  if (currentView !== 'play' || vnUiHidden) return;
  const el = $('clueGainToast'); if (!el) return;
  const cg = clueProgressOf(cid, pp);
  el.innerHTML = `<span class="cgt-k">🔍 단서 획득</span><span class="cgt-sep" aria-hidden="true">·</span><span class="cgt-label">${esc(clue.label || '관찰 단서')}</span>${cg.total ? `<span class="cgt-n">${cg.got}/${cg.total}</span>` : ''}`;
  positionClueGainToast(el);
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(clueGainTimer); clearTimeout(clueGainFadeTimer);
  clueGainTimer = setTimeout(() => {
    clueGainTimer = null;
    el.classList.remove('show');
    clueGainFadeTimer = setTimeout(() => { clueGainFadeTimer = null; el.hidden = true; el.textContent = ''; }, 320);
  }, CLUE_GAIN_TOAST_MS);
}
function deducedMap() { const m = metaRaw().deduced; return isPlainObj(m) ? m : {}; }
function deduced(cid, target) { return !!deducedMap()[`${cid}:${target}`]; }
function deducedCountOf(cid) {
  const list = DEDUCTION_TARGETS[cid] || [];
  return list.filter(t => deduced(cid, t)).length;
}
function deducedAll(cid) {
  const list = DEDUCTION_TARGETS[cid] || [];
  return list.length > 0 && list.every(t => deduced(cid, t));
}
/* 관찰 노트 완독(4/4) — 히든 대사 1종 자동 해금(설계서 7.5).
   세이브 복원 등으로 해금 기록이 비어 있으면 1회 보정해 「관찰 완독 · 히든 대사 해금」 배지와 실제 상태를 일치시킨다. */
function hiddenLineIdOf(cid) { return cid === 'kyodol' ? 'k_hl_glasses' : 'hl_mic'; }
function ensureNoteCompleteUnlock(cid) {
  if (!cid || !deducedAll(cid)) return false;
  const hid = hiddenLineIdOf(cid);
  const clues = (state.unlocks && state.unlocks.clues) || {};
  if (clues[hid]) return false;
  state.unlocks = { ...(state.unlocks || {}), clues: { ...clues, [hid]: true } };
  saveProgress();
  return true;
}
/* 현재 캐릭터 관찰 노트 진행률 — 0~3/4는 진행률 바, 4/4는 완독 배지에 쓴다 */
function noteProgressOf(cid) {
  const list = DEDUCTION_TARGETS[cid] || [];
  const done = deducedCountOf(cid);
  const total = list.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return { done, total, pct, complete: total > 0 && done >= total };
}

/* ---------- 관점 전환 카드(pov_x1~x3) · 히든 에필로그 해금 ---------- */
function povXRead(id) { const xo = metaRaw().xover || {}; return !!xo[`read:${id}`]; }
function povXSeen() { return XOVER_POV_CARDS.every(c => povXRead(c.id)); }
function markPovXRead(id) {
  if (!String(id).startsWith('pov_x')) return;
  const xo = { ...(metaRaw().xover || {}) };
  if (xo[`read:${id}`]) return;
  xo[`read:${id}`] = Date.now();
  setMeta({ xover: xo }, { silent: true });
  persistXoverCache();
  saveProgress();
  if (povXSeen()) toast('💭 관점 전환 3장을 모두 열람했어요!' + (xflags().epx_open ? ' 히든 에필로그가 열렸습니다.' : ''));
}
/* 관점 전환 카드(pov_x1 → pov_x2 → pov_x3)는 순서 고정 — 앞 카드를 읽어야 다음 카드가 열린다 */
function xoverPovUnlocked(card, cid) {
  const f = xflags();
  if (!f.crossover_pov_x_unlock) return false;
  if (card.id === 'pov_x1' || card.order === 1) return true;
  if (card.id === 'pov_x2' || card.order === 2) return povXRead('pov_x1');
  if (card.id === 'pov_x3' || card.order === 3) return povXRead('pov_x1') && povXRead('pov_x2');
  return false;
}
function epilogueUnlocked() { return xflags().epx_open; }
function chapterGroupsOf(cid) {
  if (CHAPTER_GROUPS_CACHE[cid]) return CHAPTER_GROUPS_CACHE[cid];
  const story = storyOf(cid);
  const info = sceneInfoOf(cid);
  const map = new Map();
  info.seq.forEach(id => {
    const sc = story.scenes[id];
    if (!sc) return;
    if (sc.interlude) return; // v2.23 — 감상 선택 인터루드는 챕터 맵·완료 판정 수에서 제외(기존 기록과 호환)
    const key = sc.ch || `Ch.${sc.day || 1}`;
    let g = map.get(key);
    if (!g) {
      g = { key, num: Number(String(key).replace(/[^0-9]/g, '')) || (map.size + 1), title: sc.title || '', scenes: [], first: id };
      map.set(key, g);
    }
    g.scenes.push(id);
  });
  const groups = [...map.values()].sort((a, b) => a.num - b.num);
  groups.forEach(g => { g.total = g.scenes.length; });
  CHAPTER_GROUPS_CACHE[cid] = groups;
  return groups;
}
function chapterMapOf(cid) {
  const seen = loadChapterSeen(cid);
  const groups = chapterGroupsOf(cid).map(g => {
    const seenScenes = g.scenes.reduce((n, id) => n + (seen[id] ? 1 : 0), 0);
    const pct = g.total ? Math.round((seenScenes / g.total) * 100) : 0;
    return { ...g, seenScenes, pct, opened: seenScenes > 0 };
  });
  const totalScenes = groups.reduce((n, g) => n + g.total, 0);
  const totalSeen = groups.reduce((n, g) => n + g.seenScenes, 0);
  const openedChapters = groups.filter(g => g.opened).length;
  return { groups, totalScenes, totalSeen, openedChapters, pct: totalScenes ? Math.round((totalSeen / totalScenes) * 100) : 0 };
}
function xoverChaptersOf(cid) {
  const set = new Set();
  const story = storyOf(cid);
  Object.keys(story.scenes || {}).forEach(sid => {
    if (XOVER_SCENES.has(`${cid}:${sid}`)) set.add(story.scenes[sid].ch);
  });
  return set;
}
function renderChapterMap() {
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const map = chapterMapOf(cid);
  const seen = loadChapterSeen(cid);
  const xoCh = xoverChaptersOf(cid);
  const sub = $('vnMapSub'), overall = $('vnMapOverall'), list = $('vnMapChapters'), foot = $('vnMapFoot');
  if (sub) sub.textContent = `${c.name} · ${map.groups[0]?.key || ''}~${map.groups[map.groups.length - 1]?.key || ''} 타임라인 · 「이동」을 누르면 그 챕터 첫 장면으로 바로 가요`;
  if (overall) {
    overall.innerHTML = `
      <div class="map-overall-top"><span>전체 스토리 달성률</span><b>${map.pct}%</b></div>
      <div class="mo-track"><div class="mo-fill" style="width:${map.pct}%"></div></div>
      <div class="mo-meta"><span>열람 장면 ${map.totalSeen} / ${map.totalScenes}</span><span>열람 챕터 ${map.openedChapters} / ${map.groups.length}</span></div>`;
  }
  if (list) {
    list.innerHTML = map.groups.map(g => {
      if (!g.opened) {
        return `<div class="map-chapter locked" data-ch="${esc(g.key)}">
          <div class="mc-rail" aria-hidden="true"><span class="mc-node"></span></div>
          <div class="mc-body">
            <div class="mc-top"><span class="mc-ch">${esc(g.key)}${xoCh.has(g.key) ? ' <span class="mc-xo" title="크로스오버 접점이 있는 챕터">◆</span>' : ''}</span><span class="mc-lock">🔒 미열람</span><span class="mc-count">0 / ${g.total}</span></div>
            <div class="mc-track"><div class="mc-fill" style="width:0%"></div></div>
            <div class="mc-bottom">
              <div class="mc-nodes" aria-hidden="true">${g.scenes.map(() => '<span class="mc-dot"></span>').join('')}</div>
              <span class="mc-locktag">🔒 잠금</span>
            </div>
          </div>
        </div>`;
      }
      return `<div class="map-chapter opened" data-ch="${esc(g.key)}">
        <div class="mc-rail" aria-hidden="true"><span class="mc-node"></span></div>
        <div class="mc-body">
          <div class="mc-top"><span class="mc-ch">${esc(g.key)}${xoCh.has(g.key) ? ' <span class="mc-xo" title="크로스오버 접점이 있는 챕터">◆</span>' : ''}</span><span class="mc-title">${esc(g.title)}</span><span class="mc-count">${g.seenScenes} / ${g.total}</span></div>
          <div class="mc-track"><div class="mc-fill" style="width:${g.pct}%"></div></div>
          <div class="mc-bottom">
            <div class="mc-nodes" aria-hidden="true">${g.scenes.map(id => `<span class="mc-dot${seen[id] ? ' seen' : ''}"></span>`).join('')}</div>
            <span class="mc-pct">${g.pct}%</span>
            <button class="mc-go" type="button" data-go="${esc(g.first)}" data-ch="${esc(g.key)}">이동 →</button>
          </div>
        </div>
      </div>`;
    }).join('');
    list.querySelectorAll('.mc-go').forEach(btn => {
      btn.onclick = () => jumpToChapter(cid, btn.dataset.go, btn.dataset.ch);
    });
  }
  if (foot) foot.textContent = `◆ 크로스오버 접점이 있는 챕터예요(다른 루트의 열람 기록에 따라 대사·선택지가 달라져요). · 열람 기록은 「${c.name}」 전용으로 따로 저장돼요. 다른 캐릭터의 챕터 맵과 섞이지 않아요. · 미열람 챕터는 제목이 가려진 채 표시돼요.`;
}
function openChapterMap() {
  if (!hasStory(activeCharId)) return;
  closeVnDrawer();
  renderChapterMap();
  $('vnMapBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closeChapterMap() {
  const el = $('vnMapBack');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}
function jumpToChapter(cid, sceneId, chKey) {
  if (cid !== activeCharId || !hasStory(cid)) return;
  if (!isStorySceneId(cid, sceneId)) return;
  closeChapterMap();
  closeVnDrawer();
  clearLastChoice(cid); // 다른 지점으로 이동했으면 직전 선택지 되감기 기준점도 비운다
  dismissChoiceFeedback(); // v2.12 — 장면을 건너뛰면 선택 피드백도 정리
  const c = getChar(cid);
  goScene(cid, sceneId, { card: false }); // v2.19 — 챕터 맵 점프는 전환 카드 없이 바로 연다
  toast(`${c?.name || ''} · ${chKey} 첫 장면으로 이동했어요.`);
}

/* ---------- 캐릭터 속마음(POV) 보너스 씬 — 챕터 열람 기록 연동 해금 · 캐릭터별 분리 ----------
   - 해금: card.req 'complete' = 해당 챕터 모든 장면 열람 / 'open' = 해당 챕터 장면 1개 이상 열람
   - 잠긴 카드는 제목·본문을 숨기고 「🔒 Ch.N 도달 시 해금」만 표시
   - 일러스트는 기존 교복 표정 컷 PNG(CHAR_EXPR)만 재사용 */
let povReaderIdx = -1;
function povCardsOf(cid) { return [...(POV_CARDS[cid] || []), ...XOVER_POV_CARDS]; }
function povCardUnlocked(group, card, cid = activeCharId) {
  if (card && card.req === 'xover') return xoverPovUnlocked(card, cid);
  if (!group) return false;
  return card.req === 'complete' ? (group.total > 0 && group.seenScenes >= group.total) : group.opened;
}
function povUnlockHint(card, cid = activeCharId) {
  if (card && card.req === 'xover') {
    if (card.order === 1) return '🔒 두 루트의 교차 접점을 모두 지나면 관점 전환 카드 3장이 열려요';
    return `🔒 시점 ${card.order - 1} 카드를 먼저 열람하면 해금`;
  }
  return card.req === 'complete' ? `🔒 ${card.ch} 완료 시 해금` : `🔒 ${card.ch} 도달 시 해금`;
}
function povStateOf(cid) {
  const map = chapterMapOf(cid);
  const items = povCardsOf(cid).map(card => {
    const g = card.req === 'xover' ? null : (map.groups.find(x => x.key === card.ch) || null);
    return { ...card, unlocked: povCardUnlocked(g, card, cid) };
  });
  const unlocked = items.filter(x => x.unlocked).length;
  const total = items.length;
  return { items, unlocked, total, pct: total ? Math.round((unlocked / total) * 100) : 0 };
}
function renderPovAlbum() {
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const st = povStateOf(cid);
  const cf = charExpr(cid);
  const title = $('vnPovTitle'), sub = $('vnPovSub'), overall = $('vnPovOverall'), list = $('vnPovList'), foot = $('vnPovFoot');
  if (title) title.textContent = `💭 ${c.name}의 속마음`;
  if (sub) sub.textContent = `${c.name}만의 1인칭 독백 카드 · 챕터를 진행하면 하나씩 열려요`;
  if (overall) {
    overall.innerHTML = `
      <div class="map-overall-top"><span>속마음 수집률</span><b>${st.unlocked} / ${st.total} · ${st.pct}%</b></div>
      <div class="mo-track"><div class="mo-fill" style="width:${st.pct}%"></div></div>
      <div class="mo-meta"><span>해금 ${st.unlocked}장 · 잠김 ${st.total - st.unlocked}장</span><span>${esc(c.name)} 전용</span></div>`;
  }
  if (list) {
    list.innerHTML = st.items.map((card, i) => {
      if (!card.unlocked) {
        const isX = card.req === 'xover';
        return `<div class="pov-card locked">
          <div class="pov-thumb locked" aria-hidden="true"><span class="pov-lock-ic">${isX ? '👁' : '🔒'}</span></div>
          <div class="pov-body">
            <div class="pov-top"><span class="pov-ch">${esc(isX ? 'EP-X' : card.ch)}</span><span class="pov-lock">${esc(povUnlockHint(card, cid))}</span></div>
            <div class="pov-title locked-title">${isX ? '??? · 다른 시점' : '???'}</div>
            <div class="pov-lockline">${isX ? '다른 시점의 기록이 아직 이쪽에 도착하지 않았습니다' : '제목과 독백은 해금 후에 공개돼요'}</div>
          </div>
        </div>`;
      }
      const src = cf.expr[card.expr] || cf.expr.default;
      const chLabel = card.req === 'xover' ? `시점 ${card.order}/3 · ${card.viewName}` : card.ch;
      return `<button class="pov-card unlocked" type="button" data-pov="${i}">
        <div class="pov-thumb"><img src="${esc(src)}" alt="${esc(c.name)} 교복 표정 컷" loading="lazy"></div>
        <div class="pov-body">
          <div class="pov-top"><span class="pov-ch">${esc(chLabel)}</span><span class="pov-open">💭 열람 가능</span></div>
          <div class="pov-title">${esc(card.title)}</div>
          <div class="pov-preview">1인칭 속마음 독백 · ${povLinesOf(card, cid).length}줄</div>
        </div>
        <span class="pov-arrow" aria-hidden="true">›</span>
      </button>`;
    }).join('');
    list.querySelectorAll('.pov-card.unlocked').forEach(btn => {
      btn.onclick = () => openPovReader(Number(btn.dataset.pov));
    });
  }
  if (foot) foot.textContent = `해금 조건은 「${c.name}」의 챕터 열람 기록과 연동돼요. 극야·쿄돌의 속마음은 서로 섞이지 않아요. · 속마음은 본편과 무관한 보너스 카드예요.`;
}
function openPovAlbum() {
  if (!hasStory(activeCharId)) return;
  closeVnDrawer();
  closeChapterMap();
  renderPovAlbum();
  $('vnPovBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closePovAlbum() {
  const el = $('vnPovBack');
  if (!el) return;
  closePovReader();
  if (!el.classList.contains('open')) return;
  el.classList.remove('open');
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}
function openPovReader(idx) {
  const cid = activeCharId;
  const st = povStateOf(cid);
  const card = st.items[idx];
  if (!card || !card.unlocked) return;
  povReaderIdx = idx;
  const c = getChar(cid);
  const cf = charExpr(cid);
  const img = $('vnPovReaderImg');
  if (img) { img.src = cf.expr[card.expr] || cf.expr.default; img.alt = `${c.name} 교복 표정 컷`; }
  const chEl = $('vnPovReaderChapter');
  if (chEl) chEl.textContent = card.req === 'xover'
    ? `관점 전환 · 시점 ${card.order}/3 · ${card.viewName}`
    : (card.req === 'complete' ? `${card.ch} 완료 해금` : `${card.ch} 열람 해금`);
  const nmEl = $('vnPovReaderName');
  if (nmEl) nmEl.textContent = card.req === 'xover'
    ? (card.view === 'player' ? '나의 시점' : `${card.viewName}의 시점`)
    : `${c.name}의 속마음`;
  markPovXRead(card.id);
  const tEl = $('vnPovReaderTitle'); if (tEl) tEl.textContent = card.title;
  const lEl = $('vnPovReaderLines');
  const pLines = povLinesOf(card, cid);
  if (lEl) lEl.innerHTML = pLines.map((l, i) => `<p class="pov-line"><span class="pov-line-no">${String(i + 1).padStart(2, '0')}</span>${esc(l)}</p>`).join('');
  // 이전/다음 — 해금된 카드 사이에서만 이동
  const unlockedIdx = st.items.map((x, i) => x.unlocked ? i : -1).filter(i => i >= 0);
  const at = unlockedIdx.indexOf(idx);
  const prev = $('vnPovPrev'), next = $('vnPovNext');
  const prevI = at > 0 ? unlockedIdx[at - 1] : -1;
  const nextI = at >= 0 && at < unlockedIdx.length - 1 ? unlockedIdx[at + 1] : -1;
  if (prev) { prev.disabled = prevI < 0; prev.onclick = () => { if (prevI >= 0) openPovReader(prevI); }; }
  if (next) { next.disabled = nextI < 0; next.onclick = () => { if (nextI >= 0) openPovReader(nextI); }; }
  $('vnPovReader')?.classList.add('open');
  pauseChoiceTimer();
  const cardEl = $('vnPovReader')?.querySelector('.pov-reader-card'); if (cardEl) cardEl.scrollTop = 0;
}
function closePovReader() {
  $('vnPovReader')?.classList.remove('open');
  povReaderIdx = -1;
  resumeChoiceTimer();
}

/* ============================================================
   4회차 — 통합 설정(⚙) · 관계·상태 대시보드(📊) · 프롤로그 스킵(⏭) · 세이브 JSON · 엔딩 카드(📸)
   ============================================================ */

/* ============================================================
   v2.35 — 「티켓 한 장」 주인공 호칭 (⚙ 설정 1칸 · 기본 '나')
   - 대사창의 주인공 화자명 라벨에만 적용한다(본문 문장·LOG·관찰 노트는 건드리지 않음).
   - 저장은 localStorage.miyeonsi_settings_v1.playerName · 표시는 항상 textContent(HTML 해석 없음).
   - 특수 제어문자·HTML 태그·금지 문자열 제거 · 최대 8자(코드 포인트) · 비면 '나' 폴백.
   ============================================================ */
const PLAYER_NAME_DEFAULT = '나';
const PLAYER_NAME_MAX = 8;
/* 쓸 수 없는 금지 문자열은 코드 포인트로 보관한다(배포 파일에 원문 표기 0) — 소문자로 대조 */
const PLAYER_NAME_BLOCK = [
  [0xC815, 0xC6B0, 0xB9BC],
  [0xB9C8, 0xC2A4, 0xD130, 0xB2D8],
  [0xC2A4, 0xD47C],
  [0x53, 0x70, 0x6F, 0x6F, 0x6E],
  [0x70, 0x6F, 0x6C, 0x61, 0x72, 0x5F, 0x6E, 0x69, 0x67, 0x68, 0x74],
  [0x45, 0x44, 0x49, 0x54]
].map(a => String.fromCharCode.apply(null, a).toLowerCase());
function sanitizePlayerName(raw) {
  let s = String(raw == null ? '' : raw);
  // 제어문자 · 방향 제어 · 제로폭 문자 제거
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '');
  // script·style 블록은 내용째 제거하고, HTML 태그·꺾쇠는 중첩까지 반복 제거
  s = s.replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  for (let i = 0; i < 8; i++) { const prev = s; s = s.replace(/<[^>]*>/g, '').replace(/[<>]/g, ''); if (s === prev) break; }
  s = s.replace(/\s+/g, ' ').trim();
  // 금지 문자열 제거(대소문자 무시 · 겹쳐 있어도 반복)
  for (let k = 0; k < 8; k++) {
    const low = s.toLowerCase(); let hit = false;
    for (const w of PLAYER_NAME_BLOCK) { const at = w ? low.indexOf(w) : -1; if (at >= 0) { s = s.slice(0, at) + s.slice(at + w.length); hit = true; break; } }
    if (!hit) break;
  }
  s = Array.from(s).slice(0, PLAYER_NAME_MAX).join('').replace(/\s+/g, ' ').trim();
  return s;
}
function playerNameDisplay() { return sanitizePlayerName(vnSettings.playerName) || PLAYER_NAME_DEFAULT; }
/* 설정에서 호칭이 바뀌면 지금 대사창의 주인공 이름표만 즉시 바꾼다(타이핑·진행 상태는 그대로) */
function refreshPlayerSpeakerLabel() {
  const el = $('speakerName'); if (!el) return;
  if (el.dataset.who !== '나') return;
  const dbox = $('dialogueBox');
  el.textContent = (dbox && dbox.classList.contains('is-silence') ? '⏱ 침묵 · ' : '') + playerNameDisplay();
}

/* ---------- 통합 설정 (localStorage: miyeonsi_settings_v1) ---------- */
const VN_SETTINGS_KEY = 'miyeonsi_settings_v1';
const VN_FONT_SIZES = [100, 125, 150];
const VN_SETTINGS_DEFAULT = {
  fontSize: 100, font: 'sans', dlgTheme: 'dark',
  typingSpeed: 10, autoWait: 5, bgmVol: 80, sfxVol: 80, muted: false, choiceTimer: true, smartSkip: true, choiceCrystal: true,
  playerName: '' // v2.35 「티켓 한 장」 주인공 호칭(빈 값 → '나')
};
let vnSettings = { ...VN_SETTINGS_DEFAULT };
function vnClamp(v, lo, hi, dflt) { const n = Number(v); if (!Number.isFinite(n)) return dflt; return Math.max(lo, Math.min(hi, n)); }
function loadVnSettings() {
  const out = { ...VN_SETTINGS_DEFAULT };
  try {
    const raw = localStorage.getItem(VN_SETTINGS_KEY);
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === 'object') {
      if (VN_FONT_SIZES.includes(Number(o.fontSize))) out.fontSize = Number(o.fontSize);
      if (o.font === 'sans' || o.font === 'serif') out.font = o.font;
      if (o.dlgTheme === 'dark' || o.dlgTheme === 'light') out.dlgTheme = o.dlgTheme;
      out.typingSpeed = Math.round(vnClamp(o.typingSpeed, 1, 10, out.typingSpeed));
      out.autoWait = Math.round(vnClamp(o.autoWait, 1, 10, out.autoWait));
      out.bgmVol = Math.round(vnClamp(o.bgmVol, 0, 100, out.bgmVol));
      out.sfxVol = Math.round(vnClamp(o.sfxVol, 0, 100, out.sfxVol));
      if (typeof o.muted === 'boolean') out.muted = o.muted;
      if (typeof o.choiceTimer === 'boolean') out.choiceTimer = o.choiceTimer;
      if (typeof o.smartSkip === 'boolean') out.smartSkip = o.smartSkip;
      if (typeof o.choiceCrystal === 'boolean') out.choiceCrystal = o.choiceCrystal;
      out.playerName = sanitizePlayerName(o.playerName); // v2.35 — 저장된 호칭도 다시 정리(태그·제어문자·금지 문자열 0)
    }
  } catch (e) { console.warn('[miyeonsi] settings load', e); }
  vnSettings = out;
  return out;
}
function persistVnSettings() {
  try { localStorage.setItem(VN_SETTINGS_KEY, JSON.stringify(vnSettings)); } catch (e) { console.warn('[miyeonsi] settings save', e); }
}
/* v2.15 — 채팅/타이핑 속도 기준: 기본(슬라이더 10)을 이전 기준의 40% 속도로 낮춘다 = 글자당 간격 ×2.5배
   - 이전 기본: 38 − 10×2.5 = 13ms/글자(≈ 77자/초) → 현재 기본: 13 × 2.5 = 33ms/글자(≈ 30자/초)
   - 100% 기준 = 이전 기본(13ms/글자) · 기본 「빠름」 = 그 40% */
const TYPING_LEGACY_BASE_MS = 13;              // 이전 기본(속도 10) 글자당 간격(ms)
const TYPING_BASE_PACE = 0.4;                  // v2.15 현재 기본 출력 속도 (이전 기준의 40%)
const TYPING_INTERVAL_SCALE = 1 / TYPING_BASE_PACE; // 글자당 간격 배율 ×2.5
function typingIntervalMs() { return Math.max(4, Math.round((38 - vnSettings.typingSpeed * 2.5) * TYPING_INTERVAL_SCALE)); } // 10 → 33ms(기본) · 1 → 89ms
function typingSpeedPct(v) { return Math.round((TYPING_LEGACY_BASE_MS / (38 - v * 2.5)) * 100 * TYPING_BASE_PACE); } // 10 → 40% · 1 → 15%
function typingSpeedLabel(v) { const lv = v >= 8 ? '빠름' : v >= 4 ? '보통' : '느림'; return `${lv} · ${typingSpeedPct(v)}%`; }
function autoWaitMult() { return 0.4 + vnSettings.autoWait * 0.12; } // 5 → 1.0배(기본)
function autoWaitLabel(v) { return v >= 8 ? '길게' : v >= 4 ? '보통' : '짧게'; }
function applyVnSettings() {
  const s = vnSettings; const root = document.documentElement;
  root.dataset.vnFont = s.font;
  root.dataset.vnDlg = s.dlgTheme;
  root.style.setProperty('--vn-font-scale', String(s.fontSize / 100));
  try { vnAudio.setVolumes({ bgmVol: s.bgmVol, sfxVol: s.sfxVol, muted: s.muted }); } catch (e) { console.warn('[miyeonsi] audio volume', e); }
  syncVnControls();
  renderSettingsValues();
  refreshPlayerSpeakerLabel(); // v2.35 — 호칭이 바뀌면 지금 대사창의 주인공 이름표를 즉시 갱신
}
function renderSettingsValues() {
  const s = vnSettings;
  document.querySelectorAll('#setFontSize [data-fs]').forEach(b => { const on = Number(b.dataset.fs) === s.fontSize; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  document.querySelectorAll('#setFont [data-font]').forEach(b => { const on = b.dataset.font === s.font; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  document.querySelectorAll('#setDlgTheme [data-dlg]').forEach(b => { const on = b.dataset.dlg === s.dlgTheme; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const ts = $('setTypingSpeed'); if (ts) ts.value = String(s.typingSpeed);
  const aw = $('setAutoWait'); if (aw) aw.value = String(s.autoWait);
  const bv = $('setBgmVol'); if (bv) bv.value = String(s.bgmVol);
  const sv = $('setSfxVol'); if (sv) sv.value = String(s.sfxVol);
  const pn = $('setPlayerName'); if (pn && document.activeElement !== pn) pn.value = s.playerName || ''; // v2.35 — 입력 중(IME 조합)에는 필드를 건드리지 않는다
  const tv = $('setTypingVal'); if (tv) tv.textContent = typingSpeedLabel(s.typingSpeed);
  const av = $('setAutoVal'); if (av) av.textContent = autoWaitLabel(s.autoWait);
  const bvv = $('setBgmVolVal'); if (bvv) bvv.textContent = `${s.bgmVol}%`;
  const svv = $('setSfxVolVal'); if (svv) svv.textContent = `${s.sfxVol}%`;
  const mute = $('setMute');
  if (mute) { mute.classList.toggle('on', s.muted); mute.textContent = s.muted ? 'MUTE ON' : 'OFF'; mute.setAttribute('aria-pressed', s.muted ? 'true' : 'false'); }
  const ct = $('setChoiceTimer');
  if (ct) { const on = s.choiceTimer !== false; ct.classList.toggle('on', on); ct.textContent = on ? 'ON' : 'OFF'; ct.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const ss = $('setSmartSkip');
  if (ss) { const on = s.smartSkip !== false; ss.classList.toggle('on', on); ss.textContent = on ? 'ON' : 'OFF'; ss.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const ccr = $('setChoiceCrystal');
  if (ccr) { const on = s.choiceCrystal !== false; ccr.classList.toggle('on', on); ccr.textContent = on ? 'ON' : 'OFF'; ccr.setAttribute('aria-pressed', on ? 'true' : 'false'); }
}
function onVnSettingsChanged() { persistVnSettings(); applyVnSettings(); applyChoiceTimerSetting(); }
/* ⚙ 설정의 ⏱ 선택지 타이머 ON/OFF를 지금 화면에 즉시 반영한다 (v2.6 · 백로그 #51)
   - OFF: 진행 중이거나 대기 중인 타이머를 즉시 해제하고 #choiceTimer를 숨긴다 (자동 만료·침묵 반응 없음)
   - ON: 지금 하이라이트 장면의 선택지 앞이라면 7초 타이머를 새로 무장한다 (설정 모달이 열려 있으면 닫힐 때 재개) */
function applyChoiceTimerSetting() {
  if (!choiceTimerEnabled()) { clearChoiceTimer(); return; }
  if (currentView !== 'play') return;
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const p = state.progress?.[cid];
  if (!p || p.ended) return;
  const sc = storyOf(cid).scenes[p.scene];
  if (!sc) return;
  const lines = effectiveLines(sc, cid);
  const last = Math.max(0, lines.length - 1);
  const li = Math.min(Math.max(0, Number(p.line) || 0), last);
  const hasChoices = sceneChoices(sc, cid).length > 0;
  if (vnSilence || li < last || !hasChoices) return;
  const tMs = choiceTimerMs(sc);
  if (!(tMs > 0)) return;
  const tKey = choiceTimerKey(cid, p.scene, li);
  if (vnCT.key === tKey && vnCT.remainMs > 0) { paintChoiceTimer(); return; }
  initChoiceTimer(tKey, tMs);
  resumeChoiceTimer();
  paintChoiceTimer();
}
function openVnSettings() {
  if (!hasStory(activeCharId)) { toast('이 캐릭터는 아직 준비 중이에요.'); return; }
  closeVnDrawer();
  closeChapterMap();
  closePovAlbum();
  closeStatusDash();
  clearTimeout(vnAutoTimer); // 모달 열림 중 AUTO/SKIP 자동 일시정지
  renderSettingsValues();
  $('vnSettingsBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closeVnSettings() {
  const el = $('vnSettingsBack');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}

/* ---------- v2.7 원형 눈금 SVG 클록 게이지 (백로그 #52 · Citizen Sleeper) ----------
   ① 챕터 진행 클록(7칸) = 현재 캐릭터가 연 챕터 수 · ② 관찰 추리 클록(4칸) = 확정 대상 수(4/4 금빛 글로우)
   ③ 호감 게이지(연속 링) = 호감도 %. 호감도 구간(data-band)이 세 링의 색을 함께 바꾼다(연동).
   모든 값은 activeCharId 기준 헬퍼(chapterMapOf·noteProgressOf·ensureProg)만으로 계산해 극야↔쿄돌이 섞이지 않는다. */
const CLOCK_C = 52, CLOCK_R = 40;
function clockPolar(cx, cy, r, deg) {
  const rad = (deg - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}
function clockArcPath(cx, cy, r, a0, a1) {
  const s = clockPolar(cx, cy, r, a0), e = clockPolar(cx, cy, r, a1);
  const large = (a1 - a0) > 180 ? 1 : 0;
  return `M${s.x.toFixed(2)} ${s.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}
function clockSegmentsHtml(total, value) {
  const n = Math.max(1, Math.min(12, Math.floor(Number(total) || 0)));
  const v = Math.max(0, Math.min(n, Math.floor(Number(value) || 0)));
  const step = 360 / n;
  const gap = n >= 6 ? 7 : 12;
  let out = '';
  for (let i = 0; i < n; i++) {
    const a0 = i * step + gap / 2;
    const a1 = (i + 1) * step - gap / 2;
    out += `<path class="clk-seg${i < v ? ' on' : ''}" d="${clockArcPath(CLOCK_C, CLOCK_C, CLOCK_R, a0, a1)}"/>`;
  }
  return out;
}
function clockAffArcHtml(pct) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0));
  if (v <= 0) return '';
  if (v >= 100) return `<circle class="clk-aff-arc full" cx="${CLOCK_C}" cy="${CLOCK_C}" r="${CLOCK_R}"/>`;
  return `<path class="clk-aff-arc" d="${clockArcPath(CLOCK_C, CLOCK_C, CLOCK_R, 0, 360 * v / 100)}"/>`;
}
function clockAffBand(aff) {
  const v = Math.max(0, Math.min(100, Math.round(Number(aff) || 0)));
  if (v >= 70) return { key: 'high', label: '가까운 사이' };
  if (v >= 40) return { key: 'mid', label: '알아 가는 중' };
  return { key: 'low', label: '아직 서먹서먹' };
}
function clockGaugesOf(cid) {
  const map = chapterMapOf(cid);
  const note = noteProgressOf(cid);
  const p = ensureProg(cid);
  const aff = Math.max(0, Math.min(100, Math.round(Number(p.aff) || 0)));
  const band = clockAffBand(aff);
  const chTotal = map.groups.length;
  return {
    chapter: { value: map.openedChapters, total: chTotal, pct: chTotal ? Math.round((map.openedChapters / chTotal) * 100) : 0 },
    deduce: { value: note.done, total: note.total, pct: note.pct, complete: note.complete },
    aff: { value: aff, band: band.key, bandLabel: band.label },
  };
}
function clockStripHtml(cid, variant) {
  const g = clockGaugesOf(cid);
  const v = variant === 'note' ? 'note' : 'status';
  const chAria = `챕터 진행 클록 ${g.chapter.value} / ${g.chapter.total} (${g.chapter.pct}%)`;
  const deAria = `관찰 추리 클록 ${g.deduce.value} / ${g.deduce.total}${g.deduce.complete ? ' · 완독' : ` (${g.deduce.pct}%)`}`;
  const afAria = `호감 게이지 ${g.aff.value}% · ${g.aff.bandLabel}`;
  return `<div class="clk-strip clk-${v}" data-band="${g.aff.band}" data-clock-char="${esc(cid)}">
      <div class="clk-item clk-chapter${g.chapter.value >= g.chapter.total ? ' is-complete' : ''}" data-clock="chapter" data-value="${g.chapter.value}" data-total="${g.chapter.total}" role="img" aria-label="${esc(chAria)}">
        <div class="clk-ring"><svg viewBox="0 0 104 104" aria-hidden="true" focusable="false">${clockSegmentsHtml(g.chapter.total, g.chapter.value)}</svg><span class="clk-center"><b>${g.chapter.value}</b><i>/${g.chapter.total}</i></span></div>
        <span class="clk-label">챕터 진행 클록</span>
        <span class="clk-sub">${g.chapter.pct}% 열람</span>
      </div>
      <div class="clk-item clk-deduce${g.deduce.complete ? ' is-complete' : ''}" data-clock="deduce" data-value="${g.deduce.value}" data-total="${g.deduce.total}" role="img" aria-label="${esc(deAria)}">
        <div class="clk-ring"><svg viewBox="0 0 104 104" aria-hidden="true" focusable="false">${clockSegmentsHtml(g.deduce.total, g.deduce.value)}</svg><span class="clk-center"><b>${g.deduce.value}</b><i>/${g.deduce.total}</i></span></div>
        <span class="clk-label">관찰 추리 클록</span>
        <span class="clk-sub">${g.deduce.complete ? '✦ 완독' : `${g.deduce.pct}% 확정`}</span>
      </div>
      <div class="clk-item clk-aff" data-clock="aff" data-value="${g.aff.value}" data-band="${g.aff.band}" role="img" aria-label="${esc(afAria)}">
        <div class="clk-ring"><svg viewBox="0 0 104 104" aria-hidden="true" focusable="false"><circle class="clk-track" cx="${CLOCK_C}" cy="${CLOCK_C}" r="${CLOCK_R}"/>${clockAffArcHtml(g.aff.value)}</svg><span class="clk-center"><b>${g.aff.value}</b><i>%</i></span></div>
        <span class="clk-label">호감 게이지</span>
        <span class="clk-sub">${esc(g.aff.bandLabel)}</span>
      </div>
    </div>`;
}

/* ---------- 관계·상태 미니 대시보드 (현재 캐릭터 전용 · 극야↔쿄돌 격리) ---------- */
function endingCountOf(cid) {
  const list = endingsOf(cid); const got = getMeta().endings || {};
  const achieved = list.filter(e => got[e.id]).length;
  return { got: achieved, total: list.length, pct: list.length ? Math.round((achieved / list.length) * 100) : 0 };
}
/* v2.9 — 라우트별 누적 클리어 횟수 (엔딩 화면에 닿은 횟수 · meta.clears) — 기록 전 안전 폴백은 도감 달성 수 */
function clearCountOf(cid) {
  const stored = Math.max(0, Math.floor(Number((metaRaw().clears || {})[cid]) || 0));
  return Math.max(stored, endingCountOf(cid).got);
}
function renderStatusDash() {
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const map = chapterMapOf(cid);
  const pov = povStateOf(cid);
  const end = endingCountOf(cid);
  const p = ensureProg(cid);
  ensureNoteCompleteUnlock(cid);
  const note = noteProgressOf(cid);
  const noteClueGot = clueIdsOf(p).filter(id => clueCatalogOf(cid)[id] && !['M', 'X'].includes(clueTargetOf(id))).length;
  const aff = Math.max(0, Math.min(100, Number(p.aff) || 0));
  const m = getMeta();
  const compat = compatOf(m.mbti, cid);
  const sub = $('vnStatusSub'); if (sub) sub.textContent = `${c.name} 전용 기록 · 챕터·속마음·엔딩 수치를 한눈에`;
  const body = $('vnStatusBody'); if (!body) return;
  body.innerHTML = `
    <div class="stat-clocks" id="statClocks">${clockStripHtml(cid, 'status')}</div>
    <div class="stat-aff">
      <div class="stat-aff-top"><span>현재 호감도 · ${esc(getAffectionTier(aff).mark)} ${esc(getAffectionTier(aff).name)}</span><b>${aff}%</b></div>
      <div class="stat-aff-track"><div class="stat-aff-fill" style="width:${aff}%"></div></div>
      <div class="stat-aff-sub">♥ ${esc(c.name)} · 상성 ${m.mbti ? `${esc(compat.tone)} · ${esc(compat.diff)} (${esc(m.mbti)})` : '미설정'}</div>
    </div>
    <div class="stat-grid">
      <div class="stat-card">
        <div class="sc-top"><span class="sc-ic">🗺</span><span class="sc-l">장면 달성률</span></div>
        <span class="sc-v">${map.totalSeen} / ${map.totalScenes}</span>
        <span class="sc-pct">${map.pct}% · 챕터 ${map.openedChapters} / ${map.groups.length}</span>
        <div class="sc-track"><div class="sc-fill" style="width:${map.pct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="sc-top"><span class="sc-ic">💭</span><span class="sc-l">해금 속마음</span></div>
        <span class="sc-v">${pov.unlocked} / ${pov.total}</span>
        <span class="sc-pct">${pov.pct}%</span>
        <div class="sc-track"><div class="sc-fill" style="width:${pov.pct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="sc-top"><span class="sc-ic">🏁</span><span class="sc-l">해금 엔딩</span></div>
        <span class="sc-v">${end.got} / ${end.total}</span>
        <span class="sc-pct">${end.pct}%</span>
        <div class="sc-track"><div class="sc-fill" style="width:${end.pct}%"></div></div>
      </div>
      <div class="stat-card stat-note${note.complete ? ' stat-note-complete' : ''}">
        <div class="sc-top"><span class="sc-ic">📓</span><span class="sc-l">관찰 노트 확정</span></div>
        <span class="sc-v">${note.done} / ${note.total}</span>
        <span class="sc-pct">${note.pct}% · 단서 ${noteClueGot}개 수집</span>
        <div class="sc-track"><div class="sc-fill${note.complete ? ' gold' : ''}" style="width:${note.pct}%"></div></div>
        ${note.complete ? '<span class="note-complete-badge sm">🏅 관찰 완독 · 히든 대사 해금</span>' : ''}
      </div>
      <div class="stat-card">
        <div class="sc-top"><span class="sc-ic">⭐</span><span class="sc-l">현재 진행</span></div>
        <span class="sc-v sc-v-label">${esc(sceneLabelOf(cid, p.scene))}</span>
        <span class="sc-pct">${p.ended ? '엔딩 도달 · ' + esc(p.endingId || '') : '진행 중'}</span>
      </div>
    </div>
    <div class="row" style="justify-content:center;margin-top:10px;">
      <button class="btn sm ghost" id="statNoteBtn" type="button">📓 관찰 노트 열기</button>
    </div>
    <p class="stat-foot">모든 수치는 「${esc(c.name)}」의 기록만으로 계산돼요. 다른 캐릭터의 진행·속마음·엔딩과 섞이지 않아요.</p>`;
  $('statNoteBtn')?.addEventListener('click', openNoteBook);
}
function openStatusDash() {
  if (!hasStory(activeCharId)) { toast('이 캐릭터는 아직 준비 중이에요.'); return; }
  closeVnDrawer();
  closeChapterMap();
  closePovAlbum();
  closeVnSettings();
  renderStatusDash();
  $('vnStatusBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closeStatusDash() {
  const el = $('vnStatusBack');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}

/* ============================================================
   📓 관찰 노트 (수첩) — 수집한 단서 · 추리 8문항 · 「확정」 등재
   ============================================================ */
const CLUE_CATALOG_CACHE = {};
function clueCatalogOf(cid) {
  if (CLUE_CATALOG_CACHE[cid]) return CLUE_CATALOG_CACHE[cid];
  const map = {};
  const add = (cl) => { if (cl && cl.id && !map[cl.id]) map[cl.id] = { id: cl.id, label: cl.label || '', via: cl.via || 'auto', target: clueTargetOf(cl.id) }; };
  const story = storyOf(cid);
  Object.values(story.scenes || {}).forEach(sc => {
    [sc.lines, sc.linesLocked, sc.linesUnlocked].forEach(arr => Array.isArray(arr) && arr.forEach(l => add(l && l.clue)));
    [sc.choices, sc.choicesLocked, sc.choicesUnlocked].forEach(arr => Array.isArray(arr) && arr.forEach(ch => {
      if (!ch) return;
      add(ch.clue);
      if (Array.isArray(ch.react)) ch.react.forEach(l => add(l && l.clue));
    }));
  });
  CLUE_CATALOG_CACHE[cid] = map;
  return map;
}
let noteDeduct = null;
let noteReact = null;
let noteReactTarget = null;
let noteTab = 'deduce'; // v2.6 — 관찰 노트 미니 탭: 'deduce'(🔎 추리) | 'glossary'(📖 용어집)
let noteFocusGot = false; // v2.38 — 증거 카드 그리드 「획득 단서 강조」 보기 토글(메모리 전용 · 저장값 무변경)
/* v2.40 — 「사건 보드 요약」 (36회차 아사 『The Midnight Key』 Caseboard $0 이식):
   관찰 노트 상단의 읽기 전용 요약 바 — 수집 단서 n/전체 · 확정 추리 n/전체 + 진행 상태에 맞는 증거 회수 한 줄.
   캐릭터별 격리(극야↔쿄돌) · 상태·localStorage 쓰기 0(진행/meta 읽기만) · 추리 판정 로직 무변경. */
const CASE_BOARD_LINES = {
  zero: '작은 위화감부터 모아 보세요',
  mid: '모인 단서가 하나의 그림으로 이어지고 있어요',
  full: '모든 단서가 제자리를 찾았어요 · 마지막 선택만 남았어요'
};
function caseBoardLineOf(done, total) {
  const t = Number(total) || 0, d = Number(done) || 0;
  if (t <= 0 || d <= 0) return CASE_BOARD_LINES.zero;
  if (d >= t) return CASE_BOARD_LINES.full;
  return CASE_BOARD_LINES.mid;
}
function caseBoardSummaryOf(cid) {
  if (typeof cid !== 'string' || !Object.prototype.hasOwnProperty.call(STORIES, cid) || !hasStory(cid)) return null;
  const prog = state.progress;
  const p = (prog && isPlainObj(prog) && isPlainObj(prog[cid])) ? prog[cid] : null;
  const cat = clueCatalogOf(cid);
  const isNoteClue = id => !['M', 'X'].includes(clueTargetOf(id));
  const totalClues = Object.keys(cat).filter(isNoteClue).length;
  const gotClues = clueIdsOf(p).filter(k => cat[k] && isNoteClue(k)).length;
  const list = (Object.prototype.hasOwnProperty.call(DEDUCTION_TARGETS, cid) && Array.isArray(DEDUCTION_TARGETS[cid])) ? DEDUCTION_TARGETS[cid] : [];
  const done = list.filter(t => deduced(cid, t)).length;
  const total = list.length;
  return { got: gotClues, clues: totalClues, done, total, line: caseBoardLineOf(done, total), complete: total > 0 && done >= total };
}
function renderCaseBoard(cid) {
  const el = $('noteCaseBoard');
  if (!el) return;
  const s = noteTab === 'glossary' ? null : caseBoardSummaryOf(cid);
  if (!s) { el.hidden = true; el.innerHTML = ''; el.classList.remove('is-complete'); delete el.dataset.got; delete el.dataset.done; return; }
  el.classList.toggle('is-complete', !!s.complete);
  el.dataset.got = String(s.got);
  el.dataset.done = String(s.done);
  el.innerHTML = `<span class="ncb-title"><span class="ncb-ic" aria-hidden="true">🗂</span>사건 보드</span><span class="ncb-stats">수집 단서 <b>${s.got}</b>/${s.clues} · 확정 추리 <b>${s.done}</b>/${s.total}</span><span class="ncb-line">${esc(s.line)}</span>`;
  el.hidden = false;
}
function noteGlossaryOf(cid) {
  const g = GLOSSARY && GLOSSARY[cid];
  return (g && Array.isArray(g.terms)) ? g : { title: '', sub: '', terms: [] };
}
function renderNoteGlossaryHtml(cid) {
  const g = noteGlossaryOf(cid);
  const cards = g.terms.map((t, i) => {
    const tagHtml = t.tag ? '<span class="gloss-tag">' + esc(t.tag) + '</span>' : '';
    return `
    <div class="gloss-card">
      <div class="gloss-head">
        <span class="gloss-idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="gloss-term">${esc(t.term)}</span>
        ${tagHtml}
      </div>
      <p class="gloss-desc">${esc(t.desc)}</p>
    </div>`;
  }).join('');
  return `
    <div class="gloss-intro">
      <span class="gloss-world">${esc(g.title)}</span>
      <span class="gloss-world-sub">${esc(g.sub)}</span>
    </div>
    <div class="gloss-cards">${cards}</div>
    <p class="gloss-spoil">스포일러 없는 입문 설명이에요. 추리 단서(취향·약점)와 후반부 반전은 적지 않았어요.</p>`;
}
function syncNoteTabs() {
  document.querySelectorAll('#vnNoteBack [data-note-tab]').forEach(b => {
    const on = b.dataset.noteTab === noteTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const fd = $('vnNoteFootDeduce'); if (fd) fd.hidden = noteTab === 'glossary';
  const fg = $('vnNoteFootGlossary'); if (fg) fg.hidden = noteTab !== 'glossary';
}
function setNoteTab(tab) {
  noteTab = tab === 'glossary' ? 'glossary' : 'deduce';
  noteDeduct = null; noteReact = null; noteReactTarget = null;
  renderNoteBook();
  const body = $('vnNoteBody'); if (body && typeof body.scrollTo === 'function') body.scrollTo({ top: 0 });
}
function noteStateOf(p, target) {
  const n = clueCountOf(p, target);
  if (deduced(activeCharId, target)) return { key: 'done', label: '확정', n };
  if (n >= 2) return { key: 'ready', label: '추리 가능', n };
  if (n >= 1) return { key: `ing${n}`, label: '관찰 중', n }; // v2.41 — n/3 은 카드 헤더의 3칸 도트(◆◆◇)가 보여 준다
  return { key: 'locked', label: '???', n };
}
function renderNoteBook() {
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const p = ensureProg(cid);
  const cat = clueCatalogOf(cid);
  const targets = DEDUCTION_TARGETS[cid] || [];
  const totalClues = Object.keys(cat).filter(k => !['M', 'X'].includes(clueTargetOf(k))).length;
  const gotClues = clueIdsOf(p).filter(k => cat[k] && !['M', 'X'].includes(clueTargetOf(k))).length;
  ensureNoteCompleteUnlock(cid);
  const note = noteProgressOf(cid);
  const done = note.done;
  const badge = $('vnNoteCompleteBadge');
  if (badge) badge.hidden = !note.complete;
  /* v2.41 — 「7일 카운트다운 헤더」: 관찰 노트 헤더에 현재 장에서 파생한 남은 날 배지(D-6 ~ D-DAY · 순수 조회) */
  const scNow = storyOf(cid).scenes[p.scene];
  const wc = weekCountdownOf(scNow);
  const dayBadge = $('vnNoteDayBadge');
  if (dayBadge) {
    if (wc) { dayBadge.hidden = false; dayBadge.textContent = `${wc.dayLabel} · ${wc.label}`; dayBadge.title = wc.title; }
    else { dayBadge.hidden = true; dayBadge.textContent = ''; }
  }
  /* v2.7 — 관찰 노트 상단 원형 눈금 클록(챕터 진행 7칸 · 관찰 추리 4칸 · 호감 게이지) */
  const clocks = $('vnNoteClocks');
  if (clocks) clocks.innerHTML = clockStripHtml(cid, 'note');
  syncNoteTabs();
  renderCaseBoard(cid); // v2.40 — 사건 보드 요약 바(읽기 전용 · 수집 단서 n/전체 · 확정 추리 n/전체 · 증거 회수 한 줄)
  const isGloss = noteTab === 'glossary';
  const sub = $('vnNoteSub');
  /* v2.41 — 37차 P3 중복 정리: 수집 단서 n/12 · 확정 추리 n/4 는 사건 보드(#noteCaseBoard)가 한 번만 보여 준다 */
  if (sub) sub.textContent = isGloss
    ? `${c.name} · 용어 ${noteGlossaryOf(cid).terms.length}개 · 스포일러 없는 입문 설명`
    : `${c.name} · 추리는 무료(슬레이트 0)`;
  const body = $('vnNoteBody');
  if (!body) return;
  if (isGloss) { body.innerHTML = renderNoteGlossaryHtml(cid); return; }
  const memChecked = Math.min(3, Math.floor(Number(p.flags.memAll) || 0));
  /* v2.41 — 아래 진행 바의 중복 수치 정리: 확정 추리(n/4)·관찰 단서(n/12)는 위 사건 보드와 클록이 보여 주므로
     진행 바는 막대(진행률)와 기억 체크(n/3)만 남긴다. */
  const head = `
    <div class="map-overall note-overall${note.complete ? ' is-complete' : ''}">
      <div class="map-overall-top"><span>관찰 노트 확정 진행</span><span class="mo-side">기억 체크 ${memChecked} / 3</span></div>
      <div class="mo-track" role="img" aria-label="관찰 노트 확정 진행률 ${note.pct}%"><div class="mo-fill" style="width:${note.pct}%"></div></div>
    </div>`;
  const cards = targets.map(t => {
    const d = DEDUCTIONS[t];
    const st = noteStateOf(p, t);
    const ids = [1, 2, 3].map(n => `${t}-${n}`);
    const rows = ids.map((id, idx) => {
      const has = hasClue(p, id);
      const label = cat[id] ? cat[id].label : '관찰 단서';
      const via = cat[id] && cat[id].via === 'choice' ? '직접 관찰' : '씬 관찰';
      /* v2.38 — 「증거 카드 그리드」 (34회차 아사 『The Fifth Person』 이식): 평문 줄 목록 → 텍스트 전용 증거 카드(이미지 0).
         획득: 강조 테두리 · ● · 단서 라벨 · 획득 경로 요약 / 미획득: 흐린 잠금 카드 ○ · 미발견. 읽기 전용 표시만 바뀐다. */
      return `<li class="note-clue evidence-card ${has ? 'got' : 'missing'}" data-clue-id="${esc(id)}"${has ? '' : ' title="아직 발견하지 못한 단서"'}>
        <span class="ec-top"><span class="nc-ic" aria-hidden="true">${has ? '●' : '○'}</span><span class="ec-tag">증거 ${String(idx + 1).padStart(2, '0')}</span></span>
        <span class="nc-txt">${has ? esc(label) : '미발견'}</span>
        ${has ? `<span class="nc-via">${esc(via)}</span>` : ''}
      </li>`;
    }).join('');
    const confirmed = deduced(cid, t)
      ? `<div class="note-confirmed">📌 ${esc(TARGET_CONFIRMED[t] || '')}</div>`
      : '';
    const reactLine = (noteReact && noteReactTarget === t && noteDeduct !== t) ? `<div class="nq-react">${esc(noteReact)}</div>` : '';
    const question = (noteDeduct === t) ? `
      <div class="note-quiz">
        <div class="nq-q">${esc(d.q)}</div>
        ${d.a.map((a, i) => `<button class="note-opt" type="button" data-opt="${i}">${esc(a.text)}</button>`).join('')}
        ${noteReact ? `<div class="nq-react">${esc(noteReact)}</div>` : ''}
        <button class="btn sm ghost note-cancel" type="button" data-cancel="1">질문 접기</button>
      </div>` : '';
    const action = deduced(cid, t)
      ? ''
      : `<button class="btn sm note-deduce ${st.n >= 2 ? '' : 'disabled'}" type="button" data-deduce="${esc(t)}" ${st.n >= 2 ? '' : 'disabled'}>${st.n >= 2 ? '🔎 추리하기' : '단서 2개 이상 필요'}</button>`;
    const dots = [1, 2, 3].map(i => `<span class="nd${i <= st.n ? ' on' : ''}" aria-hidden="true">◆</span>`).join('');
    return `<div class="note-card note-${st.key}">
      <div class="note-head">
        <div class="note-title">${esc(d.title)}</div>
        <span class="note-head-r"><span class="note-dots" role="img" aria-label="획득 단서 ${st.n}/3" title="획득 단서 ${st.n}/3">${dots}</span><span class="note-badge nb-${st.key}">${esc(st.label)}</span></span>
      </div>
      <div class="note-sub">${esc(TARGET_NOTE[t] || '')}</div>
      <ul class="note-clues" aria-label="수집한 단서">${rows}</ul>
      ${confirmed}
      ${reactLine}
      ${action}
      ${question}
    </div>`;
  }).join('');
  const memoIds = Object.keys(MEMO_CLUES).filter(id => hasClue(p, id) || (p.flags && isPlainObj(p.flags.memos) && p.flags.memos[id]));
  const memoBlock = `
    <div class="note-memo">
      <div class="note-memo-title">🗒 관찰 메모 (추리가 아닌 기록)</div>
      ${memoIds.length ? `<ul>${memoIds.map(id => `<li>${esc(MEMO_CLUES[id] || id)}</li>`).join('')}</ul>` : '<p class="muted">아직 기록된 메모가 없어요. 씬에서 본 것을 지나치지 않으면 자동으로 남아요.</p>'}
    </div>`;
  body.innerHTML = head + `<div class="note-evidence-bar"><span class="note-evidence-label">🧾 수집한 단서</span><button class="note-focus-btn${noteFocusGot ? ' active' : ''}" id="noteFocusBtn" type="button" aria-pressed="${noteFocusGot ? 'true' : 'false'}">● 획득 단서 강조</button></div>` + `<div class="note-cards${noteFocusGot ? ' focus-got' : ''}">${cards}</div>` + memoBlock;
  const nfb = $('noteFocusBtn');
  if (nfb) nfb.onclick = () => {
    noteFocusGot = !noteFocusGot; // v2.38 — 선택형 단서 강조 하이라이트 토글(보기 전용 · 저장값 무변경)
    const nc = body.querySelector('.note-cards'); if (nc) nc.classList.toggle('focus-got', noteFocusGot);
    nfb.classList.toggle('active', noteFocusGot);
    nfb.setAttribute('aria-pressed', noteFocusGot ? 'true' : 'false');
  };
  body.querySelectorAll('[data-deduce]').forEach(btn => {
    btn.onclick = () => { noteDeduct = btn.dataset.deduce; noteReact = null; noteReactTarget = null; renderNoteBook(); };
  });
  body.querySelectorAll('.note-cancel').forEach(btn => { btn.onclick = () => { noteDeduct = null; noteReact = null; noteReactTarget = null; renderNoteBook(); }; });
  body.querySelectorAll('[data-opt]').forEach(btn => {
    btn.onclick = () => answerDeduction(noteDeduct, Number(btn.dataset.opt));
  });
}
function answerDeduction(target, idx) {
  if (!target || !DEDUCTIONS[target]) return;
  const cid = activeCharId;
  const p = ensureProg(cid);
  const d = DEDUCTIONS[target];
  const a = d.a[idx];
  if (!a) return;
  if (a.ok) {
    const map = { ...deducedMap(), [`${cid}:${target}`]: Date.now() };
    setMeta({ deduced: map }, { silent: true });
    applyAff(p, d.aff || 5);
    if (d.card) { const got = grantCards([cardPrefix(cid) + d.card]); if (got.length) toast(`노말 카드 「${got[0].name}」 해금`); }
    // 관찰 노트 완독 — 히든 대사 1종 자동 해금 (설계서 7.5)
    if (deducedAll(cid)) {
      ensureNoteCompleteUnlock(cid);
      toast('📓 관찰 노트 완독 — 히든 대사 1종이 자동 해금됐어요!');
    }
    noteReact = a.react; noteReactTarget = target;
    noteDeduct = null;
    saveProgress({ immediate: true });
    persistXoverCache();
    renderNoteBook();
    vnPulse('good');
  } else {
    const wrongKey = `${cid}:${target}`;
    const wrongs = { ...(metaRaw().dedWrong || {}) };
    if (!wrongs[wrongKey]) {
      wrongs[wrongKey] = Date.now();
      setMeta({ dedWrong: wrongs }, { silent: true });
      applyAff(p, d.firstWrongAff || -2);
    }
    noteReact = a.react; noteReactTarget = target;
    saveProgress();
    renderNoteBook();
  }
}
function openNoteBook() {
  if (!hasStory(activeCharId)) { toast('이 캐릭터는 아직 준비 중이에요.'); return; }
  closeVnDrawer();
  closeChapterMap();
  closePovAlbum();
  closeStatusDash();
  closeVnSettings();
  noteDeduct = null; noteReact = null; noteReactTarget = null;
  noteTab = 'deduce';
  renderNoteBook();
  $('vnNoteBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closeNoteBook() {
  const el = $('vnNoteBack');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  noteDeduct = null; noteReact = null; noteReactTarget = null;
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}

/* ============================================================
   🕙 히든 에필로그 「10시 12분의 교실」 (EP-X) — 도감 「에필로그」 탭
   ============================================================ */
let epNode = 0;
function epProgressText() {
  const f = xflags();
  const reads = XOVER_POV_CARDS.filter(c => povXRead(c.id)).length;
  return `극야 GOOD 이상(히든 포함) ${rankAtLeast('haru', 'GOOD') ? '✓' : '✗'} · 쿄돌 GOOD 이상(히든 포함) ${rankAtLeast('kyodol', 'GOOD') ? '✓' : '✗'} · 관점 전환 ${reads}/3`;
}
function renderEpiloguePanel() {
  const box = $('epiloguePanel');
  if (!box) return;
  const unlocked = epilogueUnlocked();
  const got = !!(getMeta().endings || {})['x_epilogue'];
  box.innerHTML = `
    <div class="epi-card ${unlocked ? 'open' : 'locked'}">
      <div class="epi-top"><span class="epi-ic">🕙</span><span class="epi-rank">EP-X · 히든 에필로그</span></div>
      <div class="epi-title">${unlocked ? esc(XOVER_EPILOGUE.title) : esc(XOVER_EPILOGUE.lockText)}</div>
      <div class="epi-sub">${unlocked ? '두 루트의 기록이 모였습니다 · 6장면' : epProgressText()}</div>
      <div class="epi-state">${unlocked ? (got ? '열람 완료 · 도감 등록' : '열람 가능') : (got ? '기록 있음 · 조건 미달' : '잠금')}</div>
      <button class="btn sm ${unlocked ? '' : 'ghost'}" id="epiOpenBtn" type="button" ${unlocked ? '' : 'disabled'}>${unlocked ? '▶ 에필로그 열람' : '🔒 조건 미달'}</button>
    </div>`;
  $('epiOpenBtn')?.addEventListener('click', () => { if (epilogueUnlocked()) openEpilogue(0); else toast('아직 조건이 모자라요. ' + epProgressText()); });
}
function renderEpilogueNode() {
  const nodes = XOVER_EPILOGUE.nodes;
  const n = nodes[Math.min(Math.max(0, epNode), nodes.length - 1)];
  const f = xflags();
  const lines = (n.id === 'x_ep2' && rankAtLeast('haru', 'TRUE') && rankAtLeast('kyodol', 'TRUE') && Array.isArray(n.linesTrue)) ? n.linesTrue
    : (n.id === 'x_ep4' && !(rankAtLeast('haru', 'TRUE') && rankAtLeast('kyodol', 'TRUE')) && Array.isArray(n.linesGoodOnly)) ? [...n.lines, ...n.linesGoodOnly]
    : n.lines;
  const title = $('vnEpTitle'); if (title) title.textContent = `🕙 ${XOVER_EPILOGUE.title}`;
  const sub = $('vnEpSub'); if (sub) sub.textContent = `${n.id.toUpperCase().replace('X_EP', 'EP-')} · ${epNode + 1}/${nodes.length} · ${n.title}`;
  const body = $('vnEpBody');
  if (body) {
    body.innerHTML = `<div class="ep-node"><div class="ep-node-title">${esc(n.title)}</div>${lines.map(l => `<p class="ep-line ${l.who === '나레이터' ? 'narr' : l.who === '나' ? 'mine' : ''}"><span class="ep-who">${esc(l.who)}</span>${esc(l.text)}</p>`).join('')}</div>`;
  }
  const prev = $('vnEpPrev'), next = $('vnEpNext');
  if (prev) { prev.disabled = epNode <= 0; prev.onclick = () => { if (epNode > 0) { epNode--; renderEpilogueNode(); } }; }
  if (next) {
    next.textContent = epNode >= nodes.length - 1 ? '에필로그 완료 ✓' : '다음 장면 ›';
    next.onclick = () => {
      if (epNode < nodes.length - 1) { epNode++; renderEpilogueNode(); return; }
      const ends = { ...(getMeta().endings || {}) };
      if (!ends['x_epilogue']) { ends['x_epilogue'] = Date.now(); setMeta({ endings: ends }, { silent: true }); saveProgress({ immediate: true }); toast('🕙 에필로그 도감 등록 완료'); }
      closeEpilogue();
      if (currentView === 'collection') renderCollection();
    };
  }
}
function openEpilogue(startIdx = 0) {
  if (!epilogueUnlocked()) { toast('아직 조건이 모자라요. ' + epProgressText()); return; }
  epNode = Math.max(0, startIdx | 0);
  renderEpilogueNode();
  $('vnEpBack')?.classList.add('open');
  pauseChoiceTimer();
}
function closeEpilogue() {
  const el = $('vnEpBack');
  if (!el || !el.classList.contains('open')) return;
  el.classList.remove('open');
  if (currentView === 'play' && (vnAuto || vnSkip)) scheduleAuto();
  resumeChoiceTimer();
}

/* 서사 v2 이전 진행 상태 안내 — 1회만 */
function maybeShowV2Notice() {
  if (!v2NoticePending) return;
  try { if (localStorage.getItem('miyeonsi_v2_notice_v1') === '1') { v2NoticePending = false; return; } } catch {}
  v2NoticePending = false;
  try { localStorage.setItem('miyeonsi_v2_notice_v1', '1'); } catch {}
  if (uid) { setMeta({ storyV2: true }, { silent: true }); saveProgress({ immediate: true }); }
  showModal({
    title: '서사 v2 개편 안내',
    msg: 'v2 서사 개편으로 진행 중이던 스토리는 처음부터 다시 시작됩니다.\n엔딩 도감·카드·재화(슬레이트·코인)·MBTI·설정은 그대로 유지됩니다.\n\n· 극야 「심야 주파수 10PM」 · 쿄돌 「열두 번째 서가」\n· 취향은 이제 대사가 아니라 관찰로 알게 됩니다 — 드로어의 「📓 관찰 노트」',
    buttons: [{ label: '확인', cls: 'ok' }]
  });
}

/* ---------- ⏭ 프롤로그 스킵 — 첫 챕터(제1회/제1장) 시작 시 두 번째 챕터 첫 장면으로 즉시 점프 (확인 모달 1회) ---------- */
function firstChKeyOf(cid) {
  const groups = chapterGroupsOf(cid);
  return groups[0] ? groups[0].key : '';
}
function prologueTargetScene(cid) {
  if (!hasStory(cid)) return null;
  const groups = chapterGroupsOf(cid);
  const g = groups[1];
  return g ? g.first : null;
}
function updatePrologueSkipButton(sc) {
  const cid = activeCharId;
  const p = state.progress?.[cid];
  const show = !!(currentView === 'play' && sc && sc.ch === firstChKeyOf(cid) && hasStory(cid) && p && !p.ended && prologueTargetScene(cid));
  ['vnSkipPrologueBtn', 'playSkipPrologueBtn'].forEach(id => {
    const el = $(id); if (!el) return;
    el.hidden = !show;
    el.style.display = show ? '' : 'none';
  });
}
function skipPrologue() {
  const cid = activeCharId;
  const c = getChar(cid);
  if (!c || !hasStory(cid)) return;
  const target = prologueTargetScene(cid);
  const p = ensureProg(cid);
  const sc = storyOf(cid).scenes[p.scene];
  if (!target || p.ended || !sc || sc.ch !== firstChKeyOf(cid)) return;
  const tsc = storyOf(cid).scenes[target];
  const info = sceneInfoOf(cid).meta[target];
  const firstKey = firstChKeyOf(cid);
  closeVnDrawer();
  showModal({
    title: '⏭ 프롤로그 스킵',
    msg: `${firstKey} 프롤로그를 건너뛰고 「${info?.label || ''} · ${tsc?.title || ''}」으로 바로 이동할까요?\n${firstKey} 선택지·호감도 보상을 건너뛰고 호감도 ${p.aff}%로 다음 챕터부터 시작합니다.\n(현재 기록·열람 현황은 그대로 유지돼요. 건너뛴 프롤로그에서 자동으로 보았을 관찰 단서는 관찰 노트에 함께 기록돼요.)`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      { label: '⏭ 프롤로그 스킵', onClick: () => {
          const pp = ensureProg(cid);
          if (pp.ended) return;
          clearLastChoice(cid);
          dismissChoiceFeedback(); // v2.12
          goScene(cid, target, { card: false }); // v2.19 — 프롤로그 스킵도 전환 카드 없이 바로 연다
          markSceneSeen(cid, target);
          const added = grantPrologueAutoClues(cid);
          toast(`프롤로그를 건너뛰고 ${c.name} · ${info?.label || ''}로 이동했어요.${added ? ` · 관찰 단서 ${added}개 기록` : ''}`);
      } }
    ]
  });
}
/* 프롤로그 스킵 시 G1/K1의 자동 관찰 단서(나레이터·행동 묘사로 자동 획득되는 단서)를 대신 기록해
   단서 유실로 추리가 영구 불가해지는 일을 막는다 (선택지 단서는 직접 다시 고를 수 있어 그대로 둔다) */
function grantPrologueAutoClues(cid) {
  if (!hasStory(cid)) return 0;
  const p = ensureProg(cid);
  const firstKey = firstChKeyOf(cid);
  const story = storyOf(cid);
  let added = 0;
  Object.keys(story.scenes).forEach(sid => {
    const sc = story.scenes[sid];
    if (!sc || sc.ch !== firstKey) return;
    [sc.lines, sc.linesLocked, sc.linesUnlocked].forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach(l => { if (l && l.clue && acquireClue(cid, l.clue, p)) added++; });
    });
  });
  return added;
}

/* ---------- 세이브 슬롯 라벨·일시(MM/DD HH:MM) + JSON 내보내기/불러오기 ---------- */
function fmtShortDate(ms) {
  if (!ms) return '';
  try {
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch { return ''; }
}
function sceneLabelOf(cid, sceneId) {
  if (!hasStory(cid)) return '';
  const story = storyOf(cid);
  const sc = story.scenes[sceneId];
  if (!sc) return '';
  const meta = sceneInfoOf(cid).meta[sceneId];
  return `${meta?.label || sc.ch || ''}${sc.title ? ` · ${sc.title}` : ''}`;
}
/* ---------- v2.11 세이브·로드 슬롯 캐릭터 상태 메모 (백로그 #82 · ERROR143) ----------
   저장된 슬롯 카드에 그 캐릭터(극야=반말 · 쿄돌=해요체)와 호감도 5단계(getAffectionTier)에 맞는
   짧은 상태 메모 1줄을 보여 준다. 저장 데이터 스키마는 바꾸지 않고(하위 호환 100%) 표시할 때만 계산한다. */
const SLOT_STATE_MEMO = {
  kyodol: {
    1: '아직 조심스러운 기록이에요.',
    2: '조금씩 기억이 쌓이고 있어요.',
    3: '궁금한 이야기가 남은 분기예요.',
    4: '다정한 시간이 담긴 기록이에요.',
    5: '가장 아껴 두고 싶은 순간이에요.'
  },
  haru: {
    1: '굳이 기억할 필요는 없겠지만.',
    2: '아직 낯선 흔적.',
    3: '조금 궁금해졌던 순간이야.',
    4: '이 분기, 나쁘지 않았어.',
    5: '이 기록만큼은 지우지 마.'
  }
};
const SLOT_STATE_CHAR = { haru: '극야', kyodol: '쿄돌' };
function slotStateMemoOf(cid, s) {
  const key = cid === 'kyodol' ? 'kyodol' : 'haru';
  const tier = getAffectionTier(restoreAffValue(s && s.aff));
  return { charId: key, charName: SLOT_STATE_CHAR[key], tier, text: SLOT_STATE_MEMO[key][tier.level] || '' };
}
function saveSlotRowHtml(cid, slot, s) {
  if (!s) return `<div class="save-slot-row"><span class="ss-no">슬롯 ${slot}</span><span class="ss-empty">비어 있음</span></div>`;
  const memo = slotStateMemoOf(cid, s);
  return `<div class="save-slot-row filled" data-char="${esc(memo.charId)}" data-tier="${memo.tier.level}"><span class="ss-no">슬롯 ${slot}</span><span class="ss-label">${esc(sceneLabelOf(cid, s.scene))}</span><span class="ss-meta">♥ ${esc(s.aff)} · ${esc(fmtShortDate(s.at))}</span><span class="ss-memo" data-tier="${memo.tier.level}"><span class="ss-memo-who">💬 ${esc(memo.charName)} · ${esc(memo.tier.mark)} ${esc(memo.tier.name)}</span><span class="ss-memo-text">“${esc(memo.text)}”</span></span></div>`;
}
const SAVE_EXPORT_APP = 'miyeonsi-save';
// v2 서사 전용 세이브 JSON — version은 숫자 2만 엄격 허용
const SAVE_EXPORT_VERSION = 2;
const SAVE_IMPORT_MAX_BYTES = 512 * 1024;
function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
/* 프로토타입 체인 키 방어 — 세이브 JSON·localStorage에서 들어온 장면/엔딩/플래그 키는 소유 속성만 허용 */
const UNSAFE_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
function hasOwnKey(obj, key) { return !!obj && Object.prototype.hasOwnProperty.call(obj, key); }
function isStorySceneId(cid, id) {
  if (typeof id !== 'string' || !id || UNSAFE_PROTO_KEYS.has(id)) return false;
  return hasOwnKey(storyOf(cid).scenes, id);
}
function isEndingIdFor(cid, id) {
  if (typeof id !== 'string' || !id || UNSAFE_PROTO_KEYS.has(id)) return false;
  if (id === 'x_epilogue') return true; // 공용 히든 에필로그(도감 「에필로그」 탭)
  const list = endingsOf(cid);
  if (!Array.isArray(list) || !list.some(e => e.id === id)) return false;
  return cid === 'kyodol' ? id.startsWith('k_') : !id.startsWith('k_');
}
function sanitizeFlagMap(o) {
  const out = {};
  if (!isPlainObj(o)) return out;
  Object.keys(o).slice(0, 80).forEach(k => {
    const key = String(k).slice(0, 40);
    if (UNSAFE_PROTO_KEYS.has(key)) return;
    const v = o[k];
    if (typeof v === 'boolean' || typeof v === 'number') out[key] = v;
    else if (typeof v === 'string') out[key] = v.slice(0, 80);
    else if ((key === 'clues' || key === 'memos') && isPlainObj(v)) {
      // 관찰 단서·메모는 중첩 맵({ 클루 ID: 1 }) — 소유 키·불리언만 허용해 재구성
      const sub = {};
      Object.keys(v).slice(0, 80).forEach(sk => {
        const s2 = String(sk).slice(0, 24);
        if (UNSAFE_PROTO_KEYS.has(s2)) return;
        if (v[sk]) sub[s2] = 1;
      });
      out[key] = sub;
    }
  });
  return out;
}
/* 세이브 JSON 수치·시각 안전 범위 (1e21·음수·1970년·미래 과다값 차단) */
const SAVE_INV_MAX = 99;
const SAVE_COINS_MAX = 999999;
const SAVE_LINE_MAX = 999;
const SAVE_TS_MIN = Date.UTC(2026, 0, 1);
function clampSafeInt(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}
function safeTimestamp(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < SAVE_TS_MIN || n > Date.now() + 86400000) return fallback;
  return Math.floor(n);
}
/* 호감도 복원: 0도 유효한 값(배드엔딩 직전 분기) — falsy 기본값 20으로 바꾸지 않는다 */
function restoreAffValue(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 20;
}
function sanitizeProgress(cid, raw) {
  if (!isPlainObj(raw) || !isStorySceneId(cid, raw.scene)) return null;
  const endId = isEndingIdFor(cid, raw.endingId) ? raw.endingId : null;
  const flags = sanitizeFlagMap(raw.flags);
  // 기억 체크 성공 누적(0~3)·냉담 선택 누적(0~9)은 정수 범위로 클램프 — 1e21 같은 값으로 TRUE 조건 우회 차단
  if (hasOwnKey(flags, 'memAll')) flags.memAll = clampSafeInt(flags.memAll, 0, 3, 0);
  if (hasOwnKey(flags, 'coldCount')) flags.coldCount = clampSafeInt(flags.coldCount, 0, 9, 0);
  return {
    scene: raw.scene,
    line: clampSafeInt(raw.line, 0, SAVE_LINE_MAX, 0),
    aff: clampSafeInt(raw.aff, 0, 100, 0),
    flags,
    hiddenRoll: sanitizeFlagMap(raw.hiddenRoll),
    ended: !!raw.ended,
    endingId: endId,
    sv: STORY_V2
  };
}
/* 한 번도 플레이하지 않은 캐릭터(초기 d1_1·호감도 20·열람 0·엔딩 0) 판별 */
function isUntouchedChar(cid) {
  if (!hasStory(cid)) return true;
  const story = storyOf(cid);
  const p = state.progress && state.progress[cid];
  if (isPlainObj(p)) {
    if (p.scene !== story.start) return false;
    if (Math.max(0, Math.floor(Number(p.line) || 0)) > 0) return false;
    if (Number(p.aff) !== 20) return false;
    if (p.ended || p.endingId) return false;
    if (p.flags && Object.keys(p.flags).length) return false;
    if (p.hiddenRoll && Object.keys(p.hiddenRoll).length) return false;
  }
  if (Object.keys(loadChapterSeen(cid)).length) return false;
  for (let i = 1; i <= MAX_SAVE_SLOTS; i++) { if (getSaveSlot(cid, i)) return false; }
  return true;
}
/* 추리(확정)·크로스오버 상태의 안전 사본 — 세이브 JSON으로 기기를 옮겨도 유지한다 */
function safeDeducedMap() {
  const src = deducedMap(); const out = {};
  Object.keys(src).slice(0, 20).forEach(k => {
    const m = /^(haru|kyodol):([A-Z]{2}-[A-Z]{2})$/.exec(String(k));
    if (!m) return;
    if (!DEDUCTIONS[m[2]]) return;
    if (DEDUCTIONS[m[2]].character !== m[1]) return;
    out[k] = 1;
  });
  return out;
}
function safeXoverMap() {
  const src = metaRaw().xover || {}; const out = {};
  Object.keys(src).slice(0, 40).forEach(k => {
    if (/^(haru|kyodol):[a-z0-9_]{3,10}$/.test(k)) out[k] = safeTimestamp(src[k], Date.now());
    else if (/^read:pov_x[123]$/.test(k)) out[k] = 1;
  });
  return out;
}
function buildSaveExport() {
  const chars = {};
  ['haru', 'kyodol'].forEach(cid => {
    if (!hasStory(cid)) return;
    // 미플레이 캐릭터의 기본값(d1_1·호감도 20)은 내보내지 않는다 — 불러오기 시 상대 캐릭터의 진행을
    // 기본값으로 덮어쓰지 않도록. 현재 활성 캐릭터는 항상 포함한다.
    if (cid !== activeCharId && isUntouchedChar(cid)) return;
    const p = ensureProg(cid);
    const seen = loadChapterSeen(cid);
    const saves = {};
    for (let i = 1; i <= MAX_SAVE_SLOTS; i++) {
      const s = getSaveSlot(cid, i);
      if (!s || !isStorySceneId(cid, s.scene)) continue;
      saves[String(i)] = {
        charId: cid, scene: s.scene, line: clampSafeInt(s.line, 0, SAVE_LINE_MAX, 0),
        aff: clampSafeInt(s.aff, 0, 100, 0),
        flags: sanitizeFlagMap(s.flags), hiddenRoll: sanitizeFlagMap(s.hiddenRoll),
        coins: clampSafeInt(s.coins, 0, SAVE_COINS_MAX, 0),
        place: String(s.place || '').slice(0, 80), at: safeTimestamp(s.at, Date.now())
      };
    }
    chars[cid] = {
      charId: cid,
      progress: {
        scene: p.scene, line: clampSafeInt(p.line, 0, SAVE_LINE_MAX, 0),
        aff: clampSafeInt(p.aff, 0, 100, 0),
        flags: sanitizeFlagMap(p.flags), hiddenRoll: sanitizeFlagMap(p.hiddenRoll),
        ended: !!p.ended, endingId: isEndingIdFor(cid, p.endingId) ? p.endingId : null,
        sv: STORY_V2
      },
      chapterSeen: Object.keys(seen).filter(id => isStorySceneId(cid, id)),
      saves
    };
  });
  const m = getMeta();
  const safeEndings = {};
  Object.keys(m.endings || {}).forEach(id => {
    if (isEndingIdFor('haru', id) || isEndingIdFor('kyodol', id)) safeEndings[id] = safeTimestamp(m.endings[id], Date.now());
  });
  const safeClears = {};
  ['haru', 'kyodol'].forEach(cid => { safeClears[cid] = clampSafeInt((m.clears || {})[cid], 0, 9999, 0); });
  return {
    app: SAVE_EXPORT_APP, version: SAVE_EXPORT_VERSION, exportedAt: Date.now(),
    activeCharId: activeCharId === 'kyodol' ? 'kyodol' : 'haru',
    chars,
    meta: {
      coins: clampSafeInt(m.coins, 0, SAVE_COINS_MAX, 0), mbti: m.mbti || '', mbtiChanges: clampSafeInt(m.mbtiChanges, 0, MBTI_CHANGE_MAX, 0),
      endings: safeEndings, inv: { save: clampSafeInt(m.inv.save, 0, SAVE_INV_MAX, 0), question: clampSafeInt(m.inv.question, 0, SAVE_INV_MAX, 0) },
      deduced: safeDeducedMap(), xover: safeXoverMap(), clears: safeClears
    }
  };
}
function triggerDownload(url, filename) {
  try {
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  } catch (e) { console.warn('[miyeonsi] download', e); }
}
function exportSaveJson() {
  try {
    const data = buildSaveExport();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date(); const p = n => String(n).padStart(2, '0');
    const name = `miyeonsi-save-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
    triggerDownload(url, name);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 5000);
    toast('세이브 JSON 파일을 내보냈어요.');
  } catch (e) { console.warn('[miyeonsi] save export', e); toast('세이브 내보내기에 실패했어요.'); }
}
function validateSaveImport(data) {
  if (!isPlainObj(data) || data.app !== SAVE_EXPORT_APP || typeof data.version !== 'number' || data.version !== SAVE_EXPORT_VERSION) {
    return { ok: false, error: '팔레트 : 미연시 세이브 JSON 파일이 아니에요.' };
  }
  if (!isPlainObj(data.chars)) return { ok: false, error: '저장된 캐릭터 데이터가 없어요.' };
  const out = { chars: {}, meta: null, activeCharId: null };
  for (const key of Object.keys(data.chars).slice(0, 4)) {
    const block = data.chars[key];
    const cid = block && block.charId;
    if (cid !== 'haru' && cid !== 'kyodol') return { ok: false, error: '알 수 없는 캐릭터 ID예요. (charId 검증 실패)' };
    if (key !== cid) return { ok: false, error: 'charId와 캐릭터 키가 일치하지 않아요.' };
    if (!hasStory(cid)) continue;
    const prog = sanitizeProgress(cid, block.progress);
    if (!prog) return { ok: false, error: `「${cid}」 진행 데이터의 장면이 올바르지 않아요.` };
    const seen = Array.isArray(block.chapterSeen)
      ? [...new Set(block.chapterSeen.slice(0, 200).filter(x => isStorySceneId(cid, x)))].slice(0, 80)
      : [];
    const saves = {};
    if (isPlainObj(block.saves)) {
      Object.keys(block.saves).slice(0, MAX_SAVE_SLOTS * 2).forEach(slotKey => {
        const slot = Number(slotKey);
        const s2 = block.saves[slotKey];
        if (!Number.isInteger(slot) || slot < 1 || slot > MAX_SAVE_SLOTS || !isPlainObj(s2)) return;
        if (s2.charId !== cid || !isStorySceneId(cid, s2.scene)) return;
        saves[String(slot)] = {
          charId: cid, scene: s2.scene,
          line: clampSafeInt(s2.line, 0, SAVE_LINE_MAX, 0),
          aff: clampSafeInt(s2.aff, 0, 100, 0),
          flags: sanitizeFlagMap(s2.flags), hiddenRoll: sanitizeFlagMap(s2.hiddenRoll),
          coins: clampSafeInt(s2.coins, 0, SAVE_COINS_MAX, 0),
          place: String(s2.place || '').slice(0, 80), at: safeTimestamp(s2.at, Date.now())
        };
      });
    }
    out.chars[cid] = { progress: prog, chapterSeen: seen, saves };
  }
  if (!Object.keys(out.chars).length) return { ok: false, error: '불러올 수 있는 캐릭터 데이터가 없어요.' };
  // activeCharId는 존재하는 캐릭터이면서 이 파일에 데이터가 들어 있을 때만 복원 대상으로 인정
  out.activeCharId = (typeof data.activeCharId === 'string' && hasStory(data.activeCharId) && hasOwnKey(out.chars, data.activeCharId)) ? data.activeCharId : null;
  if (isPlainObj(data.meta)) {
    const dm = data.meta;
    const endings = {};
    if (isPlainObj(dm.endings)) {
      Object.keys(dm.endings).slice(0, 40).forEach(id => {
        if (isEndingIdFor('haru', id) || isEndingIdFor('kyodol', id)) endings[id] = safeTimestamp(dm.endings[id], Date.now());
      });
    }
    const invRaw = isPlainObj(dm.inv) ? dm.inv : {};
    const deduced = {};
    if (isPlainObj(dm.deduced)) {
      Object.keys(dm.deduced).slice(0, 20).forEach(k => {
        const m = /^(haru|kyodol):([A-Z]{2}-[A-Z]{2})$/.exec(String(k));
        if (!m || !DEDUCTIONS[m[2]] || DEDUCTIONS[m[2]].character !== m[1]) return;
        deduced[k] = 1;
      });
    }
    const xover = {};
    if (isPlainObj(dm.xover)) {
      Object.keys(dm.xover).slice(0, 40).forEach(k => {
        if (/^(haru|kyodol):[a-z0-9_]{3,10}$/.test(k)) xover[k] = safeTimestamp(dm.xover[k], Date.now());
        else if (/^read:pov_x[123]$/.test(k)) xover[k] = 1;
      });
    }
    // EP-X(x_epilogue)는 실제 해금 조건(양 루트 GOOD 이상(히든 포함) + 관점 전환 3장 열람)을
    // 이 파일의 데이터로 만족할 때만 수용 — 조건 없이 주입된 「열람 완료」를 차단한다
    const povAllRead = ['pov_x1', 'pov_x2', 'pov_x3'].every(id => xover[`read:${id}`] === 1);
    if (!(rankOkInEndings('haru', endings) && rankOkInEndings('kyodol', endings) && povAllRead)) delete endings.x_epilogue;
    out.meta = {
      coins: clampSafeInt(dm.coins, 0, SAVE_COINS_MAX, 0),
      mbti: MBTI_LIST.includes(dm.mbti) ? dm.mbti : '',
      mbtiChanges: clampSafeInt(dm.mbtiChanges, 0, MBTI_CHANGE_MAX, 0),
      endings,
      clears: {
        haru: clampSafeInt((isPlainObj(dm.clears) ? dm.clears.haru : 0), 0, 9999, 0),
        kyodol: clampSafeInt((isPlainObj(dm.clears) ? dm.clears.kyodol : 0), 0, 9999, 0)
      },
      inv: {
        save: clampSafeInt(invRaw.save, 0, SAVE_INV_MAX, 0),
        question: clampSafeInt(invRaw.question, 0, SAVE_INV_MAX, 0)
      },
      deduced, xover
    };
  }
  return { ok: true, data: out };
}
function applySaveImport(parsed) {
  const m = metaRaw();
  const nextSaves = { ...(m.saves || {}) };
  Object.keys(parsed.chars).forEach(cid => {
    if (!hasStory(cid)) return;
    const block = parsed.chars[cid];
    Object.keys(nextSaves).forEach(k => {
      if (k.startsWith(cid + ':')) { delete nextSaves[k]; return; }
      const sv = nextSaves[k];
      if (sv && (sv.charId || 'haru') === cid) delete nextSaves[k];
    });
    Object.keys(block.saves).forEach(slot => { nextSaves[`${cid}:${slot}`] = { ...block.saves[slot], charId: cid }; });
    state.progress = { ...(state.progress || {}), [cid]: { ...block.progress } };
    chapterSeenCache[cid] = {};
    block.chapterSeen.forEach(id => { chapterSeenCache[cid][id] = true; });
    persistChapterSeen(cid);
  });
  const patch = { saves: nextSaves };
  if (parsed.meta) {
    patch.coins = parsed.meta.coins;
    patch.mbti = parsed.meta.mbti;
    patch.mbtiChanges = parsed.meta.mbtiChanges;
    patch.endings = parsed.meta.endings;
    patch.inv = parsed.meta.inv;
    if (parsed.meta.deduced) patch.deduced = parsed.meta.deduced;
    if (parsed.meta.clears) patch.clears = { ...parsed.meta.clears };
    // xover는 deduced·endings와 동일하게 병합하지 않고 파일 값으로 일관 교체 (이전 잔존 키 제거)
    if (parsed.meta.xover) patch.xover = { ...parsed.meta.xover };
  }
  state.progress = { ...(state.progress || {}), meta: { ...m, ...patch } };
  // 파일의 activeCharId가 유효하면 활성 캐릭터도 함께 복원(그 캐릭터 데이터가 파일에 있을 때만)
  if (parsed.activeCharId && hasStory(parsed.activeCharId) && parsed.chars[parsed.activeCharId] && parsed.activeCharId !== activeCharId) {
    activeCharId = parsed.activeCharId;
  }
  ['haru', 'kyodol'].forEach(clearLastChoice); // 세이브 파일로 상태가 바뀌었으니 되감기 기준점도 비운다
  saveProgress({ immediate: true });
  resetVnTransient();
  renderAll();
  toast('세이브 데이터를 불러왔어요!');
}
function triggerSaveImport() {
  const input = $('saveImportFile');
  if (!input) { toast('파일 선택을 열 수 없어요.'); return; }
  try { input.value = ''; input.click(); } catch (e) { console.warn('[miyeonsi] import trigger', e); }
}
function handleSaveImportFile(file) {
  if (!file) return;
  if (file.size > SAVE_IMPORT_MAX_BYTES) {
    showModal({ title: '세이브 불러오기 실패', msg: `세이브 파일이 너무 커요 (최대 512KB · 현재 ${Math.round(file.size / 1024)}KB). 확인 후 다시 선택해 주세요.`, buttons: [{ label: '확인' }] });
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    let data = null;
    try { data = JSON.parse(String(reader.result || '')); } catch { showModal({ title: '세이브 불러오기 실패', msg: 'JSON 파일을 읽을 수 없어요. 내보낸 세이브 파일인지 확인해 주세요.', buttons: [{ label: '확인' }] }); return; }
    const res = validateSaveImport(data);
    if (!res.ok) { showModal({ title: '세이브 불러오기 실패', msg: res.error, buttons: [{ label: '확인' }] }); return; }
    const lines = Object.keys(res.data.chars).map(cid => {
      const ch = getChar(cid); const b = res.data.chars[cid];
      return `· ${ch?.name || cid}: ${sceneLabelOf(cid, b.progress.scene)} · 호감도 ${b.progress.aff} · 세이브 ${Object.keys(b.saves).length}개 · 열람 ${b.chapterSeen.length}/${Object.keys(storyOf(cid).scenes).length}`;
    }).join('\n');
    showModal({
      title: '세이브 JSON 불러오기',
      msg: `아래 데이터를 현재 기록에 덮어쓸까요?\n\n${lines}\n\n(엔딩·코인·MBTI도 파일에 있으면 함께 복원돼요.)`,
      buttons: [
        { label: '취소', cls: 'ghost' },
        { label: '불러오기', onClick: () => applySaveImport(res.data) }
      ]
    });
  };
  reader.onerror = () => toast('세이브 파일을 읽지 못했어요.');
  reader.readAsText(file, 'utf-8');
}
function confirmLoadFromSlot(slot) {
  const c = getChar(activeCharId);
  const s = getSaveSlot(c.id, slot);
  if (!s || (s.charId && s.charId !== c.id)) return;
  showModal({
    title: `슬롯 ${slot} 불러오기`,
    msg: `「${c.name}」 · ${sceneLabelOf(c.id, s.scene)} · 호감도 ${s.aff} · ${fmtShortDate(s.at)}\n\n지금 진행 중인 장면과 호감도가 이 세이브로 덮어써집니다. 불러올까요?`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      { label: '불러오기', onClick: () => doLoadFromSlot(slot) }
    ]
  });
}

/* ---------- 📸 엔딩 카드 저장 (Canvas 1080×1350 · PNG · 로컬 렌더 $0) ---------- */
const ENDCARD_W = 1080, ENDCARD_H = 1350;
let endCardUrl = null;
let endCardFontLoaded = false;
/* 엔딩 카드 캔버스용 웹폰트(Jua·Noto Sans KR) 로드 대기 — 카드에 실제로 그릴 글자를 넘겨
   한글 유니코드 서브셋 조각까지 미리 불러온다(샘플 글자가 없으면 캔버스가 대체 폰트로 그릴 수 있다). */
async function ensureEndingCardFonts(sampleText) {
  try {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return false;
    const sample = String(sampleText || '가나다라마바사 0123456789');
    const waits = [
      document.fonts.load('700 58px "Jua"', sample),
      document.fonts.load('600 22px "Noto Sans KR"', sample),
      document.fonts.load('700 28px "Noto Sans KR"', sample),
      document.fonts.load('800 28px "Noto Sans KR"', sample)
    ];
    await Promise.race([Promise.all(waits), new Promise(r => setTimeout(r, 2500))]);
    return !!(document.fonts.check && document.fonts.check('700 58px "Jua"', sample));
  } catch { return false; }
}
function endingCardExpr(cid, e) {
  const cf = charExpr(cid);
  const type = e?.type || '노말';
  let want;
  if (cid === 'kyodol') want = type === '맥스' ? 'blush' : type === '히든' ? 'smile' : type === '노말' ? 'smile' : 'pout';
  else want = type === '맥스' ? 'flustered' : type === '히든' ? 'hidden' : type === '노말' ? 'smirk' : 'cold';
  return cf.expr[want] || cf.expr.default;
}
function loadCanvasImage(src) {
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
async function buildEndingCard(cid, e, p) {
  const c = getChar(cid);
  if (!c || !e) return null;
  const cv = document.createElement('canvas');
  cv.width = ENDCARD_W; cv.height = ENDCARD_H;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const fontSample = [String(e.name || ''), String(e.type || ''), e.icon || '', c.name || '', '◆ 팔레트 : 미연시', '최종 호감도', '♥ 100%', '장면 달성률', '해금 속마음', '해금 엔딩', '속마음', '엔딩', 'miyeonsi-user.vercel.app', '0123456789./%'].join(' ');
  endCardFontLoaded = await ensureEndingCardFonts(fontSample);
  const W = ENDCARD_W, H = ENDCARD_H;
  const ky = cid === 'kyodol';
  const th = ky
    ? { a: '#0b1326', b: '#17284a', c: '#2e1d16', line: '#e9c27a', accent: '#ff9a5a', accent2: '#f2c66d', title: '#fff3dd', soft: 'rgba(255,214,170,.18)' }
    : { a: '#0a1124', b: '#172244', c: '#2c1638', line: '#f0c987', accent: '#f486b0', accent2: '#8fd0ff', title: '#fff2f8', soft: 'rgba(255,170,210,.18)' };
  // 1) 배경 그라데이션
  let g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  g.addColorStop(0, th.a); g.addColorStop(0.55, th.b); g.addColorStop(1, th.c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 2) 앰비언트 글로우
  const glow = (x, y, r, col) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  };
  glow(W * 0.78, 220, 520, ky ? 'rgba(255,154,90,.26)' : 'rgba(244,134,176,.28)');
  glow(W * 0.16, 620, 480, ky ? 'rgba(233,194,122,.16)' : 'rgba(143,208,255,.2)');
  glow(W * 0.5, 1180, 560, ky ? 'rgba(255,190,120,.12)' : 'rgba(255,140,190,.14)');
  // 3) 비네트
  const vg = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.25, W / 2, H * 0.5, H * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,5,12,.62)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  // 4) 장식 프레임 — 이중 헤어라인 + 코너 다이아
  ctx.save();
  ctx.strokeStyle = 'rgba(240,201,135,.6)'; ctx.lineWidth = 2.5;
  roundRectPath(ctx, 42, 42, W - 84, H - 84, 34); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1;
  roundRectPath(ctx, 58, 58, W - 116, H - 116, 24); ctx.stroke();
  ctx.fillStyle = th.line;
  [[42, 42], [W - 42, 42], [42, H - 42], [W - 42, H - 42]].forEach(([x, y]) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-7, -7, 14, 14); ctx.restore();
  });
  ctx.restore();
  // 5) 캐릭터 표정 컷
  const im = await loadCanvasImage(endingCardExpr(cid, e));
  const rg2 = ctx.createRadialGradient(W / 2, 470, 40, W / 2, 470, 430);
  rg2.addColorStop(0, th.soft); rg2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg2; ctx.beginPath(); ctx.arc(W / 2, 470, 430, 0, Math.PI * 2); ctx.fill();
  if (im && im.naturalWidth) {
    const maxH = 720, maxW = 600;
    const sc = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight);
    const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
    const dx = (W - dw) / 2, dy = 860 - dh;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 24;
    ctx.drawImage(im, dx, dy, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.font = '700 36px "Jua","Pretendard",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(c.name || '', W / 2, 470);
  }
  // 하단 페이드 — 텍스트 영역과 자연스럽게 연결
  const fade = ctx.createLinearGradient(0, 700, 0, 880);
  fade.addColorStop(0, 'rgba(9,15,32,0)'); fade.addColorStop(1, 'rgba(9,15,32,.96)');
  ctx.fillStyle = fade; ctx.fillRect(0, 700, W, 180);
  // 6) 상단 브랜드 · 날짜
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.fillStyle = th.line; ctx.font = '700 28px "Pretendard","Noto Sans KR",sans-serif';
  ctx.fillText('◆ 팔레트 : 미연시', 88, 108);
  const dt = new Date(Number(p?.endedAt) || Date.now()); const pad2 = n => String(n).padStart(2, '0');
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '600 22px "Pretendard","Noto Sans KR",sans-serif';
  ctx.fillText(`${dt.getFullYear()}.${pad2(dt.getMonth() + 1)}.${pad2(dt.getDate())}`, W - 88, 106);
  // 7) 엔딩 타입 배지
  const badge = `${e.type} 엔딩 · ${e.icon || ''}`;
  ctx.font = '800 27px "Pretendard","Noto Sans KR",sans-serif';
  const bw = ctx.measureText(badge).width + 64, bh = 54, bx = (W - bw) / 2, by = 866;
  const bg = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  bg.addColorStop(0, th.accent); bg.addColorStop(1, th.accent2);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  ctx.fillStyle = bg; roundRectPath(ctx, bx, by, bw, bh, 27); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#141a26'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(badge, W / 2, by + bh / 2 + 1);
  // 8) 엔딩 타이틀 — 한 줄에 맞게 폰트 크기 자동 축소
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
  ctx.fillStyle = th.title;
  let titleSize = 58;
  const fitFont = () => ctx.font = `700 ${titleSize}px "Jua","Pretendard","Noto Sans KR",sans-serif`;
  fitFont();
  const titleTxt = String(e.name || '');
  while (titleSize > 36 && ctx.measureText(titleTxt).width > 900) { titleSize -= 2; fitFont(); }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
  ctx.fillText(titleTxt, W / 2, 1012);
  ctx.restore();
  // 9) 최종 호감도 %
  const aff = Math.max(0, Math.min(100, Math.round(Number(p?.aff) || 0)));
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,.74)'; ctx.font = '700 24px "Pretendard","Noto Sans KR",sans-serif';
  ctx.fillText('최종 호감도', 142, 1074);
  ctx.textAlign = 'right'; ctx.fillStyle = th.accent; ctx.font = '700 42px "Jua","Pretendard","Noto Sans KR",sans-serif';
  ctx.fillText(`♥ ${aff}%`, 938, 1076);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.14)'; roundRectPath(ctx, 140, 1092, 800, 22, 11); ctx.fill();
  if (aff > 0) {
    ctx.save(); roundRectPath(ctx, 140, 1092, 800, 22, 11); ctx.clip();
    const fg = ctx.createLinearGradient(140, 0, 940, 0);
    fg.addColorStop(0, '#ffd3e4'); fg.addColorStop(1, th.accent);
    ctx.fillStyle = fg; ctx.fillRect(140, 1092, 800 * (aff / 100), 22);
    ctx.restore();
  }
  ctx.restore();
  // 10) 수치 3종 — 장면 달성률 · 해금 속마음 · 해금 엔딩
  const map = chapterMapOf(cid);
  const pov = povStateOf(cid);
  const end = endingCountOf(cid);
  const stats = [
    { label: `장면 ${map.totalSeen} / ${map.totalScenes}`, value: `${map.pct}%`, sub: '장면 달성률' },
    { label: '해금 속마음', value: `${pov.unlocked} / ${pov.total}`, sub: `속마음 ${pov.pct}%` },
    { label: '해금 엔딩', value: `${end.got} / ${end.total}`, sub: `엔딩 ${end.pct}%` }
  ];
  const cw = 258, gap = 16, cx0 = (W - (cw * 3 + gap * 2)) / 2, cy = 1134, chh = 86;
  stats.forEach((st, i) => {
    const x = cx0 + i * (cw + gap);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    roundRectPath(ctx, x, cy, cw, chh, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1.5;
    roundRectPath(ctx, x, cy, cw, chh, 18); ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = '700 18px "Pretendard","Noto Sans KR",sans-serif';
    ctx.fillText(st.label, x + cw / 2, cy + 28);
    ctx.fillStyle = th.title; ctx.font = '700 32px "Jua","Pretendard","Noto Sans KR",sans-serif';
    ctx.fillText(st.value, x + cw / 2, cy + 68);
  });
  // 11) 브랜드 URL
  ctx.textAlign = 'center'; ctx.fillStyle = th.line;
  ctx.font = '800 30px "Pretendard","Noto Sans KR",sans-serif';
  ctx.save();
  try { ctx.letterSpacing = '1px'; } catch {}
  ctx.fillText('miyeonsi-user.vercel.app', W / 2, 1276);
  ctx.restore();
  return cv;
}
function endingCardBlob(cv) {
  return new Promise(resolve => {
    try { cv.toBlob(b => resolve(b), 'image/png'); } catch (e) { console.warn('[miyeonsi] toBlob', e); resolve(null); }
  });
}
function showEndingCardPreview(url, filename) {
  const img = $('vnEndCardImg'); if (img) img.src = url;
  const dl = $('vnEndCardDownload'); if (dl) { dl.href = url; dl.download = filename; }
  $('vnEndCardBack')?.classList.add('open');
}
function closeEndingCardPreview() { $('vnEndCardBack')?.classList.remove('open'); }
async function saveEndingCard(cid, e, p) {
  const c = getChar(cid);
  if (!c || !e) return;
  toast('📸 엔딩 카드를 만드는 중…');
  try {
    const cv = await buildEndingCard(cid, e, p);
    if (!cv) { toast('엔딩 카드 생성에 실패했어요.'); return; }
    const blob = await endingCardBlob(cv);
    if (!blob) { toast('PNG 변환에 실패했어요.'); return; }
    const url = URL.createObjectURL(blob);
    const filename = `miyeonsi-ending-${cid}-${String(e.id || 'ending').replace(/^k_/, '')}.png`;
    showEndingCardPreview(url, filename);
    triggerDownload(url, filename);
    if (endCardUrl && endCardUrl !== url) { try { URL.revokeObjectURL(endCardUrl); } catch {} }
    endCardUrl = url;
    window.__miyeonsiEndCard = { w: ENDCARD_W, h: ENDCARD_H, bytes: blob.size, type: blob.type, cid, endingId: e.id, url, fonts: endCardFontLoaded };
    toast('📸 엔딩 카드 PNG를 저장했어요!');
  } catch (err) {
    console.warn('[miyeonsi] ending card', err);
    toast('엔딩 카드 생성 중 문제가 생겼어요.');
  }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function fmtTime(ms) {
  if (!ms) return '';
  try { return new Date(Number(ms)).toLocaleString('ko-KR'); } catch { return String(ms); }
}
/* v2.17 — 숨김 토스트 완전 초기화(14차 점검): 페이드가 끝나면 opacity 0만 남기지 않고
   textContent='' + aria-hidden="true" 로 접근성 트리·DOM에 이전 문구가 남지 않게 한다 */
function resetToastDom(el) {
  if (!el) return;
  el.classList.remove('show');
  el.classList.remove('clue-toast');
  el.textContent = '';
  el.setAttribute('aria-hidden', 'true');
}
function toast(msg) {
  const el = $('toast'); if (!el) return;
  const m = String(msg ?? '');
  const isClue = /^📓\s*관찰 단서/.test(m);
  // v2.15 — 관찰 단서 획득 카드(화면 정중앙 · 반투명 카드 · 자동 페이드 3.2초 · 탭/클릭 닫기). v2.31부터 본선은 showClueGainFeedback(#clueGainToast)이고
  //   이 분기는 그 함수가 없는 정적 하네스 폴백(toast('📓 관찰 단서 — …'))에서만 쓰인다. (v2.32 주석 정리)
  clearTimeout(toast._t); clearTimeout(toast._t2);
  toast._fade = isClue ? 500 : 220; // clue-toast transition 0.5s · 일반 toast transition 0.2s
  el.classList.toggle('clue-toast', isClue);
  el.textContent = m;
  el.setAttribute('aria-hidden', 'false');
  el.classList.add('show');
  toast._t = setTimeout(() => {
    toast._t = null;
    el.classList.remove('show');
    // v2.17 — 페이드가 끝난 뒤 DOM·접근성 트리에서도 문구를 완전히 비운다
    toast._t2 = setTimeout(() => { toast._t2 = null; resetToastDom(el); }, toast._fade);
  }, isClue ? 3200 : 2400);
}
/* v2.15 — 관찰 단서 카드 탭/클릭으로 바로 닫기 (v2.17: 페이드 종료 후 문구까지 비움) */
function dismissToast() {
  const el = $('toast'); if (!el) return;
  clearTimeout(toast._t); toast._t = null;
  clearTimeout(toast._t2);
  el.classList.remove('show');
  toast._t2 = setTimeout(() => { toast._t2 = null; resetToastDom(el); }, toast._fade || 220);
}
$('toast')?.addEventListener('click', dismissToast);
$('chapterCard')?.addEventListener('click', () => hideChapterTitleCard()); // v2.31 — 챕터 타이틀 카드 클릭 시 즉시 스킵
/* v2.13 — 화면을 옮기면 이전 화면의 토스트를 즉시 정리한다 (저장·해금 토스트가 다른 탭에 남지 않도록) */
function clearToast() {
  const el = $('toast'); if (!el) return;
  clearTimeout(toast._t); toast._t = null;
  clearTimeout(toast._t2); toast._t2 = null;
  resetToastDom(el);
}
function showModal({ title, msg, imgSrc, buttons }) {
  $('modalTitle').textContent = title || '';
  $('modalMsg').textContent = msg || '';
  if (imgSrc) { $('modalImg').src = imgSrc; $('modalImg').style.display = 'block'; }
  else { $('modalImg').style.display = 'none'; }
  const actions = $('modalActions'); actions.innerHTML = '';
  (buttons || []).forEach(b => {
    const btn = document.createElement('button');
    btn.className = 'btn sm ' + (b.cls || ''); btn.textContent = b.label;
    btn.onclick = () => { closeModal(); if (b.onClick) b.onClick(); };
    actions.appendChild(btn);
  });
  $('modalBack').classList.add('open');
  pauseChoiceTimer();
}
function showSheet(title, html, bind) {
  $('modalTitle').textContent = title || '';
  $('modalImg').style.display = 'none';
  $('modalMsg').innerHTML = html;
  const actions = $('modalActions'); actions.innerHTML = '';
  if (bind) bind(actions);
  const close = document.createElement('button'); close.className = 'btn sm ghost'; close.textContent = '닫기'; close.onclick = closeModal;
  actions.appendChild(close);
  $('modalBack').classList.add('open');
  pauseChoiceTimer();
}
function closeModal() { $('modalBack').classList.remove('open'); resumeChoiceTimer(); }
$('modalBack').addEventListener('click', (e) => { if (e.target === $('modalBack')) closeModal(); });

/* ---------- 회원 인증 (이메일/비밀번호 · Google · 게스트 uid 승격) ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isGuest() { return !currentUser || currentUser.isAnonymous; }

function memberLabel(user) {
  if (!user || user.isAnonymous) return '';
  const pd = (user.providerData && user.providerData[0]) || {};
  const dn = String(user.displayName || pd.displayName || '').trim();
  if (dn) return dn;
  const em = String(user.email || pd.email || '').trim();
  if (em) return em.split('@')[0];
  return '회원';
}
function shortName(s, max = 10) {
  const t = String(s || '');
  return t.length > max ? t.slice(0, max) + '…' : t;
}

function renderAuthArea() {
  const area = $('authArea');
  if (!area) return;
  if (!isGuest()) {
    const name = memberLabel(currentUser);
    area.innerHTML = `<span class="user-chip"><span class="user-name">${esc(shortName(name))}</span><button class="logout-btn" id="logoutBtn" type="button">로그아웃</button></span>`;
    const lb = $('logoutBtn');
    if (lb) lb.onclick = handleLogout;
  } else {
    area.innerHTML = `<button class="auth-pill" id="authBtn" type="button">로그인</button>`;
    const ab = $('authBtn');
    if (ab) ab.onclick = () => openAuthModal('login');
  }
}

async function handleLogout() {
  if (authBusy) return;
  authBusy = true;
  try {
    await signOut(auth);
    switchView('home');
    toast('로그아웃했어요. 게스트로 계속 둘러볼 수 있어요.');
  } catch (e) {
    console.warn('[miyeonsi] signOut', e);
    toast('로그아웃에 실패했어요. 잠시 후 다시 시도해 주세요.');
  } finally { authBusy = false; }
}

const AUTH_COPY = {
  login: { title: '로그인', sub: '로그인하면 기기 변경 후에도 슬레이트와 해금한 콘텐츠가 그대로 유지돼요.', submit: '로그인', google: 'Google로 계속하기' },
  signup: { title: '회원가입', sub: '가입하면 지금 게스트 상태에서 모은 슬레이트와 해금 기록이 그대로 이어져요.', submit: '회원가입', google: 'Google로 회원가입' },
  reset: { title: '비밀번호 찾기', sub: '가입한 이메일로 비밀번호 재설정 링크를 보내 드려요.', submit: '재설정 이메일 보내기', google: '' }
};

function setAuthMsg(msg, kind) {
  const el = $('authMsg');
  if (!el) return;
  el.textContent = msg || '';
  el.className = 'auth-msg' + (kind ? ' ' + kind : '');
}
function setAuthBusy(busy) {
  authBusy = !!busy;
  const sub = $('authSubmitBtn'), g = $('authGoogleBtn');
  if (sub) sub.disabled = authBusy;
  if (g) g.disabled = authBusy;
}

function openAuthModal(mode = 'login', then = null) {
  authMode = AUTH_COPY[mode] ? mode : 'login';
  afterAuthTarget = then || null;
  $('authEmail').value = '';
  $('authPw').value = '';
  $('authPw2').value = '';
  $('authNick').value = '';
  renderAuthModal();
  $('authBack').classList.add('open');
  pauseChoiceTimer();
  setTimeout(() => { try { $('authEmail').focus(); } catch {} }, 60);
}
function closeAuthModal() {
  $('authBack').classList.remove('open');
  setAuthMsg('');
  resumeChoiceTimer();
}

function renderAuthModal() {
  const copy = AUTH_COPY[authMode];
  const isReset = authMode === 'reset';
  const isSignup = authMode === 'signup';
  $('authTitle').textContent = copy.title;
  $('authSub').textContent = copy.sub;
  document.querySelectorAll('.auth-tab').forEach(t => {
    const on = t.dataset.authTab === authMode;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('authNickRow').style.display = isSignup ? 'block' : 'none';
  $('authPwWrap').style.display = isReset ? 'none' : 'block';
  $('authPw2Wrap').style.display = isSignup ? 'block' : 'none';
  $('authPw').setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  $('authPw').placeholder = isSignup ? '6자 이상 입력' : '비밀번호';
  $('authOr').style.display = isReset ? 'none' : 'flex';
  $('authGoogleBtn').style.display = isReset ? 'none' : 'inline-flex';
  $('authGoogleLabel').textContent = copy.google;
  $('authSubmitBtn').textContent = copy.submit;
  setAuthMsg('');
}

function mapAuthError(code) {
  switch (code) {
    case 'auth/invalid-email':
    case 'auth/missing-email': return '이메일 형식이 올바르지 않아요. (예: name@example.com)';
    case 'auth/weak-password': return '비밀번호는 6자 이상으로 만들어 주세요.';
    case 'auth/email-already-in-use': return '이미 가입된 이메일이에요. 로그인하거나 비밀번호 찾기를 이용해 주세요.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return '이메일 또는 비밀번호가 일치하지 않아요.';
    case 'auth/too-many-requests': return '시도가 너무 많아요. 잠시 후 다시 시도해 주세요.';
    case 'auth/network-request-failed': return '인터넷 연결을 확인하고 다시 시도해 주세요.';
    case 'auth/operation-not-allowed': return '지금은 이 로그인 방법을 사용할 수 없어요.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return '로그인 창이 닫혔어요. 다시 시도해 주세요.';
    case 'auth/popup-blocked': return '브라우저가 팝업을 차단했어요. 팝업 차단을 해제하거나 이메일로 가입해 주세요.';
    case 'auth/unauthorized-domain': return '지금 주소에서는 이 로그인 방법을 사용할 수 없어요.';
    case 'auth/user-disabled': return '이용이 제한된 계정이에요.';
    default: return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.';
  }
}

async function finishAuth(kind) {
  const target = afterAuthTarget;
  currentUser = auth.currentUser;
  renderAuthArea();
  afterAuthTarget = null;
  closeAuthModal();
  setAuthBusy(false);
  renderAll();
  const name = memberLabel(currentUser);
  // v2.13 — 화면을 먼저 옮기고 토스트를 띄운다 (switchView가 이전 화면 토스트를 정리하므로)
  if (target === 'shop') switchView('shop');
  if (kind === 'signup') toast(`${name}님, 회원가입 완료!`);
  else if (kind === 'switch') toast('이미 있던 계정으로 로그인했어요.');
  else toast(`${name}님, 로그인했어요!`);
}

async function doEmailLogin(email, pw) {
  setAuthBusy(true);
  try {
    await signInWithEmailAndPassword(auth, email, pw);
    await finishAuth('login');
  } catch (e) {
    const code = e && e.code;
    if (code === 'auth/user-not-found' || code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
      setAuthMsg('이메일 또는 비밀번호가 일치하지 않아요.\n아직 계정이 없다면 「회원가입」에서 만들어 주세요.', 'err');
    } else {
      setAuthMsg(mapAuthError(code), 'err');
    }
  } finally { setAuthBusy(false); }
}

async function doEmailSignup(email, pw, nick) {
  if (!auth.currentUser) { setAuthMsg('연결 준비 중이에요. 잠시 후 다시 시도해 주세요.', 'err'); return; }
  if (!auth.currentUser.isAnonymous) { setAuthMsg('이미 로그인되어 있어요. 로그아웃 후 다시 시도해 주세요.', 'err'); return; }
  setAuthBusy(true);
  try {
    const cred = EmailAuthProvider.credential(email, pw);
    const res = await linkWithCredential(auth.currentUser, cred);
    const display = nick || email.split('@')[0];
    try { await updateProfile(res.user, { displayName: display }); } catch (e) { console.warn('[miyeonsi] updateProfile', e); }
    currentUser = auth.currentUser;
    await finishAuth('signup');
  } catch (e) {
    const code = e && e.code;
    if (code === 'auth/email-already-in-use' || code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
      try {
        await signInWithEmailAndPassword(auth, email, pw);
        await finishAuth('switch');
      } catch (e2) {
        const c2 = e2 && e2.code;
        if (c2 === 'auth/wrong-password' || c2 === 'auth/invalid-credential' || c2 === 'auth/user-not-found') {
          setAuthMsg('이미 가입된 이메일이에요.\n입력한 비밀번호가 기존 계정과 달라 로그인하지 못했어요.\n기존 비밀번호로 로그인하거나 「비밀번호 찾기」를 이용해 주세요.', 'err');
        } else {
          setAuthMsg(mapAuthError(c2), 'err');
        }
      }
    } else if (code === 'auth/weak-password') {
      setAuthMsg('비밀번호는 6자 이상으로 만들어 주세요.', 'err');
    } else {
      setAuthMsg(mapAuthError(code), 'err');
    }
  } finally { setAuthBusy(false); }
}

async function doPasswordReset(email) {
  setAuthBusy(true);
  try {
    await sendPasswordResetEmail(auth, email);
    setAuthMsg('비밀번호 재설정 이메일을 보냈어요.\n메일함(스팸함 포함)에서 링크를 눌러 새 비밀번호를 만들어 주세요.', 'ok');
  } catch (e) {
    const code = e && e.code;
    if (code === 'auth/user-not-found') setAuthMsg('가입되지 않은 이메일이에요. 이메일을 확인하거나 먼저 회원가입해 주세요.', 'err');
    else setAuthMsg(mapAuthError(code), 'err');
  } finally { setAuthBusy(false); }
}

async function doGoogleAuth() {
  setAuthBusy(true);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const guest = auth.currentUser;
  try {
    if (guest && guest.isAnonymous) {
      try {
        await linkWithPopup(guest, provider);
        await finishAuth(authMode === 'signup' ? 'signup' : 'login');
      } catch (e1) {
        const c1 = e1 && e1.code;
        if (c1 === 'auth/credential-already-in-use' || c1 === 'auth/email-already-in-use' || c1 === 'auth/provider-already-linked') {
          let cred = null;
          try { cred = GoogleAuthProvider.credentialFromError(e1); } catch {}
          if (!cred && e1 && e1.credential) cred = e1.credential;
          if (cred) {
            await signInWithCredential(auth, cred);
            await finishAuth('switch');
            return;
          }
          setAuthMsg('이미 가입된 Google 계정이에요. 「로그인」 탭에서 Google로 계속하기를 다시 눌러 주세요.', 'err');
          return;
        }
        throw e1;
      }
    } else {
      await signInWithPopup(auth, provider);
      await finishAuth(authMode === 'signup' ? 'signup' : 'login');
    }
  } catch (e) {
    const code = e && e.code;
    if (code === 'auth/account-exists-with-different-credential') {
      setAuthMsg('이 이메일은 이미 다른 방법으로 가입되어 있어요. 이메일·비밀번호로 로그인해 주세요.', 'err');
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      setAuthMsg('Google 로그인 창이 닫혔어요. 다시 시도해 주세요.', 'err');
    } else {
      setAuthMsg(mapAuthError(code), 'err');
    }
  } finally { setAuthBusy(false); }
}

function showLoginGuide() {
  showModal({
    title: '로그인이 필요해요',
    msg: '슬레이트 충전과 입금 요청은 로그인 후 이용할 수 있어요.\n\n로그인하면 기기 변경 시에도 보유 슬레이트·충전 내역·해금한 콘텐츠가 그대로 유지돼요.',
    buttons: [
      { label: '나중에 할게요', cls: 'ghost' },
      { label: '로그인 · 회원가입', onClick: () => openAuthModal('login', 'shop') }
    ]
  });
}
function openShopGuarded() {
  if (isGuest()) { showLoginGuide(); return; }
  switchView('shop');
}
/* v2.15 — 슬레이트 충전 시트(상단 슬레이트 + 버튼): 탭에서 빠진 「충전」을 모달 시트로 그대로 제공.
   패키지 선택 · 입금 계좌 안내 · 입금자명 입력 · 입금 확인 요청을 한 시트에서 처리한다. */
function openChargeSheet() {
  const m = getMeta();
  const packsHtml = PACKS.map(pk => {
    const unit = Math.round(pk.price / pk.count).toLocaleString();
    return `<div class="pack-card${selectedPackId === pk.id ? ' selected' : ''}" data-pack="${esc(pk.id)}" role="button" tabindex="0">
      <div class="pack-count">슬레이트 ${pk.count}개</div><div class="pack-price">${pk.price.toLocaleString()}원</div><div class="pack-unit">개당 ${unit}원 · ${esc(pk.label)}</div></div>`;
  }).join('');
  const depPrev = $('chargeDepositor')?.value || $('depositorInput')?.value || '';
  const html = `
    <div class="charge-sheet">
      <div class="charge-balance">보유 슬레이트 <b>${state.slates}</b>개 · 🪙 코인 ${m.coins}개</div>
      <div class="pack-grid">${packsHtml}</div>
      <div class="bank-box">${esc(state.settings?.bank || '')}</div>
      <input class="input" id="chargeDepositor" type="text" maxlength="30" placeholder="입금자명 입력" autocomplete="off" value="${esc(depPrev)}">
      <button class="btn full" id="chargeSubmitBtn" type="button">입금 확인 요청</button>
      <p class="muted charge-note">입금 후 관리자 확인이 끝나면 바로 충전돼요.${isGuest() ? ' · 충전 신청은 로그인 후 이용할 수 있어요.' : ''}</p>
    </div>`;
  showSheet('🎟 슬레이트 충전', html, () => {
    document.querySelectorAll('#modalMsg .charge-pack').forEach(el => {
      el.onclick = () => { selectedPackId = el.dataset.pack; openChargeSheet(); };
      el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectedPackId = el.dataset.pack; openChargeSheet(); } };
    });
    const sub = $('chargeSubmitBtn');
    if (sub) sub.onclick = () => { submitChargeRequest($('chargeDepositor')?.value || ''); };
    const depEl = $('chargeDepositor');
    if (depEl) depEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (sub) sub.click(); } });
  });
}
async function submitChargeRequest(depRaw) {
  if (isGuest()) { showLoginGuide(); return; }
  const dep = String(depRaw || '').trim();
  if (!dep) { toast('입금자명을 입력해 주세요.'); return; }
  if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  const pk = PACKS.find(p => p.id === selectedPackId) || PACKS[1];
  try {
    await addDoc(collection(db, 'miyeonsi_orders'), { uid, depositor: dep, count: pk.count, price: pk.price, status: 'pending', createdAt: Date.now() });
    const a = $('depositorInput'); if (a) a.value = '';
    const b = $('chargeDepositor'); if (b) b.value = '';
    toast('입금 확인 요청이 접수됐어요!');
    if (currentView === 'shop') renderShop();
  } catch (e) { console.error(e); toast('요청 중 오류가 났어요.'); }
}

/* ---------- Firestore: 사용자 문서 보장 · 구독 ---------- */
async function ensureUserDoc(userUid) {
  const ref = doc(db, 'miyeonsi_users', userUid);
  const snap = await getDoc(ref);
  if (snap.exists()) return snap.data();
  const now = Date.now();
  const freshDoc = {
    slates: DEFAULT_SLATES,
    baseSlates: DEFAULT_SLATES,
    betaSlate99Granted: true,
    unlocks: emptyUnlocks(),
    progress: {},
    createdAt: now,
    updatedAt: now
  };
  await setDoc(ref, freshDoc);
  return freshDoc;
}
/* v2.13 — 사용자 문서 1건을 로컬 상태에 반영 (구독 스냅샷 · 부팅 시 getDoc 공용)
   userHydrated = 이 uid의 문서(슬레이트·루트 해금·진행)를 한 번이라도 받았는지 */
function applyUserDocSnapshot(d, userUid) {
  if (userUid !== uid) return false;
  if (!d || typeof d !== 'object') return false;
  // 로컬에서 더 최신 updatedAt으로 저장한 뒤 도착한 과거 스냅샷 에코는 무시 (연속 저장 레이스 방지)
  if (Number(d.updatedAt || 0) < lastLocalUpdatedAt) return false;
  // v2.22 — 문서의 slates는 유효한 정수일 때만 반영·확정(필드 누락을 0으로 그리지 않는다). 확정된 값만 uid와 함께 캐시.
  const docSlates = parseSlatesInt(d.slates);
  if (docSlates !== null) {
    state.slates = docSlates;
    slatesConfirmed = true;
    slatesProvisional = null;
    slatesOwnerUid = userUid || '';
    cacheSlates(state.slates, slatesOwnerUid);
  }
  state.unlocks = d.unlocks || emptyUnlocks();
  state.progress = d.progress || {};
  userHydrated = true;
  // v2.31 — 코인 확정·캐시(첫 페인트 단일 소스): 문서의 progress.meta.coins를 확정 값으로 캐시에 기록
  coinsConfirmed = true;
  coinsProvisional = null;
  coinsOwnerUid = userUid || '';
  cacheCoins(coinsDisplayValue(), coinsOwnerUid);
  if (d.betaSlate99Granted !== true) applyBetaSlate99Grant(userUid, d);
  return true;
}

/* ---------- 베타 1회 슬레이트 99개 지급 (기존 유저 포함 · betaSlate99Granted 플래그로 무한 리필 방지) ---------- */
let betaGrantPending = false;
async function applyBetaSlate99Grant(userUid, d) {
  if (betaGrantPending) return;
  betaGrantPending = true;
  const cur = Number(d.slates || 0);
  const next = Math.max(cur, DEFAULT_SLATES);
  try {
    await updateDoc(doc(db, 'miyeonsi_users', userUid), { slates: next, betaSlate99Granted: true, updatedAt: nextUpdatedAt() });
    if (userUid === uid) { state.slates = next; slatesConfirmed = true; slatesOwnerUid = userUid; slatesProvisional = null; renderTop(); }
  } catch (e) { console.warn('[miyeonsi] beta slate grant', e); }
  finally { betaGrantPending = false; }
}

function subscribeUser(userUid) {
  if (unsubUser) { unsubUser(); unsubUser = null; }
  unsubUser = onSnapshot(doc(db, 'miyeonsi_users', userUid), (snap) => {
    if (userUid !== uid) return;
    if (!snap.exists()) return;
    if (!applyUserDocSnapshot(snap.data(), userUid)) return;
    renderAll();
    flushPendingPlay();
  }, (e) => console.warn('[miyeonsi] user snapshot', e));
}

function subscribeSettings() {
  onSnapshot(doc(db, 'miyeonsi_settings', 'global'), (snap) => {
    state.settings = snap.exists() ? { ...DEFAULT_SETTINGS, ...snap.data() } : { ...DEFAULT_SETTINGS };
    if (currentView === 'shop') renderShop();
    renderTop();
  }, (e) => console.warn('[miyeonsi] settings snapshot', e));
}

function subscribeChars() {
  onSnapshot(collection(db, 'miyeonsi_chars'), (snap) => {
    const arr = snap.docs.map(d => ({ ...d.data(), id: d.data().id || d.id }));
    if (arr.length) {
      // Firestore에 아직 문서가 없는 기본 캐릭터(쿄돌 등)도 항상 보이도록 기본 정의를 병합
      DEFAULT_CHARS.forEach(dc => { if (!arr.find(c => c.id === dc.id)) arr.push(dc); });
      arr.sort((a, b) => ((a.sortOrder ?? 0) - (b.sortOrder ?? 0)) || String(a.id).localeCompare(String(b.id)));
      state.chars = arr;
    } else {
      state.chars = DEFAULT_CHARS;
    }
    if (!state.chars.find(c => c.id === activeCharId) && state.chars.length) activeCharId = state.chars[0].id;
    renderAll();
  }, (e) => console.warn('[miyeonsi] chars snapshot', e));
}

function subscribeOrders(userUid) {
  if (unsubOrders) { unsubOrders(); unsubOrders = null; }
  const q = query(collection(db, 'miyeonsi_orders'), where('uid', '==', userUid));
  unsubOrders = onSnapshot(q, (snap) => {
    if (userUid !== uid) return;
    const arr = snap.docs.map(d => {
      const v = d.data();
      return { id: d.id, depositor: v.depositor, count: v.count, price: v.price, status: v.status, createdAt: v.createdAt, created_at: fmtTime(v.createdAt) };
    });
    arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    state.orders = arr.slice(0, 50);
    if (currentView === 'shop') renderShop();
  }, (e) => console.warn('[miyeonsi] orders snapshot', e));
}

/* ---------- progress.meta (규칙상 progress 맵은 자유 형식) ---------- */
function metaRaw() { return (state.progress && state.progress.meta) || {}; }
function getMeta() {
  const m = metaRaw(); const inv = m.inv || {};
  return {
    coins: Number(m.coins || 0),
    mbti: m.mbti || '',
    mbtiChanges: Number(m.mbtiChanges || 0),
    endings: m.endings || {},
    clears: m.clears || {},
    inv: { save: Number(inv.save || 0), question: Number(inv.question || 0) },
    saves: m.saves || {},
    dlcWish: m.dlcWish || {},
    djApplication: m.djApplication || null
  };
}
function setMeta(patch, opts) {
  state.progress = { ...(state.progress || {}), meta: { ...metaRaw(), ...patch } };
  if (!(opts && opts.silent)) saveProgress(opts);
}

let progressSaveTimer = null;
let lastLocalUpdatedAt = 0;
/* v2.13 — Firestore 사용자 문서 도착 전 공백(부팅 직후 등)에 '스토리' 진입을 눌러도
   미해금으로 단정해 슬레이트 모달을 띄우지 않도록, 문서 도착 후로 미뤘다가 이어서 입장한다 */
let userHydrated = false;
let pendingPlayRequest = false;
function flushPendingPlay() {
  if (!pendingPlayRequest) return;
  pendingPlayRequest = false;
  if (currentView !== 'play') switchView('play');
}
function nextUpdatedAt() { lastLocalUpdatedAt = Math.max(Date.now(), lastLocalUpdatedAt + 1); return lastLocalUpdatedAt; }
function writeProgress() {
  if (!uid || !userHydrated) return; // v2.13 — 사용자 문서를 받기 전엔 쓰지 않는다 (빈 로컬 상태로 서버 진행을 덮어쓰는 사고 방지)
  const at = nextUpdatedAt();
  updateDoc(doc(db, 'miyeonsi_users', uid), { unlocks: state.unlocks, progress: state.progress, updatedAt: at })
    .catch(e => console.warn('[miyeonsi] saveProgress', e));
}
function saveProgress(opts) {
  if (!uid) return;
  if (opts && opts.immediate) {
    clearTimeout(progressSaveTimer); progressSaveTimer = null;
    writeProgress();
    return;
  }
  clearTimeout(progressSaveTimer);
  progressSaveTimer = setTimeout(() => { progressSaveTimer = null; writeProgress(); }, 90);
}

function getChar(id) { return state.chars.find(c => c.id === id) || state.chars[0]; }
/* 서사 v2 캐릭터(극야·쿄돌)는 로컬 v2 카피를 우선한다 — DB의 캐릭터 문서(v1 문구)가 있어도 화면은 v2 */
const V2_CHAR_COPY = {};
DEFAULT_CHARS.forEach(c => { V2_CHAR_COPY[c.id] = { role: c.role, description: c.description, quote: c.quote, tag: c.tag }; });
function charCopyOf(c) {
  const v = V2_CHAR_COPY[c.id];
  return {
    role: (v && v.role) || c.role || '',
    description: (v && v.description) || c.description || '',
    quote: (v && v.quote) || c.quote || '',
    tag: (v && v.tag) || c.tag || '가상 샘플 DJ'
  };
}

/* ---------- 슬레이트 소모 트랜잭션 (규칙상 category 4종 유지) ---------- */
function estimateCost(payload) {
  if (payload.kind === 'route') { const c = getChar(payload.charId || activeCharId); return Math.max(0, Number(c?.entryCost ?? 1)); }
  if (payload.kind === 'hidden') return HIDDEN_LINE_COST;
  if (payload.kind === 'card') { const card = cardById(payload.itemId); return card ? (CARD_UNLOCK_COST[card.tier] || 1) : 1; }
  if (payload.kind === 'voice') { const v = voiceClipById(payload.itemId); return v ? calcVoiceCost(v.seconds) : 1; }
  if (payload.kind === 'mbti') return getMeta().mbti ? MBTI_CHANGE_COST : 0;
  if (payload.kind === 'item') return ITEM_PRICES[payload.itemId] || 2;
  return 0;
}

async function slateTx(payload) {
  const userRef = doc(db, 'miyeonsi_users', uid);
  let txAt = 0;
  const res = await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) throw new Error('user_doc_missing');
    const ud = snap.data();
    const unlocks = ud.unlocks || emptyUnlocks();
    const progress = ud.progress || {};
    const c = getChar(payload.charId || activeCharId) || state.chars[0];
    const charId = c ? c.id : 'haru';
    const charName = c ? c.name : '극야';

    const nextUnlocks = {
      routes: { ...(unlocks.routes || {}) }, clues: { ...(unlocks.clues || {}) },
      gallery: { ...(unlocks.gallery || {}) }, voices: { ...(unlocks.voices || {}) }
    };
    let nextProgress = progress;
    let cost = 0, logCat = 'clue', title = '', already = false;

    if (payload.kind === 'route') {
      cost = Math.max(0, Number(c.entryCost ?? 1));
      if (nextUnlocks.routes[c.id]) already = true; else nextUnlocks.routes[c.id] = true;
      logCat = 'route'; title = `${c.name} 루트 입장`;
    } else if (payload.kind === 'hidden') {
      cost = HIDDEN_LINE_COST;
      if (nextUnlocks.clues[payload.itemId]) already = true; else nextUnlocks.clues[payload.itemId] = true;
      logCat = 'clue'; title = `히든 대사 · ${payload.title || payload.itemId}`;
    } else if (payload.kind === 'card') {
      const card = cardById(payload.itemId);
      if (!card) throw new Error('item_not_found');
      cost = CARD_UNLOCK_COST[card.tier] || 1;
      if (nextUnlocks.gallery[card.id]) already = true; else nextUnlocks.gallery[card.id] = true;
      logCat = 'gallery'; title = `${card.tier} 카드 · ${card.name}`;
    } else if (payload.kind === 'voice') {
      const v = voiceClipById(payload.itemId);
      if (!v) throw new Error('item_not_found');
      cost = calcVoiceCost(v.seconds);
      if (nextUnlocks.voices[v.id]) already = true; else nextUnlocks.voices[v.id] = true;
      logCat = 'voice'; title = `${v.title} (${v.seconds}초)`;
    } else if (payload.kind === 'mbti') {
      const m = progress.meta || {};
      const changes = Number(m.mbtiChanges || 0);
      if (m.mbti && changes >= MBTI_CHANGE_MAX) { const e = new Error('mbti_limit'); e.code = 'MBTI_LIMIT'; throw e; }
      cost = m.mbti ? MBTI_CHANGE_COST : 0;
      nextProgress = { ...progress, meta: { ...m, mbti: payload.mbti, mbtiChanges: m.mbti ? changes + 1 : 0 } };
      logCat = 'clue'; title = m.mbti ? `MBTI 변경 (${m.mbti} → ${payload.mbti})` : `MBTI 선택 (${payload.mbti})`;
    } else if (payload.kind === 'item') {
      const m = progress.meta || {};
      const inv = { save: Number((m.inv || {}).save || 0), question: Number((m.inv || {}).question || 0) };
      cost = ITEM_PRICES[payload.itemId] || 2;
      inv[payload.itemId] = (inv[payload.itemId] || 0) + 1;
      nextProgress = { ...progress, meta: { ...m, inv } };
      logCat = 'gallery'; title = payload.itemId === 'save' ? '세이브 아이템 구매' : '질문권 구매';
    } else {
      throw new Error('invalid_kind');
    }

    if (already) return { already: true, slates: Number(ud.slates || 0), unlocks: ud.unlocks || emptyUnlocks(), progress: ud.progress || {} };

    const have = Number(ud.slates || 0);
    if (have < cost) {
      const e = new Error('insufficient_slates'); e.code = 'INSUFFICIENT'; e.needed = cost; e.balance = have; throw e;
    }
    txAt = nextUpdatedAt();
    tx.update(userRef, { slates: have - cost, unlocks: nextUnlocks, progress: nextProgress, updatedAt: txAt });
    if (cost > 0) {
      const logRef = doc(collection(db, 'miyeonsi_spend_logs'));
      tx.set(logRef, {
        uid, charId, charName, category: logCat, itemTitle: String(title).slice(0, 150),
        slates: cost, settled: false, settlementId: null, createdAt: Date.now()
      });
    }
    return { spent: cost, slates: have - cost, unlocks: nextUnlocks, progress: nextProgress };
  });
  if (!res.already) {
    state.slates = res.slates;
    state.unlocks = res.unlocks;
    state.progress = res.progress;
  } else {
    // v2.13 — 서버가 '이미 해금'으로 판정한 경우 차감은 없지만, 로컬 상태가 낡아 같은 모달이 반복되지 않도록
    // 서버 문서의 해금 상태를 반영한다 (로컬에서 막 얻은 해금은 합집합으로 보존)
    const cur = state.unlocks || emptyUnlocks();
    if (res.unlocks) {
      state.unlocks = {
        routes: { ...(res.unlocks.routes || {}), ...(cur.routes || {}) },
        clues: { ...(res.unlocks.clues || {}), ...(cur.clues || {}) },
        gallery: { ...(res.unlocks.gallery || {}), ...(cur.gallery || {}) },
        voices: { ...(res.unlocks.voices || {}), ...(cur.voices || {}) }
      };
    }
    state.slates = Number.isFinite(Number(res.slates)) ? Number(res.slates) : state.slates;
  }
  return res;
}

function showInsufficient(needed) {
  showModal({
    title: '슬레이트가 부족해요',
    msg: `필요: ${needed}개 / 현재 보유: ${state.slates}개\n충전 상점으로 이동할까요?`,
    buttons: [{ label: '닫기', cls: 'ghost' }, { label: '충전하러 가기', onClick: () => openChargeSheet() }]
  });
}
function handleSpendError(e) {
  if (e && e.code === 'INSUFFICIENT') { showInsufficient(e.needed); return; }
  if (e && e.code === 'MBTI_LIMIT') { toast(`MBTI 변경은 최대 ${MBTI_CHANGE_MAX}회까지 가능해요.`); return; }
  console.error(e);
  toast('처리에 실패했어요. 잠시 후 다시 시도해 주세요.');
}

/* opts: { title, desc, onDone } */
function doSpend(payload, opts = {}) {
  if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  const cost = estimateCost(payload);
  const run = async () => {
    try {
      const res = await slateTx(payload);
      renderTop();
      renderAll();
      if (res.already) toast('이미 해금된 항목이에요.');
      if (opts.onDone) opts.onDone(res);
    } catch (e) { handleSpendError(e); }
  };
  if (cost <= 0) { run(); return; }
  if (state.slates < cost) { showInsufficient(cost); return; }
  showModal({
    title: opts.title || '슬레이트 사용',
    msg: `${opts.desc || ''}\n슬레이트 ${cost}개가 소모됩니다. (보유: ${state.slates}개 → ${state.slates - cost}개)`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      { label: `${cost}개 사용하기`, onClick: run }
    ]
  });
}

/* ---------- 카드 해금 (무료 보상) ---------- */
function hasCard(id) { return !!(state.unlocks.gallery && state.unlocks.gallery[id]); }
function ownedCardCounts() {
  const out = { '노말': 0, '에픽': 0, '레전더리': 0 };
  allCards().forEach(c => { if (hasCard(c.id)) out[c.tier]++; });
  return out;
}
function grantCards(ids) {
  const got = [];
  (ids || []).forEach(id => {
    if (!id || hasCard(id)) return;
    const card = cardById(id); if (!card) return;
    state.unlocks = { ...state.unlocks, gallery: { ...(state.unlocks.gallery || {}), [id]: true } };
    got.push(card);
  });
  return got;
}
function rollDropId(compat, cid = activeCharId) {
  const w = compat.diff === '쉬움' ? [0.6, 0.325, 0.075] : compat.diff === '어려움' ? [0.35, 0.35, 0.30] : [0.5, 0.35, 0.15];
  const r = Math.random();
  let tier = '노말';
  if (r < w[2]) tier = '레전더리'; else if (r < w[2] + w[1]) tier = '에픽';
  const pickFrom = t => { const pool = cardsOf(cid).filter(c => c.tier === t && !hasCard(c.id)); return pool.length ? pool[Math.floor(Math.random() * pool.length)].id : null; };
  let id = pickFrom(tier);
  if (!id) { for (const t of ['에픽', '노말', '레전더리']) { id = pickFrom(t); if (id) break; } }
  return id;
}

/* ---------- 마이크로 피드백: 호감도 플로팅 토스트 · 화면 펄스/글로우 ---------- */
let vnFxTimer = null;
const vnHiddenSeen = new Set();
let endingEnterPending = false;
function vnPulse(kind = 'good') {
  const layer = $('vnFxLayer'); if (!layer) return;
  layer.classList.remove('pulse-good', 'pulse-bad', 'pulse-hidden');
  void layer.offsetWidth;
  layer.classList.add(kind === 'bad' ? 'pulse-bad' : kind === 'hidden' ? 'pulse-hidden' : 'pulse-good');
  clearTimeout(vnFxTimer);
  vnFxTimer = setTimeout(() => layer.classList.remove('pulse-good', 'pulse-bad', 'pulse-hidden'), 1150);
}
function floatAff(delta) {
  if (currentView !== 'play') return;
  const layer = $('affFloatLayer'); if (!layer) return;
  const n = Number(delta) || 0;
  if (!n) return;
  const up = n > 0;
  const chip = $('affinityFill')?.closest('.aff-chip');
  const stage = $('stageBox');
  let right = 14, top = 46, cx = 60, cy = 46;
  if (chip && stage) {
    const r = chip.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    right = Math.max(10, Math.round(sr.right - r.right));
    top = Math.max(6, Math.round(r.bottom - sr.top + 4));
    cx = Math.round(r.left - sr.left + r.width / 2);
    cy = Math.round(r.bottom - sr.top);
  }
  const el = document.createElement('span');
  el.className = `aff-float ${up ? 'up' : 'down'}`;
  el.textContent = up ? `♥ 호감도 +${n}` : `💔 호감도 ${n}`;
  el.style.right = `${right}px`;
  el.style.top = `${top}px`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1550);
  // 하트 팝 — 호감도 칩의 하트 아이콘에서 작은 하트가 부채꼴로 퍼지며 떨어지듯 사라진다 (장식 · pointer-events: none)
  let hx = cx, hy = cy;
  const heartEl = chip?.querySelector('.heart');
  if (heartEl && stage) {
    const hr = heartEl.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    hx = Math.round(hr.left - sr.left + hr.width / 2);
    hy = Math.round(hr.top - sr.top + hr.height / 2);
  }
  const count = Math.min(5, 2 + Math.ceil(Math.abs(n) / 4));
  for (let i = 0; i < count; i++) {
    const h = document.createElement('span');
    h.className = `aff-heart${up ? '' : ' down'}`;
    h.textContent = up ? '♥' : '💔';
    const spread = i - (count - 1) / 2;
    const dx = Math.round(spread * 14 + (Math.random() * 10 - 5));
    const dy = up ? Math.round(22 + Math.random() * 16 + Math.min(10, Math.abs(n) * 0.6)) : Math.round(12 + Math.random() * 10);
    const rot = Math.round(Math.random() * 36 - 18);
    h.style.left = `${hx + Math.round(spread * 4)}px`;
    h.style.top = `${hy}px`;
    h.style.fontSize = `${11 + Math.round(Math.random() * 6)}px`;
    h.style.setProperty('--dxm', `${Math.round(dx * 0.5)}px`);
    h.style.setProperty('--dym', `${Math.round(dy * 0.45)}px`);
    h.style.setProperty('--dx', `${dx}px`);
    h.style.setProperty('--dy', `${dy}px`);
    h.style.setProperty('--rot', `${rot}deg`);
    h.style.setProperty('--rot2', `${Math.round(rot * 1.8)}deg`);
    h.style.animationDelay = `${i * 55}ms`;
    layer.appendChild(h);
    setTimeout(() => h.remove(), 1200 + i * 55);
  }
}

/* ---------- v2.38 — 「신뢰 한 줄 토스트」 (35회차 · 아사 34차 『The Fifth Person』 $0 이식) ----------
   선택지·추리 등으로 호감도 변화(aff diff ≠ 0)가 생긴 순간, 기존 하트 팝(#affFloatLayer .aff-float)과
   겹치지 않는 상단 우측 보조 자리(HUD 아래 · aff-float 아래)에 인물 이름이 들어간 한 줄 문장을
   약 1.6초 띄우고 부드럽게 지운다(#trustLineToast · pointer-events:none · role=status).
   예: ✦ 극야와의 거리가 한 걸음 가까워졌어요 (+6) / ⋯ 쿄돌과의 거리가 조금 멀어졌어요 (-12)
   숫자·호감도 계산·저장은 기존 applyAff 그대로 두고, 실제로 반영된 diff만 읽어 문구로 보여 준다.
   prefers-reduced-motion에서는 전환(슬라이드·페이드) 없이 표시 후 즉시 정리한다. */
const TRUST_LINE_TOAST_MS = 1600;
let trustLineTimer = null, trustLineFadeTimer = null;
function trustLineParticle(name) {
  const s = String(name || '').trim();
  if (!s) return '과';
  const code = s.charCodeAt(s.length - 1);
  if (code < 0xAC00 || code > 0xD7A3) return '과';
  return ((code - 0xAC00) % 28) ? '과' : '와';
}
function trustLineBodyOf(cid, delta) {
  const n = Number(delta) || 0;
  if (!n) return '';
  const c = getChar(cid || activeCharId);
  const name = (c && c.name) ? String(c.name) : '';
  const who = name ? `${name}${trustLineParticle(name)}의 거리` : '우리 사이의 거리';
  const sign = n > 0 ? `+${n}` : `${n}`;
  return n > 0 ? `${who}가 한 걸음 가까워졌어요 (${sign})` : `${who}가 조금 멀어졌어요 (${sign})`;
}
function prefersReducedMotion() {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}
function hideTrustLineToast() {
  clearTimeout(trustLineTimer); clearTimeout(trustLineFadeTimer);
  trustLineTimer = null; trustLineFadeTimer = null;
  const el = $('trustLineToast'); if (!el) return;
  el.classList.remove('show', 'up', 'down');
  el.hidden = true;
  el.textContent = '';
}
/* 상단 우측 보조 자리 — HUD 아래 · 하트 팝(aff-float) 아래에서 시작해, 가로로 겹치는 상단 요소가 있으면 그 아래로 내린다 */
function positionTrustLineToast(el) {
  const stage = $('stageBox'); if (!stage || !el) return;
  const sr = stage.getBoundingClientRect();
  const hud = stage.querySelector('.vn-hud');
  let top = hud ? Math.round(hud.getBoundingClientRect().bottom - sr.top + 8) : 66;
  const chip = $('affinityFill')?.closest('.aff-chip');
  if (chip) {
    const cr = chip.getBoundingClientRect();
    const belowFloat = Math.round(cr.bottom - sr.top + 4 + 28 + 6); // aff-float(top=chip.bottom+4 · height 28) + 6
    if (belowFloat > top) top = belowFloat;
  }
  el.style.top = `${Math.max(56, top)}px`;
  const me = el.getBoundingClientRect();
  const avoid = ['hiddenNotice', 'clueGainToast', 'scenePlaceStamp', 'soundCaption', 'memoryStamp', 'chapterBookmark'].map(id => $(id)).filter(Boolean);
  const crystal = document.querySelector('#choiceCrystalLayer .choice-crystal');
  if (crystal) avoid.push(crystal); // 선택 직후 우상단 「좋은 선택」 배지
  avoid.forEach(o => {
    if (o.hidden) return;
    const cs = getComputedStyle(o);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = o.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) return;
    if (r.right <= me.left || r.left >= me.right) return; // 가로로 겹치지 않으면 그대로 둔다
    // 세로 기준은 전환(translateY)을 무시한 레이아웃 박스로 잡아, 페이드·슬라이드 중에도 최종 위치가 겹치지 않게 한다
    const below = Math.round(o.offsetTop + o.offsetHeight + 8);
    if (below > top) top = below;
  });
  el.style.top = `${Math.max(56, top)}px`;
}
function showTrustLineToast(delta, cid) {
  const n = Number(delta) || 0;
  if (!n) return;
  const el = $('trustLineToast'); if (!el) return;
  if (currentView !== 'play' || vnUiHidden) return;
  const body = trustLineBodyOf(cid, n);
  if (!body) return;
  el.innerHTML = `<span class="tlt-ic" aria-hidden="true">${n > 0 ? '✦' : '⋯'}</span> <span class="tlt-text">${esc(body)}</span>`;
  el.classList.remove('up', 'down');
  el.classList.add(n > 0 ? 'up' : 'down');
  el.hidden = false;
  positionTrustLineToast(el);
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(trustLineTimer); clearTimeout(trustLineFadeTimer);
  trustLineTimer = setTimeout(() => {
    trustLineTimer = null;
    el.classList.remove('show');
    if (prefersReducedMotion()) { hideTrustLineToast(); return; } // v2.38 — reduced-motion: 페이드 없이 즉시 정리
    trustLineFadeTimer = setTimeout(() => { trustLineFadeTimer = null; el.hidden = true; el.textContent = ''; }, 300);
  }, TRUST_LINE_TOAST_MS);
}

/* ---------- MBTI 상성 · 호감도 ---------- */
/* ---------- v2.10 호감도 20단위 5단계 온도차 대사 시스템 ----------
   구간: 0~19 경계(Lv.1) · 20~39 낯섦(Lv.2) · 40~59 호기심(Lv.3) · 60~79 친근(Lv.4) · 80~100 설렘(Lv.5)
   - line.tone = { 1: '…', 2: '…', 3: '…', 4: '…', 5: '…' } 가 있으면 현재 호감도 구간의 대사로 바꿔 보여 준다.
   - 대사(lines·react·silence) · 히든 대사(hiddenLine) · 속마음 카드(card.tone) 공통 지원. 변주가 없으면 기존 text 그대로.
   - 말투 기준(극야=반말 · 쿄돌=존댓말 · 속마음=1인칭 반말)은 모든 변주에서 그대로 지킨다. */
const AFFECTION_TIERS = [
  { level: 1, key: 'boundary', name: '경계', mark: '🧊', min: 0, max: 19, hint: '단답 · 예의 바른 벽' },
  { level: 2, key: 'awkward', name: '낯섦', mark: '🌫️', min: 20, max: 39, hint: '조심스러운 태도 · 거리 유지' },
  { level: 3, key: 'curious', name: '호기심', mark: '🌤️', min: 40, max: 59, hint: '살짝 풀린 말투 · 먼저 묻는 관심' },
  { level: 4, key: 'close', name: '친근', mark: '🍂', min: 60, max: 79, hint: '다정·편안 · 농담과 챙김' },
  { level: 5, key: 'flutter', name: '설렘', mark: '💗', min: 80, max: 100, hint: '상냥한 애정 · 특별한 여운' }
];
function getAffectionTier(aff) {
  const v = Math.max(0, Math.min(100, Math.floor(Number(aff) || 0)));
  const t = AFFECTION_TIERS.find(x => v >= x.min && v <= x.max) || AFFECTION_TIERS[0];
  return { level: t.level, key: t.key, name: t.name, mark: t.mark, min: t.min, max: t.max, hint: t.hint };
}
function affectionTierOf(cid = activeCharId) {
  const p = (typeof ensureProg === 'function') ? ensureProg(cid) : null;
  return getAffectionTier(p ? p.aff : 20);
}
function toneVariantText(item, tier) {
  if (item == null) return '';
  const base = typeof item === 'string' ? item : (item.text || '');
  if (typeof item === 'string' || !item.tone || typeof item.tone !== 'object') return base;
  const lv = (tier && typeof tier === 'object') ? tier.level : Number(tier);
  const pick = item.tone[lv] ?? item.tone[String(lv)] ?? item.tone.default;
  return (typeof pick === 'string' && pick.trim()) ? pick : base;
}
function resolveToneLine(line, cid = activeCharId, tier) {
  if (!line || typeof line !== 'object' || !line.tone) return line;
  const tr = tier || affectionTierOf(cid);
  const txt = toneVariantText(line, tr);
  return (txt && txt !== line.text) ? { ...line, text: txt } : line;
}
function resolveToneLines(list, cid = activeCharId, tier) {
  if (!Array.isArray(list)) return list;
  if (!list.some(l => l && typeof l === 'object' && l.tone)) return list;
  const tr = tier || affectionTierOf(cid);
  return list.map(l => resolveToneLine(l, cid, tr));
}
function povLinesOf(card, cid = activeCharId) {
  if (!card) return [];
  const base = Array.isArray(card.lines) ? card.lines : [];
  if (!card.tone || typeof card.tone !== 'object') return base;
  const tr = affectionTierOf(cid);
  const pick = card.tone[tr.level] ?? card.tone[String(tr.level)];
  return (Array.isArray(pick) && pick.length) ? pick : base;
}
function applyAff(p, delta) {
  const compat = compatOf(getMeta().mbti, activeCharId);
  let d = Number(delta) || 0;
  if (d > 0) {
    if (compat.diff === '쉬움') d = Math.round(d * 1.1);
    else if (compat.diff === '어려움') d = Math.round(d * 0.8);
  }
  const prevTier = getAffectionTier(p.aff);
  const prevAff = Math.max(0, Math.min(100, Number(p.aff) || 0));
  p.aff = Math.max(0, Math.min(100, (Number(p.aff) || 0) + d));
  const applied = p.aff - prevAff; // v2.38 — 실제로 반영된 호감도 diff(상한 100·하한 0 반영) — 신뢰 한 줄 토스트 문구용
  const nextTier = getAffectionTier(p.aff);
  if (d !== 0) {
    floatAff(d);
    if (applied !== 0) showTrustLineToast(applied, activeCharId); // v2.38 — 신뢰 한 줄 토스트(기존 계산·저장 로직 무변경)
    if (d > 0) { vnAudio.playSfx('affup'); captionSfx('affup'); } // v2.25 — 사운드 캡션
  }
  // v2.12 — 호감도가 20단위 5단계 구간을 넘나들면 온도 전환 배너로 알려 준다
  if (d !== 0 && nextTier.level !== prevTier.level) announceTierShift(prevTier, nextTier);
  return p.aff;
}

/* ---------- v2.12 호감도 온도 전환 알림 (v2.10 5단계 온도차 확장 · 백로그 #84 안내) ----------
   호감도가 20단위 구간(경계·낯섦·호기심·친근·설렘)을 넘나들면 .vn-bottom 상단 배너로 알려 준다.
   배너 줄은 주인공 1인칭 반말(속마음 기준) — 캐릭터 말투와 충돌하지 않는다.
   온도가 내려가도 벌점처럼 말하지 않고 “다음 대화에서 다시 녹일 수 있어요” 안내를 붙인다. */
const TIER_SHIFT_LINES = {
  up: { 2: '아직 낯설지만, 조금은 가까워졌다.', 3: '조금씩, 이 사람이 눈에 들어오기 시작한다.', 4: '이제는 편하게 말을 걸 수 있겠다.', 5: '…이 마음은, 숨기고 싶지 않다.' },
  down: { 1: '…아직은 선을 지켜야겠다.', 2: '조금 멀어졌다. 천천히 다시 가면 되지.', 3: '잠깐 풀렸던 온기가 다시 조심스러워졌다.', 4: '가까웠던 온기가 한 칸 식었다.' }
};
/* v2.22 — "세 가지 진실" 목록형 온도 전환 배너(in every life. 1·2·3 목록 연출 이식 · 19차 아사 실플레이):
   호감도 20단위 구간이 바뀔 때 그 단계에서 알게 된(또는 다시 새길) 짧은 한 줄 특징 3개를 ①·②·③으로 함께 띄운다.
   극야·쿄돌 각 5단계 × 3줄 · 주인공 1인칭 반말 · 기존 스토리 사실(관찰 노트·속마음)과 일치. 정답·호감도 힌트가 아니다. */
const TIER_TRUTHS = {
  haru: {
    1: ['방송 앞에선 말수가 줄어든다', '손이 먼저 움직인다', '혼자인 밤이 길어 보인다'],
    2: ['헤드폰은 오른쪽부터 낀다', '농담 뒤에 한 박자 쉰다', '웃어도 금방 시선을 내린다'],
    3: ['방송 전엔 노란 사탕을 쥔다', '대본 여백을 지우고 또 쓴다', '칭찬엔 생각보다 서툴다'],
    4: ['마이크 앞에서만 목소리가 낮아진다', '복숭아를 보면 손이 먼저 나온다', '힘든 날일수록 먼저 묻는다'],
    5: ['자기 목소리를 아직 견디지 못한다', '10시 12분을 매일 세고 있다', '그 한 명이, 나였으면 한다']
  },
  kyodol: {
    1: ['웃어도 그 안쪽은 조용하다', '기는 사람보다 적는 사람이다', '혼자 남아 문을 잠근다'],
    2: ['책을 펼치기 전 안경을 닦는다', '손이 떨리면 종이 탓을 한다', '대답이 늘 반 박자 늦다'],
    3: ['귤을 보면 손바닥이 먼저 나온다', '커피는 연하게, 설탕 두 숟갈', '칭찬을 받으면 말이 짧아진다'],
    4: ['책등을 세 번 톡톡 두드린다', '아무도 없을 때만 낭독한다', '종이 울린 얼굴을 오래 기억한다'],
    5: ['사람 앞에서 목소리가 떨린다', '알고도 무대에 서고 싶어 한다', '장부 마지막 줄을 함께 쓰고 싶어 한다']
  }
};
function tierTruthsOf(cid, level) {
  const t = TIER_TRUTHS[cid] || TIER_TRUTHS.haru;
  const list = t[level] || [];
  return Array.isArray(list) ? list : [];
}
function tierTruthsHtml(up, cid, level) {
  const truths = tierTruthsOf(cid, level);
  if (!truths.length) return '';
  const marks = ['①', '②', '③'];
  return `<span class="ts-truths-title">${up ? '알게 된 세 가지 진실' : '다시 새길 세 가지 진실'}</span><span class="ts-truths">` +
    truths.map((t, i) => `<span class="ts-truth"><b>${marks[i] || '·'}</b> ${esc(t)}</span>`).join('') + '</span>';
}
let tierShiftTimer = null;
function tierShiftLine(up, level) {
  const t = TIER_SHIFT_LINES[up ? 'up' : 'down'] || {};
  return t[level] || '';
}
function clearTierShift() {
  clearTimeout(tierShiftTimer); tierShiftTimer = null;
  const el = $('tierShiftBanner'); if (!el) return;
  el.classList.remove('show'); el.hidden = true;
}
function announceTierShift(prevTier, nextTier) {
  if (!prevTier || !nextTier || prevTier.level === nextTier.level) return;
  if (currentView !== 'play') return;
  const el = $('tierShiftBanner'); if (!el) return;
  const up = nextTier.level > prevTier.level;
  const line = tierShiftLine(up, nextTier.level);
  const truthsHtml = tierTruthsHtml(up, activeCharId, nextTier.level); // v2.22 — 세 가지 진실 목록
  el.className = `tier-shift-banner ${up ? 'up' : 'down'}`;
  el.innerHTML = `<span class="ts-row"><span class="ts-temp"><span class="ts-from">${esc(prevTier.mark)} ${esc(prevTier.name)}</span><span class="ts-arrow" aria-hidden="true">${up ? '▲' : '▼'}</span><span class="ts-to">${esc(nextTier.mark)} ${esc(nextTier.name)}</span></span><span class="ts-tag">${up ? '온도 상승' : '온도 하락'}</span></span>${line ? `<span class="ts-line">${esc(line)}</span>` : ''}${truthsHtml}${up ? '' : '<span class="ts-hint">벌점이 아니에요 — 다음 대화에서 다시 녹일 수 있어요.</span>'}`;
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(tierShiftTimer);
  // 다음 대사로 넘어가면 사라진다(advanceStory) — 안전용 상한 30초
  tierShiftTimer = setTimeout(() => { el.classList.remove('show'); el.hidden = true; }, 30000);
}

/* ---------- v2.12 선택 결과 크리스탈 (Right Choice Indicator · 백로그 #64 · Cinderella Phenomenon) ----------
   선택 직후, TRUE 엔딩에 한 걸음 가까워지는 선택(관찰 단서 · 기억 체크 정답 · TRUE 플래그 · 진심 고백)을
   골랐을 때 화면 오른쪽 위(상단 HUD 아래)에 캐릭터 색 크리스탈이 반짝인다. ⚙ 설정에서 ON/OFF(기본 ON).
   호감도 변화는 기존 ♥ +N 플로팅·하트 팝이 맡고, 크리스탈은 ‘진실·TRUE 쪽 한 걸음’만 표시한다.
   선택 직후 나타나 다음 대사로 넘어갈 때(advanceStory)까지 머문다 — 안전용 상한 30초. */
function choiceCrystalEnabled() { return vnSettings.choiceCrystal !== false; }
function choiceIsRight(ch, p) {
  if (!ch || typeof ch !== 'object') return false;
  if (ch.kind === 'confess') return (Number(p && p.aff) || 0) >= 60; // 호감도 60 이상 진심 고백만 성공 분기
  if (ch.memory === 'correct') return true; // ② 선택지 ch.memory — 기억 체크 정답 표시(장면 sc.memory·진행 플래그와 별개)
  if (ch.clue) return true;
  if (ch.flag) return true;
  return false;
}
let choiceCrystalTimer = null;
function clearChoiceCrystal() {
  clearTimeout(choiceCrystalTimer); choiceCrystalTimer = null;
  const layer = $('choiceCrystalLayer'); if (!layer || !layer.querySelectorAll) return;
  Array.prototype.slice.call(layer.querySelectorAll('.choice-crystal')).forEach(n => n.remove());
}
/* 선택 피드백(크리스탈·온도 전환 배너)을 함께 걷어 낸다 — 챕터 이동·불러오기·초기화·화면 이탈 시 */
function dismissChoiceFeedback() { clearChoiceCrystal(); clearTierShift(); }
function showChoiceCrystal(cid) {
  if (!choiceCrystalEnabled() || currentView !== 'play') return;
  const layer = $('choiceCrystalLayer'); if (!layer) return;
  const stage = $('stageBox');
  let top = 76;
  if (stage) {
    const sr = stage.getBoundingClientRect();
    const hud = stage.querySelector('.vn-hud');
    if (hud) { const hr = hud.getBoundingClientRect(); top = Math.max(10, Math.round(hr.bottom - sr.top + 12)); }
  }
  clearChoiceCrystal();
  const el = document.createElement('div');
  el.className = `choice-crystal char-${cid}`;
  el.style.top = `${top}px`;
  el.setAttribute('role', 'status');
  el.title = '진실·TRUE 엔딩에 한 걸음 가까워지는 선택이었어요.';
  el.innerHTML = '<span class="cc-gem" aria-hidden="true">✦</span><span class="cc-text"><b>좋은 선택</b><small>TRUE에 한 걸음</small></span>';
  layer.appendChild(el);
  vnAudio.playSfx('crystal');
  captionSfx('crystal'); // v2.25 — 사운드 캡션
  choiceCrystalTimer = setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 30000);
}

function compatChipHTML(mbti, cid = activeCharId) {
  const c = compatOf(mbti, cid);
  if (!mbti) return `<span class="compat-chip compat-미설정">상성 미설정</span>`;
  return `<span class="compat-chip compat-${c.tone}">${c.tone} 상성 · ${c.diff}</span>`;
}

function selectMbti(type) {
  if (!MBTI_LIST.includes(type)) return;
  const meta = getMeta();
  if (meta.mbti === type) { toast('이미 선택한 MBTI예요.'); return; }
  if (meta.mbti && meta.mbtiChanges >= MBTI_CHANGE_MAX) {
    showModal({ title: 'MBTI 변경 횟수 소진', msg: `MBTI 변경은 최대 ${MBTI_CHANGE_MAX}회까지 가능해요.\n(현재 ${meta.mbti} · 사용 ${meta.mbtiChanges}/${MBTI_CHANGE_MAX})`, buttons: [{ label: '확인' }] });
    return;
  }
  const isChange = !!meta.mbti;
  const mc = getChar(activeCharId) || { name: '극야' };
  const c = compatOf(type, activeCharId);
  doSpend({ kind: 'mbti', mbti: type }, {
    title: isChange ? 'MBTI 변경' : 'MBTI 선택',
    desc: isChange
      ? `MBTI를 ${meta.mbti} → ${type}(으)로 변경해요.\n${mc.name}(${charMbtiOf(activeCharId)})와의 상성: ${c.tone} · ${c.diff}\n${c.desc}\n※ 변경 최대 ${MBTI_CHANGE_MAX}회 · 회당 슬레이트 ${MBTI_CHANGE_COST}개 (프로토타입 예시값)`
      : `MBTI를 ${type}(으)로 선택해요. (최초 선택 무료)\n${mc.name}(${charMbtiOf(activeCharId)})와의 상성: ${c.tone} · ${c.diff}\n${c.desc}`,
    onDone: (res) => {
      if (res.already) return;
      toast(isChange ? `MBTI 변경 완료 → ${type} (${c.tone}·${c.diff})` : `MBTI 선택 완료 → ${type} (${c.tone}·${c.diff})`);
      renderAll();
    }
  });
}

/* ---------- 스토리 진행 ---------- */
/* ---------- 서사 v2 세이브 마이그레이션 ----------
   v1 진행 상태(씬 ID d1_1~d7_4)는 v2에 없다 → 진행만 처음부터 (호감도·flags·침묵 카운트 포함)
   보존: 엔딩 도감(meta.endings)·카드(unlocks.gallery)·코인·슬레이트·MBTI·설정·해금 루트 */
let v2NoticePending = false;
function legacyResetProg(p, cid) {
  p.scene = storyOf(cid).start; p.line = 0; p.aff = 20;
  p.flags = {}; p.hiddenRoll = {};
  p.ended = false; p.endingId = null; p.endedAt = null; p.lastRewards = null;
  p.sv = STORY_V2;
  return p;
}
function ensureProg(cid) {
  if (!state.progress || typeof state.progress !== 'object') state.progress = {};
  const story = storyOf(cid);
  let p = state.progress[cid];
  if (!p || typeof p !== 'object' || !isStorySceneId(cid, p.scene)) {
    const hadLegacy = !!p && typeof p === 'object' && !!p.scene;
    p = freshProg(cid);
    state.progress = { ...state.progress, [cid]: p };
    if (hadLegacy) v2NoticePending = true;
  }
  if (!p.flags || typeof p.flags !== 'object') p.flags = {};
  if (!p.hiddenRoll || typeof p.hiddenRoll !== 'object') p.hiddenRoll = {};
  if (typeof p.aff !== 'number') p.aff = 20;
  if (typeof p.line !== 'number') p.line = 0;
  if (Number(p.sv || 0) < STORY_V2) {
    legacyResetProg(p, cid);
    v2NoticePending = true;
  }
  return p;
}
function freshProg(cid = activeCharId) { return { scene: storyOf(cid).start, line: 0, aff: 20, flags: {}, hiddenRoll: {}, ended: false, endingId: null, sv: STORY_V2 }; }
function resetProg(cid) {
  const p = freshProg(cid);
  state.progress = { ...(state.progress || {}), [cid]: p };
  clearLastChoice(cid);
  saveProgress();
}

/* ---------- ↺ 처음부터 다시하기: 스토리 진행(Ch.1-1) + 세이브 슬롯 전체 초기화 ----------
   유지: 계정·닉네임·MBTI/변경 횟수·코인·슬레이트(betaSlate99Granted 포함)·엔딩 도감·카드·보이스/DLC·BGM/SFX 설정 */
function resetStoryAndSlots() {
  const cid = activeCharId;
  if (!hasStory(cid)) return;
  // 현재 캐릭터의 세이브 슬롯만 지운다 (다른 캐릭터의 세이브·진행은 그대로)
  const saves = { ...(metaRaw().saves || {}) };
  Object.keys(saves).forEach(k => {
    if (k.startsWith(cid + ':')) { delete saves[k]; return; }
    if (/^\d+$/.test(k)) {
      const s = saves[k];
      if (s && ((s.charId || 'haru') === cid)) delete saves[k];
    }
  });
  state.progress = { ...(state.progress || {}), [cid]: freshProg(cid) };
  state.progress = { ...state.progress, meta: { ...metaRaw(), saves } };
  vnHistory = vnHistory.filter(h => (h.charId || 'haru') !== cid);
  vnSeen = new Set([...vnSeen].filter(k => !String(k).startsWith(cid + '|')));
  clearLastChoice(cid);
  vnDraftKey = '';
  for (const k of [...vnDraftDone]) { if (String(k).startsWith(cid + '|')) vnDraftDone.delete(k); }
  clearChapterSeen(cid);
  clearReadLines(cid); // v2.9 — 읽은 대사 기록도 현재 캐릭터만 초기화 (스마트 기독 스킵)
  clearSkimStore(cid); // v2.24 — 스쳐 본 답 기억(스킨 카운터)도 현재 캐릭터만 초기화
  persistSceneStampKey(''); // v2.34 — 처음부터 다시하기: 첫 장면 스탬프를 다시 보여 준다 · v2.36 — sessionStorage 키도 삭제
  resetVnTransient();
  closeVnDrawer();
  closeChapterMap();
  saveProgress({ immediate: true });
  if (currentView !== 'play') switchView('play'); else { playEnteredJustNow = true; renderAll(); } // v2.31 — 초기화 직후에도 새 Ch.1 챕터 타이틀 카드
  toast('스토리와 세이브 슬롯이 초기화되었습니다.');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function confirmResetStory() {
  closeVnDrawer();
  const c = getChar(activeCharId);
  const nm = c ? c.name : '현재 캐릭터';
  showModal({
    title: '↺ 처음부터 다시하기',
    msg: `「${nm}」의 스토리 진행과 세이브 슬롯, 챕터 맵 열람 기록(속마음 해금 포함), 읽은 대사 기록이 모두 초기화됩니다.\n(다른 캐릭터 기록·계정·코인·슬레이트·도감은 유지됩니다.)\nCh.1-1부터 다시 시작할까요?`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      { label: '초기화하고 Ch.1-1부터', onClick: () => resetStoryAndSlots() }
    ]
  });
}

function goScene(cid, sceneId, opts) {
  clearChoiceTimer();
  clearChoiceBeat(); // v2.21 — 선택 직후 침묵 컷이 남아 있으면 장면 이동 시 정리
  vnSilence = null;
  vnBubbles = null; // v2.24 — 장면 이동 시 말풍선 누적 컷 상태 정리
  // v2.19 — 스토리 진행으로 새 장면에 들어갈 때만 장면 전환 카드를 허용 (챕터 맵 이동·프롤로그 스킵은 opts.card=false)
  sceneCardAllow = !(opts && opts.card === false);
  const p = ensureProg(cid);
  const story = storyOf(cid);
  let sid = sceneId;
  let sc = story.scenes[sid];
  // 배드엔딩 직전 장면: 호감도가 충분하고 냉담한 선택이 연속되지 않았으면 위기를 자동으로 넘김.
  // 호감도 하락(냉담) 선택이 COLD_EDGE_LIMIT회 쌓이면 호감도가 높아도 위기를 자동 통과하지 못한다.
  const coldCount = Math.max(0, Math.floor(Number(p.flags && p.flags.coldCount) || 0));
  const coldBlock = !!(sc && sc.badEdge && coldCount >= COLD_EDGE_LIMIT);
  if (sc && sc.badEdge && p.aff >= 25 && sc.badEdgePass && !coldBlock) {
    // 자동 통과한 위기 장면도 "지나갔다"를 열람 기록에 남긴다 — XO-3 해금 게이트(g4_5/k4_5 열람)가 정상 플레이에서 열리도록
    markSceneSeen(cid, sceneId);
    sid = sc.badEdgePass; sc = story.scenes[sid];
    toast('호감도가 충분해서 위기를 넘겼어요!');
  } else if (coldBlock) {
    toast('차가운 말이 쌓여 위기를 넘기지 못했어요. 질문권으로 진심을 전해 보세요.');
  }
  p.scene = sid; p.line = 0; p.ended = false; p.endingId = null;
  if (sc && sc.hiddenLine && p.hiddenRoll[sid] === undefined) {
    let show = Math.random() < 0.65;
    const anyShown = Object.keys(p.hiddenRoll).some(k => p.hiddenRoll[k] === true);
    if (!show && !anyShown) show = true; // 첫 히든 대사 최소 1회 등장 보장
    p.hiddenRoll[sid] = show;
  }
  if (sc && sc.badEdge) {
    const got = grantCards([cardPrefix(cid) + 'n5']);
    if (got.length) toast(`노말 카드 「${got[0].name}」 해금`);
  }
  if (sc && sc.grantCard) {
    const got = grantCards([sc.grantCard]);
    if (got.length) toast(`[${got[0].tier}] 카드 「${got[0].name}」 해금`);
  }
  saveProgress();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startStoryFromHome() {
  const c = getChar(activeCharId);
  if (!c) return;
  const unlocked = routeUnlocked(c.id);
  if (unlocked) {
    switchView('play');
    return;
  }
  doSpend({ kind: 'route', charId: c.id, title: `${c.name} 루트 입장` }, {
    title: `${c.name} 루트 입장`,
    desc: `「${c.name}」 루트를 처음 열려면 슬레이트가 필요해요. (입장 슬레이트 1개 · 프로토타입 예시값)`,
    onDone: () => { switchView('play'); toast(`${c.name} 루트가 열렸어요!`); }
  });
}

function consumeQuestion(cb) {
  const m = metaRaw();
  const inv = { ...(m.inv || {}) };
  inv.question = Math.max(0, Number(inv.question || 0) - 1);
  state.progress = { ...(state.progress || {}), meta: { ...m, inv } };
  if (cb) cb();
}

function promptTicketPurchase(reason, afterUse) {
  const meta = getMeta();
  if (meta.inv.question > 0) { if (afterUse) afterUse(); return; }
  showModal({
    title: '질문권이 없어요',
    msg: `${reason}\n질문권은 슬레이트 2개(프로토타입 예시값)로 구매할 수 있어요.\n보유: ${state.slates}개`,
    buttons: [
      { label: '취소', cls: 'ghost' },
      {
        label: '2개로 구매 후 사용', onClick: () => doSpend({ kind: 'item', itemId: 'question' }, {
          title: '질문권 구매', desc: '질문권 1개를 구매해요.',
          onDone: (res) => { if (!res.already) { toast('질문권을 구매했어요!'); if (afterUse) afterUse(); } }
        })
      }
    ]
  });
}

/* ---------- ↩ 직전 선택지로 돌아가기 (v2.8 · One Night, Hot Springs · 백로그 #74) ----------
   엔딩 직후 "방금 전 선택지"로 바로 되감을 수 있게, 선택 직전의 진행 상태를 캐릭터별 localStorage에 1개만 보관한다.
   (호감도·관찰 flags·코인·질문권을 선택 직전 값으로 되돌리고, 엔딩 도감·카드·해금 기록은 그대로 둔다.)
   엔딩 직전 연결 장면(g5_bad·k5_bad)으로 이어지는 '그냥 계속 진행' 선택은 기준점을 덮어쓰지 않는다.
   챕터 맵 이동·프롤로그 스킵·불러오기·초기화 시에는 지운다(마지막으로 고른 선택이 아닌 지점으로 되감기지 않도록). */
function lastChoiceKey(cid) { return `miyeonsi_lastchoice_v1_${cid}`; }
function choiceKeepsLastChoice(ch) {
  const nx = ch && typeof ch.next === 'string' ? ch.next : '';
  return /_bad$/.test(nx);
}
function saveLastChoice(cid, scId, ch) {
  try {
    const p = ensureProg(cid);
    const meta = getMeta();
    const snap = {
      v: 1, cid, scene: scId,
      line: Math.max(0, Math.floor(Number(p.line) || 0)),
      aff: Math.max(0, Math.min(100, Math.floor(Number(p.aff) || 0))),
      flags: JSON.parse(JSON.stringify(p.flags || {})),
      coins: Math.max(0, Math.min(SAVE_COINS_MAX, Math.floor(Number(meta.coins) || 0))),
      question: Math.max(0, Math.min(SAVE_INV_MAX, Math.floor(Number(meta.inv.question) || 0))),
      chosen: String((ch && ch.text) || '').slice(0, 120),
      at: Date.now()
    };
    localStorage.setItem(lastChoiceKey(cid), JSON.stringify(snap));
  } catch (e) { console.warn('[miyeonsi] last choice save', e); }
}
function loadLastChoice(cid) {
  try {
    const raw = localStorage.getItem(lastChoiceKey(cid));
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!isPlainObj(s) || s.cid !== cid || !isStorySceneId(cid, s.scene)) return null;
    return {
      scene: s.scene,
      line: clampSafeInt(s.line, 0, SAVE_LINE_MAX, 0),
      aff: clampSafeInt(s.aff, 0, 100, 0),
      flags: sanitizeFlagMap(s.flags),
      coins: clampSafeInt(s.coins, 0, SAVE_COINS_MAX, 0),
      question: clampSafeInt(s.question, 0, SAVE_INV_MAX, 0),
      chosen: String(s.chosen || '').slice(0, 120),
      at: Number(s.at) || 0
    };
  } catch (e) { return null; }
}
function hasLastChoice(cid) { return !!loadLastChoice(cid); }
function clearLastChoice(cid) {
  try { localStorage.removeItem(lastChoiceKey(cid)); } catch (e) { /* noop */ }
}
function restoreLastChoice(cid) {
  if (cid !== activeCharId) return false;
  const snap = loadLastChoice(cid);
  if (!snap) return false;
  const p = ensureProg(cid);
  p.scene = snap.scene; p.line = snap.line; p.aff = snap.aff;
  p.flags = snap.flags; p.ended = false; p.endingId = null; p.endedAt = null; p.lastRewards = null;
  const m = metaRaw();
  const inv = { ...(m.inv || {}) };
  state.progress = { ...(state.progress || {}), meta: { ...m, coins: snap.coins, inv: { save: Number(inv.save || 0), question: snap.question } } };
  clearLastChoice(cid);
  endingEnterPending = false;
  vnSilence = null;
  resetVnTransient();
  saveProgress({ immediate: true });
  renderAll();
  toast('↩ 직전 선택지로 돌아왔어요 — 다른 선택을 골라 보세요.');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}

function handleChoice(c, sc, scId, ch) {
  clearChoiceTimer();
  clearChoiceBeat(); // v2.21 — 선택 직후 침묵 컷 상태 정리
  vnSilence = null;
  dismissChoiceFeedback(); // v2.12 — 직전 선택의 크리스탈·온도 배너는 새 선택에서 걷어 낸다
  markCurrentLineRead(); // v2.9 — 선택지로 장면을 마치므로 마지막 줄을 읽음으로 기록
  const cid = c.id;
  const meta = getMeta();
  const kind = ch.kind;
  // v2.24 — 선택 전 스쳐 본 다른 답의 개수를 캐릭터별 localStorage에 누적하고, 이번 선택의 반응 문구에 쓴다
  const skimChosenIdx = sceneChoices(sc, cid).indexOf(ch);
  const skimInfo = skimChosenIdx >= 0 ? recordChoiceSkim(cid, scId, skimChosenIdx) : null;
  // v2.8 — 엔딩 직후 「직전 선택지로」 되감기 기준점 (엔딩 직전 연결 선택은 덮어쓰지 않음)
  if (!choiceKeepsLastChoice(ch)) saveLastChoice(cid, scId, ch);
  // v2.12 — 선택 결과 크리스탈: TRUE에 한 걸음 가까워지는 선택이면 우측 상단에 반짝인다 (설정 ON/OFF)
  if (choiceCrystalEnabled() && choiceIsRight(ch, ensureProg(cid))) showChoiceCrystal(cid);

  if (kind === 'rescue') {
    const go = () => promptTicketPurchase('배드엔딩 직전 — 질문권을 사용하면 위기를 넘길 수 있어요.', () => {
      const p = ensureProg(cid);
      consumeQuestion(() => {
        p.aff = Math.max(p.aff, 25); p.flags.rescued = true;
        toast('질문권 사용! 위기를 넘기고 호감도 25 회복');
        goScene(cid, ch.next);
      });
    });
    go(); return;
  }
  if (kind === 'rescueBuy') {
    doSpend({ kind: 'item', itemId: 'question' }, {
      title: '질문권 구매 후 바로 사용', desc: '슬레이트 2개로 질문권을 구매해 위기를 넘겨요.',
      onDone: (res) => {
        if (res.already) return;
        const p = ensureProg(cid);
        consumeQuestion(() => {
          p.aff = Math.max(p.aff, 25); p.flags.rescued = true;
          toast('질문권 사용! 위기를 넘기고 호감도 25 회복');
          goScene(cid, ch.next);
          // 슬레이트 트랜잭션 직후 도착하는 Firestore 에코(구매 직전 상태)가 방금 한 구제를 덮어쓰지 않도록 즉시 저장
          saveProgress({ immediate: true });
        });
      }
    });
    return;
  }
  const cfx = cardPrefix(cid);
  const cname = c.name || '상대';
  if (kind === 'questionEdge') {
    promptTicketPurchase(`배드엔딩 직전 — 질문권으로 ${cname}의 진심을 물어보세요.`, () => {
      const p = ensureProg(cid);
      consumeQuestion(() => {
        applyAff(p, 25); p.flags.rescued = true;
        toast(`질문권 사용! 호감도 +25 (현재 ${p.aff})`);
        goScene(cid, ch.next);
      });
    });
    return;
  }
  if (kind === 'questionEdgeBuy') {
    doSpend({ kind: 'item', itemId: 'question' }, {
      title: '질문권 구매 후 바로 사용', desc: '슬레이트 2개로 질문권을 구매해 위기를 넘겨요.',
      onDone: (res) => {
        if (res.already) return;
        const p = ensureProg(cid);
        consumeQuestion(() => {
          applyAff(p, 25); p.flags.rescued = true;
          toast(`질문권 사용! 호감도 +25 (현재 ${p.aff})`);
          goScene(cid, ch.next);
          saveProgress({ immediate: true }); // Firestore 에코 덮어쓰기 방지
        });
      }
    });
    return;
  }
  if (kind === 'item') {
    const p = ensureProg(cid);
    if (p.aff < ITEM_AFF_MIN) { toast(`호감도 ${ITEM_AFF_MIN}% 이상 필요해요 (현재 ${p.aff}%)`); return; }
    if (meta.coins < ITEM_COIN_COST) { toast(`인게임 코인이 ${ITEM_COIN_COST}개 필요해요 (보유 ${meta.coins}개). 출근해서 모아 보세요!`); return; }
    setMeta({ coins: meta.coins - ITEM_COIN_COST }, { silent: true });
    applyAff(p, ch.aff || 15); p.flags.itemUsed = true;
    const got = grantCards([cfx + 'n3']);
    toast(`특수 아이템 전달! 호감도 +${ch.aff || 15}${got.length ? ` · 노말 카드 「${got[0].name}」 해금` : ''}`);
    goScene(cid, ch.next);
    return;
  }
  if (kind === 'confess') {
    const p = ensureProg(cid);
    if (p.aff < 60) { resolveEnding(cid, 'bad_forced'); }
    else { resolveEnding(cid, 'confess'); }
    skimToast(skimInfo); // v2.24 — YES/NO 최종 선택: 엔딩 토스트 뒤에 스쳐 본 다른 답 기억을 한 줄로 알려 준다
    return;
  }
  if (kind === 'questionFinal') {
    promptTicketPurchase(`마지막 선택 — 질문권으로 ${cname}의 진심을 확인해요.`, () => {
      const p = ensureProg(cid);
      consumeQuestion(() => {
        applyAff(p, 10);
        resolveEnding(cid, 'confess');
      });
    });
    return;
  }
  if (kind === 'money') {
    const p = ensureProg(cid);
    if (meta.coins < MONEY_ENDING_COINS) { toast(`인게임 코인 ${MONEY_ENDING_COINS}개가 필요해요 (보유 ${meta.coins}개). 출근해서 모아 보세요!`); return; }
    setMeta({ coins: meta.coins - MONEY_ENDING_COINS });
    resolveEnding(cid, 'bad_money');
    return;
  }
  if (kind === 'friend') {
    resolveEnding(cid, 'friend');
    skimToast(skimInfo);
    return;
  }

  // 기본 선택지 (호감도 변화 + 다음 장면)
  {
    const p = ensureProg(cid);
    if (ch.clue) acquireClue(cid, ch.clue, p);
    if (typeof ch.aff === 'number' && ch.aff < 0) {
      // 냉담·무례한 선택(호감도 하락 선택지) 누적 — 위기 장면 자동 통과 판정에 사용
      p.flags.coldCount = Math.min(9, Math.max(0, Math.floor(Number(p.flags.coldCount) || 0)) + 1);
      // v2.12 — 냉담한 말이 처음 쌓였을 때만 조용히 안내한다 (벌점 고지가 아니라 회복 가능 안내 · 백로그 #84)
      if (p.flags.coldCount === 1) {
        setTimeout(() => { if (currentView === 'play') toast('❄ 냉담한 말이 한 번 쌓였어요 — 한 번 더 쌓이면 위기 장면을 호감도만으로 넘길 수 없어요. 다음 대화로 다시 녹일 수 있어요.'); }, 420);
      }
    }
    // TRUE 엔딩 조건 플래그 (수신기를 끈다 / 반송 메모를 남긴다)
    if (ch.flag) p.flags[ch.flag] = true;
    if (sc.memoryCheck) {
      // ③ 진행 플래그(저장 키) p.flags.memory — 이 장면의 기억 체크 결과('correct'|'wrong'). 세이브 스키마 키명이라 바꾸지 않는다.
      p.flags.memory = ch.memory || null; // ② 선택지 ch.memory('correct'|'wrong')를 그대로 옮겨 적음
      if (ch.memory === 'correct') {
        applyAff(p, ch.aff || 18);
        p.flags.memoryOk = true;
        p.flags.memAll = Math.min(9, Math.max(0, Math.floor(Number(p.flags.memAll) || 0)) + 1);
        const got = grantCards([cfx + 'n2']);
        toast(`기억 체크 성공! 호감도 +${ch.aff || 18}${got.length ? ` · 노말 카드 「${got[0].name}」 해금` : ''}`);
        vnPulse('good');
      } else {
        p.aff = 0; p.flags.memoryOk = false; p.flags.memAll = 0;
        vnPulse('bad');
        // 문항별 실패 문구: 장면 데이터의 failText 우선
        const failWhat = sc.failText || '방금 물어본 기억 요소를 기억하지 못했어요.';
        showModal({ title: '기억 체크 실패!', msg: `${failWhat}\n호감도가 0으로 폭락했습니다! (경고)\n\n배드엔딩 직전에서 질문권으로만 구제할 수 있어요.`, buttons: [{ label: '계속' }] });
      }
    } else {
      applyAff(p, ch.aff || 0);
    }
    if (ch.ending) { resolveEnding(cid, ch.ending); return; }
    if (Array.isArray(ch.react) && ch.react.length) { startReact(cid, scId, ch); return; }
    goScene(cid, ch.next);
  }
}

function resolveEnding(cid, kind) {
  const p = ensureProg(cid);
  const meta = getMeta();
  const compat = compatOf(meta.mbti, cid);
  const pre = cardPrefix(cid);
  let endingId;
  if (kind === 'bad_cold' || kind === 'bad_forced' || kind === 'bad_money' || kind === 'bad_memory') endingId = kind;
  else if (kind === 'friend') endingId = 'normal_friend';
  else {
    const aff = p.aff;
    const hiddenUnlocked = Object.keys(state.unlocks.clues || {}).some(k => k.startsWith(pre + 'hl_'));
    const th = compat.diff === '쉬움' ? 85 : compat.diff === '어려움' ? 60 : 70;
    const chance = compat.diff === '쉬움' ? 0.35 : compat.diff === '어려움' ? 0.85 : 0.7;
    // v2 TRUE 조건: 호감도 100 + 기억 체크 3/3 + 관찰 노트 4/4 확정 + 루트별 마지막 선택
    const routeFlagOk = cid === 'kyodol' ? !!p.flags.memoLeft : !!p.flags.receiverOff;
    const trueReady = aff >= 100 && Math.floor(Number(p.flags.memAll) || 0) >= 3 && deducedAll(cid) && routeFlagOk;
    if (trueReady) endingId = 'max_promise';
    else if (aff >= th && hiddenUnlocked && Math.random() < chance) endingId = 'hidden_signal';
    else if (aff >= 60) endingId = 'normal_after_school';
    else if (aff >= 25) endingId = 'normal_friend';
    else endingId = 'bad_cold';
  }
  endingId = pre + endingId;
  const e = endingById(endingId) || endingsOf(cid)[0];
  endingEnterPending = true;
  vnAudio.playSfx('ending');
  captionSfx('ending'); // v2.25 — 사운드 캡션
  const prevEnds = meta.endings || {};
  const firstTime = !prevEnds[endingId];
  const newEnds = { ...prevEnds, [endingId]: prevEnds[endingId] || Date.now() };
  // v2.9 — 클리어 누적 횟수 (홈 클리어 누적 보드 · 백로그 #65)
  const prevClears = metaRaw().clears || {};
  const newClears = { ...prevClears, [cid]: Math.min(9999, Math.max(0, Math.floor(Number(prevClears[cid]) || 0)) + 1) };

  // 엔딩 보상 카드 + 상성 확률 드롭
  const rewards = [];
  if (endingId === pre + 'max_promise') rewards.push(pre + 'l1');
  if (endingId === pre + 'hidden_signal') rewards.push(pre + 'l2');
  if (endingId === pre + 'normal_after_school') rewards.push(pre + 'e3');
  if (endingId === pre + 'normal_friend') rewards.push(pre + 'e2');
  const dropId = rollDropId(compat, cid);
  if (dropId) rewards.push(dropId);
  const gotCards = grantCards(rewards);

  const inv = { ...(meta.inv || {}) };
  state.progress = {
    ...(state.progress || {}),
    meta: { ...metaRaw(), endings: newEnds, clears: newClears, inv: { save: Number(inv.save || 0), question: Number(inv.question || 0) } },
    [cid]: { ...p, ended: true, endingId, endedAt: Date.now(), lastRewards: gotCards.map(x => x.id) }
  };
  saveProgress({ immediate: true });
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (firstTime) toast(`새 엔딩 도감 등록: ${e.name}`);
  // 관점 전환까지 마쳤으면 히든 에필로그 안내
  if (epilogueUnlocked()) setTimeout(() => toast('🕙 히든 에필로그 「10시 12분의 교실」이 열렸어요 — 도감 > 에필로그'), 2600);
}

/* ---------- 세이브 아이템 / 불러오기 ----------
   세이브 슬롯은 캐릭터별로 분리한다. 저장 키 = `${charId}:${슬롯번호}`.
   이전 버전의 '1'~'3' 슬롯은 charId가 있으면 그 캐릭터 것, 없으면 극야(haru) 것으로 이어서 읽는다. */
function saveSlotKey(cid, slot) { return `${cid}:${slot}`; }
function getSaveSlot(cid, slot) {
  const saves = metaRaw().saves || {};
  const own = saves[saveSlotKey(cid, slot)];
  if (own) return own;
  // 이전 버전의 번호 슬롯('1'~'3'): charId가 있으면 해당 캐릭터 것, 없으면 극야 것으로 본다
  const legacy = saves[String(slot)];
  if (legacy && legacy.charId === cid) return legacy;
  if (cid === 'haru' && legacy && !legacy.charId) return legacy;
  return null;
}
function saveSlotsOf(cid) {
  const out = [];
  for (let i = 1; i <= MAX_SAVE_SLOTS; i++) {
    const s = getSaveSlot(cid, i);
    // 서사 v2 이전(v1 씬 ID) 슬롯은 불러올 수 없으므로 목록에서 제외
    if (s && isStorySceneId(cid, s.scene)) out.push({ slot: i, data: s });
  }
  return out;
}
function openSaveSheet() {
  const c = getChar(activeCharId);
  const meta = getMeta();
  if (meta.inv.save < 1) {
    showModal({
      title: '세이브 아이템이 없어요',
      msg: `세이브 아이템은 슬레이트 2개(프로토타입 예시값)로 구매할 수 있어요.\n원하는 분기를 슬롯에 저장하고 언제든 불러올 수 있어요.\n\n세이브 데이터는 JSON 파일로 내보내기·불러오기도 할 수 있어요 (무료).`,
      buttons: [
        { label: '닫기', cls: 'ghost' },
        { label: '2개로 구매하기', onClick: () => buyItem('save', () => openSaveSheet()) },
        { label: '⬇ JSON 내보내기', cls: 'ghost', onClick: () => exportSaveJson() },
        { label: '⬆ JSON 불러오기', cls: 'ok', onClick: () => triggerSaveImport() }
      ]
    });
    return;
  }
  const p = ensureProg(c.id);
  let html = `<div class="save-sheet-head">현재: <strong>${esc(sceneLabelOf(c.id, p.scene))}</strong> · 호감도 ${p.aff} · 코인 ${meta.coins}<br>「${esc(c.name)}」 전용 슬롯이에요. 저장할 슬롯을 선택하세요. (보유 세이브 아이템 ${meta.inv.save}개)</div>`;
  for (let i = 1; i <= MAX_SAVE_SLOTS; i++) html += saveSlotRowHtml(c.id, i, getSaveSlot(c.id, i));
  html += `<div class="save-io-row"><span class="save-io-note">세이브 데이터를 파일(JSON)로 옮길 수 있어요 · 무료</span></div>`;
  showSheet('세이브 슬롯 선택', html, (actions) => {
    for (let i = 1; i <= MAX_SAVE_SLOTS; i++) {
      const btn = document.createElement('button'); btn.className = 'btn sm ok'; btn.textContent = `슬롯 ${i}에 저장`;
      btn.onclick = () => { closeModal(); doSaveToSlot(i); };
      actions.appendChild(btn);
    }
    const exp = document.createElement('button'); exp.className = 'btn sm ghost'; exp.textContent = '⬇ 세이브 JSON 내보내기';
    exp.onclick = () => { closeModal(); exportSaveJson(); };
    const imp = document.createElement('button'); imp.className = 'btn sm ok'; imp.textContent = '⬆ 세이브 JSON 불러오기';
    imp.onclick = () => { closeModal(); triggerSaveImport(); };
    actions.appendChild(exp); actions.appendChild(imp);
  });
}
function doSaveToSlot(slot) {
  const c = getChar(activeCharId);
  const p = ensureProg(c.id);
  const meta = getMeta();
  if (meta.inv.save < 1) { toast('세이브 아이템이 없어요.'); return; }
  const inv = { ...(meta.inv || {}) }; inv.save = Math.max(0, Number(inv.save || 0) - 1);
  const saves = { ...(meta.saves || {}) };
  {
    const legacy = saves[String(slot)];
    if (legacy && ((legacy.charId || 'haru') === c.id)) delete saves[String(slot)];
  }
  saves[saveSlotKey(c.id, slot)] = { scene: p.scene, line: p.line, aff: p.aff, flags: { ...p.flags }, hiddenRoll: { ...p.hiddenRoll }, coins: meta.coins, place: storyOf(c.id).scenes[p.scene]?.place || '', at: Date.now(), charId: c.id };
  state.progress = { ...(state.progress || {}), meta: { ...metaRaw(), inv, saves } };
  saveProgress({ immediate: true });
  toast(`슬롯 ${slot}에 저장했어요! (${sceneLabelOf(c.id, p.scene)})`);
  renderAll();
}
function openLoadSheet() {
  const c = getChar(activeCharId);
  const list = saveSlotsOf(c.id);
  if (!list.length) {
    showModal({
      title: '불러올 세이브가 없어요',
      msg: `「${c.name}」 루트에 저장된 세이브가 없어요.\n스토리 중 「세이브 아이템 사용」으로 원하는 분기를 저장해 보세요.\n\n전에 내보낸 JSON 파일이 있다면 여기서 불러올 수 있어요.`,
      buttons: [
        { label: '확인', cls: 'ghost' },
        { label: '⬆ 세이브 JSON 불러오기', cls: 'ok', onClick: () => triggerSaveImport() },
        { label: '⬇ 세이브 JSON 내보내기', cls: 'ghost', onClick: () => exportSaveJson() }
      ]
    });
    return;
  }
  let html = `<div class="save-sheet-head">「${esc(c.name)}」 루트 세이브예요. 불러오기는 무료예요. 슬롯을 선택하세요.<br>슬롯을 누르면 확인창을 거쳐 불러와요.</div>`;
  list.forEach(({ slot: k, data: s }) => { html += saveSlotRowHtml(c.id, k, s); });
  html += `<div class="save-io-row"><span class="save-io-note">세이브 데이터를 파일(JSON)로 옮길 수 있어요 · 무료</span></div>`;
  showSheet('세이브 불러오기', html, (actions) => {
    list.forEach(({ slot: k }) => {
      const btn = document.createElement('button'); btn.className = 'btn sm ghost'; btn.textContent = `슬롯 ${k} 불러오기`;
      btn.onclick = () => { closeModal(); confirmLoadFromSlot(k); };
      actions.appendChild(btn);
    });
    const exp = document.createElement('button'); exp.className = 'btn sm ghost'; exp.textContent = '⬇ 세이브 JSON 내보내기';
    exp.onclick = () => { closeModal(); exportSaveJson(); };
    const imp = document.createElement('button'); imp.className = 'btn sm ok'; imp.textContent = '⬆ 세이브 JSON 불러오기';
    imp.onclick = () => { closeModal(); triggerSaveImport(); };
    actions.appendChild(exp); actions.appendChild(imp);
  });
}
function doLoadFromSlot(slot) {
  const c = getChar(activeCharId);
  const s = getSaveSlot(c.id, slot);
  if (!s || (s.charId && s.charId !== c.id)) return;
  const story = storyOf(c.id);
  const p = { scene: isStorySceneId(c.id, s.scene) ? s.scene : story.start, line: 0, aff: restoreAffValue(s.aff), flags: sanitizeFlagMap(s.flags), hiddenRoll: sanitizeFlagMap(s.hiddenRoll), ended: false, endingId: null, sv: STORY_V2 };
  // 불러오기 직전의 침묵(무응답) 반응·선택지 타이머가 새 세이브 장면에 남지 않도록 정리
  vnSilence = null;
  clearChoiceTimer();
  dismissChoiceFeedback(); // v2.12
  state.progress = { ...(state.progress || {}), meta: { ...metaRaw(), coins: Number(s.coins ?? getMeta().coins) }, [c.id]: p };
  clearLastChoice(c.id); // 불러온 저장 지점에서는 직전 선택지 되감기 기준점을 비운다
  saveProgress({ immediate: true });
  toast(`슬롯 ${slot} 불러왔어요! (${sceneLabelOf(c.id, p.scene)})`);
  renderAll();
}

/* ---------- 아이템 구매 / 질문권 버튼 ---------- */
function buyItem(itemId, onDone) {
  const name = itemId === 'save' ? '세이브 아이템' : '질문권';
  doSpend({ kind: 'item', itemId }, {
    title: `${name} 구매`,
    desc: `${name} 1개를 슬레이트 ${ITEM_PRICES[itemId]}개(프로토타입 예시값)로 구매해요.`,
    onDone: (res) => { if (!res.already) { toast(`${name} 1개를 구매했어요!`); if (onDone) onDone(); } }
  });
}

/* ---------- 인게임 코인: 출근 알바 (실시간 적립) ---------- */
function setWorkUI(running, pct) {
  const fill = $('jobFill'); if (fill) fill.style.width = pct + '%';
  const b1 = $('workBtn'), b2 = $('playWorkBtn');
  const total = COIN_JOB.perTick * COIN_JOB.seconds;
  if (b1) { b1.disabled = running; b1.textContent = running ? `출근 중… (${Math.round(pct)}%)` : `출근해서 코인 벌기 (+${total}코인)`; }
  if (b2) { b2.disabled = running; b2.textContent = running ? `출근 중… ${Math.round(pct)}%` : '🪙 출근해서 코인 벌기'; }
  const st = $('workStatus');
  if (st) st.textContent = running ? '출근 중… 실시간으로 코인이 적립되고 있어요.' : `${COIN_JOB.seconds}초 출근 알바 · 초당 ${COIN_JOB.perTick}코인 (프로토타입 예시값)`;
  const note = $('playToolNote');
  if (note) note.textContent = `🪙 코인 ${getMeta().coins}개 · 💾 세이브 아이템 ${getMeta().inv.save}개 · 🎟 질문권 ${getMeta().inv.question}개 — 인게임 코인은 슬레이트와 분리된 무료 재화예요.`;
}
function startWorkJob() {
  if (jobTimer) return;
  if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  let elapsed = 0;
  const total = COIN_JOB.seconds;
  setWorkUI(true, 0);
  jobTimer = setInterval(() => {
    elapsed++;
    const m = metaRaw();
    state.progress = { ...(state.progress || {}), meta: { ...m, coins: Number(m.coins || 0) + COIN_JOB.perTick } };
    saveProgress();
    setWorkUI(true, Math.min(100, (elapsed / total) * 100));
    renderTop();
    if (elapsed >= total) {
      clearInterval(jobTimer); jobTimer = null;
      toast(`출근 완료! 인게임 코인 +${COIN_JOB.perTick * total} 적립 🪙`);
      setWorkUI(false, 100);
      renderAll();
    }
  }, COIN_JOB.tickMs);
}

/* ---------- 렌더: 공통 ---------- */
/* v2.21 — 홈 헤더 슬레이트 첫 페인트 깜박임 해소(18차 라이브 관찰: 86 → 96)
   → v2.22 — 첫 페인트 단일 소스(값 · 소유자 uid · 확인 시각):
   - 원인 확인: 코드·HTML·git 이력 어디에도 86 하드코딩은 없다(grep·git log -S). 첫 페인트 숫자는 ① HTML 기본값 99
     ② 모듈 로드 전 인라인 스크립트가 읽는 localStorage 캐시 ③ Firestore 사용자 문서(slates) 세 곳에서만 나오며,
     확인 전 ①/②가 먼저 그려지고 ③서버 값이 늦게 도착해 숫자가 바뀔 수 있다(86→96 잔상과 같은 형태).
   - 수정: 캐시에 소유자 uid(SLATES_META_KEY)를 함께 저장하고 '서버 문서로 확정된 값'만 기록한다.
     첫 페인트는 같은 소유자 캐시가 있으면 그 값을, 없으면 99 대신 중립 플레이스홀더 '···'를 보여 준다.
     문서가 도착하면 서버 값으로 확정하고 캐시(값+uid)를 다시 쓴다. 캐시 uid가 현재 계정과 다르면 즉시 폐기. */
const SLATES_CACHE_KEY = 'miyeonsi_last_slates_v1';
const SLATES_META_KEY = 'miyeonsi_last_slates_meta_v1';
const SLATES_PENDING_TEXT = '···';
let slatesConfirmed = false;    // 서버 문서(또는 서버 반영된 변동)로 확정된 값인가
let slatesProvisional = null;   // 첫 페인트용 캐시 레코드 { n, uid, at } — 같은 소유자일 때만 사용
let slatesOwnerUid = '';        // slatesConfirmed/slatesProvisional 값의 주인 uid
let slatesFallback = false;     // 문서 조회 실패 시 기본값 표시 허용(영원히 '···' 방지)
function parseSlatesInt(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 9999) return null;
  return Math.floor(n);
}
function readSlatesCache() {
  try {
    const raw = localStorage.getItem(SLATES_CACHE_KEY);
    const n = parseSlatesInt(raw);
    if (n === null) return null;
    let uid = '', at = 0;
    try {
      const meta = JSON.parse(localStorage.getItem(SLATES_META_KEY) || 'null');
      if (meta && typeof meta === 'object') {
        uid = typeof meta.uid === 'string' ? meta.uid : '';
        at = Number(meta.at) || 0;
      }
    } catch (e) { /* 메타가 깨져 있으면 소유자 미상으로 본다 */ }
    return { n, uid, at };
  } catch (e) { return null; }
}
function readCachedSlates() {
  const c = readSlatesCache();
  return c ? c.n : null;
}
function cacheSlates(n, ownerUid) {
  const v = parseSlatesInt(n);
  if (v === null) return;
  try { localStorage.setItem(SLATES_CACHE_KEY, String(v)); } catch (e) { /* noop */ }
  try {
    if (ownerUid) localStorage.setItem(SLATES_META_KEY, JSON.stringify({ uid: String(ownerUid), at: Date.now() }));
  } catch (e) { /* noop */ }
}
function slatesDisplayKnown() { return slatesConfirmed || !!slatesProvisional || slatesFallback; }
/* v2.31 — 첫 페인트 코인 단일 소스(27차 라이브 관찰: 홈 진입 첫 스냅샷 🪙 0 → 65 깜빡임)
   - 원인: index.html 기본값 0 → app.js 부팅 renderTop()이 빈 state.progress 기준 0을 쓰고,
     Firestore 사용자 문서(progress.meta.coins)가 늦게 도착해 renderAll()이 65로 바꿔 그렸다(슬레이트 v2.22와 같은 형태).
   - 수정: 슬레이트와 같은 '서버 문서로 확인한 값 + 소유자 uid' 캐시(miyeonsi_last_coins_v1 / _meta_v1).
     ① index.html 말미 인라인 스크립트가 같은 소유자 캐시가 있으면 app.js 로드 전에 세 자리(#coinBalance·#coinBalance2·#vnCoinHud)를 그 값으로 그린다.
     ② 부팅 primeCachedCoins()가 캐시를 provisional로 잡아 두어 renderTop()이 0으로 덮지 않는다.
     ③ Firestore 문서 도착(applyUserDocSnapshot)이 값을 확정하고 캐시를 갱신한다. 다른 계정이면 캐시 폐기.
     캐시가 없는 미초기화 신규 유저만 기본값 0을 그대로 즉시 렌더한다. */
const COINS_CACHE_KEY = 'miyeonsi_last_coins_v1';
const COINS_META_KEY = 'miyeonsi_last_coins_meta_v1';
let coinsConfirmed = false;   // Firestore 문서(또는 서버 반영 변동)로 확정된 값인가
let coinsProvisional = null;  // 첫 페인트용 캐시 레코드 { n, uid, at } — 같은 소유자일 때만 사용
let coinsOwnerUid = '';       // coinsConfirmed/coinsProvisional 값의 주인 uid
function parseCoinsInt(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > SAVE_COINS_MAX) return null;
  return Math.floor(n);
}
function readCoinsCache() {
  try {
    const raw = localStorage.getItem(COINS_CACHE_KEY);
    const n = parseCoinsInt(raw);
    if (n === null) return null;
    let uid = '', at = 0;
    try {
      const meta = JSON.parse(localStorage.getItem(COINS_META_KEY) || 'null');
      if (meta && typeof meta === 'object') { uid = typeof meta.uid === 'string' ? meta.uid : ''; at = Number(meta.at) || 0; }
    } catch (e) { /* 메타가 깨져 있으면 소유자 미상으로 본다 */ }
    return { n, uid, at };
  } catch (e) { return null; }
}
function cacheCoins(n, ownerUid) {
  const v = parseCoinsInt(n);
  if (v === null) return;
  try { localStorage.setItem(COINS_CACHE_KEY, String(v)); } catch (e) { /* noop */ }
  try { if (ownerUid) localStorage.setItem(COINS_META_KEY, JSON.stringify({ uid: String(ownerUid), at: Date.now() })); } catch (e) { /* noop */ }
}
/* 화면에 그릴 코인 값 — 확정 전에는 같은 소유자 캐시, 캐시도 없으면 기본값(getMeta().coins=0) */
function coinsDisplayValue() {
  if (coinsConfirmed) return getMeta().coins;
  if (coinsProvisional) return coinsProvisional.n;
  return getMeta().coins;
}
function renderTop() {
  const t = safeTitle(state.settings?.title);
  $('headerTitle').textContent = t;
  const ht = $('heroTitle'); if (ht) ht.textContent = t;
  document.title = t;
  // v2.22 — 확인 전에는 서버 값과 다를 수 있는 숫자(99 등)를 그리지 않고 플레이스홀더를 보여 준다.
  const slateKnown = slatesDisplayKnown();
  const slateShown = slateKnown ? String(state.slates) : SLATES_PENDING_TEXT;
  const sbEl = $('slateBalance');
  if (sbEl) {
    sbEl.textContent = slateShown;
    if (slateKnown) sbEl.removeAttribute('data-pending'); else sbEl.setAttribute('data-pending', '1');
  }
  if (slatesConfirmed) cacheSlates(state.slates, slatesOwnerUid || uid || ''); // 확정된 값만 캐시에 기록
  const m = getMeta();
  const coinsShown = coinsDisplayValue(); // v2.31 — 확정 전에는 같은 소유자 캐시로 그려 0 → n 깜빡임을 막는다
  $('coinBalance').textContent = coinsShown;
  const vc = $('vnCoinHud'); if (vc) vc.textContent = coinsShown;
  const vs = $('vnSlateHud'); if (vs) vs.textContent = slateShown;
  const c2 = $('coinBalance2'); if (c2) c2.textContent = coinsShown;
  if (coinsConfirmed) cacheCoins(coinsShown, coinsOwnerUid || uid || ''); // v2.31 — 확정된 값만 캐시에 기록
  const inv = $('invSummary'); if (inv) inv.textContent = `세이브 ${m.inv.save} · 질문권 ${m.inv.question}`;
  const isc = $('invSaveCount'); if (isc) isc.textContent = m.inv.save;
  const iqc = $('invQuestionCount'); if (iqc) iqc.textContent = m.inv.question;
  const note = $('playToolNote');
  if (note) note.textContent = `🪙 코인 ${m.coins}개 · 💾 세이브 아이템 ${m.inv.save}개 · 🎟 질문권 ${m.inv.question}개 — 인게임 코인은 슬레이트와 분리된 무료 재화예요.`;
  const lb = $('limitedTitle'), lbody = $('limitedBody');
  if (lb) lb.textContent = LIMITED_NOTICE.title;
  if (lbody) lbody.textContent = LIMITED_NOTICE.body;
  const gnote = $('goodsThresholdNote'); if (gnote) gnote.textContent = GOODS_THRESHOLDS_NOTE;
}

function renderTabs() {
  // v2.16 — 4대메뉴 활성 + 그룹별 서브탭(스토리|도감 · 보이스 샵|굿즈샵) 표시/활성
  const tab = MAIN_TAB_OF_VIEW[currentView] || '';
  document.querySelectorAll('.main-tab').forEach(b => b.classList.toggle('active', !!tab && b.dataset.view === tab));
  const grp = SUB_GROUP_OF_VIEW[currentView] || '';
  const sub = $('mainSubtabs');
  if (sub) sub.hidden = !grp;
  document.querySelectorAll('.main-subtab-group').forEach(g => { g.hidden = g.dataset.group !== grp; });
  const subKey = SUB_TAB_OF_VIEW[currentView] || '';
  document.querySelectorAll('.main-subtab').forEach(b => {
    const on = !!grp && b.dataset.view === subKey;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
/* ---------- v2.13 루트 입장 상태 — 이미 플레이한 루트는 슬레이트를 다시 묻지 않는다 ----------
   '입장 완료'(unlocks.routes)이거나 진행·열람·세이브 기록이 남아 있는 루트는 이미 열린 루트로 본다.
   상태가 잠깐 비거나 세이브를 불러온 경우에도 "처음 열려면 슬레이트가 필요해요" 모달·차감이 뜨지 않도록 자가 치유한다. */
function routeOpenedByHistory(cid) {
  if (!cid || !hasStory(cid)) return false;
  const story = storyOf(cid);
  const p = state.progress && state.progress[cid];
  if (isPlainObj(p) && isStorySceneId(cid, p.scene)) {
    if (p.scene !== story.start) return true;
    if (Math.max(0, Math.floor(Number(p.line) || 0)) > 0) return true;
    if (Number(p.aff) !== 20) return true;
    if (p.ended || p.endingId) return true;
    if (p.flags && Object.keys(p.flags).length) return true;
    if (p.hiddenRoll && Object.keys(p.hiddenRoll).length) return true;
  }
  // 저장 슬롯(서버 progress.meta.saves)에 기록이 남은 루트도 플레이한 루트 (브라우저 localStorage는 uid와 무관하므로 근거로 쓰지 않는다)
  for (let i = 1; i <= MAX_SAVE_SLOTS; i++) { if (getSaveSlot(cid, i)) return true; }
  return false;
}
function healRouteUnlock(cid) {
  if (!cid || !hasStory(cid)) return false;
  if (!userHydrated) return false; // 서버 문서를 받기 전엔 해금 기록을 만들지 않는다 (빈 상태로 서버 진행을 덮어쓰는 사고 방지)
  if (state.unlocks && state.unlocks.routes && state.unlocks.routes[cid]) return false;
  if (!routeOpenedByHistory(cid)) return false;
  state.unlocks = { ...(state.unlocks || emptyUnlocks()), routes: { ...((state.unlocks && state.unlocks.routes) || {}), [cid]: true } };
  saveProgress();
  return true;
}
function routeUnlocked(cid) {
  if (state.unlocks && state.unlocks.routes && state.unlocks.routes[cid]) return true;
  return healRouteUnlock(cid);
}
function switchView(name) {
  // v2.15 — 고객센터 통합: entry(스트리머 입점안내) · feedback(제보·게시판) 진입은 support 미니 탭으로 연결
  if (name === 'feedback' || name === 'entry') { supportTab = name; name = 'support'; }
  if (!VIEW_IDS[name]) name = 'home';
  const prevView = currentView;
  // 루트 입장 가드 — 미해금 캐릭터의 Ch.1-1 진입을 막고 홈으로 안전 복귀시킨 뒤 입장 확인 모달을 띄운다
  let blockedRouteChar = null;
  let hydrationWait = false;
  if (name === 'play') {
    const cc = getChar(activeCharId);
    if (cc && hasStory(cc.id) && !routeUnlocked(cc.id)) {
      if (uid && !userHydrated) {
        // v2.13 — 사용자 문서(루트 해금·진행)를 아직 받지 못한 순간엔 미해금으로 단정하지 않는다.
        // 문서가 도착하면 flushPendingPlay()가 이어서 입장시킨다.
        pendingPlayRequest = true; hydrationWait = true;
      } else {
        blockedRouteChar = cc;
      }
      name = 'home';
    }
  }
  if (name !== prevView) clearToast(); // v2.13 — 화면을 옮기면 이전 화면의 토스트를 즉시 정리
  if (hydrationWait) toast('기록을 불러오는 중이에요. 잠시만 기다려 주세요.');
  if (name !== 'shop') lastView = name;
  if (name !== 'play') { resetVnTransient(); vnAudio.setActive(false); vnLastBgmKind = ''; hideSoundCaption(); } // v2.25 — 플레이 이탈 시 사운드 캐녕·BGM 무드 기억 정리 (v2.34 sceneStampKey는 유지 → 같은 장면 이어하기 재진입 시 스탬프 중복 억제)
  currentView = name;
  // v2.31 — 홈·스토리에서 플레이로 막 들어온 첫 렌더에 챕터 타이틀 카드를 허용(새 챕터를 처음 여는 순간에만)
  if (name === 'play' && prevView !== 'play') playEnteredJustNow = true;
  // 첫 스토리 입장 시 노말 카드 「첫 만남」 자동 해금 (첫 만남 장면 도달 연동)
  if (name === 'play') {
    const cc = getChar(activeCharId);
    if (cc && hasStory(cc.id) && routeUnlocked(cc.id) && !hasCard(cardPrefix(cc.id) + 'n1')) {
      const got = grantCards([cardPrefix(cc.id) + 'n1']);
      if (got.length) { toast(`노말 카드 「${got[0].name}」 해금`); saveProgress(); }
    }
  }
  Object.keys(VIEW_IDS).forEach(k => $('view' + k.charAt(0).toUpperCase() + k.slice(1))?.classList.toggle('active', k === name));
  renderTabs();
  renderAll();
  if (blockedRouteChar) {
    if (uid) startStoryFromHome();
    else toast('연결 중이에요. 잠시 후 다시 시도해 주세요.');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderAll() {
  renderTop();
  renderTabs();
  if (currentView === 'home') renderHome();
  else if (currentView === 'story') renderStoryHub();
  else if (currentView === 'play') renderPlay();
  else if (currentView === 'collection') renderCollection();
  else if (currentView === 'voice') renderVoice();
  else if (currentView === 'goods') renderGoods();
  else if (currentView === 'support') renderSupport();
  else if (currentView === 'shop') renderShop();
  maybeShowV2Notice();
}

/* ---------- 렌더: 홈 ---------- */
/* 홈 히어로 — 현재 선택된 캐릭터(activeCharId)에 맞춰 배경·일러스트·문구를 바꾼다 */
const HERO_COPY = {
  haru: {
    bg: `assets/bg-campus.webp?v=${BG_V}`, bgAlt: '하늘색과 연분홍 스튜디오 배경',
    char: `assets/dj-haru-secret.webp?v=${GEUKYA_V}`,
    desc: ROUTE_META.haru.desc
  },
  kyodol: {
    bg: `assets/bg-autumn-library.webp?v=${BG_V}`, bgAlt: '가을 햇살이 드는 도서관 배경',
    char: `assets/kyodol-default.webp?v=${KYODOL_V}`,
    desc: ROUTE_META.kyodol.desc
  }
};
/* ============================================================
   v2.35 — 「타이틀 리액트」: 홈 히어로가 클리어 기록(meta.endings)에 반응한다
   - 새 이미지 0 · 텍스트·CSS만. 루트 엔딩 16(극야 8 · 쿄돌 8) + 히든 에필로그 1 = 17.
   - 0/17이면 숨김(초기 화면 군더더기 0) · TRUE 달성 시 골드 · 전종에 가까울수록 톤 상승.
   ============================================================ */
const TITLE_REACT_TOTAL = 17;
function titleReactRecord() {
  const got = getMeta().endings || {};
  let count = 0, trueDone = false;
  ['haru', 'kyodol'].forEach(cid => {
    endingsOf(cid).forEach(e => {
      if (!got[e.id]) return;
      count += 1;
      if (e.rank === 'TRUE') trueDone = true;
    });
  });
  EPILOGUE_ENDINGS.forEach(e => { if (got[e.id]) count += 1; });
  return { count, total: TITLE_REACT_TOTAL, trueDone, all: count >= TITLE_REACT_TOTAL };
}
/* 상태별 배지 톤·문구 — 0: 숨김 / 1~16: tier 1~4 점점 올라감 / TRUE: is-true 골드 / 17: is-max 최고 골드 */
function titleReactOf(rec) {
  const r = rec || titleReactRecord();
  const out = { show: false, tone: '', tier: 0, text: '', count: r.count, total: r.total };
  if (r.count <= 0) return out;
  out.show = true;
  if (r.all) { out.tone = 'is-max'; out.tier = 4; out.text = `✦ 열일곱 개의 밤을 다 모았어요 · ${r.total}/${r.total}`; }
  else if (r.trueDone) { out.tone = 'is-true'; out.tier = 4; out.text = `✦ 진실에 닿은 밤 · ${r.count}/${r.total}`; }
  else {
    out.tier = r.count >= 13 ? 4 : r.count >= 9 ? 3 : r.count >= 5 ? 2 : 1;
    out.tone = 'tier-' + out.tier;
    out.text = `✦ 엔딩 ${r.count}종 수집 · 다시 밤 10시로 돌아왔어요`;
  }
  return out;
}
function renderHomeTitleReact() {
  const el = $('homeTitleReact'); if (!el) return;
  const r = titleReactOf();
  el.className = 'hero-title-react' + (r.show ? ' ' + r.tone : '');
  el.dataset.tier = String(r.tier);
  el.textContent = r.show ? r.text : '';
  el.hidden = !r.show;
}
function renderHero() {
  const c = getChar(activeCharId) || getChar('haru');
  if (!c) return;
  const h = HERO_COPY[c.id] || HERO_COPY.haru;
  const bg = $('heroBg'), hc = $('heroChar'), desc = $('heroDesc');
  if (bg) { if (bg.getAttribute('src') !== h.bg) bg.src = h.bg; bg.alt = h.bgAlt; }
  if (hc) { if (hc.getAttribute('src') !== h.char) hc.src = h.char; hc.alt = c.name || ''; }
  if (desc) desc.textContent = h.desc;
  // v2.17 — 「이야기 시작 ▶」 아래 시작 루트명 병기(활성 캐릭터 기준 · 14차 점검)
  const rn = $('heroRouteName');
  if (rn) rn.textContent = `${c.name} · ${routeMetaOf(c.id).label}`;
  renderHomeTitleReact(); // v2.35 — 타이틀 리액트(클리어 기록에 반응하는 히어로 상태 배지)
}
function renderHome() {
  renderHero();
  renderClearBoard();
  renderMbti();
  renderCharGrid();
  setWorkUI(!!jobTimer, 0);
  const m = getMeta();
  $('coinBalance2').textContent = coinsDisplayValue(); // v2.31 — 첫 페인트 캐시 값과 같은 단일 소스
  $('invSummary').textContent = `세이브 ${m.inv.save} · 질문권 ${m.inv.question}`;
  $('limitedBody').textContent = LIMITED_NOTICE.body;
}

function renderMbti() {
  const m = getMeta();
  const mc = getChar(activeCharId) || { name: '극야' };
  const cmbti = charMbtiOf(activeCharId);
  const c = compatOf(m.mbti, activeCharId);
  const charNote = $('mbtiCharNote'); if (charNote) charNote.textContent = `${mc.name}의 MBTI는 ${cmbti}`;
  const cur = $('mbtiCurrent');
  if (m.mbti) {
    cur.innerHTML = `<span class="mbti-big">${esc(m.mbti)}</span>${compatChipHTML(m.mbti)}<span class="muted" style="flex-basis:100%;">${esc(c.desc)}</span>`;
  } else {
    cur.innerHTML = `<span class="mbti-big" style="color:var(--ink-soft);">MBTI 미선택</span><span class="compat-chip compat-미설정">상성 미판정</span><span class="muted" style="flex-basis:100%;">16개 MBTI 중 하나를 고르면 ${esc(mc.name)}(${cmbti})와의 상성이 실시간으로 판정돼요. (최초 선택 무료)</span>`;
  }
  const grid = $('mbtiGrid');
  grid.innerHTML = '';
  MBTI_LIST.forEach(t => {
    const cc = compatOf(t, activeCharId);
    const b = document.createElement('button');
    b.className = 'mbti-btn' + (cc.diff === '쉬움' ? ' pref' : cc.diff === '어려움' ? ' avoid' : '') + (m.mbti === t ? ' selected' : '');
    b.textContent = t;
    b.onclick = () => selectMbti(t);
    grid.appendChild(b);
  });
  const left = Math.max(0, MBTI_CHANGE_MAX - m.mbtiChanges);
  $('mbtiHint').textContent = `MBTI 변경은 최대 ${MBTI_CHANGE_MAX}회 · 회당 슬레이트 ${MBTI_CHANGE_COST}개 소모 (프로토타입 예시값) · 남은 변경 ${left}회${m.mbti ? ` · 사용 ${m.mbtiChanges}/${MBTI_CHANGE_MAX}` : ''}\n쉬운 상성(선호): 호감도 획득 ↑ / 히든 엔딩 확률 ↓ · 어려운 상성(혐오): 호감도 획득 ↓ / 고등급 일러스트 확률 ↑`;
}

function renderCharGrid() {
  $('charCountLabel').textContent = `현재 ${state.chars.length}명`;
  const grid = $('charGrid');
  grid.innerHTML = '';
  state.chars.forEach(c => {
    const unlocked = routeUnlocked(c.id); // v2.13 — 홈 표시와 스토리 탭 가드가 같은 판정(입장 완료·플레이 기록 자가 치유)을 쓴다
    const cc = charCopyOf(c);
    const card = document.createElement('article');
    card.className = 'char-card';
    card.innerHTML = `
      <div class="char-thumb">
        <img src="${esc(geukyaV(c.avatar) || DEFAULT_AVATAR)}" alt="${esc(c.name)}">
        <span class="char-tag">${esc(routeMetaOf(c.id).label)}</span>
        <span class="char-status ${unlocked ? 'unlocked' : ''}">${unlocked ? '입장 완료' : `슬레이트 ${c.entryCost ?? 1}개`}</span>
      </div>
      <div class="char-body">
        <div class="char-name-row"><h3 class="char-name">${esc(c.name)}</h3><span class="char-role">${esc(cc.role || routeMetaOf(c.id).sub)}</span></div>
        <p class="char-desc">${esc(cc.description)}</p>
        <div class="char-quote">"${esc(cc.quote)}"</div>
        <button class="char-cta">${unlocked ? '이야기 이어가기 ▶' : `슬레이트 ${c.entryCost ?? 1}개로 입장하기`}</button>
      </div>`;
    card.addEventListener('click', () => { activeCharId = c.id; startStoryFromHome(); });
    grid.appendChild(card);
  });
}

/* v2.27 — 쿄돌 프로필 · 설정 시트 팝업 제거. 설정 요소(렌즈·사탕·노래방·좋아함/싫어함·말투·성격 등)는 story-kyodol.js·pov.js 대사·속마음·지문으로 흡수 */

/* ---------- v2.9 홈 클리어 누적 보드 (백로그 #65 · Cinderella Phenomenon / Butterfly Soup) ----------
   라우트별 초상(기존 교복 표정 컷 재사용)·누적 클리어 횟수(meta.clears)·엔딩 랭크 배지(TRUE/GOOD/히든/노말/배드)를 홈에 모아 보여 준다.
   GOOD 이상(히든 포함)을 한 번이라도 마치면 카드 테두리가 금빛으로 채워진다. 신규 이미지 0건. */
const CLEAR_BADGES = [
  { key: 'TRUE', label: 'TRUE', icon: '💗' },
  { key: 'GOOD', label: 'GOOD', icon: '✨' },
  { key: 'HIDDEN', label: '히든', icon: '🔍' },
  { key: 'NORMAL', label: '노말', icon: '🌤️' },
  { key: 'BAD', label: '배드', icon: '🌧️' }
];
function clearBoardOf(cid) {
  const list = endingsOf(cid);
  const got = getMeta().endings || {};
  const cnt = endingCountOf(cid);
  const clears = clearCountOf(cid);
  const ranks = CLEAR_BADGES.map(b => {
    const all = list.filter(e => e.rank === b.key);
    const n = all.filter(e => got[e.id]).length;
    return { key: b.key, label: b.label, icon: b.icon, total: all.length, got: n, on: n > 0 };
  });
  const best = ['TRUE', 'GOOD', 'HIDDEN', 'NORMAL', 'BAD'].find(r => ranks.some(x => x.key === r && x.on)) || '';
  const goodCleared = ranks.some(x => (x.key === 'TRUE' || x.key === 'GOOD' || x.key === 'HIDDEN') && x.on);
  const ch = getChar(cid) || {};
  return { cid, name: ch.name || cid, avatar: geukyaV(ch.avatar) || DEFAULT_AVATAR, clears, count: cnt, ranks, best, goodCleared };
}
function renderClearBoard() {
  const grid = $('clearGrid'); if (!grid) return;
  const chars = state.chars.filter(c => hasStory(c.id));
  let totalClears = 0, totalGot = 0, totalEnds = 0;
  grid.innerHTML = '';
  chars.forEach(c => {
    const b = clearBoardOf(c.id);
    totalClears += b.clears; totalGot += b.count.got; totalEnds += b.count.total;
    const badges = b.ranks.map(r => `<span class="clear-badge${r.on ? ' on' : ''} ${r.key.toLowerCase()}" aria-label="${esc(r.label)} ${r.got}/${r.total}${r.on ? ' 달성' : ' 미달성'}">${r.on ? r.icon : '·'} ${esc(r.label)}${r.total > 1 ? ` ${r.got}/${r.total}` : ''}</span>`).join('');
    const status = b.clears > 0 ? (b.best ? `최고 ${b.best}` : '') : '아직 클리어 전';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'clear-card' + (b.clears > 0 ? ' cleared' : '') + (b.goodCleared ? ' good' : '') + (activeCharId === c.id ? ' active' : '');
    btn.dataset.clearChar = c.id;
    btn.setAttribute('aria-label', `${b.name} 클리어 누적 — 누적 ${b.clears}회 · 엔딩 ${b.count.got}/${b.count.total} · ${status}`);
    btn.innerHTML = `
      <span class="clear-portrait"><img src="${esc(b.avatar)}" alt="${esc(b.name)}"></span>
      <span class="clear-main">
        <span class="clear-name-row"><b class="clear-name">${esc(b.name)}</b><span class="clear-route">${esc(routeMetaOf(c.id).label)}</span><span class="clear-count">누적 ${b.clears}회</span></span>
        <span class="clear-seen">엔딩 ${b.count.got} / ${b.count.total} · ${b.count.pct}% · ${esc(status)}</span>
        <span class="clear-badges">${badges}</span>
      </span>`;
    btn.addEventListener('click', () => {
      if (activeCharId !== c.id) { activeCharId = c.id; renderAll(); toast(`${b.name} 루트를 홈 대표로 선택했어요.`); }
    });
    grid.appendChild(btn);
  });
  const note = $('clearTotalNote');
  if (note) note.textContent = totalClears > 0 ? `누적 클리어 ${totalClears}회 · 엔딩 ${totalGot} / ${totalEnds}` : `엔딩 ${totalGot} / ${totalEnds} · 첫 클리어를 기다리는 중`;
}

/* ---------- v2.16 스토리 허브 (#215) — 4대메뉴 [스토리]의 기본 서브탭 화면 ----------
   서브탭 [스토리]는 이 허브, [도감]은 viewCollection. 루트별 진행 상태와 이어하기/입장 버튼을 보여 준다. */
function renderStoryHub() {
  const grid = $('storyHubGrid'); if (!grid) return;
  grid.innerHTML = '';
  state.chars.filter(c => hasStory(c.id)).forEach(c => {
    const cc = charCopyOf(c);
    const p = ensureProg(c.id);
    const story = storyOf(c.id);
    const scId = story.scenes[p.scene] ? p.scene : story.start;
    const seq = sceneInfoOf(c.id).seq || [];
    const idx = Math.max(0, seq.indexOf(scId));
    const pct = p.ended ? 100 : Math.max(4, Math.min(100, Math.round(((idx + 1) / Math.max(1, seq.length)) * 100)));
    const tier = getAffectionTier(p.aff);
    const unlocked = routeUnlocked(c.id);
    const card = document.createElement('article');
    card.className = 'story-hub-card' + (activeCharId === c.id ? ' active' : '');
    card.innerHTML = `
      <div class="shc-top">
        <img src="${esc(geukyaV(c.avatar) || DEFAULT_AVATAR)}" alt="${esc(c.name)}">
        <div><h4>${esc(c.name)}</h4><span>${esc(routeMetaOf(c.id).label)} · ${esc(cc.role || routeMetaOf(c.id).sub)}</span></div>
      </div>
      <p class="shc-state">${p.ended ? `엔딩 완료 · ${esc(sceneLabelOf(c.id, scId))}` : `${unlocked ? '진행 중' : '아직 시작 전'} · ${esc(sceneLabelOf(c.id, scId))}`}<br>${p.ended ? `최종 호감도 ${p.aff}` : `호감도 ${p.aff} · ${esc(tier.mark)} ${esc(tier.name)}`}</p>
      <div class="shc-progress"><i style="width:${pct}%"></i></div>
      <div class="shc-actions">
        <button class="btn sm" type="button" data-hub-go="${esc(c.id)}">${unlocked ? (p.ended ? '다시 보기 ▶' : '이어하기 ▶') : `슬레이트 ${c.entryCost ?? 1}개로 입장하기`}</button>
        <button class="btn sm ghost" type="button" data-hub-collection="${esc(c.id)}">📚 도감</button>
      </div>`;
    card.querySelector('[data-hub-go]').onclick = () => { activeCharId = c.id; startStoryFromHome(); };
    card.querySelector('[data-hub-collection]').onclick = () => { activeCharId = c.id; collectionCharId = c.id; collectionTab = 'endings'; switchView('collection'); };
    grid.appendChild(card);
  });
}

/* ---------- 렌더: 스토리 플레이 ---------- */
function renderPlay() {
  const c = getChar(activeCharId);
  if (!c) return;
  // 방어 가드: 루트 미해금 상태로 플레이 화면에 들어오지 않는다 (홈으로 안전 복귀)
  if (hasStory(c.id) && !routeUnlocked(c.id)) { switchView('home'); return; }
  $('playCharHeader').textContent = `${c.name} · ${routeMetaOf(c.id).label}`;
  renderStory(c);
  setWorkUI(!!jobTimer, 0);
  const m = getMeta();
  $('playToolNote').textContent = `🪙 코인 ${m.coins}개 · 💾 세이브 아이템 ${m.inv.save}개 · 🎟 질문권 ${m.inv.question}개 — 인게임 코인은 슬레이트와 분리된 무료 재화예요.`;
}

/* v2.15 — 몰입 모드: HUD에서 접은 장면 정보(챕터·시간·장소·주파수·상성·코인·슬레이트)를 ≡ 메뉴 상단에 모아 보여 준다 */
function updateDrawerSceneInfo() {
  const box = $('drawerSceneInfo'); if (!box) return;
  const ch = $('chapterChip')?.textContent || '';
  const tm = $('sceneTimeChip')?.textContent || '';
  const pl = $('sceneLabel')?.textContent || '';
  const rf = $('radioFreqChip');
  const radio = rf && !rf.hidden ? `📻 ${$('rfMhz')?.textContent || '10.0'} MHz · ${$('rfStatus')?.textContent || ''}` : '';
  const compat = $('compatChip')?.textContent || '';
  const m = getMeta();
  // v2.31 — 관찰 단서 카운터(현재 루트 전용 · n/전체)를 드로어 장면 정보에도 함께 보여 준다(모바일 HUD 칩의 짝)
  const cidD = activeCharId;
  const cgD = hasStory(cidD) ? clueProgressOf(cidD, ensureProg(cidD)) : { got: 0, total: 0 };
  // v2.41 — 7일 카운트다운 헤더(현재 장에서 파생한 남은 날 · 순수 조회 · 모바일 HUD 대체 표시)
  const pD = hasStory(cidD) ? (state.progress && state.progress[cidD]) : null;
  const scD = pD ? storyOf(cidD).scenes[pD.scene] : null;
  const wcD = weekCountdownOf(scD);
  box.innerHTML = `
    ${ch ? `<div class="ds-chapter">${esc(ch)}</div>` : ''}
    ${(tm || pl) ? `<div class="ds-meta">${esc([tm, pl].filter(Boolean).join(' · '))}</div>` : ''}
    ${wcD ? `<div class="ds-meta">⌛ 7일 카운트다운 · ${esc(wcD.dayLabel)} · ${esc(wcD.label)}</div>` : ''}
    ${radio ? `<div class="ds-meta">${esc(radio)}</div>` : ''}
    ${cgD.total ? `<div class="ds-meta">📓 관찰 단서 <b>${cgD.got}</b> / ${cgD.total}</div>` : ''}
    <div class="ds-meta">${esc(compat)} · 🪙 코인 <b>${coinsDisplayValue()}</b> · 🎟 슬레이트 <b>${state.slates}</b></div>`;
}
/* ---------- v2.16 — 캐릭터 퍼스널컬러 화면 전체 톤 (#215) ----------
   극야(haru)=시안·블루 #5cb8f5 계열 · 쿄돌(kyodol)=웜 골드·단풍 #f4a43a 계열.
   --accent · --accent-soft · --accent-glow · --box-border 를 #viewPlay에 덮어써
   대사창 테두리·화자 배지·호감도 게이지·선택지 hover/강조·드로어 포인트가 함께 바뀜. */
const PERSONA_ACCENT = {
  haru:   { accent: '#5cb8f5', accent2: '#a6dcff', accentText: '#a8dcff', soft: 'rgba(92, 184, 245, 0.22)', glow: 'rgba(92, 184, 245, 0.42)', border: 'rgba(120, 200, 255, 0.62)' },
  kyodol: { accent: '#f4a43a', accent2: '#ffd28a', accentText: '#ffd28a', soft: 'rgba(244, 164, 58, 0.22)', glow: 'rgba(244, 164, 58, 0.42)', border: 'rgba(255, 196, 120, 0.62)' }
};
/* 화자의 퍼스널컬러 캐릭터: 극야/쿄돌 이름이 오면 그 캐릭터, '나'·'나레이터'·버 값이면 현재 루트 */
function personaAccentChar(who, routeId) {
  const w = String(who || '').trim();
  const haruName = getChar('haru')?.name || '극야';
  const kyoName = getChar('kyodol')?.name || '쿄돌';
  if (w && w === haruName) return 'haru';
  if (w && w === kyoName) return 'kyodol';
  return PERSONA_ACCENT[routeId] ? routeId : 'haru';
}
function applyPersonaAccent(charId) {
  const root = $('viewPlay'); if (!root) return;
  const key = PERSONA_ACCENT[charId] ? charId : 'haru';
  const a = PERSONA_ACCENT[key];
  root.style.setProperty('--accent', a.accent);
  root.style.setProperty('--accent-2', a.accent2);
  root.style.setProperty('--accent-text', a.accentText);
  root.style.setProperty('--accent-soft', a.soft);
  root.style.setProperty('--accent-glow', a.glow);
  root.style.setProperty('--box-border', a.border);
  root.dataset.persona = key;
  const stage = $('stageBox'); if (stage) stage.dataset.persona = key;
}

/* ---------- v2.32 — 주요 선택지 앞 주인공 속마음 훅 1줄(29회차 누적 후보 · 27차 보너스) ----------
   타이머가 걸린 하이라이트 선택지(실제 timer: 7 장면 — 극야 g2_4·g3_1·g7_2 · 쿄돌 k6_1·k7_2)와
   주요 분기·최종 선택지(g4_1·g5_5·g6_5·g7_4 · k4_1·k5_5·k6_4·k7_4)가 열리기 직전, 선택지 상단
   (#choiceHook · 타이머/범례 위)에 주인공 1인칭 속마음 한 줄을 은은하게 보여 준다.
   정답·호감도 힌트가 아니라 “숨 고르기” 한 줄 — 주인공의 평서 내면 목소리(반말)로만 쓴다. */
const CHOICE_HOOKS = {
  'haru|g2_4': '숨 한 번 고르자. 지금 말이 오래 남을 것 같다.',
  'haru|g3_1': '빗소리만 크다. 지금 입을 열면 다 들릴 텐데.',
  'haru|g4_1': '들킨 건 그쪽인데, 왜 내가 더 조심스러울까.',
  'haru|g5_5': '도서관 열람실이라니. 선배 얼굴을 보며 물어야겠다.',
  'haru|g6_5': '12분의 첫 줄이다. 천천히, 숨부터 고르자.',
  'haru|g7_2': '재생 버튼이 유난히 멀다. 손끝이 먼저 떨린다.',
  'haru|g7_4': '이 한 마디로 결판이 난다. 후회 없이, 솔직하게.',
  'kyodol|k4_1': '지우다 만 이름이 남았다. 무슨 말부터 꺼낼까.',
  'kyodol|k5_5': '두 이름이 나란히 적혔다. 다음 말은 조심하자.',
  'kyodol|k6_1': '열두 칸의 어둠이다. 서두르면 안 보일 것 같다.',
  'kyodol|k6_4': '이 한 문장이 3년을 끝맺는다. 가볍게 못 고른다.',
  'kyodol|k7_2': '울컥할 것 같다. 지금은 손이 먼저 움직인다.',
  'kyodol|k7_4': '쌓아 온 것들이 이 한 마디에 걸렸다. 솔직해지자.'
};
function choiceHookOf(cid, scId) { return CHOICE_HOOKS[`${cid}|${scId}`] || ''; }
function hideChoiceHook() {
  const el = $('choiceHook'); if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
  el.innerHTML = '';
  el.dataset.key = '';
}
function applyChoiceHook(cid, scId, li, on) {
  const el = $('choiceHook'); if (!el) return;
  const text = on ? choiceHookOf(cid, scId) : '';
  if (!text) { if (!el.hidden || el.innerHTML) hideChoiceHook(); else el.dataset.key = ''; return; }
  const key = `${cid}|${scId}|${li}`;
  if (el.dataset.key === key && !el.hidden) return; // 같은 줄을 다시 그릴 때는 페이드를 다시 돌리지 않는다
  el.dataset.key = key;
  el.innerHTML = `<span class="chk-ic" aria-hidden="true">💭</span><span class="chk-text">${esc(text)}</span>`;
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
/* ---------- v2.33 — '다시 살펴보기' (30회차 · 『Nine years』 '다시 살펴보기' 루프 선택지 이식) ----------
   단서·기억 체크 장면에서 이미 지나온 정보를 진행·호감도·플래그 변화 없이 다시 열람하는 읽기 전용 보조 버튼.
   - 기억 체크 장면(sc.memoryCheck · sc.deduce): 선택지가 열린 마지막 줄에서 그 추리 대상의 단서 3칸
     (이미 얻은 단서만 라벨 표시 · 아직 못 얻은 칸은 '아직 발견하지 못한 단서')과 확정 문구(TARGET_CONFIRMED)를 보여 준다.
   - 일반 단서 장면: 이 장면에서 지금까지 얻은 단서(줄 · 선택지)를 ● 라벨 + 경로(씬 관찰/직접 관찰)로 보여 준다.
   - 어떤 저장 값도 쓰지 않는다(acquireClue · applyAff · flags 변경 0) — 순수 조회. 정답·힌트를 새로 알려 주지 않는다.
   - 버튼은 .vn-bottom 첫 자리(선택지·대사창 위)에 작게 우측 정렬 · 패널은 줄/장면이 바뀌면 접힌 상태로 돌아간다. */
let recheckOpenKey = '';
function hideRecheck() {
  recheckOpenKey = '';
  const wrap = $('recheckWrap'), btn = $('recheckBtn'), panel = $('recheckPanel');
  if (wrap) wrap.hidden = true;
  if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.dataset.key = ''; }
  if (panel) { panel.hidden = true; panel.innerHTML = ''; panel.dataset.key = ''; }
}
/* v2.33 — 패널만 접는다(버튼은 유지) — 선택지 조건 툴팁 바(showChoiceCondTip)가 뜼을 때 겹침 방지 */
function collapseRecheckPanel() {
  if (!recheckOpenKey) return;
  recheckOpenKey = '';
  const btn = $('recheckBtn'), panel = $('recheckPanel');
  if (panel) panel.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function recheckRowsOf(cid, sc, lines, li, p) {
  if (!sc || !p) return null;
  const cat = clueCatalogOf(cid);
  if (sc.memoryCheck && sc.deduce) {
    const t = sc.deduce;
    const d = DEDUCTIONS[t];
    if (!d) return null;
    const rows = [1, 2, 3].map(n => {
      const id = `${t}-${n}`;
      const got = hasClue(p, id);
      const c = cat[id] || {};
      return { got, label: got ? (c.label || '관찰 단서') : '아직 발견하지 못한 단서', via: got ? (c.via === 'choice' ? '직접 관찰' : '씬 관찰') : '' };
    });
    const confirmed = deduced(cid, t) ? (TARGET_CONFIRMED[t] || '') : '';
    return { kind: 'memory', title: `기억 체크 · ${d.title}`, sub: `단서 ${rows.filter(r => r.got).length}/3`, rows, confirmed };
  }
  const rows = [];
  const add = (clue) => {
    if (!clue || !clue.id || !hasClue(p, clue.id) || rows.some(r => r.id === clue.id)) return;
    const c = cat[clue.id] || {};
    rows.push({ id: clue.id, got: true, label: clue.label || c.label || '관찰 단서', via: (clue.via || c.via) === 'choice' ? '직접 관찰' : '씬 관찰' });
  };
  const arr = Array.isArray(lines) ? lines : [];
  const upto = Math.min(Math.max(0, Number(li) || 0), Math.max(0, arr.length - 1));
  for (let i = 0; i <= upto; i++) add(arr[i] && arr[i].clue);
  sceneChoices(sc, cid).forEach(ch => { if (ch) add(ch.clue); });
  if (!rows.length) return null;
  return { kind: 'clue', title: '이 장면의 관찰 단서', sub: `${rows.length}개`, rows, confirmed: '' };
}
function renderRecheckPanelHtml(info) {
  const rows = info.rows.map(r => `<li class="rc-row${r.got ? ' got' : ' missing'}"><span class="rc-dot" aria-hidden="true">${r.got ? '●' : '○'}</span><span class="rc-txt">${esc(r.label)}</span>${r.via ? `<span class="rc-via">${esc(r.via)}</span>` : ''}</li>`).join('');
  return `<div class="rc-head"><span class="rc-title">${esc(info.title)}</span>${info.sub ? `<span class="rc-sub">${esc(info.sub)}</span>` : ''}</div><ul class="rc-rows">${rows}</ul>${info.confirmed ? `<div class="rc-confirmed">📌 ${esc(info.confirmed)}</div>` : ''}<div class="rc-foot">이미 지나온 기록만 다시 보여요 · 진행·호감도 변화 없음</div>`;
}
function applyRecheck(cid, scId, sc, lines, li, p, on) {
  const wrap = $('recheckWrap'), btn = $('recheckBtn'), panel = $('recheckPanel');
  if (!wrap || !btn || !panel) return;
  const info = on ? recheckRowsOf(cid, sc, lines, li, p) : null;
  if (!info) { hideRecheck(); return; }
  const key = `${cid}|${scId}|${li}|${info.kind}`;
  wrap.hidden = false;
  btn.dataset.key = key;
  if (panel.dataset.key !== key) {
    recheckOpenKey = ''; // 새 줄·장면에서는 패널을 접힌 상태로 시작한다
    panel.dataset.key = key;
    panel.innerHTML = renderRecheckPanelHtml(info);
  }
  const open = recheckOpenKey === key;
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  const label = btn.querySelector('.rc-label');
  if (label) label.textContent = info.kind === 'memory' ? '다시 살펴보기 · 기억 체크 단서' : '다시 살펴보기 · 이 장면의 단서';
  btn.onclick = (ev) => {
    if (ev && ev.stopPropagation) ev.stopPropagation(); // 대사창 클릭(진행)으로 번지지 않는다
    recheckOpenKey = (recheckOpenKey === key) ? '' : key;
    const nowOpen = recheckOpenKey === key;
    panel.hidden = !nowOpen;
    btn.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
    if (nowOpen) hideChoiceCondTip(); // 조건 툴팁 바가 패널과 겹치지 않게 정리
  };
}

/* ---------- v2.36 — 「다음 장면 예고 줄」 (32회차 아사 『go back (고백)』 $0 이식) ----------
   장의 마지막 줄(다음 장·씬 경계 씬 또는 엔딩 직전 줄)에서 대사창 하단 왼쪽에 다음 장면을 작고 은은하게 한 줄 예고한다.
   - 다음 장이 바뀌는 경계 씬: `다음 · 제2회 0호 테이프` (다음 장면의 장 제목)
   - 같은 장의 최종 선택 장면으로 이어질 때: `다음 · 최종 선택`
   - 이 장면이 엔딩이거나 최종 선택 장면이면: `다음 · 엔딩`
   스포일러 없이 다음 장/장면 이름만 보여 주며 진행·호감도·flags를 바꾸지 않는다(순수 조회 · pointer-events:none).
   장면 전환 카드·챕터 카드(새 장면 첫 줄에 1.3초)와는 시점이 겹치지 않는다 — 이 줄은 장의 마지막 줄에만 뜬다. */
function nextChapterLabelOf(sc) {
  const raw = String((sc && sc.title) || '').trim();
  const i = raw.indexOf(' · ');
  return i >= 0 ? `${raw.slice(0, i)} ${raw.slice(i + 3).trim()}` : raw;
}
function nextScenePreviewOf(cid, sc) {
  if (!sc || typeof sc !== 'object') return '';
  const story = storyOf(cid);
  if (!story || !story.scenes) return ''; // 스토리 없는 캐릭터
  if (sc.ending) return '다음 · 엔딩'; // 이 장면이 곧 엔딩(배드 엔딩 직전 마지막 줄)
  const scenes = story.scenes;
  const exits = [];
  if (sc.next) exits.push(sc.next);
  (sc.choices || []).forEach(ch => { if (ch && ch.next) exits.push(ch.next); });
  const nextIds = [...new Set(exits)].filter(id => scenes[id]);
  if (!nextIds.length) return (Array.isArray(sc.choices) && sc.choices.length) ? '다음 · 엔딩' : ''; // 최종 선택 장면 → 엔딩
  const curCh = sc.ch || '';
  const nextScenes = nextIds.map(id => scenes[id]);
  const other = nextScenes.find(ns => (ns.ch || '') && (ns.ch || '') !== curCh);
  if (other) return `다음 · ${nextChapterLabelOf(other)}`; // 장 경계 — 다음 장 제목
  const ns = nextScenes[0];
  const finalChoice = ns && !ns.next && Array.isArray(ns.choices) && ns.choices.length && !ns.choices.some(c => c && c.next);
  if (finalChoice) return '다음 · 최종 선택'; // 같은 장의 최종 선택 장면으로 이어짐
  return '';
}
function hideNextScenePreview() {
  const el = $('nextScenePreview'); if (!el) return;
  el.hidden = true; el.innerHTML = ''; el.dataset.key = '';
}
function applyNextScenePreview(cid, scId, sc, li, on) {
  const el = $('nextScenePreview'); if (!el) return;
  const text = on ? nextScenePreviewOf(cid, sc) : '';
  if (!text) { if (!el.hidden || el.innerHTML) hideNextScenePreview(); else el.dataset.key = ''; return; }
  const key = `${cid}|${scId}|${li}`;
  if (el.dataset.key === key && !el.hidden) return; // 같은 줄을 다시 그릴 때는 그대로 둔다
  el.dataset.key = key;
  el.innerHTML = `<span class="nsp-mark" aria-hidden="true">▸</span><span class="nsp-text">${esc(text)}</span>`;
  el.hidden = false;
}

/* ---------- v2.39 — 「탐색 스파클 ✦」 (35차 아사 『AFTER SCHOOL LIBRARY』 $0 이식 · 읽기 전용) ----------
   관찰 단서가 붙은 줄(line.clue)에만 대사창 하단 오른쪽에 작은 ✦ 버튼을 은은하게 띄운다.
   누르면 그 줄에서 스친 조각(단서 라벨 · 관찰 경로 · 추리 열쇠/관찰 메모)을 미니 툴팁으로 보여 준다.
   - 읽기 전용: clue · deductions 저장·판정 로직 무변경(acquireClue 가 이미 기록한 값을 조회만 한다)
   - 비차단: 누르기는 stopPropagation 으로 대사 진행에 번지지 않는다 · 놓쳐도 진행·호감도·flags 변화 0
   - 스토리 없는 캐릭터 · 정지 컷 · 침묵 반응 · 엔딩 · 컷/단어 컷/지문/말풍선 줄에서는 숨김 */
let clueSparkleKey = '';
function clueSparkleOf(cid, line, p) {
  if (!line || !line.clue || !line.clue.id) return null;
  const id = line.clue.id;
  if (!hasClue(p, id)) return null; // 아직 기록되지 않은 조각은 띄우지 않는다
  const cat = clueCatalogOf(cid);
  const label = line.clue.label || (cat[id] && cat[id].label) || '관찰 단서';
  const via = (line.clue.via || (cat[id] && cat[id].via)) === 'choice' ? '직접 관찰' : '씬 관찰';
  const target = clueTargetOf(id);
  let kind = 'clue', note = '';
  if (target === 'M') { kind = 'memo'; note = '관찰 메모 · 관찰 노트에 함께 남아요'; }
  else if (DEDUCTIONS && DEDUCTIONS[target]) { kind = 'deduce'; note = `추리 열쇠 · ${DEDUCTIONS[target].title}`; }
  return { id, label, via, target, kind, note };
}
function hideClueSparkle() {
  clueSparkleKey = '';
  const btn = $('clueSparkle'), tip = $('clueSparkleTip');
  if (btn) { btn.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.dataset.key = ''; }
  if (tip) { tip.hidden = true; tip.innerHTML = ''; tip.dataset.key = ''; tip.style.bottom = ''; }
}
/* v2.41 — 37차 P3 수정: 미니 툴팁을 대사창 본문 위(안쪽)에 겸치는 대신 대사창 바같 위쪽으로 올린다.
   대사창 바로 위에 '다시 살펴보기' 버튼·선택지 등이 떠 있으면 가로로 겸치는 만큼 그 위로 올려
   대사 끝 글자·버튼 어느 쪽도 가리지 않게 한다(순수 배치 · 저장값 무변경). */
function positionClueSparkleTip() {
  const db = $('dialogueBox'), tip = $('clueSparkleTip');
  if (!db || !tip || tip.hidden) return;
  tip.style.bottom = ''; // 기본값 = CSS bottom: calc(100% + 8px) (대사창 바로 위)
  const dbr = db.getBoundingClientRect();
  const tir = tip.getBoundingClientRect();
  if (!tir.height || !dbr.height) return;
  let bottomPx = Math.round(dbr.height + 8); // tip bottom = 대사창 top - 8
  let minTop = dbr.top - 8;
  ['recheckWrap', 'tierShiftBanner', 'choiceHook', 'choiceTimer', 'choiceLegend', 'choiceCondTip', 'vnChoices'].forEach(id => {
    const o = $(id); if (!o || o.hidden) return;
    const cs = getComputedStyle(o);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = o.getBoundingClientRect();
    if (r.height <= 0 || r.width <= 0) return;
    if (r.bottom > dbr.top + 1) return; // 대사창 위쪽에 있는 요소만
    if (r.right <= tir.left || r.left >= tir.right) return; // 가로로 겸치지 않으면 그대로
    const top = r.top - 8;
    if (top < minTop) minTop = top;
  });
  bottomPx = Math.max(bottomPx, Math.round(dbr.bottom - minTop));
  // 화면 위로 넘치지 않게 상단(뷰포트 8px) 기준으로 클램프
  const hud = document.querySelector('.vn-hud');
  const hudBottom = hud ? hud.getBoundingClientRect().bottom : 0;
  const topLimit = Math.max(8, Math.round(hudBottom) + 6);
  const maxBottom = Math.round(dbr.bottom - topLimit - tir.height);
  if (bottomPx > maxBottom) bottomPx = Math.max(Math.round(dbr.height + 8), maxBottom);
  tip.style.bottom = `${bottomPx}px`;
}
function renderClueSparkleTipHtml(info) {
  return `<div class="cst-head"><span class="cst-k">✦ 탐색 조각</span><span class="cst-via">${esc(info.via)}</span></div>` +
    `<div class="cst-label">${esc(info.label)}</div>` +
    (info.note ? `<div class="cst-note">${esc(info.note)}</div>` : '');
}
function applyClueSparkle(cid, scId, li, line, p, on) {
  const btn = $('clueSparkle'), tip = $('clueSparkleTip');
  if (!btn) return;
  const info = on ? clueSparkleOf(cid, line, p) : null;
  if (!info) { if (!btn.hidden || clueSparkleKey) hideClueSparkle(); else btn.dataset.key = ''; return; }
  const key = `${cid}|${scId}|${li}|${info.id}`;
  if (clueSparkleKey && clueSparkleKey !== key) clueSparkleKey = ''; // 줄이 바뀌면 열린 툴팁은 닫힌 상태로
  btn.dataset.key = key;
  btn.hidden = false;
  btn.setAttribute('aria-expanded', clueSparkleKey === key ? 'true' : 'false');
  btn.title = `탐색 조각 · ${info.label}`;
  if (tip) {
    if (tip.dataset.key !== key) { tip.dataset.key = key; tip.innerHTML = renderClueSparkleTipHtml(info); }
    tip.hidden = clueSparkleKey !== key;
    if (!tip.hidden) positionClueSparkleTip(); // v2.41 — 열린 상태로 다시 그릴 때도 대사창 위쪽 배치 유지
    tip.onclick = (ev) => { // 툴팁을 누르면 닫기만 한다(대사 진행으로 번지지 않음)
      if (ev && ev.stopPropagation) ev.stopPropagation();
      clueSparkleKey = ''; tip.hidden = true; btn.setAttribute('aria-expanded', 'false');
    };
  }
  btn.onclick = (ev) => {
    if (ev && ev.stopPropagation) ev.stopPropagation(); // 대사창 클릭(다음 줄)으로 번지지 않는다
    clueSparkleKey = (clueSparkleKey === key) ? '' : key;
    const open = clueSparkleKey === key;
    if (tip) tip.hidden = !open;
    if (open) { collapseRecheckPanel(); positionClueSparkleTip(); } // v2.41 — 대사창 위로 올리고 선택 전 패널은 접는다
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
}

function renderStory(c) {
  // 방어 가드: 미해금 루트면 Ch.1-1을 열지 않고 홈으로 복귀 (switchView('play') 가드와 2중 방어)
  if (hasStory(c.id) && !routeUnlocked(c.id)) { switchView('home'); return; }
  const enteredPlayNow = playEnteredJustNow; // v2.31 — 홈·스토리에서 플레이로 막 들어온 첫 렌더(챕터 카드 1회 허용)
  playEnteredJustNow = false;
  hideChoiceCondTip(); // v2.23 — 장면이 바뀌면 이전 화면의 선택지 조건 툴팁 바 정리(정지 컷 분기 포함)
  applyPersonaAccent(c.id); // v2.16 — 루트 기본 퍼스널컬러 (아래에서 화자에 맞춰 다시 덮어쓴다)
  const endEl = $('endingContainer');
  $('vnSprite').alt = c.name || '';
  if (!hasStory(c.id)) {
    // 스토리가 아직 없는 크리에이터: 준비 안내
    $('vnBg').src = geukyaV(c.normalBg) || `assets/bg-campus.webp?v=${BG_V}`;
    $('vnSprite').src = geukyaV(c.avatar) || DEFAULT_AVATAR;
    $('vnSprite').className = 'sprite';
    $('vnSprite').dataset.expr = '';
    $('sceneLabel').textContent = '준비 중';
    const rcNs = $('hudRouteChip'); if (rcNs) rcNs.hidden = true; // v2.31 — 스토리 없는 캐릭터는 라우트/단서 칩 숨김
    const ccNs = $('hudClueChip'); if (ccNs) ccNs.hidden = true;
    const wdNs = $('hudDayChip'); if (wdNs) wdNs.hidden = true; // v2.41 — 스토리 없는 캐릭터는 7일 카운트다운 배지 숨김
    applySceneTimeChip(null);
    $('speakerName').textContent = c.name;
    $('speakerName').dataset.who = ''; // v2.35 — 스토리 없는 캐릭터: 호칭 갱신 대상 아님
    $('dialogueBox').classList.remove('is-narrator', 'is-narr-label'); // v2.37 — 나레이션 라벨 잔상 정리
    $('stageBox')?.classList.remove('is-speaker-spot'); // v2.40 — 스토리 없는 캐릭터: 화자 스포트라이트 디밍 정리
    $('dialogueBox').dataset.who = '';
    $('dialogueText').textContent = `${c.quote || '반가워!'} — 이 크리에이터의 v4 데모 시나리오는 준비 중이에요.`;
    $('vnChoices').innerHTML = '';
    hideChoiceHook(); // v2.32 — 스토리 없는 캐릭터: 이전 선택지 속마음 훅 정리
    hideRecheck(); // v2.33 — 스토리 없는 캐릭터: 다시 살펴보기 정리
    hideNextScenePreview(); // v2.36 — 스토리 없는 캐릭터: 다음 장면 예고 줄 정리
    hideClueSparkle(); // v2.39 — 스토리 없는 캐릭터: 탐색 스파클 정리
    hideDialogueSignal(); // v2.34 — 스토리 없는 캐릭터: 파형 배지 정리
    $('hiddenNotice').style.display = 'none';
    $('dialogueNext').style.display = 'none';
    $('compatChip').textContent = '상성 미판정';
    $('compatChip').className = 'compat-chip compat-미설정 on-dark';
    $('dialogueBox').onclick = null;
    endEl.style.display = 'none';
    updatePrologueSkipButton(null);
    return;
  }

  const story = storyOf(c.id);
  const sInfo = sceneInfoOf(c.id);
  const p = ensureProg(c.id);
  const scId = p.scene;
  const sc = story.scenes[scId] || story.scenes[story.start];
  // v2.31 — 챕터 첫 진입 판정: 이 장면을 열람 기록에 남기기 전에 '이 챕터를 본 적 있는지'를 본다(캐릭터별 localStorage)
  const chKeyOfScene = sc.ch || `Ch.${sc.day || 1}`;
  const chapterFirstEntry = !chapterSeenAny(c.id, chKeyOfScene);
  markSceneSeen(c.id, scId); // 챕터 타임라인 열람 기록 (캐릭터별 localStorage 격리)
  // 게이트 장면을 해금판으로 실제 열람했으면 별도 표시 (잠금판 열람과 구분 — XO-3 완료 판정)
  if (sc.unlockIf && gateOk(sc.unlockIf)) markSceneUnlocked(c.id, scId);
  updatePrologueSkipButton(p.ended ? null : sc); // ⏭ 프롤로그 스킵 — Ch.1에서만 표시
  const m = getMeta();
  const compat = compatOf(m.mbti, c.id);

  preloadCharExprs(c.id); // v2.29 — 플레이 진입 시 현재 캐릭터 표정 세트만 미리 받기
  const sceneBg = sceneBgFor(c, sc);
  if ($('vnBg').dataset.src !== sceneBg) { $('vnBg').src = sceneBg; $('vnBg').dataset.src = sceneBg; }
  const stageEl = $('stageBox');
  const toneCls = toneClassOf(sc);
  // v2.26 — 기억 회상 세피아 사진 모드: 회상 씬의 sc.memory(시점 스탬프 문자열 — 선택지 ch.memory와 별개)에만 무대 세피아 톤 + 시점 스탬프 배지
  const memStamp = memoryStampOf(sc);
  if (stageEl) {
    stageEl.className = `vn-stage char-${c.id} mood-${sc.mood || 'noon'} bg-${sc.bg || 'campus'}${toneCls}${memStamp ? ' memory-scene' : ''}${sc.failFlash ? ' fail-flash' : ''}${p.ended ? ' is-ended' : ''}${vnUiHidden ? ' ui-hidden' : ''}`;
    stageEl.dataset.tone = toneCls ? sc.tone : '';
    stageEl.dataset.memory = memStamp; // DOM 장식 속성(① 스탬프 사본) — 저장되지 않는다
  }
  const memStampEl = $('memoryStamp');
  if (memStampEl) { memStampEl.hidden = !memStamp; memStampEl.textContent = memStamp; }
  // v2.5 극야 전용 아날로그 라디오 주파수 배지 — tone을 조율 상태로 매핑 (쿄돌 루트에서는 hidden)
  updateRadioFreqChip(c, sc, toneCls ? sc.tone : '', scId);
  vnAudio.setScene(sc.mood || 'noon');
  captionBgmChange(sc.mood || 'noon'); // v2.25 — BGM 무드(낮/노을/밤)가 바뀐 장면에서만 2초 사운드 캡션
  const sm = sInfo.meta[scId] || { index: 1, total: sInfo.seq.length, label: sc.ch || '' };
  const chChip = $('chapterChip'); if (chChip) chChip.textContent = sc.ch ? `${sm.label || sc.ch} · ${sc.title || ''}` : '';
  // v2.31 — 상단 HUD 라우트/챕터 표시: 루트명 + Ch.n(장이 바뀌면 갱신 · 480px 이하에서는 Ch.n만)
  const rcEl = $('hudRouteChip');
  if (rcEl) {
    rcEl.hidden = false;
    const rcNum = chapterNumOf(sc);
    const rnEl = $('hudRouteName'); if (rnEl) rnEl.textContent = routeMetaOf(c.id).label;
    const rchEl = $('hudRouteChapter'); if (rchEl) rchEl.textContent = rcNum ? `Ch.${rcNum}` : '';
    rcEl.dataset.ch = sc.ch || '';
    rcEl.title = `현재 루트 · ${routeMetaOf(c.id).label}${sc.title ? ` · ${sc.title}` : ''}`;
  }
  applySceneTimeChip(sc);
  applyWeekDayChip(sc); // v2.41 — 7일 카운트다운 헤더(HUD 라우트 칩 옆 D-6 ~ D-DAY)
  const spFill = $('sceneProgressFill'), spLabel = $('sceneProgressLabel');
  if (spFill) spFill.style.width = `${Math.round(((sm.index || 1) / (sm.total || sInfo.seq.length)) * 1000) / 10}%`;
  if (spLabel) spLabel.textContent = `${sm.index || 1} / ${sm.total || sInfo.seq.length}`;
  $('sceneLabel').textContent = sc.place || '';
  // v2.18 — 새 장면에 들어올 때 시간·장소 전면 전환 카드(같은 장면 안의 줄 넘김에서는 다시 띄우지 않는다)
  // v2.19 — 스토리 진행(sceneCardAllow)으로 들어온 새 장면에서만 1.3초 카드를 띄우고, 불러오기·이어하기·새로고침 재개·
  //         챕터 점프·되감기에서는 즉시 장면이 열리게 카드를 억제한다. 허용 플래그는 한 번만 소비한다.
  const stKey = `${c.id}:${scId}`;
  const allowSceneCard = sceneCardAllow;
  sceneCardAllow = false;
  // v2.31 — 챕터가 바뀌는 첫 진입이면 일반 장면 전환 카드 대신 'CHAPTER n + 장 제목' 챕터 타이틀 카드를 보여 준다
  //  (스토리 진행으로 장이 바뀔 때 · 홈/스토리에서 플레이로 막 들어와 새 챕터를 처음 열 때)
  const chapterCardWanted = !p.ended && chapterFirstEntry && (allowSceneCard || enteredPlayNow);
  const sceneChangedForCard = stKey !== sceneCardKey;
  const transitionWillShow = sceneChangedForCard && allowSceneCard && !p.ended && !chapterCardWanted;
  if (stKey !== sceneCardKey) {
    sceneCardKey = stKey;
    if (allowSceneCard && !p.ended && !chapterCardWanted) showSceneTransition(c.id, sc);
  }
  if (chapterCardWanted) showChapterTitleCard(c.id, sc);
  $('affinityFill').style.width = `${Math.max(0, Math.min(100, p.aff))}%`;
  $('affinityText').textContent = p.aff;
  // v2.10 — HUD 호감도 5단계 온도 라벨(경계 · 낯섦 · 호기심 · 친근 · 설렘)
  const affTier = getAffectionTier(p.aff);
  const affChipEl = $('affinityFill')?.closest('.aff-chip');
  if (affChipEl) { affChipEl.dataset.affTier = String(affTier.level); affChipEl.title = `호감도 ${affTier.min}~${affTier.max} · ${affTier.name} (${affTier.hint})`; }
  const affTierEl = $('affinityTier');
  if (affTierEl) {
    affTierEl.textContent = `${affTier.mark} ${affTier.name}`;
    affTierEl.dataset.level = String(affTier.level);
    affTierEl.dataset.tier = affTier.key;
    // v2.22 — 호버 툴팁에도 그 단계의 "세 가지 진실" ①②③을 함께 — 배너가 사라진 뒤에도 현재 구간의 특징을 볼 수 있다
    const affTruths = tierTruthsOf(c.id, affTier.level);
    affTierEl.title = `호감도 ${affTier.min}~${affTier.max} · ${affTier.hint}` +
      (affTruths.length ? '\n' + affTruths.map((t, i) => `${'①②③'[i]} ${t}`).join('\n') : '');
  }
  const chip = $('compatChip');
  chip.textContent = m.mbti ? `상성: ${compat.tone} · ${compat.diff}` : '상성 미설정';
  chip.className = `compat-chip compat-${m.mbti ? compat.tone : '미설정'} on-dark`;
  updateDrawerSceneInfo(); // v2.15 — HUD에서 접은 장면 정보를 ≡ 메뉴 상단에 반영
  updateClueCounter(c.id, p); // v2.31 — 상단 HUD 관찰 단서 카운터(n/전체 · 현재 루트 전용)

  // 히든 대사 배너
  const hn = $('hiddenNotice');
  if (!p.ended && sc.hiddenLine && p.hiddenRoll[scId] === true) {
    const hl = sc.hiddenLine;
    const unlocked = !!state.unlocks?.clues?.[hl.id];
    hn.style.display = 'flex';
    hn.classList.add('show');
    positionHiddenNotice(hn);
    const hk = `${scId}:${hl.id}`;
    if (!vnHiddenSeen.has(hk)) { vnHiddenSeen.add(hk); vnAudio.playSfx('hidden'); vnPulse('hidden'); }
    if (unlocked) {
      const hlText = toneVariantText(hl, getAffectionTier(p.aff));
      hn.innerHTML = `<span class="hb-text">📖 히든 대사 — “${esc(hlText)}”<small>해금 완료 · 「${esc(hl.label)}」</small></span>`;
    } else {
      hn.innerHTML = `<span class="hb-text">✨ 랜덤 히든 대사 등장 — 「${esc(hl.label)}」<small>슬레이트 ${HIDDEN_LINE_COST}개로 해금하면 호감도 보너스 + 카드 확률 상승</small></span><button class="btn sm special" id="unlockHiddenBtn">슬레이트 ${HIDDEN_LINE_COST}개 해금</button>`;
      const ub = $('unlockHiddenBtn');
      if (ub) ub.onclick = () => {
        doSpend({ kind: 'hidden', itemId: hl.id, title: hl.label, charId: c.id }, {
          title: '랜덤 히든 대사 해금',
          desc: `「${hl.label}」 히든 대사를 영구 해금해요.\n해금하면 호감도 보너스와 카드 획득 확률이 올라가요.`,
          onDone: (res) => {
            if (res.already) return;
            const pp = ensureProg(c.id);
            applyAff(pp, 8);
            const pre = cardPrefix(c.id);
            const pool = [pre + 'n4', ...(Math.random() < (compat.diff === '어려움' ? 0.6 : 0.35) ? [pre + 'e1'] : [])];
            const got = grantCards(pool);
            toast(`히든 대사 해금! 호감도 +8${got.length ? ` · 카드 ${got.map(g => `「${g.name}」`).join(', ')} 해금` : ''}`);
            saveProgress({ immediate: true });
            renderAll();
          }
        });
      };
    }
  } else {
    hn.style.display = 'none';
    hn.classList.remove('show');
    hn.innerHTML = '';
  }

  // v2.32 — 새 장면(시간·장소가 바뀐 장면 포함) 진입에 상단 시간·장소 한 줄 스탬프.
  //   히든 대사 배너를 먼저 배치한 뒤(바로 위) 불러, 배너가 보이면 스탬프가 그 아래로 내려가게 한다(겹침 0).
  //   챕터 타이틀 카드(1.34초)나 장면 전환 카드(1.3초)가 먼저 뜨면 그 카드가 끝난 뒤에 이어서 띄운다.
  const sceneStampNow = sceneStampTextOf(sc);
  const sceneStampKeyNow = `${c.id}:${scId}`; // v2.34 — charId:sceneId 기준(같은 장면 재진입 중복 억제 · 새 장면·캐릭터 전환에만 표시)
  const sceneStampWillShow = !!(!p.ended && sceneStampNow && sceneStampKeyNow !== sceneStampKey && sceneStampKeyNow !== sceneStampPending);
  if (sceneStampWillShow) {
    sceneStampPending = sceneStampKeyNow;
    const sceneStampDelay = (chapterCardWanted && vnDraftMotionOk()) ? (CHAPTER_CARD_MS + 440) : (transitionWillShow ? 1360 : 0);
    scheduleScenePlaceStamp(c.id, scId, sc, sceneStampDelay);
  }
  // v2.39 — 장 경계 '책갈피' 한 줄: 그 장의 첫 장면 진입(챕터 카드가 허용된 순간)에만.
  //   챕터 카드(1.34초) → 장면 시간·장소 스탬프(2초 + 페이드)가 끝난 뒤 이어서 띄우므로 스탬프와 겹치지 않는다.
  if (!p.ended && chapterCardWanted && chapterBookmarkOf(c.id, sc)) {
    const cardLead = (vnDraftMotionOk()) ? (CHAPTER_CARD_MS + 440) : 0; // reduced-motion: 카드는 건너뛰고 스탬프 뒤에 바로
    const bookmarkDelay = cardLead + (sceneStampWillShow ? (SCENE_STAMP_MS + 380 + 80) : 0);
    scheduleChapterBookmark(c.id, scId, sc, bookmarkDelay);
  }

  // 엔딩 카드
  if (p.ended) {
    const e = endingById(p.endingId) || endingsOf(c.id)[0];
    const typeKey = TYPE_KEY[e.type] || 'normal';
    const rankKey = e.rank || 'NORMAL';
    const cards = (p.lastRewards || []).map(id => cardById(id)).filter(Boolean);
    const lc = loadLastChoice(c.id); // v2.8 — 직전 선택지로 되감기 스냅샷 (없으면 버튼 숨김)
    endEl.style.display = 'block';
    // v2.8 — 모바일에서 상단 HUD(2~3줄)가 엔딩 배지·제목을 가리지 않도록 HUD 아래부터 카드를 시작한다
    const hudEl = document.querySelector('.vn-hud');
    const hudBottom = hudEl ? Math.round(hudEl.getBoundingClientRect().bottom) : 0;
    if (hudBottom > 0) endEl.style.setProperty('--end-card-top', `${Math.max(0, hudBottom - 4)}px`);
    endEl.innerHTML = `
      <div class="ending-card">
        <span class="ec-type t-${typeKey}">${esc(rankKey)} 엔딩 · ${esc(e.icon)}</span>
        <h3>${esc(e.name)}</h3>
        <p class="muted">최종 호감도 ${p.aff} · 상성 ${compat.tone}/${compat.diff} (${esc(m.mbti || '미설정')}) · 기억 체크 ${Math.min(3, Math.floor(Number(p.flags.memAll) || 0))}/3 · 관찰 노트 ${deducedCountOf(c.id)}/4</p>
        ${rankKey === 'TRUE' ? '<div class="ec-note">💡 TRUE 엔딩 — 호감도 100 · 기억 3/3 · 관찰 노트 4/4 · 마지막 선택까지 모두 충족했어요</div>' : ''}
        ${rankKey !== 'TRUE' && p.aff >= 100 ? '<div class="ec-note">🔎 호감도 100이지만 TRUE 조건(기억 3/3 · 관찰 노트 4/4 · 마지막 선택)이 모자라 GOOD으로 마무리됐어요</div>' : ''}
        ${epilogueUnlocked() ? '<div class="ec-note">🕙 히든 에필로그 「10시 12분의 교실」 개방 — 도감 > 에필로그</div>' : ''}
        ${cards.length ? `<div class="ec-note">🖼 획득 카드: ${cards.map(x => `[${esc(x.tier)}] ${esc(x.name)}`).join(' · ')}</div>` : ''}
        <div class="ec-share-row">
          <button class="btn ec-share" id="endShareCard" type="button" title="현재 캐릭터 표정 컷·엔딩 타이틀·호감도·달성률을 담은 SNS용 카드 이미지(1080×1350 PNG)로 저장">📸 엔딩 카드 저장</button>
        </div>
        <div class="ec-retry">
          ${lc ? '<button class="btn ec-retry-choice" id="endRetryChoice" type="button" title="방금 전 선택지로 바로 돌아가요">↩ 직전 선택지로</button>' : ''}
          <button class="btn ec-retry-map" id="endRetryMap">🗺 다른 선택지로 재도전</button>
          <button class="btn ghost ec-retry-reset" id="endReplay">↺ 처음부터</button>
          <span class="ec-retry-hint">${lc ? '방금 전 선택지로 바로 돌아가 다른 선택을 골라 보거나, 챕터 맵에서 다시 도전할 장면을 골라요.' : '챕터 맵에서 다시 도전할 장면을 고르거나, 이 캐릭터만 처음부터 시작해요.'}</span>
        </div>
        <div class="row" style="justify-content:center;margin-top:8px;">
          <button class="btn sm ghost" id="endToCollection">엔딩 도감</button>
          <button class="btn sm ghost" id="endToCards">카드 컬렉션</button>
        </div>
      </div>`;
    if (endingEnterPending) {
      endingEnterPending = false;
      endEl.classList.remove('end-enter'); void endEl.offsetWidth; endEl.classList.add('end-enter');
    }
    $('endShareCard').onclick = () => { saveEndingCard(c.id, e, p); };
    const erc = $('endRetryChoice');
    if (erc) erc.onclick = () => { if (!restoreLastChoice(c.id)) toast('돌아갈 수 있는 직전 선택지가 없어요.'); };
    $('endRetryMap').onclick = () => { openChapterMap(); };
    $('endToCollection').onclick = () => { collectionCharId = c.id; collectionTab = 'endings'; switchView('collection'); };
    $('endToCards').onclick = () => { collectionCharId = c.id; collectionTab = 'cards'; switchView('collection'); };
    $('endReplay').onclick = confirmResetStory;
  } else {
    endEl.style.display = 'none';
    endEl.innerHTML = '';
  }

  // v2.22 — 선택 직후 한 줄·한 그림 정지 컷: 반응(react) 줄로 넘어가기 전 0.42초 동안 대사창에 감정 내레이션 한 줄만 보여 준다.
  // 표정은 이미 첫 반응 줄 표정(교복 표정 1종)으로 바뀌고 0.52초 리액션 컷이 같은 박자에 돈다(대사창 클릭·SKIP이면 바로 통과).
  const beat = (!p.ended && vnChoiceBeat && vnChoiceBeat.cid === c.id && vnChoiceBeat.scId === scId) ? vnChoiceBeat : null;
  if (vnChoiceBeat && !beat) clearChoiceBeat();
  if (beat) {
    const bdbox = $('dialogueBox');
    applyCharExpr(c.id, beat.expr || exprForLine(c.id, sc, { who: c.name, text: beat.text }));
    applyPersonaAccent(c.id);
    hideDialogueSignal(); // v2.34 — 정지 컷에서는 파형 배지 정리
    bdbox.dataset.who = '';
    bdbox.className = 'dialogue is-narrator is-cut is-beat';
    $('speakerName').textContent = '';
    $('speakerName').dataset.who = ''; // v2.35 — 정지 컷은 이름표 숨김
    $('dialogueText').textContent = beat.text || '…';
    const bnext = $('dialogueNext'); if (bnext) bnext.style.display = 'none';
    const bchoices = $('vnChoices'); if (bchoices) { bchoices.innerHTML = ''; bchoices.classList.remove('pending'); }
    hideChoiceHook(); // v2.32 — 선택 직후 정지 컷에서는 속마음 훅 숨김
    hideRecheck(); // v2.33 — 선택 직후 정지 컷에서는 다시 살펴보기 숨김
    hideNextScenePreview(); // v2.36 — 선택 직후 정지 컷에서는 다음 장면 예고 숨김
    hideClueSparkle(); // v2.39 — 정지 컷에서는 탐색 스파클 숨김
    const bprops = $('vnPropLayer'); if (bprops) bprops.innerHTML = '';
    const blegend = $('choiceLegend'); if (blegend) { blegend.hidden = true; blegend.innerHTML = ''; }
    stopDraftTyping();
    if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
    vnTypingDone = true; vnFullText = beat.text || '…';
    clearTimeout(vnAutoTimer);
    clearChoiceTimer();
    bdbox.onclick = () => { finishChoiceBeat(); };
    return;
  }

  // 무응답(침묵) 반응 진행 중이면 이 장면의 대사·선택지 대신 전용 침묵 반응 줄을 보여 준다
  const sil = (vnSilence && vnSilence.cid === c.id && vnSilence.scId === scId) ? vnSilence : null;
  if (vnSilence && !sil) vnSilence = null;

  // 대사 (타이핑 · AUTO/SKIP · LOG)
  const lines = sil ? sil.lines : effectiveLines(sc, c.id);
  const rawLi = sil ? sil.idx : p.line;
  const li = Math.min(Math.max(0, rawLi), Math.max(0, lines.length - 1));
  const line = lines[li] || { who: c.name, text: sc.text || '' };
  // v2.17 — 선택 반응 줄(react)은 선택 직후 지정한 교복 표정을 다음 줄까지 이어 간다(없으면 기존 장면 태그·문맥 규칙)
  const carriedExpr = (sil && sil.kind === 'react') ? reactExprAt(sil.lines, li) : '';
  if (!sil || sil.kind !== 'react') clearReactCut(); // v2.20 — 반응 줄을 벗어나면 리액션 컷 클래스 정리
  // v2.24 — 말풍선 누적 고백 컷 상태: line.bubbles가 있으면 클릭마다 한 칸씩 쌓는다(SKIP·점프·reduced-motion은 즉시 전부)
  const bubbleRaw = (!sil && !p.ended && Array.isArray(line.bubbles)) ? line.bubbles.filter(b => typeof b === 'string' && b.trim()) : null;
  const bubbleList = (bubbleRaw && bubbleRaw.length) ? bubbleRaw : null;
  const bubbleMode = !!bubbleList;
  const bubbleKey = `${c.id}|${scId}|${li}`;
  let bubbleIdx = 0;
  if (bubbleMode) {
    const instant = vnSkip || vnJumping || !vnDraftMotionOk();
    if (!vnBubbles || vnBubbles.key !== bubbleKey) {
      vnBubbles = { key: bubbleKey, idx: instant ? bubbleList.length - 1 : 0, total: bubbleList.length };
    } else {
      vnBubbles.total = bubbleList.length;
      if (instant) vnBubbles.idx = bubbleList.length - 1;
      vnBubbles.idx = Math.max(0, Math.min(bubbleList.length - 1, vnBubbles.idx));
    }
    bubbleIdx = vnBubbles.idx;
  } else if (vnBubbles) {
    vnBubbles = null;
  }
  renderVnBubbles(bubbleMode ? bubbleList : null, bubbleIdx, line.who);
  applyCharExpr(c.id, carriedExpr || exprForLine(c.id, sc, line));
  applyPersonaAccent(sil ? c.id : personaAccentChar(line.who, c.id)); // v2.16 — 현재 루트/화자 퍼스널컬러로 화면 전체 톤 전환
  // 관찰 단서 수집 — 그 줄을 실제로 읽었을 때 기록된다 (자동 단서)
  if (!sil && line.clue) acquireClue(c.id, line.clue, p);
  const innerLine = isInnerLine(line); // v2.26 — 괄호 지문/속마음은 이름표 숨김 + 이탤릭 서술
  const dirLine = isStageDirLine(line); // v2.33 — 괄호형 행동 지시 나레이터(연출 지문 · .is-dir)
  const narrLine = line.who === '나레이터';
  // v2.35 — 「티켓 한 장」: 주인공('나') 화자명 라벨만 설정한 호칭으로 치환(빈 값 → '나') · dataset.who에 원래 화자를 남겨 호칭 변경 시 즉시 갱신
  const rawWho = line.who || c.name;
  const shownWho = rawWho === '나' ? playerNameDisplay() : rawWho;
  const spNameEl = $('speakerName');
  spNameEl.textContent = (narrLine || innerLine) ? '' : ((sil ? (sil.kind === 'silence' ? '⏱ 침묵 · ' : '') : '') + shownWho);
  spNameEl.dataset.who = (narrLine || innerLine) ? '' : rawWho;
  const dbox = $('dialogueBox');
  // 화자 정체성별 네임플레이트 분기(v2.4) — 침묵·반응 줄은 전용 스타일을 쓰므로 비운다
  dbox.dataset.who = sil ? '' : (narrLine ? '' : (line.who || c.name));
  dbox.classList.toggle('is-narrator', narrLine);
  dbox.classList.toggle('is-inner', innerLine); // v2.26 — 지문·속마음 줄(이름표 숨김 · 이탤릭 서술)
  dbox.classList.toggle('is-dir', dirLine); // v2.33 — 괄호형 행동 지시 나레이터(이름표 숨김 · 왼쪽 얇은 선의 연출 지문)
  dbox.classList.toggle('is-mine', line.who === '나' && !innerLine);
  dbox.classList.toggle('is-silence', !!sil && sil.kind !== 'react');
  dbox.classList.toggle('is-bubble', bubbleMode); // v2.24 — 말풍선 누적 컷 줄(.is-cut·.is-word와 배타)
  // v2.17 — "한 줄 컷" 내레이션(14차 이식 아이디어): line.cut 또는 6자 이하 나레이터 한 줄(「톡.」 등)
  dbox.classList.toggle('is-cut', !bubbleMode && !dirLine && (!sil || sil.kind === 'react') && isCutLine(line));
  // v2.23 — "한 단어 컷": 한 단어짜리 컷 줄은 더 큰 글자·박동 연출(.is-word)
  dbox.classList.toggle('is-word', !bubbleMode && !dirLine && (!sil || sil.kind === 'react') && isWordCutLine(line));
  // v2.34 — 테이프·방송·녹음 줄 인라인 파형 배지(.is-signal · .tape-wave): 극야 루트의 큐레이션된 줄에만 · 컷·단어 컷·지문·말풍선과 배타
  const sigKind = sil ? '' : signalKindOf(c.id, line);
  const signalOn = !!sigKind && !bubbleMode && !dirLine && !dbox.classList.contains('is-cut') && !dbox.classList.contains('is-word');
  dbox.classList.toggle('is-signal', signalOn);
  if (signalOn) dbox.dataset.signal = sigKind; else delete dbox.dataset.signal;
  const tapeWaveEl = $('dialogueTapeWave');
  if (tapeWaveEl) { tapeWaveEl.hidden = !signalOn; tapeWaveEl.dataset.kind = signalOn ? sigKind : ''; }
  // v2.37 — 「나레이션 라벨」: 일반 나레이터 서술 줄의 빈 #speakerName 자리에만 루트 고정 소형 대문자 라벨
  // (연출 지문 .is-dir · 컷 .is-cut · 한 단어 컷 .is-word · 말풍선 · 침묵 반응 · 속마음과 배타)
  // v2.39 — 파형 배지(.is-signal) 줄과도 배타: 파형이 이미 '방송' 표시라 같은 줄에 라벨을 이중으로 붙이지 않는다(35차 P3 관찰 정리)
  const narrLabel = narrLine ? narrationLabelOf(c.id) : '';
  const narrLabelOn = !!narrLabel && !innerLine && !dirLine && !bubbleMode && !sil && !signalOn && !dbox.classList.contains('is-cut') && !dbox.classList.contains('is-word');
  dbox.classList.toggle('is-narr-label', narrLabelOn);
  if (narrLabelOn) spNameEl.textContent = narrLabel;
  // v2.40 — 「화자 스포트라이트 디밍」 (36회차 아사 『The Midnight Key』 보너스 제안 $0 이식):
  // 인물이 직접 말하는 일반 대사 줄에서만 배경 비네팅/디밍 레이어(#vnSpotLayer)를 켠다.
  // 나레이터 · 속마음/지문(.is-inner) · 연출 지문(.is-dir) · 말풍선 · 침묵 줄 · 엔딩은 OFF — 표시 클래스만 바꾼다(저장·판정 무변경).
  const speakerSpotOn = speakerSpotlightOn(line, { ended: !!p.ended, bubble: bubbleMode, silence: dbox.classList.contains('is-silence') });
  if (stageEl) stageEl.classList.toggle('is-speaker-spot', speakerSpotOn);
  dbox.classList.remove('is-drafting', 'is-beat');
  const atLastLine = li >= lines.length - 1;
  const choices = sceneChoices(sc, c.id);
  const hasChoices = !sil && choices.length > 0;
  const nextEl = $('dialogueNext');
  const bubbleMore = bubbleMode && bubbleIdx < bubbleList.length - 1;
  nextEl.style.display = p.ended ? 'none' : ((!atLastLine || !hasChoices) ? 'inline' : 'none');
  // v2.28 — 말풍선 누적 컷에서는 진행 안내를 말풍선 단위로 바꾼다(다음 말풍선 ▾ / 마지막 말풍선 뒤 계속 ▾)
  let nextLabel = atLastLine && !hasChoices && !p.ended ? ((sc.ending && !sil) ? '엔딩 보기 ▶' : '계속 ▾') : '다음 ▾';
  if (bubbleMode) nextLabel = bubbleMore ? '다음 말풍선 ▾' : ((atLastLine && !hasChoices && !p.ended && sc.ending && !sil) ? '엔딩 보기 ▶' : '계속 ▾');
  nextEl.textContent = nextLabel;

  // 선택지
  const choiceBox = $('vnChoices');
  choiceBox.innerHTML = '';
  choiceBox.classList.remove('pending');
  // v2.21 — 선택지 말의 방향 범례(선택지가 없을 때는 숨김)
  const legendBox = $('choiceLegend');
  if (legendBox) { legendBox.hidden = true; legendBox.innerHTML = ''; }
  // v2.32 — 주요 선택지 앞 주인공 속마음 훅 1줄(#choiceHook · 타이머/범례 위): 마지막 줄이 뜨는 순간 페이드 인 → 타이핑이 끝나면 선택지가 이어서 열린다
  applyChoiceHook(c.id, scId, li, !p.ended && !sil && atLastLine && hasChoices);
  // v2.33 — '다시 살펴보기' 소형 보조 버튼: 기억 체크 장면은 선택지가 열린 마지막 줄에서 · 일반 단서 장면은 이 장면의 단서를 얻은 뒤부터
  applyRecheck(c.id, scId, sc, lines, li, p, !p.ended && (!sil || sil.kind === 'react') && (sc.memoryCheck ? (atLastLine && hasChoices) : true));
  // v2.36 — 「다음 장면 예고 줄」: 장 마지막 줄(또는 엔딩 직전 줄)에서만 대사창 하단에 다음 장/장면을 한 줄 예고(스포일러 없음 · 진행 무변경)
  applyNextScenePreview(c.id, scId, sc, li, !p.ended && !sil && atLastLine);
  // v2.39 — 「탐색 스파클 ✦」: 관찰 단서가 붙은 줄에서만 대사창 하단 오른쪽에 은은하게 뜨는 읽기 전용 조각 버튼
  applyClueSparkle(c.id, scId, li, line, p, !p.ended && !sil && !bubbleMode && !dirLine && !dbox.classList.contains('is-cut') && !dbox.classList.contains('is-word'));
  // v2.16 — 선택지 소품 사진 프레임 레이어(장면 전환 시 이전 프레임 정리)
  const propLayer = $('vnPropLayer');
  if (propLayer) propLayer.innerHTML = '';
  if (!p.ended && atLastLine && hasChoices) {
    choiceBox.classList.add('pending');
    // v2.15 — 선택지 소품 이미지 슬롯(선택적 choiceImg URL). 이미지가 없으면 아무것도 그리지 않아 기존과 동일하다.
    // v2.16 — 가로 밴드 크롭 제거(#215): 16:9 원본 구도를 그대로 살린 폴라로이드 사진 프레임 카드로 띄운다.
    const choiceImg = choiceImgUrlOf(sc, choices);
    if (choiceImg && propLayer) {
      const fig = document.createElement('figure');
      fig.className = 'choice-img-slot';
      const im = document.createElement('img');
      im.src = choiceImg;
      im.alt = sc.choiceImgAlt || '선택지 소품 이미지';
      im.loading = 'lazy';
      im.onerror = () => { fig.remove(); };
      fig.appendChild(im);
      if (sc.choiceImgCaption) {
        const cap = document.createElement('figcaption');
        cap.className = 'cis-caption';
        cap.textContent = sc.choiceImgCaption;
        fig.appendChild(cap);
      }
      propLayer.appendChild(fig);
    }
    skimReset(`${c.id}|${scId}|${li}|${choices.length}`); // v2.24 — 새 선택지 화면: 스쳐 본 답 기록 초기화
    choices.forEach((ch, chIdx) => {
      const btn = document.createElement('button');
      // v2.22 — sub: 잠금·최종·엔딩 선택지의 조건(항상 펼침 유지) · cond: 일반 선택지 조건 라벨(진심 고백·기억 체크 — 기본 접힘 · ⓘ/호버·포커스로 펼침)
      let cls = 'choice-btn', sub = '', cond = '', disabled = false, yn = '';
      if (ch.kind === 'item') {
        cls += ' special';
        const okAff = p.aff >= ITEM_AFF_MIN, okCoin = m.coins >= ITEM_COIN_COST;
        sub = `호감도 ${ITEM_AFF_MIN}% 이상 · 인게임 코인 ${ITEM_COIN_COST}개 필요 (현재 호감도 ${p.aff}% · 코인 ${m.coins}개)`;
        if (!okAff || !okCoin) { cls += ' locked'; disabled = true; }
      } else if (ch.kind === 'questionEdge' || ch.kind === 'questionEdgeBuy' || ch.kind === 'questionFinal') {
        cls += ' special';
        sub = ch.kind === 'questionEdgeBuy' ? '슬레이트 2개로 질문권 구매 후 즉시 사용' : `질문권 보유 ${m.inv.question}개 · 사용 시 소모`;
        if (ch.kind === 'questionEdge' && m.inv.question < 1) { cls += ' locked'; }
      } else if (ch.kind === 'money') {
        cls += ' gold';
        const ok = m.coins >= MONEY_ENDING_COINS;
        sub = `인게임 코인 ${MONEY_ENDING_COINS}개 필요 (보유 ${m.coins}개)${ok ? ' · 돈으로 굴복 엔딩' : ' · 출근해서 모아 보세요'}`;
        if (!ok) { cls += ' locked'; disabled = true; }
      } else if (ch.kind === 'confess') {
        cond = p.aff >= 60 ? '호감도 60 이상 · 성공 분기' : '호감도 60 미만이면 억지 고백(배드)';
        // v2.24 — 최종 고백(진심) = YES · 우정 = NO 배지 (21차 EVERMORE-EVERMELL 2지선다 이식 · 정답 힌트 아님)
        cls += ' final-yes'; yn = '<span class="cb-yn cb-yn-yes" aria-hidden="true">YES</span>';
      } else if (ch.kind === 'friend') {
        cls += ' final-no'; yn = '<span class="cb-yn cb-yn-no" aria-hidden="true">NO</span>';
      } else if (ch.memory) {
        // ② 선택지 ch.memory('correct'|'wrong') — 기억 체크 보기 표시(장면 sc.memory와 이름만 같고 별개 · v2.27.2부터 정답 문구는 선택 전에 노출하지 않는다)
        cond = (sc.memoryCheck && sc.deduce && deduced(c.id, sc.deduce) && ch.memory === 'correct')
          ? (sc.evidence || '📓 확정 — 관찰 노트의 근거를 보며 고를 수 있어요')
          : '기억 체크 — 틀리면 호감도 0';
      }
      if (disabled) cls += ' locked';
      btn.className = cls;
      // v2.21 — 말의 방향(다정·공감 / 장난·도발 / 관찰·단서 / 침묵·신중) 포인트 컬러. 정답·호감도 힌트가 아니다.
      const dirKey = choiceDirOf(ch);
      if (dirKey) { btn.dataset.dir = dirKey; btn.title = `말의 방향 · ${CHOICE_DIRS[dirKey].label}`; }
      // v2.22 — 일반 선택지 조건 라벨은 기본 접힘: 문장만 깔끔하게 남기고, ⓘ 표식(호버·포커스·탭)으로만 조건을 펼친다.
      //         잠금·최종·엔딩 선택지의 조건(sub)은 기존처럼 항상 보이는 cb-sub 그대로다.
      const condId = cond ? `cbCond_${c.id}_${scId}_${chIdx}` : '';
      btn.innerHTML = `<span class="cb-main">${yn}${esc(ch.text)}${sub ? `<span class="cb-sub">${esc(sub)}</span>` : ''}${cond ? `<span class="cb-cond" id="${esc(condId)}" role="note">${esc(cond)}</span>` : ''}</span>` +
        `<span class="cb-tail">${cond ? '<span class="cb-cond-ic" aria-hidden="true">ⓘ</span>' : ''}${disabled ? '🔒' : '›'}</span>`;
      if (cond) btn.setAttribute('aria-describedby', condId);
      btn.setAttribute('aria-keyshortcuts', String(chIdx + 1)); // v2.41 — 숫자키 1~4 단축키 안내(키캡 글리프 없이 aria로만)
      btn.onclick = () => { if (disabled) { toast('조건을 충족하지 않아 선택할 수 없어요.'); return; } clearChoiceTimer(); vnAudio.playSfx('choice'); captionSfx('choice'); handleChoice(c, sc, scId, ch); };
      if (cond) {
        const ic = btn.querySelector('.cb-cond-ic');
        if (ic) ic.addEventListener('click', (ev) => {
          ev.stopPropagation(); ev.preventDefault();
          const open = !btn.classList.contains('cond-open');
          Array.prototype.slice.call(choiceBox.querySelectorAll('.choice-btn.cond-open')).forEach(b => b.classList.remove('cond-open'));
          btn.classList.toggle('cond-open', open);
          if (open) showChoiceCondTip(cond, chIdx + 1); else hideChoiceCondTip();
        });
        // v2.23 — 조건 툴팁을 선택지 묶음 바로 위 공용 바(#choiceCondTip)로 띄운다 — 2번째 이후 선택지에서도 위 버튼을 가리지 않는다
        // v2.24 — 어느 선택지의 조건인지 번호를 함께 보여 준다
        btn.addEventListener('mouseenter', () => showChoiceCondTip(cond, chIdx + 1));
        btn.addEventListener('mouseleave', () => { if (!btn.classList.contains('cond-open')) hideChoiceCondTip(); });
        btn.addEventListener('focus', () => showChoiceCondTip(cond, chIdx + 1));
        btn.addEventListener('blur', () => { if (!btn.classList.contains('cond-open')) hideChoiceCondTip(); });
      }
      // v2.24 — 스쳐 본 답: 호버·포커스로 머문 선택지를 기록해 두었다가 선택 시 '고르지 않은 답'의 개수를 센다
      btn.addEventListener('mouseenter', () => { if (!disabled) skimHover(chIdx); });
      btn.addEventListener('focus', () => { if (!disabled) skimHover(chIdx); });
      btn.addEventListener('pointerenter', () => { if (!disabled) vnAudio.playSfx('hover'); });
      choiceBox.appendChild(btn);
    });
    // v2.21 — 말의 방향 범례: 이 화면 선택지에 실제로 등장한 방향 색은 밝게, 안 쓰는 방향은 흐리게 보여 준다
    if (legendBox) {
      const present = choiceDirsOf(choices);
      if (present.length) {
        legendBox.innerHTML = `<span class="cl-title">말의 방향</span>` + CHOICE_DIR_ORDER.map(k => {
          const d = CHOICE_DIRS[k];
          return `<span class="cl-item${present.includes(k) ? ' on' : ''}" data-dir="${k}"><i aria-hidden="true"></i>${esc(d.label)}</span>`;
        }).join('');
        legendBox.hidden = false;
      }
    }
  }

  // 하이라이트 장면 선택지 타이머 — 장면 데이터에 timer(초)가 있는 장면만 · 일반 선택지는 타이머 없음 · ⚙ 설정 OFF면 해제
  if (!p.ended && !sil && atLastLine && hasChoices) {
    const tMs = choiceTimerEnabled() ? choiceTimerMs(sc) : 0;
    if (tMs > 0) {
      const tKey = choiceTimerKey(c.id, scId, li);
      if (vnCT.key !== tKey) initChoiceTimer(tKey, tMs);
      if (choiceBox.classList.contains('pending')) pauseChoiceTimer();
      else resumeChoiceTimer();
    } else {
      clearChoiceTimer();
    }
  } else {
    clearChoiceTimer();
  }

  // 백로그 기록 (같은 장면·줄은 한 번만 · 캐릭터별로 분리해서 보여 준다)
  const lk = sil ? `${c.id}|${scId}|sil${li}` : `${c.id}|${scId}|${li}`;
  if (!vnSeen.has(lk)) {
    vnSeen.add(lk);
    vnHistory.push({ charId: c.id, who: line.who || c.name, text: line.text || '' });
    if (vnHistory.length > 150) vnHistory.shift();
  }

  // 타이핑 시작 (한 줄씩 호흡 있게)
  if (p.ended) {
    stopDraftTyping();
    if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
    vnTypingDone = true; vnFullText = line.text || '';
    $('dialogueText').textContent = vnFullText;
    clearTimeout(vnAutoTimer);
  } else if (bubbleMode) {
    // v2.24 — 말풍선 누적 컷: 지금 막 쌓인 말풍선 한 줄을 타이핑 없이 즉시 보여 주고 다음 클릭을 기다린다
    // v2.28 — 말풍선 문장은 왼쪽 #vnBubbleStack 에만 표시한다(대사창에 같은 문장을 두 번 찍지 않는다).
    //         대사창 본문에는 진행 안내만 남긴다: `말풍선 2 / 4`
    stopDraftTyping();
    if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
    vnTypingDone = true; vnFullText = bubbleList[bubbleIdx] || '';
    $('dialogueText').textContent = `말풍선 ${bubbleIdx + 1} / ${bubbleList.length}`;
    dbox.classList.remove('typing');
    scheduleAuto();
  } else {
    // v2.8 — 핵심 고백·갈등 씬의 지정 줄은 "쓰다 지우고 고쳐 쓰는" 자동 속마음 타이핑 (완료된 줄은 한 번만)
    let draftLine = null, draftKey = '';
    if (!sil && typeof line.draft === 'string' && line.draft.trim()) {
      const dk = `${c.id}|${scId}|${li}`;
      if (!vnDraftDone.has(dk)) { draftLine = line.draft; draftKey = dk; }
    }
    startTyping(line.text || '', () => { const cb = $('vnChoices'); if (cb) cb.classList.remove('pending'); resumeChoiceTimer(); }, draftLine, draftKey);
  }
  $('dialogueBox').onclick = () => { advanceStory(); };
  scheduleImmersionIdle(); // v2.30 — 새 줄·장면이 그려질 때마다 3초 미조작 타이머를 다시 시작(선택지·모달 등 있으면 켜지 않음)
}

/* ---------- VN 연출 헬퍼 (타이핑 · AUTO · SKIP · LOG · 메뉴) ---------- */
let vnTyping = null, vnTypingDone = true, vnFullText = '', vnTypeCb = null;
let vnAuto = false, vnSkip = false, vnAutoTimer = null;
let vnUiHidden = false;
let vnHistory = [], vnSeen = new Set();
/* ⏭ 선택지(다음 선택지까지 점프) 상태 — v2.3 */
let vnJumping = false, vnJumpTimer = null, vnJumpSteps = 0;
const VN_JUMP_MS = 70;

/* ---------- 하이라이트 선택지 타이머(7초) & 무응답(침묵) 반응 ----------
   - 스토리 장면에 `timer: 7`(초) + `silence: { lines, aff, next }`가 있는 하이라이트 장면에서만 동작 (일반 선택지는 타이머 없음)
   - 타이머 만료 = 게임오버·강제 감점이 아니라 침묵 반응 1~2줄 → 원래 다음 장면으로 자연 연결 (호감도 변화 0 또는 미세값)
   - 모달·챕터 맵·LOG·속마음·드로어·UI 숨김·백그라운드 탭 전환 중에는 일시정지하고 남은 시간부터 재개
   - prefers-reduced-motion: CSS에서 맥박 애니메이션·전환 제거 */
let vnCT = { key: '', totalMs: 0, remainMs: 0, running: false, handle: null, lastTs: 0 };
let vnSilence = null;

/* ⚙ 설정(⏱ 선택지 타이머) — 기본 ON(기존 7초 동작 유지), OFF면 #choiceTimer 숨김·자동 만료 없음 (v2.6 · 백로그 #51) */
function choiceTimerEnabled() { return vnSettings.choiceTimer !== false; }
function choiceTimerMs(sc) {
  const t = Number(sc && sc.timer);
  if (!Number.isFinite(t) || t <= 0) return 0;
  return Math.round(t * 1000);
}
function choiceTimerKey(cid, scId, li) { return `${cid}|${scId}|${li}`; }
function choiceTimerBlocked() {
  if (currentView !== 'play') return true;
  if (typeof document !== 'undefined' && document.hidden) return true;
  if (vnUiHidden) return true;
  if ($('modalBack')?.classList.contains('open')) return true;
  if ($('authBack')?.classList.contains('open')) return true;
  if ($('vnLogBack')?.classList.contains('open')) return true;
  if ($('vnMapBack')?.classList.contains('open')) return true;
  if ($('vnPovBack')?.classList.contains('open') || $('vnPovReader')?.classList.contains('open')) return true;
  if ($('vnSettingsBack')?.classList.contains('open') || $('vnStatusBack')?.classList.contains('open')) return true;
  if ($('vnNoteBack')?.classList.contains('open') || $('vnEpBack')?.classList.contains('open')) return true;
  if ($('vnEndCardBack')?.classList.contains('open')) return true;
  if ($('vnDrawer')?.classList.contains('open')) return true;
  return false;
}
/* ---------- v2.30 — 3초 미조작 몰입 모드 (26차 『Morningbelle』 $0 이식) ----------
   플레이 화면에서 3초 동안 입력(터치·마우스 이동·클릭·키·휠)이 없으면 상단 HUD를 은은하게 옅게(.30) 만들어
   장면(배경·스프라이트·대사)에 시선이 머물게 한다. 화면 터치·이동·클릭 시 즉시 원래대로 복귀하고 3초 타이머를 다시 시작.
   - 선택지 표시 중 · HIDE(ui-hidden) · 모달/드로어 열림 · 탭 비활성 · 엔딩 화면 · prefers-reduced-motion에서는 켜지지 않는다.
   - 하단 대사창·선택지·컨트롤 바는 옅어지지 않는다(읽기·조작 필수 UI). 신규 이미지 0 · HUD 버튼 추가 0. */
const VN_IDLE_MS = 3000;
let vnIdleTimer = null;
function immersionIdleBlocked() {
  if (currentView !== 'play') return true;
  if (vnUiHidden) return true;
  if (choiceTimerBlocked()) return true; // 탭 비활성·모달·드로어·기타 오버레이 열림
  const box = $('vnChoices'); if (box && box.children.length) return true; // 선택지 노출 중에는 옅어지지 않는다
  const stage = $('stageBox'); if (stage && stage.classList.contains('is-ended')) return true;
  return false;
}
function clearImmersionIdle() {
  if (vnIdleTimer) { clearTimeout(vnIdleTimer); vnIdleTimer = null; }
  $('stageBox')?.classList.remove('immersion-idle');
}
function scheduleImmersionIdle() {
  clearImmersionIdle();
  if (!vnDraftMotionOk()) return; // prefers-reduced-motion: 자동 페이드 없음
  if (immersionIdleBlocked()) return;
  vnIdleTimer = setTimeout(() => {
    vnIdleTimer = null;
    if (immersionIdleBlocked()) return;
    $('stageBox')?.classList.add('immersion-idle');
  }, VN_IDLE_MS);
}
function wakeImmersionIdle() {
  if (currentView !== 'play') return;
  scheduleImmersionIdle(); // 클래스 제거 + 3초 타이머 재시작
}
function activeChoiceTimerKey() {
  if (currentView !== 'play') return '';
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return '';
  const p = state.progress?.[c.id]; if (!p || p.ended) return '';
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return '';
  const lines = effectiveLines(sc, c.id);
  const li = Math.min(Math.max(0, p.line), Math.max(0, lines.length - 1));
  return choiceTimerKey(c.id, p.scene, li);
}
function stopChoiceTimerTicker() {
  if (vnCT.handle) clearInterval(vnCT.handle);
  vnCT.handle = null; vnCT.running = false;
}
function paintChoiceTimer() {
  const box = $('choiceTimer'); if (!box) return;
  const active = choiceTimerEnabled() && !!vnCT.key && vnCT.remainMs > 0;
  const pending = $('vnChoices')?.classList.contains('pending');
  if (!active || pending) { box.hidden = true; box.classList.remove('warn', 'paused'); return; }
  box.hidden = false;
  const pct = Math.max(0, Math.min(100, (vnCT.remainMs / vnCT.totalMs) * 100));
  const fill = $('choiceTimerFill'); if (fill) fill.style.width = `${pct.toFixed(1)}%`;
  const sec = $('choiceTimerSec'); if (sec) sec.textContent = `${Math.max(0, vnCT.remainMs / 1000).toFixed(1)}초`;
  box.classList.toggle('warn', vnCT.remainMs <= 2000);
  box.classList.toggle('paused', !vnCT.running);
  box.setAttribute('aria-label', `선택지 타이머 ${(Math.max(0, vnCT.remainMs) / 1000).toFixed(1)}초 남음${vnCT.running ? '' : ' · 일시정지'}`);
}
function clearChoiceTimer() {
  stopChoiceTimerTicker();
  vnCT = { key: '', totalMs: 0, remainMs: 0, running: false, handle: null, lastTs: 0 };
  paintChoiceTimer();
}
function initChoiceTimer(key, totalMs) {
  stopChoiceTimerTicker();
  vnCT = { key, totalMs, remainMs: totalMs, running: false, handle: null, lastTs: 0 };
}
function pauseChoiceTimer() {
  if (!vnCT.key || !vnCT.running) { paintChoiceTimer(); return; }
  const now = performance.now();
  vnCT.remainMs = Math.max(0, vnCT.remainMs - (now - vnCT.lastTs));
  vnCT.lastTs = now;
  stopChoiceTimerTicker();
  paintChoiceTimer();
}
function resumeChoiceTimer() {
  if (!vnCT.key || vnCT.running || vnCT.remainMs <= 0 || vnSilence) return;
  if (!choiceTimerEnabled()) { paintChoiceTimer(); return; }
  if (choiceTimerBlocked()) { paintChoiceTimer(); return; }
  const box = $('choiceTimer'); if (!box) return;
  if (vnCT.key !== activeChoiceTimerKey()) return;
  if ($('vnChoices')?.classList.contains('pending')) return;
  vnCT.running = true;
  vnCT.lastTs = performance.now();
  if (vnCT.handle) clearInterval(vnCT.handle);
  vnCT.handle = setInterval(tickChoiceTimer, 50);
  paintChoiceTimer();
}
function tickChoiceTimer() {
  if (!vnCT.running) return;
  if (!choiceTimerEnabled()) { clearChoiceTimer(); return; }
  if (choiceTimerBlocked()) { pauseChoiceTimer(); return; }
  const now = performance.now();
  vnCT.remainMs = Math.max(0, vnCT.remainMs - (now - vnCT.lastTs));
  vnCT.lastTs = now;
  paintChoiceTimer();
  if (vnCT.remainMs <= 0) expireChoiceTimer();
}
function expireChoiceTimer() {
  const key = vnCT.key;
  stopChoiceTimerTicker();
  vnCT = { key: '', totalMs: 0, remainMs: 0, running: false, handle: null, lastTs: 0 };
  paintChoiceTimer();
  if (currentView !== 'play' || key !== activeChoiceTimerKey()) return;
  const cid = activeCharId;
  const c = getChar(cid); if (!c || !hasStory(cid)) return;
  const p = ensureProg(cid); if (p.ended) return;
  const sc = storyOf(cid).scenes[p.scene];
  if (!sc || !sc.silence || !Array.isArray(sc.silence.lines) || !sc.silence.lines.length) return;
  triggerSilence(cid, p.scene, sc);
}
function triggerSilence(cid, scId, sc) {
  // 침묵으로 장면을 마치기 때문에 마지막으로 보던 줄도 읽음으로 기록한다 (v2.9)
  if (cid === activeCharId) markCurrentLineRead();
  const silTier = affectionTierOf(cid);
  vnSilence = {
    cid, scId, kind: 'silence', // v2.35 — 무응답(침묵) 반응도 kind를 남겨 화자명 라벨이 `⏱ 침묵 · 나`로 표시된다(기존엔 kind가 없어 접두사가 빠졌다)
    lines: sc.silence.lines.map(l => ({ who: l.who, text: toneVariantText(l, silTier), expr: l.expr, cut: l.cut })),
    idx: 0,
    next: sc.silence.next || sc.next || null,
    aff: Number(sc.silence.aff || 0)
  };
  if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
  clearTimeout(vnAutoTimer);
  vnAudio.playSfx('advance');
  toast('⏱ 선택 시간 종료 — 말을 고르지 못한 침묵으로 이어집니다.');
  renderPlay();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- ⏭ 선택지 — 다음 선택지·기억 체크·엔딩·관찰 단서 직전까지 빠르게 넘김 (v2.3) ----------
   - 기존 진행 경로(advanceStory → renderStory)를 그대로 통과한다: 관찰 단서(acquireClue)·장면 열람 기록(markSceneSeen)·
     선택지 타이머 초기화(initChoiceTimer)·LOG 기록이 모두 기존 함수로 처리된다.
   - 관찰 단서 줄 직전에서 멈추고(단서 줄은 직접 넘겨 획득), 선택지 장면 마지막 줄에서 멈춘다(타이머는 정상 시작).
   - 버튼을 다시 누르면 중지. 모달·드로어·챕터 맵·HUD 숨김·탭 전환 시 자동 중지. */
function vnJumpBlocked() {
  if (currentView !== 'play') return true;
  if (typeof document !== 'undefined' && document.hidden) return true;
  if (vnUiHidden) return true;
  if ($('modalBack')?.classList.contains('open')) return true;
  if ($('authBack')?.classList.contains('open')) return true;
  if ($('vnLogBack')?.classList.contains('open')) return true;
  if ($('vnMapBack')?.classList.contains('open')) return true;
  if ($('vnPovBack')?.classList.contains('open') || $('vnPovReader')?.classList.contains('open')) return true;
  if ($('vnSettingsBack')?.classList.contains('open') || $('vnStatusBack')?.classList.contains('open')) return true;
  if ($('vnNoteBack')?.classList.contains('open') || $('vnEpBack')?.classList.contains('open')) return true;
  if ($('vnEndCardBack')?.classList.contains('open')) return true;
  if ($('vnDrawer')?.classList.contains('open')) return true;
  return false;
}
/* 지금 위치에서 계속 점프할지 판정 — { stop, reason, clue } */
function jumpStopState(cid, sc, scId, p) {
  const sil = (vnSilence && vnSilence.cid === cid && vnSilence.scId === scId) ? vnSilence : null;
  if (sil) return { stop: false }; // 침묵·관찰 반응 줄은 지나 다음 장면으로 이어 간다
  const lines = effectiveLines(sc, cid);
  const last = Math.max(0, lines.length - 1);
  const li = Math.min(Math.max(0, Number(p.line) || 0), last);
  const hasChoices = sceneChoices(sc, cid).length > 0;
  // 다음 줄이 관찰 단서 줄이면 그 직전에서 멈춘다 (단서 줄은 플레이어가 직접 넘겨 획득)
  if (li < last && lines[li + 1] && lines[li + 1].clue) {
    return { stop: true, reason: 'clue', clue: lines[li + 1].clue };
  }
  if (li >= last) {
    if (hasChoices) return { stop: true, reason: sc.memoryCheck ? 'memory' : 'choice' };
    if (sc.ending) return { stop: true, reason: 'ending' };
    if (sc.next) return { stop: false }; // 선택지 없는 연결 장면(g7_3→g7_4 등)은 다음 장면으로 이어 계속
    return { stop: true, reason: 'end' };
  }
  return { stop: false };
}
function stopVnJump(msg) {
  const was = vnJumping;
  vnJumping = false;
  if (vnJumpTimer) { clearTimeout(vnJumpTimer); vnJumpTimer = null; }
  syncVnControls();
  if (was && msg) toast(msg);
  return was;
}
function vnJumpTick() {
  vnJumpTimer = null;
  if (!vnJumping) return;
  if (vnJumpBlocked()) { stopVnJump(); return; }
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) { stopVnJump(); return; }
  const p = ensureProg(c.id); if (p.ended) { stopVnJump(); return; }
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) { stopVnJump(); return; }
  const st = jumpStopState(c.id, sc, p.scene, p);
  if (st.stop) {
    vnJumping = false;
    syncVnControls();
    if (st.reason === 'clue') toast('📓 바로 다음 줄에 관찰 단서가 있어요 — 다음 ▾로 확인해 보세요.');
    else if (st.reason === 'memory') toast('⏭ 기억 체크 선택지 앞에서 멈췄어요.');
    else if (st.reason === 'ending') toast('⏭ 엔딩 직전에서 멈췄어요 — 다음 ▾로 이어 가요.');
    else if (st.reason === 'choice') toast('⏭ 선택지 앞에서 멈췄어요.');
    else toast('⏭ 여기서 멈췄어요.');
    scheduleAuto(); // AUTO·SKIP이 켜져 있었다면 멈춘 지점부터 자연 재개
    return;
  }
  if (!vnTypingDone) finishTyping();
  advanceStory(); // 기존 진행 함수 그대로 통과 (단서·열람 기록·타이머·LOG)
  vnJumpSteps += 1;
  if (vnJumping) vnJumpTimer = setTimeout(vnJumpTick, VN_JUMP_MS);
}
function jumpToNextChoice() {
  if (vnJumping) { stopVnJump('선택지 점프를 멈췄어요.'); return; }
  if (currentView !== 'play') return;
  if (vnJumpBlocked()) return;
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return;
  const p = ensureProg(c.id);
  if (p.ended) { toast('엔딩 화면에서는 선택지 점프를 쓸 수 없어요.'); return; }
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return;
  const st = jumpStopState(c.id, sc, p.scene, p);
  if (st.stop && st.reason !== 'clue') {
    if (st.reason === 'memory') toast('이미 기억 체크 선택지 앞이에요.');
    else if (st.reason === 'ending') toast('이미 엔딩 직전이에요 — 다음 ▾로 이어 가요.');
    else toast('이미 선택지 앞이에요.');
    return;
  }
  clearTimeout(vnAutoTimer);
  if (vnChoiceBeat) finishChoiceBeat(); // v2.21 — 침묵 컷 중 점프를 누르면 지연 없이 바로 진행
  if (vnBubbles) finishBubbleLine(); // v2.24 — 말풍선 누적 컷 중 점프를 누르면 남은 말풍선을 바로 펼친다
  vnJumping = true;
  vnJumpSteps = 0;
  syncVnControls();
  if (st.stop && st.reason === 'clue') {
    // 단서 줄 직전에서 한 번 더 누르면 그 단서 줄로 넘겨 확인(단서는 acquireClue로 정상 획득)한 뒤 계속 점프
    if (!vnTypingDone) finishTyping();
    advanceStory();
    vnJumpSteps += 1;
    vnJumpTimer = setTimeout(vnJumpTick, VN_JUMP_MS);
  } else {
    toast('⏭ 다음 선택지까지 빠르게 넘겨요 — 다시 누르면 멈춰요.');
    vnJumpTimer = setTimeout(vnJumpTick, 0);
  }
}

/* 조건부(크로스오버 게이트) 대사 — unlockIf 식이 참이면 linesUnlocked, 거짓이면 linesLocked */
function gatedLines(sc, cid = activeCharId) {
  if (!sc) return [];
  const src = sc.unlockIf
    ? (gateOk(sc.unlockIf) ? (sc.linesUnlocked || sc.lines) : (sc.linesLocked || sc.lines))
    : sc.lines;
  return Array.isArray(src) ? src.slice() : [];
}
/* 장면 선택지 — 게이트 변형 + Day 5 기억 체크의 2지/3지 분기(수첩 확정 여부) */
function sceneChoices(sc, cid = activeCharId) {
  if (!sc) return [];
  let list;
  if (sc.unlockIf) list = gateOk(sc.unlockIf) ? (sc.choicesUnlocked || sc.choices || []) : (sc.choicesLocked || sc.choices || []);
  else list = sc.choices || [];
  list = Array.isArray(list) ? list.slice() : [];
  if (sc.memoryCheck && sc.deduce && deduced(cid, sc.deduce)) {
    // ② 선택지 ch.memory === 'correct' — 확정한 기억 체크는 정답 보기 1개 + 오답 보기 1개(2지)로 줄인다
    const okc = list.filter(x => x.memory === 'correct');
    const bad = list.filter(x => x.memory !== 'correct');
    list = [...okc, ...bad.slice(0, 1)];
  }
  return list;
}
function effectiveLines(sc, cid = activeCharId) {
  const base = gatedLines(sc, cid);
  if (sc && sc.mbtiBranch && sc.mbtiBranch.lines) {
    const m = getMeta();
    const key = m.mbti ? compatOf(m.mbti, cid).diff : '보통';
    const bt = sc.mbtiBranch.lines[key];
    if (bt) base.splice(Math.min(sc.mbtiBranch.at ?? 0, base.length), 0, { who: (getChar(cid)?.name) || charExpr(cid).name, text: bt, branch: true });
  }
  // v2.10 — 현재 호감도 구간(5단계)에 맞는 온도차 대사로 치환
  return resolveToneLines(base, cid);
}
/* 선택지 후속 반응(관찰 선택지) — 짧은 대사 줄을 장면처럼 보여 준 뒤 다음 장면으로 */
/* v2.15 — 선택지 등장 시 내용에 맞는 소품 이미지(선택적 choiceImg URL) 슬롯 사전 지원.
   - sc.choiceImg: 장면 공통 소품 이미지 / ch.choiceImg: 선택지별 이미지(있으면 첫 항목 사용)
   - 상대 경로(assets/…) 또는 https:// URL만 허용. 값이 없으면 '' 를 돌려 기존 레이아웃 그대로.
   - 1팀장 아사님 병렬 제작분(상황별 각도·선택지 소품 이미지)이 오면 데이터에 choiceImg만 넣으면 바로 표시된다. */
function safeChoiceImgUrl(u) {
  const s = String(u || '').trim();
  if (!s || s.includes('..')) return '';
  if (/^https:\/\//i.test(s)) return s;
  if (/^(\.\/)?assets\/[A-Za-z0-9._\-/]+(\?[A-Za-z0-9._=\-]+)?$/.test(s)) return s;
  return '';
}
function choiceImgUrlOf(sc, choices) {
  const fromScene = safeChoiceImgUrl(sc && sc.choiceImg);
  if (fromScene) return fromScene;
  for (const ch of (choices || [])) { const u = safeChoiceImgUrl(ch && ch.choiceImg); if (u) return u; }
  return '';
}
/* v2.20 — 선택 직후 교복 표정 리액션 컷 (17차 이식 아이디어 ②):
   startReact()가 첫 반응 줄의 표정(reactExprAt)을 적용한 직후 .react-cut을 붙여
   캐릭터 스탠딩에 0.52초 미세 스케일/바운스를 한 번 재생한다 (CSS @keyframes reactCut · prefers-reduced-motion은 CSS에서 해제). */
let reactCutTimer = null;
function playReactCut() {
  const el = $('vnSprite'); if (!el) return;
  clearTimeout(reactCutTimer); reactCutTimer = null;
  el.classList.remove('react-cut');
  void el.offsetWidth;
  el.classList.add('react-cut');
  reactCutTimer = setTimeout(() => { reactCutTimer = null; }, 620);
}
function clearReactCut() {
  clearTimeout(reactCutTimer); reactCutTimer = null;
  $('vnSprite')?.classList.remove('react-cut');
}
/* v2.25 — 사운드 캡션 (22차 Yamedomo 「Sound Captions」 이식 · $0):
   BGM 무드가 바뀌거나 주요 효과음(선택·호감도 상승·크리스탈·엔딩)이 날 때 화면 구석에 약 2초 짧은 텍스트 캡션을
   띄웠다가 페이드아웃한다. 소리를 못 듣거나 무음으로 플레이해도 전환이 정보로 남는다.
   호버·진행 틱 같은 연속 UI음과 히든 대사음(히든 배너가 화면에 이미 안내)은 제외. prefers-reduced-motion은 CSS에서 전환을 끈다. */
const SOUND_CAPTION_MS = 2000;
const SOUND_CAPTION_FADE_MS = 350;
const SOUND_CAPTION_BGM = {
  day: '♪ BGM · 낮의 아르페지오',
  evening: '♪ BGM · 노을의 코드',
  night: '♪ BGM · 밤의 코드'
};
const SOUND_CAPTION_SFX = {
  choice: '♪ 효과음 · 선택 차임',
  affup: '♪ 효과음 · 호감도 상승 화음',
  crystal: '♪ 효과음 · 크리스탈 차임',
  ending: '♪ 효과음 · 엔딩 코드'
};
let soundCaptionTimer = null, soundCaptionFadeTimer = null, vnLastBgmKind = '';
function soundCaptionKindOfMood(mood) {
  if (mood === 'morning' || mood === 'noon') return 'day';
  if (mood === 'sunset' || mood === 'dusk' || mood === 'convenience') return 'evening';
  return 'night'; // night · rain
}
function hideSoundCaption() {
  clearTimeout(soundCaptionTimer); clearTimeout(soundCaptionFadeTimer);
  soundCaptionTimer = null; soundCaptionFadeTimer = null;
  const el = document.getElementById('soundCaption');
  if (!el) return;
  el.classList.remove('show');
  el.hidden = true;
}
function showSoundCaption(text) {
  const el = document.getElementById('soundCaption');
  if (!el || !text) return;
  clearTimeout(soundCaptionTimer); clearTimeout(soundCaptionFadeTimer);
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  soundCaptionFadeTimer = setTimeout(() => {
    soundCaptionFadeTimer = null;
    el.classList.remove('show');
  }, Math.max(0, SOUND_CAPTION_MS - SOUND_CAPTION_FADE_MS));
  soundCaptionTimer = setTimeout(() => {
    soundCaptionTimer = null;
    el.hidden = true;
  }, SOUND_CAPTION_MS);
}
function captionBgmChange(mood) {
  const k = soundCaptionKindOfMood(mood || 'noon');
  if (k === vnLastBgmKind) return;
  vnLastBgmKind = k;
  showSoundCaption(SOUND_CAPTION_BGM[k] || '');
}
function captionSfx(name) {
  const text = SOUND_CAPTION_SFX[name];
  if (text) showSoundCaption(text);
}
/* v2.21 — 선택 직후 한 박자 침묵 컷 「…」 (18차 딥 실플레이 이식) → v2.22 "한 줄·한 그림 정지 컷" 확장 (19차 in every life. 이식):
   핵심/감정선 선택지(반응 react 선택지 31개)를 고르면 대사창이 곧장 긴 반응 줄로 넘어가지 않고
   약 0.42초(0.35~0.5초 범위) 동안 한 줄 정지 컷을 보여 주며 한 박자 숨을 고른다.
   - v2.22: 「…」 대신 캐릭터·현재 호감도 구간에 맞는 한 줄 감정 내레이션(CHOICE_BEAT_LINES)을 띄우고,
     교복 표정 1종(첫 반응 줄 expr)과 v2.20 리액션 컷(0.52초)이 같은 박자에 돈다 — 둘은 충돌하지 않는다.
   - 말투는 주인공 1인칭 반말(기존 온도 전환 배너·속마음과 같은 기준).
   - 대사창 클릭·SKIP·⏭ 점프·prefers-reduced-motion에서는 지연 없이 즉시 통과한다.
   - 반응 줄이 없는 일반 선택지·시스템 선택지(기억 체크·질문권·엔딩)에는 쓰지 않는다. */
const CHOICE_BEAT_MS = 420;
const CHOICE_BEAT_LINES = {
  haru: {
    1: '…아직은, 무슨 말을 해야 할지 모르겠다.',
    2: '…한 박자, 말을 고르는 사이에 시선이 머문다.',
    3: '…이 사람의 다음 말이, 조금 궁금해진다.',
    4: '…한 마디 건넸을 뿐인데, 괜히 마음이 가볍다.',
    5: '…네가 웃으니까, 괜히 말이 멈춘다.'
  },
  kyodol: {
    1: '…아직은, 한 걸음 물러서는 게 안전하다.',
    2: '…말을 고르는 사이, 시선이 자꾸 흔들린다.',
    3: '…이 사람의 이야기를, 조금 더 듣고 싶다.',
    4: '…한 마디가, 어느새 편하게 나온다.',
    5: '…웃는 얼굴을 보니, 괜히 말이 멈춘다.'
  }
};
function choiceBeatLine(cid, tier) {
  const lv = (tier && typeof tier === 'object') ? Number(tier.level) : Number(tier);
  const table = CHOICE_BEAT_LINES[cid] || CHOICE_BEAT_LINES.haru;
  return table[lv] || table[2] || '…';
}
/* v2.25 — 스친 기억(choiceSkimBeatLine)이 있어도 기존 호감도 티어 비트 문구가 통째로 사라지지 않게 한 줄에 병기한다.
   v2.26 — 두 문구를 ` — `로 이어 길이를 줄인다. 예: `…다른 답 두 번 스침 — 한 마디 건넸을 뿐인데, 괜히 마음이 가볍다.`
   스친 기록이 없으면 기존처럼 티어 비트 문구만 쓴다(두 정보가 모두 살아 있다). */
function choiceBeatText(cid, tier, info) {
  const tierLine = choiceBeatLine(cid, tier);
  const skimLine = choiceSkimBeatLine(info);
  if (!skimLine) return tierLine;
  const tail = String(tierLine || '').replace(/^[…\s]+/, '').trim();
  return tail ? `${skimLine} — ${tail}` : skimLine;
}
let vnChoiceBeat = null, vnChoiceBeatTimer = null, vnChoiceBeatToken = 0;
function choiceBeatAllowed(ch) {
  if (!ch || !Array.isArray(ch.react) || !ch.react.length) return false;
  if (vnSkip || vnJumping) return false;
  if (!vnDraftMotionOk()) return false; // prefers-reduced-motion
  return true;
}
function clearChoiceBeat() {
  clearTimeout(vnChoiceBeatTimer); vnChoiceBeatTimer = null;
  vnChoiceBeatToken += 1;
  vnChoiceBeat = null;
}
function finishChoiceBeat() {
  if (!vnChoiceBeat) return;
  clearTimeout(vnChoiceBeatTimer); vnChoiceBeatTimer = null;
  vnChoiceBeatToken += 1;
  vnChoiceBeat = null;
  if (currentView === 'play') renderPlay();
}
function startReact(cid, scId, ch) {
  const reactTier = affectionTierOf(cid);
  // v2.17 — 반응 줄의 expr(선택 직후 교복 표정 즉시 전환) · cut(한 줄 컷 내레이션)을 그대로 넘긴다
  const lines = (ch.react || []).filter(Boolean).map(l => ({ who: l.who, text: toneVariantText(l, reactTier), clue: l.clue, expr: l.expr, cut: l.cut }));
  if (!lines.length) { goScene(cid, ch.next); return; }
  vnSilence = { cid, scId, kind: 'react', lines, idx: 0, next: ch.next, aff: 0 };
  vnAudio.playSfx('advance');
  saveProgress();
  if (choiceBeatAllowed(ch)) {
    // v2.22 — 한 줄·한 그림 정지 컷: 감정 내레이션 한 줄(캐릭터·호감도 구간) + 교복 표정 1종 + 0.52초 리액션 컷을 같은 박자에 시작하고 0.42초 뒤 첫 반응 줄
    // v2.24 — 선택 전 다른 답을 스쳤거나 같은 장면을 다시 마주했으면 그 기억을 짧은 문구로 먼저 보여 준다
    clearChoiceBeat();
    // v2.25 — 스친 기억과 호감도 티어 문구를 한 줄에 병기한다(choiceBeatText) — 어느 쪽 정보도 사라지지 않는다
    vnChoiceBeat = { cid, scId, expr: reactExprAt(lines, 0) || (lines[0] && lines[0].expr) || '', text: choiceBeatText(cid, reactTier, vnLastSkimInfo) };
    renderPlay();
    playReactCut(); // v2.20 — 표정 전환 직후 0.52초 리액션 컷(스케일/바운스)
    const beatToken = vnChoiceBeatToken;
    vnChoiceBeatTimer = setTimeout(() => {
      if (beatToken !== vnChoiceBeatToken) return;
      vnChoiceBeatTimer = null; vnChoiceBeat = null;
      if (currentView === 'play') renderPlay();
    }, CHOICE_BEAT_MS);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  renderPlay();
  playReactCut(); // v2.20 — 표정 전환 직후 0.52초 리액션 컷(스케일/바운스)
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* v2.8 — 전송 전 "쓰다 지우고 고쳐 쓰는" 자동 속마음 타이핑 (Emily is Away · 백로그 #70)
   핵심 고백·갈등 씬의 지정 줄(line.draft)에서만 1~2초 자동으로 초안을 쓰다가 → 지우고 → 진짜 대사를 다시 타이핑한다.
   유저 입력 강제 없음. SKIP·⏭ 선택지·prefers-reduced-motion에서는 연출 없이 바로 최종 대사. 한 줄은 한 번만 연출. */
let vnDraftTimer = null, vnDraftToken = 0, vnDraftKey = '';
const vnDraftDone = new Set();
function stopDraftTyping() {
  if (vnDraftTimer) { clearTimeout(vnDraftTimer); vnDraftTimer = null; }
  vnDraftToken += 1;
}
function vnDraftMotionOk() {
  try { return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  catch (e) { return true; }
}
function typeFinalLine(el, dbox) {
  let i = 0;
  // 타이핑 속도 — 통합 설정(⚙)의 텍스트 속도 슬라이더로 조절 (v2.15 기본 10 = 33ms = 이전 기준 40% 속도)
  const TYPING_MS = typingIntervalMs();
  // v2.30 — 비트 컷 리듬(26차 『Morningbelle』 $0 이식): 한 단어 컷(.is-word)·한 줄 컷(.is-cut)은 반 박자 들었다가
  //   조금 느린 박자로 찍는다(한 단어 140ms 뒤 50ms/자 · 한 줄 80ms 뒤 41ms/자 — 총 지연 0.4초 안쪽).
  //   타이핑 중 클릭·키를 누르면 advanceStory가 즉시 완성(finishTyping) · prefers-reduced-motion에서는 기존과 동일.
  const wordCut = !!(dbox && dbox.classList.contains('is-word'));
  const lineCut = wordCut || !!(dbox && dbox.classList.contains('is-cut'));
  if (lineCut && vnDraftMotionOk()) {
    const step = wordCut ? Math.max(46, Math.round(TYPING_MS * 1.5)) : Math.max(40, Math.round(TYPING_MS * 1.25));
    const lead = wordCut ? 140 : 80;
    let waited = 0;
    vnTyping = setInterval(() => {
      if (waited < lead) { waited += step; return; }
      i += 1;
      if (i >= vnFullText.length) { finishTyping(); return; }
      el.textContent = vnFullText.slice(0, i);
    }, step);
    return;
  }
  vnTyping = setInterval(() => {
    i += 1;
    if (i >= vnFullText.length) { finishTyping(); return; }
    el.textContent = vnFullText.slice(0, i);
  }, TYPING_MS);
}
function playDraftTyping(el, dbox, draft) {
  const token = vnDraftToken;
  const typeMs = Math.max(22, Math.round(typingIntervalMs() * 1.7));
  const eraseMs = Math.max(15, Math.round(typingIntervalMs() * 1.2));
  let i = 0;
  const tickType = () => {
    if (token !== vnDraftToken) return;
    i += 1;
    el.textContent = draft.slice(0, i);
    if (i < draft.length) { vnDraftTimer = setTimeout(tickType, typeMs); return; }
    vnDraftTimer = setTimeout(tickErase, 360); // 잠깐 망설인 뒤 지운다
  };
  const tickErase = () => {
    if (token !== vnDraftToken) return;
    i -= 1;
    el.textContent = draft.slice(0, Math.max(0, i));
    if (i > 0) { vnDraftTimer = setTimeout(tickErase, eraseMs); return; }
    vnDraftTimer = setTimeout(() => {
      if (token !== vnDraftToken) return;
      if (vnDraftKey) { vnDraftDone.add(vnDraftKey); vnDraftKey = ''; } // 초안 연출 완료 — 이 줄은 다시 연출하지 않는다
      dbox.classList.remove('is-drafting');
      typeFinalLine(el, dbox);
    }, 260); // 한숨 고르고 고쳐 쓴다
  };
  vnDraftTimer = setTimeout(tickType, 180);
}
function finishTyping() {
  stopDraftTyping();
  if (vnDraftKey) { vnDraftDone.add(vnDraftKey); vnDraftKey = ''; } // SKIP·점프로 즉시 종료돼도 이 줄의 초안 연출은 끝난 것으로 본다
  if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
  const el = $('dialogueText'); if (el) el.textContent = vnFullText;
  const dbox = $('dialogueBox'); if (dbox) dbox.classList.remove('typing', 'is-drafting');
  vnTypingDone = true;
  const cb = vnTypeCb; vnTypeCb = null;
  if (cb) cb();
  scheduleAuto();
}

function startTyping(text, cb, draft, draftKey) {
  stopDraftTyping();
  if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
  vnFullText = text || ''; vnTypeCb = cb || null; vnTypingDone = false;
  vnDraftKey = '';
  const el = $('dialogueText'); if (!el) return;
  el.textContent = '';
  const dbox = $('dialogueBox');
  if (dbox) dbox.classList.add('typing');
  if (vnSkip || vnJumping) { finishTyping(); return; }
  const dr = (typeof draft === 'string') ? draft.trim() : '';
  if (dr && vnDraftMotionOk()) {
    // 서버 에코 등으로 같은 줄이 다시 그려지면 초안 연출을 처음부터 다시 재생한다 (완료된 줄은 vnDraftDone으로 차단)
    vnDraftKey = draftKey || '';
    if (dbox) dbox.classList.add('is-drafting');
    playDraftTyping(el, dbox, dr);
    return;
  }
  typeFinalLine(el, dbox);
}

function scheduleAuto() {
  clearTimeout(vnAutoTimer);
  if (vnJumping) return; // 선택지 점프 중에는 점프 루프가 진행을 맡는다
  if ((!vnAuto && !vnSkip) || currentView !== 'play') return;
  if ($('modalBack').classList.contains('open')) return;
  if ($('vnLogBack')?.classList.contains('open')) return;
  if ($('vnMapBack')?.classList.contains('open')) return;
  if ($('vnPovBack')?.classList.contains('open') || $('vnPovReader')?.classList.contains('open')) return;
  if ($('vnSettingsBack')?.classList.contains('open') || $('vnStatusBack')?.classList.contains('open')) return; // 설정·상태 모달 열림 중 AUTO/SKIP 일시정지
  if ($('vnEndCardBack')?.classList.contains('open')) return;
  if ($('vnNoteBack')?.classList.contains('open') || $('vnEpBack')?.classList.contains('open')) return;
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return;
  const p = ensureProg(c.id); if (p.ended || !vnTypingDone) return;
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return;
  // 무응답(침묵) 반응 중에는 전용 침묵 대사를 기준으로 AUTO/SKIP을 이어 간다 (설정·상태 모달을 닫은 뒤 재개 포함)
  const sil = (vnSilence && vnSilence.cid === c.id && vnSilence.scId === p.scene) ? vnSilence : null;
  const lines = sil ? sil.lines : effectiveLines(sc, c.id);
  const li = Math.min(Math.max(0, sil ? sil.idx : p.line), Math.max(0, lines.length - 1));
  const hasChoices = !sil && sceneChoices(sc, c.id).length > 0;
  if (li >= lines.length - 1 && hasChoices) return; // 선택지에서 정지
  // v2.9 스마트 기독 스킵 — SKIP 중 다음 줄(또는 다음 장면 첫 줄)이 아직 읽지 않은 줄이면 자동으로 멈춘다
  if (vnSkip && smartSkipEnabled() && skipNextIsUnread(c.id, p.scene, li, sil)) { stopSkipAtUnread(); return; }
  const baseWait = Math.max(1500, (vnFullText.length || 20) * 48 + 600);
  const wait = vnSkip ? 110 : Math.max(1200, Math.round(baseWait * autoWaitMult()));
  vnAutoTimer = setTimeout(() => { if (vnAuto || vnSkip) advanceStory(); }, wait);
}

/* ---------- v2.9 스마트 기독 스킵 헬퍼 (Katawa Shoujo · 백로그 #75) ---------- */
function smartSkipEnabled() { return vnSettings.smartSkip !== false; }
/* 지금 화면의 줄이 이미 읽은 줄인지 — 침묵·관찰 반응 줄은 기록 대상이 아니므로 통과(true) */
function currentLineIsRead() {
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return true;
  const p = ensureProg(c.id); if (p.ended) return true;
  if (vnSilence && vnSilence.cid === c.id && vnSilence.scId === p.scene) return true;
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return true;
  const lines = effectiveLines(sc, c.id);
  const li = Math.min(Math.max(0, Number(p.line) || 0), Math.max(0, lines.length - 1));
  return isLineRead(c.id, p.scene, li);
}
/* SKIP이 다음에 넘길 줄이 아직 안 읽은 줄인가 — 침묵 줄·관찰 반응 줄·선택지·엔딩 직전은 멈춤 대상이 아니다 */
function skipNextIsUnread(cid, scId, li, sil) {
  if (!cid || !hasStory(cid)) return false;
  if (sil) {
    const sl = sil.lines || [];
    const idx = Math.min(Math.max(0, sil.idx), Math.max(0, sl.length - 1));
    if (idx < sl.length - 1) return false;
    if (sil.next) return !isLineRead(cid, sil.next, 0);
    return false;
  }
  const sc = storyOf(cid).scenes[scId]; if (!sc) return false;
  const lines = effectiveLines(sc, cid);
  if (li < lines.length - 1) return !isLineRead(cid, scId, li + 1);
  if (sceneChoices(sc, cid).length > 0) return false;
  if (sc.ending) return false;
  if (sc.next) return !isLineRead(cid, sc.next, 0);
  return false;
}
function stopSkipAtUnread() {
  clearTimeout(vnAutoTimer);
  const was = vnSkip;
  vnSkip = false;
  syncVnControls();
  if (was) toast('📖 처음 보는 대사 — 스마트 스킵을 멈췄어요.');
}
/* 줄을 실제로 넘겨 다음 줄·다음 장면으로 갈 때 그 줄을 '읽음'으로 기록한다 (⏭ 선택지 점프·침묵 줄은 제외) */
function markCurrentLineRead() {
  if (vnJumping) return;
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return;
  const p = ensureProg(c.id); if (p.ended) return;
  if (vnSilence && vnSilence.cid === c.id && vnSilence.scId === p.scene) return;
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return;
  const lines = effectiveLines(sc, c.id);
  const li = Math.min(Math.max(0, Number(p.line) || 0), Math.max(0, lines.length - 1));
  markLineRead(c.id, p.scene, li);
}

function advanceStory() {
  if (currentView !== 'play') return;
  if ($('modalBack').classList.contains('open')) return;
  if ($('vnLogBack')?.classList.contains('open')) return;
  if ($('vnMapBack')?.classList.contains('open')) return;
  if ($('vnPovBack')?.classList.contains('open') || $('vnPovReader')?.classList.contains('open')) return;
  if ($('vnSettingsBack')?.classList.contains('open') || $('vnStatusBack')?.classList.contains('open')) return;
  if ($('vnEndCardBack')?.classList.contains('open')) return;
  if ($('vnNoteBack')?.classList.contains('open') || $('vnEpBack')?.classList.contains('open')) return;
  const c = getChar(activeCharId); if (!c || !hasStory(c.id)) return;
  const p = ensureProg(c.id); if (p.ended) return;
  const sc = storyOf(c.id).scenes[p.scene]; if (!sc) return;
  // 타이핑 중에는 클릭/탭/스페이스로 즉시 완성하지 않음 — 자연 완료를 기다렸다가 다음 줄로
  if (!vnTypingDone) {
    // v2.30 예외 — 비트 컷(.is-cut·.is-word)의 짧은 리듬 타이핑은 클릭/키로 즉시 완성한다(다음 줄로 넘어가지는 않음)
    const db = $('dialogueBox');
    if (db && (db.classList.contains('is-cut') || db.classList.contains('is-word'))) finishTyping();
    return;
  }
  // v2.21 — 한 박자 침묵 컷 「…」 중에 한 번 더 클릭/키를 누르면 기다리지 않고 바로 첫 반응 줄로 통과
  if (vnChoiceBeat) { finishChoiceBeat(); return; }
  // v2.24 — 말풍선 누적 고백 컷: 아직 말풍선이 남았으면 다음 한 칸만 더 쌓고 멈춘다(진행·호감도 변화 없음)
  {
    const bLines = effectiveLines(sc, c.id);
    const bli = Math.min(Math.max(0, p.line), Math.max(0, bLines.length - 1));
    const bCur = bLines[bli];
    const bList = (bCur && Array.isArray(bCur.bubbles)) ? bCur.bubbles.filter(x => typeof x === 'string' && x.trim()) : null;
    if (bList && bList.length && vnBubbles && vnBubbles.key === `${c.id}|${p.scene}|${bli}` && vnBubbles.idx < bList.length - 1) {
      vnBubbles.idx += 1;
      vnAudio.playSfx('advance');
      renderPlay();
      return;
    }
  }
  // v2.12 — 선택 결과 크리스탈·온도 전환 배너는 다음 대사로 넘어갈 때 사라진다
  dismissChoiceFeedback();
  // 무응답(침묵) 반응 — 전용 대사를 차례로 넘긴 뒤 원래 다음 장면으로 이어 간다
  if (vnSilence && vnSilence.cid === c.id && vnSilence.scId === p.scene) {
    const sil = vnSilence;
    const silLines = sil.lines || [];
    const sli = Math.min(Math.max(0, sil.idx), Math.max(0, silLines.length - 1));
    if (sli < silLines.length - 1) { sil.idx = sli + 1; vnAudio.playSfx('advance'); renderPlay(); return; }
    vnSilence = null;
    if (sil.kind !== 'react') {
      if (sil.aff) applyAff(p, sil.aff);
      p.flags.lastSilence = sil.scId;
    }
    saveProgress();
    if (sil.next) { vnAudio.playSfx('advance'); goScene(c.id, sil.next); }
    return;
  }
  const lines = effectiveLines(sc, c.id);
  const li = Math.min(Math.max(0, p.line), Math.max(0, lines.length - 1));
  const hasChoices = sceneChoices(sc, c.id).length > 0;
  if (li < lines.length - 1) {
    markCurrentLineRead(); // v2.9 — 지나간 줄을 읽음으로 기록 (스마트 기독 스킵)
    p.line = li + 1; vnAudio.playSfx('advance'); saveProgress(); renderPlay(); return;
  }
  if (hasChoices) return; // 선택지 대기
  if (sc.ending) { markCurrentLineRead(); resolveEnding(c.id, sc.ending); return; }
  if (sc.next) { markCurrentLineRead(); vnAudio.playSfx('advance'); goScene(c.id, sc.next); }
}

function syncVnControls() {
  const a = $('btnAuto'), s = $('btnSkip');
  if (a) { a.classList.toggle('on', vnAuto); a.textContent = vnAuto ? 'AUTO ●' : 'AUTO'; }
  if (s) { s.classList.toggle('on', vnSkip); s.textContent = vnSkip ? 'SKIP ▶▶' : 'SKIP'; }
  const bg = $('btnBgm'), sf = $('btnSfx');
  if (bg) { const on = vnAudio.bgmOn; bg.classList.toggle('on', on); bg.textContent = on ? 'BGM ON' : 'BGM OFF'; bg.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  if (sf) { const on = vnAudio.sfxOn; sf.classList.toggle('on', on); sf.textContent = on ? 'SFX ON' : 'SFX OFF'; sf.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  // v2.15 — ≡ 메뉴(드로어) 안 BGM·SFX 토글도 같은 상태를 표시
  const pbg = $('playBgmBtn'), psf = $('playSfxBtn');
  if (pbg) { const on = vnAudio.bgmOn; pbg.classList.toggle('on', on); pbg.textContent = on ? '🎵 BGM ON' : '🎵 BGM OFF'; pbg.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  if (psf) { const on = vnAudio.sfxOn; psf.classList.toggle('on', on); psf.textContent = on ? '🔊 SFX ON' : '🔊 SFX OFF'; psf.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  const j = $('btnJumpChoice'), pj = $('playJumpBtn');
  if (j) { j.classList.toggle('on', vnJumping); j.textContent = vnJumping ? '⏹ 멈추기' : '⏭ 선택지'; j.setAttribute('aria-pressed', vnJumping ? 'true' : 'false'); }
  if (pj) pj.textContent = vnJumping ? '⏹ 점프 멈추기' : '⏭ 다음 선택지까지 점프';
}

/* v2.15 — 지난 대사 LOG 화자별 퍼스널컬러: 극야=시안/블루 · 쿄돌=웜 골드/오렌지 · 나레이터·주인공=중립 화이트/슬레이트 */
function logSpeakerKind(h) {
  const who = String(h.who || '');
  if (who === '나레이터') return 'narr';
  if (who === '나') return 'mine';
  if (who === '극야') return 'geukya';
  if (who === '쿄돌') return 'kyodol';
  return (h.charId || 'haru') === 'kyodol' ? 'kyodol' : 'geukya';
}
/* ---------- v2.36 — 「장면 요약 보기」 (32회차 아사 『go back (고백)』 $0 이식) ----------
   LOG(지난 대사) 헤더의 보조 토글 `📝 장면 요약`으로 지금 읽은 곳까지의 장·장면 상황을 1~2줄 읽기 전용 미니 카드로 보여 준다.
   - 스포일러 없는 현재 장의 상황 설명(CHAPTER_SUMMARIES · 장별 1~2문장) + 현재 장 제목 + 지금 위치(place)
   - 캐릭터별 완전 격리(activeCharId · CHAPTER_SUMMARIES[cid]) · 순수 조회(진행·호감도·flags·저장값 변경 0)
   - LOG를 열 때마다 접힌 상태로 시작하고 토글로 펼친다. 닫기·화면 이탈 시 접힘. */
const CHAPTER_SUMMARIES = {
  haru: {
    G1: '전학 온 지 보름, 방송부 보조가 된 첫날 밤. 스튜디오에서 밤 10시 12분짜리 방송을 이끄는 극야와 첫인사를 나눈다.',
    G2: '창고에서 예비 케이블을 찾다가 3년 전 날짜의 「0호 테이프」를 발견한다. 테이프에 담긴 목소리와 10월 31일의 흔적이 조금씩 겹쳐지기 시작한다.',
    G3: '비 오는 수요일, 송출 도중 정확히 12초간 잡음이 끊긴다. 안테나와 대본 여백을 살피며 그 12초의 정체를 쫓는다.',
    G4: '목요일, 혼자서 대본을 고쳐 읽던 극야의 낯선 모습을 목격한다. 라디오 너머 누군가 이 방송을 지켜보고 있다는 의심이 번진다.',
    G5: '금요일 밤, 극야가 방송 전에 "나에 대해 아는 것"을 묻는다. 지금까지 모아 둔 관찰 단서로 답을 준비하는 세 번의 질문이 이어진다.',
    G6: '토요일 밤, 한 달 치 로그가 22:00~22:12에만 찍힌 것을 알게 된다. 도서관 열두 번째 서가에서 3년 전의 흔적을 찾아 나선다.',
    G7: '일요일, 방송부실의 마지막 밤. 12분짜리 마지막 방송을 앞두고 극야는 끝내 답을 듣겠다고 말한다.'
  },
  kyodol: {
    K1: '전학 온 지 사흘, 도서관 도우미가 된 첫날. 대출대에서 만난 학생회장 선배 쿄돌은 다정하지만 어딘가 벽이 느껴지는 사람이다.',
    K2: '대출 카드가 비어 있는 채 「열두 번째 서가 · 10월 31일 반납」으로 적힌 책 한 권. 3년 전 장부를 넘기며 반납되지 않은 책의 행방을 쫓는다.',
    K3: '비 오는 수요일, 가을 낭독회 모집 공고가 붙고 쿄돌은 낭독회를 맡길 꺼려한다. 우산 한 자루를 나눠 쓰며 그의 속마음을 조금 알게 된다.',
    K4: '구 서고 폐쇄와 폐기 예정을 알리는 통보문이 붙는다. 남아서 장서록 마지막 장을 채우는 밤 작업이 시작된다.',
    K5: '금요일, 쿄돌이 기록 대조를 제안한다. 지금까지 모은 관찰 단서로 그가 숨긴 약점을 가려내는 세 번의 질문이 이어진다.',
    K6: '봉인 전날 밤의 구 서고. 열두 번째 서가와 3년 전 0호의 흔적을 찾아 서고 안쪽을 살핀다.',
    K7: '10월 31일 저녁, 봉인 직전의 낭독회. 마지막 장을 앞두고 둘만 남은 옥상에서 이야기의 끝을 고르게 된다.'
  }
};
let logSummaryOpen = false;
function sceneSummaryOf(cid) {
  const story = storyOf(cid);
  if (!story || !story.scenes) return null;
  const p = state.progress && state.progress[cid];
  const scId = (p && story.scenes[p.scene]) ? p.scene : story.start;
  const sc = story.scenes[scId];
  if (!sc) return null;
  const chKey = sc.ch || `Ch.${sc.day || 1}`;
  const situ = (CHAPTER_SUMMARIES[cid] && CHAPTER_SUMMARIES[cid][chKey]) || '';
  if (!situ) return null;
  const chapter = String(sc.title || '').trim(); // 같은 장의 모든 장면 title이 같다
  const place = String(sc.place || '').trim();
  return { cid, scId, chKey, chapter, place, situ, ended: !!(p && p.ended) };
}
function syncLogSummaryOpen() {
  const card = $('vnLogSummary'), btn = $('vnLogSummaryBtn');
  if (card) card.hidden = !(logSummaryOpen && card.innerHTML);
  if (btn) { btn.setAttribute('aria-expanded', logSummaryOpen ? 'true' : 'false'); btn.textContent = logSummaryOpen ? '📝 장면 요약 접기' : '📝 장면 요약'; }
}
function hideLogSummary() {
  logSummaryOpen = false;
  const card = $('vnLogSummary'), btn = $('vnLogSummaryBtn');
  if (card) { card.hidden = true; card.innerHTML = ''; card.dataset.key = ''; }
  if (btn) { btn.hidden = false; btn.setAttribute('aria-expanded', 'false'); btn.textContent = '📝 장면 요약'; }
}
function renderLogSummary(cid) {
  const card = $('vnLogSummary'), btn = $('vnLogSummaryBtn');
  if (!card || !btn) return;
  const info = sceneSummaryOf(cid);
  if (!info) { hideLogSummary(); btn.hidden = true; return; }
  btn.hidden = false;
  const key = `${cid}|${info.scId}|${info.chKey}`;
  if (card.dataset.key !== key) {
    card.dataset.key = key;
    card.innerHTML = `<div class="ls-head"><span class="ls-kicker">📝 현재 장면 요약</span><span class="ls-chapter">${esc(info.chapter)}</span></div>` +
      `<p class="ls-situation">${esc(info.situ)}</p>` +
      `<p class="ls-now"><span class="ls-now-k">지금</span>${esc(info.place)}${info.ended ? ' · 엔딩 도달' : ''}</p>` +
      `<p class="ls-foot">지금까지 읽은 곳까지의 요약이에요 · 진행·호감도에는 영향이 없어요</p>`;
  }
  syncLogSummaryOpen();
}
function openVnLog() {
  const list = $('vnLogList'); if (!list) return;
  list.innerHTML = '';
  const rows = vnHistory.filter(h => (h.charId || 'haru') === activeCharId);
  if (!rows.length) list.innerHTML = '<p class="muted" style="padding:16px;">아직 기록된 대사가 없어요.</p>';
  rows.forEach(h => {
    const kind = logSpeakerKind(h);
    const row = document.createElement('div');
    row.className = `log-row log-${kind}` + (kind === 'narr' ? ' narr' : kind === 'mine' ? ' mine' : '');
    row.dataset.speaker = kind;
    row.innerHTML = `<span class="log-who">${esc(h.who)}</span><span class="log-text">${esc(h.text)}</span>`;
    list.appendChild(row);
  });
  logSummaryOpen = false; // v2.36 — 열 때마다 접힌 상태로 시작(토글로 펼침)
  renderLogSummary(activeCharId);
  $('vnLogBack').classList.add('open');
  pauseChoiceTimer();
  list.scrollTop = list.scrollHeight;
}
function closeVnLog() { logSummaryOpen = false; syncLogSummaryOpen(); $('vnLogBack')?.classList.remove('open'); resumeChoiceTimer(); } // v2.36 — 닫으면 장면 요약도 접힘

function resetVnTransient() {
  stopDraftTyping();
  if (vnTyping) { clearInterval(vnTyping); vnTyping = null; }
  $('dialogueBox')?.classList.remove('typing', 'is-drafting', 'is-narr-label');
  hideDialogueSignal(); // v2.34 — 화면 이탈·불러오기·초기화 시 파형 배지 정리
  clearTimeout(vnAutoTimer);
  clearChoiceTimer();
  dismissChoiceFeedback(); // v2.12 — 화면 이탈·불러오기·초기화 시 선택 피드백도 정리
  clearChoiceBeat(); // v2.21 — 화면 이탈·불러오기·초기화 시 침묵 컷 타이머도 정리
  vnBubbles = null; renderVnBubbles(null, 0, ''); // v2.24 — 말풍선 누적 컷 상태·DOM 정리
  clearReactCut(); // v2.20 — 화면 이탈·불러오기·초기화 시 리액션 컷 클래스도 정리
  hideSceneTransition(); // v2.18 — 화면 이탈·불러오기·초기화 시 장면 전환 카드도 정리
  hideChapterTitleCard(); // v2.31 — 화면 이탈·불러오기·초기화 시 챕터 타이틀 카드 정리
  hideClueGainToast(); // v2.31 — 화면 이탈·불러오기·초기화 시 단서 획득 토스트 정리
  hideTrustLineToast(); // v2.38 — 화면 이탈·불러오기·초기화·캐릭터 전환 시 신뢰 한 줄 토스트 정리
  hideScenePlaceStamp(); // v2.32 — 화면 이탈·불러오기·초기화 시 장면 시간·장소 스탬프 정리
  hideChapterBookmark(); // v2.39 — 화면 이탈·불러오기·초기화 시 장 경계 책갈피 한 줄 정리
  hideChoiceHook(); // v2.32 — 화면 이탈·불러오기·초기화 시 선택지 속마음 훅 정리
  hideRecheck(); // v2.33 — 화면 이탈·불러오기·초기화 시 다시 살펴보기 정리
  hideNextScenePreview(); // v2.36 — 화면 이탈·불러오기·초기화 시 다음 장면 예고 줄 정리
  hideClueSparkle(); // v2.39 — 화면 이탈·불러오기·초기화 시 탐색 스파클·미니 툴팁 정리
  hideLogSummary(); // v2.36 — 화면 이탈·불러오기·초기화 시 장면 요약 카드 정리
  vnJumping = false;
  if (vnJumpTimer) { clearTimeout(vnJumpTimer); vnJumpTimer = null; }
  vnSilence = null;
  vnAuto = false; vnSkip = false; vnTypingDone = true;
  vnUiHidden = false;
  $('vnLogBack')?.classList.remove('open');
  $('vnMapBack')?.classList.remove('open');
  $('vnPovBack')?.classList.remove('open');
  $('vnPovReader')?.classList.remove('open');
  $('vnSettingsBack')?.classList.remove('open');
  $('vnStatusBack')?.classList.remove('open');
  $('vnEndCardBack')?.classList.remove('open');
  povReaderIdx = -1;
  $('vnDrawer')?.classList.remove('open');
  $('vnDrawerScrim')?.classList.remove('open');
  setVnDrawerA11y(false); // v2.19 — 화면 이탈·초기화 시에도 닫힘 접근성 상태(aria-hidden·inert)를 다시 적용
  vnDrawerReturnFocus = null;
  $('stageBox')?.classList.remove('ui-hidden');
  $('stageBox')?.classList.remove('is-speaker-spot'); // v2.40 — 화면 이탈·불러오기·초기화 시 화자 스포트라이트 디밍 정리
  clearImmersionIdle(); // v2.30 — 화면 이탈·초기화 시 몰입 모드 타이머·클래스 정리
  syncVnControls();
}

/* ---------- 렌더: 도감 (엔딩 · 카드 · 인물 노트) — 캐릭터별 도감 전환 ---------- */
/* v2.37 — 「인물 노트」 탭 데이터: 기존 스토리·속마음(POV)·공개 프로필에서 이미 확정된 사실만 담는다.
   추리 정답(알레르기·기호·습관·약점)과 후반부 반전·히든 엔딩 스포일러는 넣지 않는다. 신규 이미지 0 · 텍스트만. */
const CHAR_NOTES = {
  haru: {
    cid: 'haru', name: '극야', kicker: 'NIGHT BROADCAST', icon: '🎙', accent: 'night',
    role: '2학년 · 방송부 · 밤 10시 DJ', route: '「심야 주파수 10PM」', sub: '12분의 목격자', mbti: 'ENFP',
    summary: '사월의 밤, 매일 22시 12분짜리 방송을 혼자 켜 온 2학년 DJ. 말로는 다정하지만 방송을 앞두면 말수가 줄고, 손이 먼저 움직인다.',
    profile: [
      ['소속', '2학년 · 방송부'],
      ['첫 만남', '사월 넷째 주 월요일 밤 9시 30분 · 방송부실 앞 복도 → 스튜디오'],
      ['방송', '매일 밤 10시, 정확히 12분 — 「심야 주파수 10PM」']
    ],
    likes: [
      '밤 10시의 12분짜리 방송. 오프닝 대본은 매일 밤 12분에 맞춰 다시 쓴다.',
      '오래 남는 목소리와 손때 밴 대본, 스탠드 마이크와 헤드폰이 놓인 스튜디오.',
      '말로는 다정하지만 방송을 앞두면 말수가 줄고, 손이 먼저 움직인다.'
    ],
    watch: [
      '방송 전, 헤드폰을 끼우는 순서와 마이크를 다루는 손끝.',
      '스튜디오 책상 위 대본·마커·간식의 작은 변화.',
      '그가 말끝을 흐리거나, 유독 피하는 음식과 냄새.',
      '단서 3개가 모이면 📓 관찰 노트에서 추리로 확정할 수 있어요.'
    ],
    quote: '오늘도 청취자는 한 명. …그 한 명이, 너였으면 좋겠다고 생각한 밤이 있어.'
  },
  kyodol: {
    cid: 'kyodol', name: '쿄돌', kicker: 'AUTUMN LIBRARY', icon: '🍁', accent: 'autumn',
    role: '19세 · 3학년 학생회장 · 도서관 도우미', route: '「열두 번째 서가」', sub: '낙엽 장서록', mbti: 'ISFP',
    summary: '다정한데 어딘가 벽이 느껴지는 19세 학생회장 선배. 사람들 일에는 무심해 보이지만, 도서관의 마지막 기록만은 혼자서도 조용히 끝까지 적어 왔다.',
    profile: [
      ['소속', '3학년 · 학생회장 · 도서관 도우미'],
      ['첫 만남', '시월 넷째 주 월요일 점심시간 · 도서관 대출대'],
      ['기록', '폐쇄를 앞둔 구 서고 책을 한 권씩 적는 「낙엽 장서록」']
    ],
    likes: [
      '조용한 도서관과 창가 셋째 자리 — 빗소리가 제일 잘 들리는 자리.',
      '책을 정갈하게 다루는 손버릇과, 나중에 누가 읽을 기록을 정확히 남기는 일.',
      '정중한 존댓말과 예의. 다정하게 굴어도 선을 넘는 건 다르다고 말한다.'
    ],
    watch: [
      '책을 펼치기 전, 안경을 다루는 손과 책등을 살펴보세요.',
      '그가 따라 마시는 커피의 색과 설탕 봉지의 개수를 눈여겨보세요.',
      '식탁에서 그가 권하거나 슬쩍 피하는 간식을 기억해 두세요.',
      '단서 3개가 모이면 📓 관찰 노트에서 추리로 확정할 수 있어요.'
    ],
    quote: '다정하게 굴는 건 어렵지 않아요. …그 선을 넘어오는 건, 조금 다르지만요.'
  }
};
const CHAR_NOTE_ORDER = ['haru', 'kyodol'];
/* 현재 캐릭터의 기록(호감도·엔딩·관찰 확정 수) — 순수 조회(저장·수정 없음) */
function noteStatusOf(cid) {
  const prog = state.progress && state.progress[cid];
  const aff = (prog && typeof prog.aff === 'number' && isFinite(prog.aff)) ? Math.max(0, Math.min(100, Math.round(prog.aff))) : 20;
  const got = getMeta().endings || {};
  const ends = endingsOf(cid);
  const endCount = ends.filter(e => got[e.id]).length;
  return { aff, endCount, endTotal: ends.length, dCount: deducedCountOf(cid), dTotal: (DEDUCTION_TARGETS[cid] || []).length };
}
function charNoteCardHtml(cid) {
  const n = CHAR_NOTES[cid]; if (!n) return '';
  const st = noteStatusOf(cid);
  const rows = n.profile.map(r => `<div class="cn-row"><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('');
  const list = arr => arr.map(t => `<li>${esc(t)}</li>`).join('');
  return `<article class="cnote-card cnote-${esc(n.accent)}" data-cnote-card="${esc(cid)}">` +
    `<header class="cnote-head"><span class="cnote-ic" aria-hidden="true">${n.icon}</span>` +
    `<div class="cnote-id"><span class="cnote-kicker">${esc(n.kicker)}</span>` +
    `<h4 class="cnote-name">${esc(n.name)}</h4>` +
    `<p class="cnote-role">${esc(n.role)}</p></div>` +
    `<span class="cnote-mbti" title="MBTI">${esc(n.mbti)}</span></header>` +
    `<p class="cnote-route">${esc(n.route)} <span>${esc(n.sub)}</span></p>` +
    `<p class="cnote-summary">${esc(n.summary)}</p>` +
    `<dl class="cnote-facts">${rows}</dl>` +
    `<div class="cnote-sec"><h5>취향</h5><ul>${list(n.likes)}</ul></div>` +
    `<div class="cnote-sec"><h5>관찰 포인트</h5><ul>${list(n.watch)}</ul></div>` +
    `<blockquote class="cnote-quote">“${esc(n.quote)}”</blockquote>` +
    `<footer class="cnote-status"><span>지금 기록</span> 호감도 <b>${st.aff}%</b> · 엔딩 <b>${st.endCount}/${st.endTotal}</b> · 관찰 확정 <b>${st.dCount}/${st.dTotal}</b></footer>` +
    `</article>`;
}
function renderCharNotes() {
  const grid = $('charNotesGrid'); if (!grid) return;
  const f = (collectionNoteFilter === 'haru' || collectionNoteFilter === 'kyodol') ? collectionNoteFilter : 'all';
  document.querySelectorAll('[data-cnote]').forEach(b => {
    const on = b.dataset.cnote === f;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const ids = CHAR_NOTE_ORDER.filter(id => f === 'all' || id === f);
  grid.dataset.filter = f;
  grid.innerHTML = ids.map(id => charNoteCardHtml(id)).join('');
}
function renderCollectionChars() {
  const box = $('collectionCharTabs'); if (!box) return;
  box.innerHTML = '';
  const cur = collectionCid();
  state.chars.filter(c => hasStory(c.id)).forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-tab' + (c.id === cur ? ' active' : '');
    b.textContent = `${c.name} 도감`;
    b.onclick = () => { collectionCharId = c.id; if (collectionTab === 'notes') collectionNoteFilter = c.id; renderCollection(); };
    box.appendChild(b);
  });
}
function renderCollection() {
  renderCollectionChars();
  document.querySelectorAll('[data-ctab]').forEach(b => b.classList.toggle('active', b.dataset.ctab === collectionTab));
  $('ctabEndings').style.display = collectionTab === 'endings' ? 'block' : 'none';
  $('ctabCards').style.display = collectionTab === 'cards' ? 'block' : 'none';
  const ep = $('ctabEpilogue'); if (ep) ep.style.display = collectionTab === 'epilogue' ? 'block' : 'none';
  const nt = $('ctabNotes'); if (nt) nt.style.display = collectionTab === 'notes' ? 'block' : 'none'; // v2.37 — 「인물 노트」 탭
  if (collectionTab === 'endings') renderEndings();
  else if (collectionTab === 'cards') renderCards();
  else if (collectionTab === 'epilogue') renderEpiloguePanel();
  else if (collectionTab === 'notes') renderCharNotes(); // v2.37
}

/* v2.15 — 해금 전 엔딩 스포일러 차단: 해금 전에는 제목만 노출(핵심 단서 단어는 ??로 마스킹)하고
   설명·해금 조건·등급 배지는 숨긴다. 해금 후에는 원래 제목·설명·등급이 그대로 보인다. */
const ENDING_SPOILER_WORDS = ['복숭아', '귤', '청취자 0', '레몬', '알레르기'];
function endingTitleFor(e, achieved) {
  if (achieved) return e.name || '';
  if (e.lockedName) return e.lockedName;
  let t = String(e.name || '');
  ENDING_SPOILER_WORDS.forEach(w => { if (t.includes(w)) t = t.split(w).join('??'); });
  return t;
}
function renderEndings() {
  const list = endingsOf(collectionCid());
  const m = getMeta();
  const got = m.endings || {};
  const gotCount = list.filter(e => got[e.id]).length;
  const cntR = r => list.filter(e => (e.rank || 'NORMAL') === r && got[e.id]).length;
  const totR = r => list.filter(e => (e.rank || 'NORMAL') === r).length;
  const rankKeys = ['TRUE', 'GOOD', 'NORMAL', 'BAD', 'HIDDEN'];
  $('endingSummary').textContent = `달성 ${gotCount} / ${list.length}종 · ` + rankKeys.map(r => `${r} ${cntR(r)}/${totR(r)}`).join(' · ');
  const grid = $('endingGrid');
  grid.innerHTML = '';
  list.forEach(e => {
    const achieved = !!got[e.id];
    const div = document.createElement('div');
    div.className = 'ending-item ' + (achieved ? 'got' : 'locked');
    const title = endingTitleFor(e, achieved);
    div.innerHTML = achieved ? `
      <div class="ei-top"><span class="ei-icon">${e.icon}</span><span class="badge-type bt-${esc(e.type)}">${esc(e.rank || e.type)}</span></div>
      <div class="ei-name">${esc(title)}</div>
      <div class="ei-hint">${esc(e.hint)}</div>
      <div class="ei-state">달성 완료 · ${esc(fmtTime(got[e.id]))}</div>` : `
      <div class="ei-top"><span class="ei-icon">🔒</span></div>
      <div class="ei-name">${esc(title)}</div>
      <div class="ei-mask">미해금 · 해금하면 설명이 열려요</div>
      <div class="ei-state">미달성</div>`;
    grid.appendChild(div);
  });
}

function renderCards() {
  const cid = collectionCid();
  const list = cardsOf(cid);
  const counts = { '노말': 0, '에픽': 0, '레전더리': 0 };
  list.forEach(c => { if (hasCard(c.id)) counts[c.tier]++; });
  const totalOwned = list.filter(c => hasCard(c.id)).length;
  $('cardSummary').textContent = `보유 ${totalOwned} / ${list.length}종 · 노말 ${counts['노말']}/${list.filter(c => c.tier === '노말').length} · 에픽 ${counts['에픽']}/${list.filter(c => c.tier === '에픽').length} · 레전더리 ${counts['레전더리']}/${list.filter(c => c.tier === '레전더리').length}`;
  const grid = $('cardGrid');
  grid.innerHTML = '';
  list.forEach(card => {
    const owned = hasCard(card.id);
    const cost = CARD_UNLOCK_COST[card.tier] || 1;
    const div = document.createElement('div');
    div.className = 'card-item' + (owned ? ' got' : ' locked');
    // v2.15 — 미해금 카드는 해금 조건·이름·소장 안내를 완전히 숨기고 등급 배지만 보여 준다 (해금 후에는 원래 정보)
    div.innerHTML = owned ? `
      <div class="ci-thumb">
        <img class="${esc(card.fx)}" src="${esc(geukyaV(card.src))}" alt="${esc(card.name)}">
        <span class="ci-tier tier-${TIER_KEY[card.tier]}">${esc(card.tier)}</span>
        <span class="ci-owned">보유</span>
      </div>
      <div class="ci-body">
        <div class="ci-name">${esc(card.name)}</div>
        <div class="ci-hint">${esc(card.hint)}</div>
      </div>` : `
      <div class="ci-thumb">
        <img class="${esc(card.fx)}" src="${esc(geukyaV(card.src))}" alt="${esc(card.tier)} 등급 미해금 카드">
        <span class="ci-tier tier-${TIER_KEY[card.tier]}">${esc(card.tier)}</span>
        <div class="ci-lock" aria-label="미해금 카드">🔒</div>
      </div>
      <div class="ci-body">
        <div class="ci-name">???</div>
      </div>`;
    div.onclick = () => {
      if (owned) {
        showModal({ title: `[${card.tier}] ${card.name}`, msg: card.hint, imgSrc: geukyaV(card.src), buttons: [{ label: '닫기' }] });
      } else {
        doSpend({ kind: 'card', itemId: card.id, charId: cid }, {
          title: `${card.tier} 카드 소장`,
          desc: `미공개 ${card.tier} 카드를 슬레이트 ${cost}개(프로토타입 예시값)로 직접 소장해요.\n(플레이 선택·엔딩으로도 해금돼요)`,
          onDone: (res) => { if (!res.already) { toast(`[${card.tier}] 「${card.name}」 카드 해금!`); renderCards(); } }
        });
      }
    };
    grid.appendChild(div);
  });
}

/* ---------- 렌더: 보이스 샵 ---------- */
function renderTouchReactions() {
  const listEl = $('touchList'); if (!listEl) return;
  listEl.innerHTML = '';
  KYODOL_TOUCH_REACTIONS.forEach(t => {
    const card = document.createElement('div');
    card.className = 'voice-card';
    card.innerHTML = `
      <div class="voice-top">
        <div>
          <div class="voice-title">${esc(t.title)}</div>
          <div class="voice-meta">🍁 쿄돌 · ${t.seconds}초 · 터치 반응 (무료)</div>
        </div>
        <span class="status-chip approved">바로 듣기</span>
      </div>
      <audio controls preload="metadata" src="${esc(t.src)}"></audio>
      <div class="voice-caption"><span class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span> “${esc(t.caption)}”</div>
    `;
    listEl.appendChild(card);
  });
}
function renderLipsyncClips() {
  const listEl = $('lipsyncList'); if (!listEl) return;
  listEl.innerHTML = '';
  KYODOL_LIPSYNC_CLIPS.forEach(t => {
    const card = document.createElement('div');
    card.className = 'voice-card';
    card.innerHTML = `
      <div class="voice-top">
        <div>
          <div class="voice-title">${esc(t.title)}</div>
          <div class="voice-meta">🍁 쿄돌 · ${t.seconds}초 · 립싱크용 음성 (표정 연동 준비)</div>
        </div>
        <span class="status-chip approved">미리 듣기</span>
      </div>
      <audio controls preload="metadata" src="${esc(t.src)}"></audio>
      <div class="voice-caption">“${esc(t.caption)}”</div>
    `;
    listEl.appendChild(card);
  });
}
function renderVoice() {
  const listEl = $('voiceList');
  listEl.innerHTML = '';
  ALL_VOICE_CLIPS.forEach(v => {
    const cost = calcVoiceCost(v.seconds);
    const open = !!state.unlocks?.voices?.[v.id];
    const card = document.createElement('div');
    card.className = 'voice-card';
    card.innerHTML = `
      <div class="voice-top">
        <div>
          <div class="voice-title">${esc(v.title)}</div>
          <div class="voice-meta">${v.charId === 'kyodol' ? '🍁 쿄돌' : '🎤 극야'} · ${v.seconds}초 → 자동 계산: 슬레이트 ${cost}개 (10초당 1개 올림)</div>
        </div>
        ${open ? '<span class="status-chip approved">해금 완료</span>' : `<button class="btn sm" data-vunlock="${esc(v.id)}">슬레이트 ${cost}개로 해금</button>`}
      </div>
      ${open ? `${v.src ? `<audio controls preload="metadata" src="${esc(v.src)}"></audio>` : ''}
        <div class="voice-caption"><span class="voice-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span> “${esc(v.caption)}”</div>` : ''}
    `;
    const btn = card.querySelector('[data-vunlock]');
    if (btn) btn.onclick = () => {
      doSpend({ kind: 'voice', itemId: v.id, title: v.title, charId: v.charId || 'haru' }, {
        title: '보이스 클립 해금',
        desc: `「${v.title}」 (${v.seconds}초) 보이스를 해금해요.\n규칙: 10초당 슬레이트 1개(올림) → ${v.seconds}초 = 슬레이트 ${cost}개`,
        onDone: (res) => { if (!res.already) { toast('보이스 클립이 열렸어요!'); renderVoice(); } }
      });
    };
    listEl.appendChild(card);
  });
  renderTouchReactions();
  renderLipsyncClips();
}

/* ---------- 렌더: 굿즈샵 (카드 수집 커트라인 게이트) ---------- */
function renderGoods() {
  const counts = ownedCardCounts();
  const gateEl = $('goodsGate');
  const order = ['레전더리', '에픽', '노말'];
  let open = true;
  let html = '';
  order.forEach(t => {
    const have = counts[t]; const need = GOODS_THRESHOLDS[t];
    if (have < need) open = false;
    const pct = Math.min(100, Math.round((have / need) * 100));
    html += `<div class="gate-row">
      <div class="gate-head"><span>${t} 카드 수집</span><span>${have} / ${need} (${pct}%)</span></div>
      <div class="gate-track"><div class="gate-fill ${t === '레전더리' ? 'legend' : ''}" style="width:${pct}%"></div></div>
    </div>`;
  });
  html += `<div class="gate-status ${open ? 'open' : 'locked'}">${open ? '✅ 커트라인 달성! 굿즈샵이 열렸어요. (프로토타입에서는 구매 예시로 동작)' : '🔒 커트라인 미달 — 굿즈샵이 잠겨 있어요. 카드를 모아 희소성을 채워 보세요.'}</div>
    <p class="muted" style="margin-top:8px;">커트라인: ${esc(GOODS_THRESHOLDS_NOTE)}</p>`;
  gateEl.innerHTML = html;

  const listEl = $('goodsList');
  listEl.innerHTML = '';
  GOODS_ITEMS.forEach(g => {
    const div = document.createElement('div');
    div.className = 'goods-item' + (open ? '' : ' locked');
    div.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center;"><span class="gi-icon">${g.icon}</span><div><div class="gi-name">${esc(g.name)}</div><div class="gi-sub">${esc(g.sub)}</div></div></div>
      <button class="btn sm ${open ? '' : 'ghost'}" ${open ? '' : 'disabled'}>${open ? '구매 가능 (예시)' : '🔒 잠김'}</button>`;
    const btn = div.querySelector('button');
    if (open) btn.onclick = () => toast('프로토타입에서는 실제 결제 없이 활성화 상태만 보여 줘요.');
    listEl.appendChild(div);
  });
}

/* ---------- 렌더: DLC · 시즌 ---------- */
function renderDlc() {
  const m = getMeta();
  const listEl = $('dlcList');
  listEl.innerHTML = '';
  const ends = m.endings || {};
  DLC_ITEMS.forEach(d => {
    const wished = !!(m.dlcWish || {})[d.id];
    const div = document.createElement('div');
    div.className = 'dlc-item';
    div.innerHTML = `
      <span class="di-icon">${d.icon}</span>
      <div style="flex:1;">
        <div class="di-name">${esc(d.name)} <span class="sample-tag">출시 예정</span></div>
        <div class="di-sub">${esc(d.sub)}</div>
        <div class="di-meta">슬레이트 ${d.price}개 (프로토타입 예시값) · ${esc(d.tag)}</div>
      </div>
      <button class="btn sm ${wished ? 'ok' : 'ghost'}">${wished ? '관심 등록됨' : '관심 등록'}</button>`;
    div.querySelector('button').onclick = () => {
      const cur = { ...(metaRaw().dlcWish || {}) };
      cur[d.id] = !cur[d.id];
      setMeta({ dlcWish: cur });
      toast(cur[d.id] ? `「${d.name}」 관심 등록!` : `「${d.name}」 관심 해제`);
      renderDlc();
    };
    listEl.appendChild(div);
  });
  const note = document.createElement('p');
  note.className = 'muted';
  note.textContent = `보유 엔딩: ${Object.keys(ends).length}종 — 클리어 기록이 쌓이면 연동 태그가 해금돼요.`;
  listEl.appendChild(note);
}

/* ---------- 렌더: 고객센터 (v2.15 — 스트리머 입점안내 + 제보·게시판 통합 미니 탭) ---------- */
function renderSupport() {
  const isFb = supportTab === 'feedback';
  document.querySelectorAll('#supportTabs [data-stab]').forEach(b => {
    const on = b.dataset.stab === supportTab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const se = $('supportEntry'), sf = $('supportFeedback');
  if (se) se.style.display = isFb ? 'none' : 'block';
  if (sf) sf.style.display = isFb ? 'block' : 'none';
  if (isFb) renderFeedback(); else renderEntry();
}

/* ---------- 렌더: DJ 입점 안내 ---------- */
function renderEntry() {
  const m = getMeta();
  const st = $('entryStatus');
  if (m.djApplication) {
    const a = m.djApplication;
    st.innerHTML = `✅ 접수 완료 (프로토타입 프리뷰) — <strong>${esc(a.name)}</strong> · ${esc(a.field || '분야 미입력')} · ${esc(a.contact)} · ${esc(fmtTime(a.at))}<br>${esc(a.intro || '')}`;
    $('entrySubmitBtn').textContent = '입점 신청 다시 접수 (내용 덮어쓰기)';
  } else {
    st.textContent = '아직 접수된 입점 신청이 없어요.';
    $('entrySubmitBtn').textContent = '입점 신청 접수 (프로토타입 · 결제 없음)';
  }
}

/* ---------- 렌더: 슬레이트 충전 · 아이템 상점 ---------- */
function renderShop() {
  $('bankInfoText').textContent = state.settings?.bank || '';
  const grid = $('packGrid'); grid.innerHTML = '';
  PACKS.forEach(pk => {
    const unit = Math.round(pk.price / pk.count).toLocaleString();
    const card = document.createElement('div');
    card.className = 'pack-card' + (selectedPackId === pk.id ? ' selected' : '');
    card.innerHTML = `<div class="pack-count">슬레이트 ${pk.count}개</div><div class="pack-price">${pk.price.toLocaleString()}원</div><div class="pack-unit">개당 ${unit}원 · ${esc(pk.label)}</div>`;
    card.onclick = () => { selectedPackId = pk.id; renderShop(); };
    grid.appendChild(card);
  });
  const m = getMeta();
  $('invSaveCount').textContent = m.inv.save;
  $('invQuestionCount').textContent = m.inv.question;
  const listEl = $('shopOrderList');
  if (!state.orders?.length) { listEl.innerHTML = '<p class="muted" style="margin-top:8px;">아직 충전 요청 내역이 없어요.</p>'; return; }
  listEl.innerHTML = state.orders.map(o => `
    <div class="order-item">
      <div><strong>${esc(o.depositor)}</strong> · 슬레이트 ${o.count}개 (${Number(o.price).toLocaleString()}원)<div class="muted" style="font-size:12px;">${esc(o.created_at)}</div></div>
      <span class="status-chip ${esc(o.status)}">${o.status === 'pending' ? '입금 대기' : o.status === 'approved' ? '충전 완료' : '취소됨'}</span>
    </div>`).join('');
}

/* ---------- 오류 제보 · 건의 게시판 (Firestore miyeonsi_feedback) ----------
   - 유저 작성(create) · 누구나 읽기 · 상태/답변/삭제는 관리자만(규칙)
   - 사용자 입력은 전부 textContent 로만 렌더링해 XSS 원천 차단 (innerHTML 미사용) */
const FEEDBACK_COLLECTION = 'miyeonsi_feedback';
const FEEDBACK_TYPES = ['오타·대사 오류', '버그·작동 오류', '이미지·소리', '아이디어·건의', '자유 의견'];
const FEEDBACK_TYPE_KEY = { '오타·대사 오류': 'typo', '버그·작동 오류': 'bug', '이미지·소리': 'media', '아이디어·건의': 'idea', '자유 의견': 'free' };
const FEEDBACK_STATUS_KEY = { '접수': 1, '확인 중': 2, '수정 완료': 3 };
const FEEDBACK_STATUSES = ['전체', '접수', '확인 중', '수정 완료'];
const FEEDBACK_CATS = [
  { key: '전체', label: '전체', types: null },
  { key: '오타·대사', label: '오타·대사', types: ['오타·대사 오류'] },
  { key: '버그', label: '버그', types: ['버그·작동 오류'] },
  { key: '이미지·소리', label: '이미지·소리', types: ['이미지·소리'] },
  { key: '건의', label: '건의', types: ['아이디어·건의'] },
  { key: '자유', label: '자유', types: ['자유 의견'] }
];
const FEEDBACK_TITLE_MAX = 80;
const FEEDBACK_BODY_MAX = 2000;
const FEEDBACK_COOLDOWN_MS = 10000;

let feedbackType = FEEDBACK_TYPES[0];
let feedbackItems = [];
let feedbackSubscribed = false;
let fbFilterCat = '전체';
let fbFilterStatus = '전체';
let fbDetailId = null;
let fbLastSubmitAt = 0;
let fbCooldownTimer = null;
let fbAuthorBound = null;

function fbEl(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function fbTypeKey(type) { return FEEDBACK_TYPE_KEY[type] || 'free'; }
function fbStatusKey(status) { return FEEDBACK_STATUS_KEY[status] || 1; }
function fbDate(ms) {
  if (!ms) return '';
  try {
    const d = new Date(Number(ms));
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch { return ''; }
}
function browserSummary() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : '기타 OS';
  const br = /Edg\//i.test(ua) ? 'Edge' : /OPR\//i.test(ua) ? 'Opera' : /Chrome\//i.test(ua) ? 'Chrome' : /Firefox\//i.test(ua) ? 'Firefox' : /Safari\//i.test(ua) ? 'Safari' : '브라우저';
  return `${br} · ${os}${/Mobile/i.test(ua) ? ' · 모바일' : ''}`.slice(0, 60);
}

function subscribeFeedback() {
  if (feedbackSubscribed) return;
  feedbackSubscribed = true;
  try {
    const q = query(collection(db, FEEDBACK_COLLECTION), orderBy('createdAt', 'desc'), limit(100));
    onSnapshot(q, (snap) => {
      feedbackItems = snap.docs.map(d => {
        const v = d.data() || {};
        return {
          id: d.id,
          type: String(v.type || '자유 의견'),
          status: String(v.status || '접수'),
          author: String(v.author || '익명 테스터'),
          sceneRef: String(v.sceneRef || ''),
          title: String(v.title || ''),
          body: String(v.body || ''),
          adminReply: String(v.adminReply || ''),
          createdAt: Number(v.createdAt || 0),
          updatedAt: Number(v.updatedAt || 0)
        };
      }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (currentView === 'support' && supportTab === 'feedback') renderFeedback();
    }, (e) => console.warn('[miyeonsi] feedback snapshot', e));
  } catch (e) { console.warn('[miyeonsi] feedback subscribe', e); }
}

function syncFeedbackAuthor() {
  const input = $('fbAuthor'); if (!input) return;
  const member = !isGuest();
  const key = member ? ('member:' + (uid || 'self')) : 'guest';
  if (fbAuthorBound === key) return;
  const prev = fbAuthorBound;
  fbAuthorBound = key;
  const note = $('fbAuthorNote');
  if (member) {
    input.value = memberLabel(currentUser);
    input.readOnly = true;
    if (note) note.textContent = '로그인 프로필명이 자동으로 들어가요.';
  } else {
    input.readOnly = false;
    if (prev && prev.indexOf('member:') === 0) input.value = '';
    if (note) note.textContent = "비워 두면 '익명 테스터'로 올라가요.";
  }
}

function updateFeedbackCounters() {
  const t = $('fbTitle'), b = $('fbBody');
  const tc = $('fbTitleCount'), bc = $('fbBodyCount');
  if (t && tc) { tc.textContent = `${t.value.length} / ${FEEDBACK_TITLE_MAX}`; tc.classList.toggle('over', t.value.length > FEEDBACK_TITLE_MAX); }
  if (b && bc) { bc.textContent = `${b.value.length.toLocaleString()} / 2,000`; bc.classList.toggle('over', b.value.length > FEEDBACK_BODY_MAX); }
}
function fbFormError(msg) {
  const el = $('fbFormMsg'); if (el) el.textContent = msg || '';
  if (msg) toast(msg);
}

function buildFeedbackCard(it) {
  const card = fbEl('button', 'fb-card');
  card.type = 'button';
  const top = fbEl('div', 'fb-card-top');
  top.appendChild(fbEl('span', 'fb-badge fb-b-' + fbTypeKey(it.type), it.type));
  top.appendChild(fbEl('span', 'fb-badge fb-s-' + fbStatusKey(it.status), it.status));
  if (it.adminReply) top.appendChild(fbEl('span', 'fb-reply-flag', '💬 관리자 답변'));
  card.appendChild(top);
  card.appendChild(fbEl('div', 'fb-card-title', it.title));
  const meta = fbEl('div', 'fb-card-meta');
  meta.appendChild(fbEl('span', '', '✍ ' + it.author));
  if (it.sceneRef) meta.appendChild(fbEl('span', '', '🎬 ' + it.sceneRef));
  meta.appendChild(fbEl('span', '', '🕘 ' + fbDate(it.createdAt)));
  card.appendChild(meta);
  card.onclick = () => { fbDetailId = it.id; renderFeedback(); try { $('fbDetail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch {} };
  return card;
}

function renderFeedbackDetail() {
  const box = $('fbDetail'); if (!box) return;
  const it = feedbackItems.find(x => x.id === fbDetailId);
  if (!it) { fbDetailId = null; box.style.display = 'none'; box.textContent = ''; return; }
  box.style.display = 'block';
  box.textContent = '';
  const top = fbEl('div', 'fb-detail-top');
  const back = fbEl('button', 'btn sm ghost', '← 목록으로');
  back.type = 'button';
  back.onclick = () => { fbDetailId = null; renderFeedback(); try { $('fbBoardPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch {} };
  top.appendChild(back);
  const badges = fbEl('div', 'fb-card-top');
  badges.appendChild(fbEl('span', 'fb-badge fb-b-' + fbTypeKey(it.type), it.type));
  badges.appendChild(fbEl('span', 'fb-badge fb-s-' + fbStatusKey(it.status), it.status));
  top.appendChild(badges);
  box.appendChild(top);
  box.appendChild(fbEl('h3', 'fb-detail-title', it.title));
  const meta = fbEl('div', 'fb-card-meta');
  meta.appendChild(fbEl('span', '', '✍ ' + it.author));
  if (it.sceneRef) meta.appendChild(fbEl('span', '', '🎬 ' + it.sceneRef));
  meta.appendChild(fbEl('span', '', '🕘 ' + fbDate(it.createdAt)));
  if (it.updatedAt && it.updatedAt !== it.createdAt) meta.appendChild(fbEl('span', '', '↻ ' + fbDate(it.updatedAt)));
  box.appendChild(meta);
  box.appendChild(fbEl('p', 'fb-detail-body', it.body));
  const reply = fbEl('div', 'fb-reply-box' + (it.adminReply ? '' : ' none'));
  reply.appendChild(fbEl('div', 'frb-label', it.adminReply ? '💬 관리자 답변' : '💬 관리자 답변 대기 중'));
  reply.appendChild(fbEl('div', 'frb-text', it.adminReply || '아직 답변이 등록되지 않았어요. 접수된 제보는 확인 후 이곳에 답변과 상태가 표시돼요.'));
  box.appendChild(reply);
}

function renderFeedback() {
  syncFeedbackAuthor();
  updateFeedbackCounters();

  // 제보 유형 선택 칩
  const tg = $('fbTypeGrid');
  if (tg) {
    tg.textContent = '';
    FEEDBACK_TYPES.forEach(t => {
      const b = fbEl('button', 'fb-chip' + (feedbackType === t ? ' active' : ''), t);
      b.type = 'button';
      b.setAttribute('aria-pressed', feedbackType === t ? 'true' : 'false');
      b.onclick = () => { feedbackType = t; renderFeedback(); };
      tg.appendChild(b);
    });
  }

  // 상단 요약 배지 (상태 필터 겸용)
  const counts = { '전체': feedbackItems.length, '접수': 0, '확인 중': 0, '수정 완료': 0 };
  feedbackItems.forEach(it => { if (counts[it.status] !== undefined) counts[it.status] += 1; else counts['접수'] += 1; });
  const statsEl = $('fbStats');
  if (statsEl) {
    statsEl.textContent = '';
    FEEDBACK_STATUSES.forEach(st => {
      const b = fbEl('button', 'fb-stat' + (fbFilterStatus === st ? ' active' : ''));
      b.type = 'button';
      b.dataset.fbStatus = st;
      b.setAttribute('aria-pressed', fbFilterStatus === st ? 'true' : 'false');
      b.appendChild(fbEl('span', 'fsl', st));
      b.appendChild(fbEl('strong', '', counts[st] || 0));
      b.onclick = () => { fbFilterStatus = st; renderFeedback(); };
      statsEl.appendChild(b);
    });
  }

  // 분류 필터
  const catEl = $('fbCatFilter');
  if (catEl) {
    catEl.textContent = '';
    FEEDBACK_CATS.forEach(c => {
      const b = fbEl('button', 'fb-chip sm' + (fbFilterCat === c.key ? ' active' : ''), c.label);
      b.type = 'button';
      b.setAttribute('aria-pressed', fbFilterCat === c.key ? 'true' : 'false');
      b.onclick = () => { fbFilterCat = c.key; renderFeedback(); };
      catEl.appendChild(b);
    });
  }

  // 목록 (최신순 · 필터 적용)
  const cat = FEEDBACK_CATS.find(c => c.key === fbFilterCat) || FEEDBACK_CATS[0];
  const list = feedbackItems.filter(it => {
    if (fbFilterStatus !== '전체' && it.status !== fbFilterStatus) return false;
    if (cat.types && cat.types.indexOf(it.type) === -1) return false;
    return true;
  });
  const listEl = $('fbList');
  if (listEl) {
    listEl.textContent = '';
    if (!list.length) {
      listEl.appendChild(fbEl('p', 'fb-empty', feedbackItems.length
        ? '이 필터에 해당하는 제보가 없어요. 다른 분류나 상태를 눌러 보세요.'
        : '아직 등록된 제보가 없어요. 첫 제보를 남겨 주세요!'));
    } else {
      list.forEach(it => listEl.appendChild(buildFeedbackCard(it)));
    }
  }

  renderFeedbackDetail();
}

/* VN 드로어 「오류 제보하기」 — 현재 장면(Ch.X-Y · 장면명 · 현재/39)을 폼에 자동 입력 */
function openFeedbackFromScene() {
  let ref = '';
  try {
    const c = getChar(activeCharId);
    if (c && hasStory(c.id)) {
      const story = storyOf(c.id);
      const sInfo = sceneInfoOf(c.id);
      const p = ensureProg(c.id);
      const scId = p.scene;
      const sc = story.scenes[scId];
      const sm = sInfo.meta[scId];
      if (sc && sm) ref = `${c.name} · ${sm.label} · ${sc.title || ''} · ${sm.index || 1}/${sm.total || sInfo.seq.length}`;
    }
  } catch (e) { console.warn('[miyeonsi] feedback scene ref', e); }
  closeVnDrawer();
  const sceneInput = $('fbScene');
  if (sceneInput) sceneInput.value = ref;
  switchView('feedback');
  if (ref) toast('현재 장면이 제보 폼에 자동 입력됐어요.');
  setTimeout(() => { try { $('fbFormPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch {} }, 320);
}

function startFeedbackCooldown() {
  const btn = $('fbSubmitBtn'); if (!btn) return;
  fbLastSubmitAt = Date.now();
  clearInterval(fbCooldownTimer);
  const tick = () => {
    const left = FEEDBACK_COOLDOWN_MS - (Date.now() - fbLastSubmitAt);
    if (left <= 0) {
      clearInterval(fbCooldownTimer); fbCooldownTimer = null;
      btn.disabled = false; btn.textContent = '제보 등록하기';
      return;
    }
    btn.disabled = true;
    btn.textContent = `다음 제보까지 ${Math.ceil(left / 1000)}초…`;
  };
  tick();
  fbCooldownTimer = setInterval(tick, 250);
}

async function submitFeedback() {
  const type = feedbackType;
  const member = !isGuest();
  const author = member ? memberLabel(currentUser) : (($('fbAuthor')?.value || '').trim() || '익명 테스터');
  const sceneRef = ($('fbScene')?.value || '').trim().slice(0, 120);
  const title = ($('fbTitle')?.value || '').trim();
  const body = ($('fbBody')?.value || '').trim();
  const msgEl = $('fbFormMsg'); if (msgEl) msgEl.textContent = '';
  if (FEEDBACK_TYPES.indexOf(type) === -1) { fbFormError('제보 유형을 골라 주세요.'); return; }
  if (!title) { fbFormError('제목을 입력해 주세요.'); $('fbTitle')?.focus(); return; }
  if (title.length > FEEDBACK_TITLE_MAX) { fbFormError(`제목은 ${FEEDBACK_TITLE_MAX}자까지 쓸 수 있어요.`); return; }
  if (!body) { fbFormError('내용을 입력해 주세요.'); $('fbBody')?.focus(); return; }
  if (body.length > FEEDBACK_BODY_MAX) { fbFormError('내용은 2,000자까지 쓸 수 있어요.'); return; }
  if (author.length > 20) { fbFormError('닉네임은 20자까지 쓸 수 있어요.'); return; }
  if (!uid) { fbFormError('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  const now = Date.now();
  if (fbLastSubmitAt && now - fbLastSubmitAt < FEEDBACK_COOLDOWN_MS) {
    const left = Math.ceil((FEEDBACK_COOLDOWN_MS - (now - fbLastSubmitAt)) / 1000);
    fbFormError(`연속 등록은 잠시 쉬어 주세요 — ${left}초 후에 다시 등록할 수 있어요.`);
    return;
  }
  const btn = $('fbSubmitBtn');
  if (btn) btn.disabled = true;
  try {
    await addDoc(collection(db, FEEDBACK_COLLECTION), {
      type, status: '접수', author, uid, sceneRef, title, body,
      adminReply: '', createdAt: now, updatedAt: now, userAgent: browserSummary()
    });
    if ($('fbTitle')) $('fbTitle').value = '';
    if ($('fbBody')) $('fbBody').value = '';
    if ($('fbScene')) $('fbScene').value = '';
    updateFeedbackCounters();
    fbFilterCat = '전체';
    fbFilterStatus = '전체';
    toast('제보가 접수됐어요! 게시판에 바로 올라갑니다.');
    startFeedbackCooldown();
    renderFeedback();
  } catch (e) {
    console.error('[miyeonsi] feedback add', e);
    if (btn) btn.disabled = false;
    fbFormError('제보 등록에 실패했어요. 잠시 후 다시 시도해 주세요.');
  }
}

/* ---------- 이벤트 연결 ---------- */
$('submitOrderBtn').addEventListener('click', () => { submitChargeRequest($('depositorInput')?.value || ''); });

$('buySaveItemBtn').onclick = () => buyItem('save');
$('buyQuestionItemBtn').onclick = () => buyItem('question');

$('goHomeBtn').onclick = () => switchView('home');
$('openShopBtn').onclick = () => openChargeSheet();
$('backFromPlayBtn').onclick = () => switchView('home');
$('backFromShopBtn').onclick = () => switchView(lastView);
$('resetRouteBtn') && ($('resetRouteBtn').onclick = confirmResetStory);
$('vnResetBtn')?.addEventListener('click', confirmResetStory);
$('vnResetTopBtn')?.addEventListener('click', confirmResetStory);

/* ---------- VN 컨트롤 바 (AUTO · SKIP · LOG · HIDE · BGM/SFX · 메뉴) ---------- */
$('btnAuto').onclick = () => {
  if (vnJumping) stopVnJump();
  vnAuto = !vnAuto; if (vnAuto) vnSkip = false;
  syncVnControls();
  // 타이핑 중 AUTO를 누르면 즉시 완성하지 않고, 현재 줄이 자연 완료되면 자동 진행 시작
  if (vnAuto) scheduleAuto();
};
$('btnSkip').onclick = () => {
  if (vnJumping) stopVnJump();
  vnSkip = !vnSkip; if (vnSkip) vnAuto = false;
  if (vnSkip && vnChoiceBeat) finishChoiceBeat(); // v2.21 — 침묵 컷 중 SKIP을 켜면 기다리지 않고 바로 통과
  if (vnSkip && vnBubbles) finishBubbleLine(); // v2.24 — 말풍선 누적 컷 중 SKIP을 켜면 남은 말풍선을 한 번에 펼친다
  syncVnControls();
  if (!vnSkip) return;
  // v2.9 스마트 기독 스킵 — 지금 줄이 처음 보는 줄이면 넘기지 않고 바로 멈춘다 (줄 타이핑만 완성)
  if (smartSkipEnabled() && !currentLineIsRead()) { if (!vnTypingDone) finishTyping(); stopSkipAtUnread(); return; }
  if (!vnTypingDone) finishTyping(); else advanceStory();
};
/* ⏭ 선택지 — 다음 선택지(또는 기억 체크·엔딩·관찰 단서 직전)까지 빠르게 넘김 (v2.3) */
$('btnJumpChoice')?.addEventListener('click', jumpToNextChoice);
$('playJumpBtn')?.addEventListener('click', () => { closeVnDrawer(); jumpToNextChoice(); });
$('btnLog').onclick = openVnLog;
/* v2.28 — 말풍선 누적 컷: 왼쪽 말풍선 레이어를 직접 눌러도 다음 말풍선으로 넘어간다(대사창 클릭과 같은 advanceStory) */
$('vnBubbleStack')?.addEventListener('click', (ev) => { ev.stopPropagation(); advanceStory(); });
$('vnLogClose').onclick = closeVnLog;
$('vnLogSummaryBtn').onclick = () => { logSummaryOpen = !logSummaryOpen; syncLogSummaryOpen(); }; // v2.36 — 「장면 요약 보기」 토글
$('vnLogBack').addEventListener('click', (e) => { if (e.target === $('vnLogBack')) closeVnLog(); });
/* 챕터 타임라인(챕터 맵) — 상단 HUD · 컨트롤 바 · 드로어에서 열기 */
$('vnMapTopBtn')?.addEventListener('click', openChapterMap);
$('btnMap')?.addEventListener('click', openChapterMap);
$('playMapBtn')?.addEventListener('click', openChapterMap);
$('vnMapClose')?.addEventListener('click', closeChapterMap);
$('vnMapBack')?.addEventListener('click', (e) => { if (e.target === $('vnMapBack')) closeChapterMap(); });
/* 속마음(POV) 보너스 씬 — 상단 HUD · 드로어에서 열기 */
$('vnPovTopBtn')?.addEventListener('click', openPovAlbum);
$('playPovBtn')?.addEventListener('click', openPovAlbum);
$('vnPovClose')?.addEventListener('click', closePovAlbum);
$('playNoteBtn')?.addEventListener('click', openNoteBook);
$('vnNoteClose')?.addEventListener('click', closeNoteBook);
$('vnNoteBack')?.addEventListener('click', (e) => { if (e.target === $('vnNoteBack')) closeNoteBook(); });
document.querySelectorAll('#vnNoteBack [data-note-tab]').forEach(b => b.addEventListener('click', () => { if (noteTab !== b.dataset.noteTab) setNoteTab(b.dataset.noteTab); }));
$('vnEpClose')?.addEventListener('click', closeEpilogue);
$('vnEpBack')?.addEventListener('click', (e) => { if (e.target === $('vnEpBack')) closeEpilogue(); });
$('vnPovBack')?.addEventListener('click', (e) => { if (e.target === $('vnPovBack')) closePovAlbum(); });
$('vnPovReaderBack')?.addEventListener('click', closePovReader);
$('vnPovReaderClose')?.addEventListener('click', closePovAlbum);
$('vnPovReader')?.addEventListener('click', (e) => { if (e.target === $('vnPovReader')) closePovReader(); });
/* 4회차 — ⚙ 통합 설정 · 📊 관계·상태 · ⏭ 프롤로그 스킵 · 📸 엔딩 카드 미리보기 · ⬇⬆ 세이브 JSON */
$('vnSettingsTopBtn')?.addEventListener('click', openVnSettings);
$('playSettingsBtn')?.addEventListener('click', openVnSettings);
$('vnSettingsClose')?.addEventListener('click', closeVnSettings);
$('vnSettingsBack')?.addEventListener('click', (e) => { if (e.target === $('vnSettingsBack')) closeVnSettings(); });
$('vnStatusTopBtn')?.addEventListener('click', openStatusDash);
$('playStatusBtn')?.addEventListener('click', openStatusDash);
$('vnStatusClose')?.addEventListener('click', closeStatusDash);
$('vnStatusBack')?.addEventListener('click', (e) => { if (e.target === $('vnStatusBack')) closeStatusDash(); });
$('vnSkipPrologueBtn')?.addEventListener('click', skipPrologue);
$('playSkipPrologueBtn')?.addEventListener('click', skipPrologue);
$('vnEndCardClose')?.addEventListener('click', closeEndingCardPreview);
$('vnEndCardBack')?.addEventListener('click', (e) => { if (e.target === $('vnEndCardBack')) closeEndingCardPreview(); });
document.querySelectorAll('#setFontSize [data-fs]').forEach(b => b.addEventListener('click', () => { vnSettings.fontSize = Number(b.dataset.fs); onVnSettingsChanged(); }));
document.querySelectorAll('#setFont [data-font]').forEach(b => b.addEventListener('click', () => { vnSettings.font = b.dataset.font === 'serif' ? 'serif' : 'sans'; onVnSettingsChanged(); }));
document.querySelectorAll('#setDlgTheme [data-dlg]').forEach(b => b.addEventListener('click', () => { vnSettings.dlgTheme = b.dataset.dlg === 'light' ? 'light' : 'dark'; onVnSettingsChanged(); }));
$('setTypingSpeed')?.addEventListener('input', (e) => { vnSettings.typingSpeed = Math.round(vnClamp(e.target.value, 1, 10, 10)); onVnSettingsChanged(); });
$('setAutoWait')?.addEventListener('input', (e) => { vnSettings.autoWait = Math.round(vnClamp(e.target.value, 1, 10, 5)); onVnSettingsChanged(); });
$('setBgmVol')?.addEventListener('input', (e) => { vnSettings.bgmVol = Math.round(vnClamp(e.target.value, 0, 100, 80)); onVnSettingsChanged(); });
$('setSfxVol')?.addEventListener('input', (e) => { vnSettings.sfxVol = Math.round(vnClamp(e.target.value, 0, 100, 80)); onVnSettingsChanged(); });
$('setMute')?.addEventListener('click', () => { vnSettings.muted = !vnSettings.muted; onVnSettingsChanged(); toast(vnSettings.muted ? '🔇 전체 음소거 ON' : '🔊 전체 음소거 OFF'); });
$('setChoiceTimer')?.addEventListener('click', () => { vnSettings.choiceTimer = !(vnSettings.choiceTimer !== false); onVnSettingsChanged(); toast(vnSettings.choiceTimer ? '⏱ 선택지 타이머 ON — 하이라이트 장면 선택지에 7초 제한이 걸려요.' : '⏱ 선택지 타이머 OFF — 시간 제한 없이 편하게 고를 수 있어요.'); });
$('setSmartSkip')?.addEventListener('click', () => { vnSettings.smartSkip = !(vnSettings.smartSkip !== false); onVnSettingsChanged(); toast(vnSettings.smartSkip ? '⏭ 스마트 기독 스킵 ON — 이미 읽은 대사만 넘기고 새 대사에서 멈춰요.' : '⏭ 스마트 기독 스킵 OFF — SKIP이 모든 대사를 빠르게 넘겨요.'); });
$('setChoiceCrystal')?.addEventListener('click', () => { vnSettings.choiceCrystal = !(vnSettings.choiceCrystal !== false); onVnSettingsChanged(); toast(vnSettings.choiceCrystal ? '✦ 선택 결과 크리스탈 ON — TRUE에 한 걸음 가까워지는 선택 뒤에 크리스탈이 반짝여요.' : '✦ 선택 결과 크리스탈 OFF — 표시 없이 플레이해요.'); });
/* v2.35 — 「티켓 한 장」 주인공 호칭 입력: 정리된 값이 다를 때만(태그·제어문자·초과분) 필드를 맞추고, 조합(IME) 중에는 건드리지 않는다 */
const applyPlayerNameField = (el, composing) => { if (!el) return; const clean = sanitizePlayerName(el.value); vnSettings.playerName = clean; persistVnSettings(); if (!composing && el.value !== clean) el.value = clean; refreshPlayerSpeakerLabel(); };
$('setPlayerName')?.addEventListener('input', (e) => applyPlayerNameField(e.target, !!(e.isComposing || e.inputType === 'insertCompositionText')));
$('setPlayerName')?.addEventListener('compositionend', (e) => applyPlayerNameField(e.target, false));
$('setPlayerName')?.addEventListener('blur', (e) => applyPlayerNameField(e.target, false));
$('setPlayerName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPlayerNameField(e.target, false); e.target.blur(); } });
$('setResetBtn')?.addEventListener('click', () => { vnSettings = { ...VN_SETTINGS_DEFAULT }; onVnSettingsChanged(); const pnReset = $('setPlayerName'); if (pnReset) pnReset.value = ''; refreshPlayerSpeakerLabel(); toast('설정을 기본값으로 되돌렸어요.'); }); // v2.35 — 기본값 되돌리기는 호칭 입력칸도 비운다
$('saveImportFile')?.addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; try { e.target.value = ''; } catch {} handleSaveImportFile(f); });
$('btnHide').onclick = () => { vnUiHidden = true; $('stageBox')?.classList.add('ui-hidden'); hideTrustLineToast(); pauseChoiceTimer(); clearImmersionIdle(); }; // v2.30 — HIDE 중엔 몰입 모드 정지 · v2.38 신뢰 토스트 정리
$('btnUnhide').onclick = () => { vnUiHidden = false; $('stageBox')?.classList.remove('ui-hidden'); resumeChoiceTimer(); scheduleImmersionIdle(); };
/* v2.30 — 몰입 모드 입력 감지: 터치·마우스 이동·클릭·키·휠이 들어오면 즉시 복귀(옅어지기 전이면 3초 타이머 재시작) */
['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'touchstart'].forEach((ev) => {
  window.addEventListener(ev, () => { if (currentView === 'play') wakeImmersionIdle(); }, { passive: true });
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearImmersionIdle();
  else if (currentView === 'play') scheduleImmersionIdle();
});
$('btnBgm').onclick = () => { const on = vnAudio.toggleBgm(); if (on && vnSettings.muted) { vnSettings.muted = false; onVnSettingsChanged(); } syncVnControls(); };
$('btnSfx').onclick = () => { const on = vnAudio.toggleSfx(); if (on && vnSettings.muted) { vnSettings.muted = false; onVnSettingsChanged(); } syncVnControls(); };
/* v2.15 — ≡ 메뉴(드로어) 안 BGM·SFX 토글 (하단 컨트롤 바와 같은 동작) */
$('playBgmBtn')?.addEventListener('click', () => { const on = vnAudio.toggleBgm(); if (on && vnSettings.muted) { vnSettings.muted = false; onVnSettingsChanged(); } syncVnControls(); });
$('playSfxBtn')?.addEventListener('click', () => { const on = vnAudio.toggleSfx(); if (on && vnSettings.muted) { vnSettings.muted = false; onVnSettingsChanged(); } syncVnControls(); });

/* 메뉴 드로어 — X는 pointerdown에서도 즉시 닫고, 배경(스킬) 탭·Esc로도 닫힌다 */
/* v2.19 — 닫힌 드로어 접근성·포커스 완전 차단 (16차 점검):
   닫힘 상태에서 aria-hidden="true" + inert → 키보드 Tab·스크린리더·포인터가 드로어 내부 버튼으로 새지 않는다.
   열면 두 속성을 해제하고 닫기 버튼으로 포커스를 옮기며, 닫으면 다시 적용하고 드로어 안에 있던 포커스를
   열 때 기억한 요소(대개 ☰ 메뉴 버튼)로 안전하게 복귀시킨다. */
let vnDrawerReturnFocus = null;
function setVnDrawerA11y(open) {
  const d = $('vnDrawer'); if (!d) return;
  if (open) { d.removeAttribute('inert'); d.removeAttribute('aria-hidden'); }
  else { d.setAttribute('inert', ''); d.setAttribute('aria-hidden', 'true'); }
  const btn = $('vnMenuBtn');
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function focusQuietly(el) {
  if (!el || typeof el.focus !== 'function') return false;
  try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { return false; } }
  return document.activeElement === el;
}
function openVnDrawer() {
  const d = $('vnDrawer'), s = $('vnDrawerScrim'); if (!d) return;
  updateDrawerSceneInfo();
  const a = document.activeElement;
  vnDrawerReturnFocus = (a && a !== document.body && !d.contains(a)) ? a : null;
  d.classList.add('open'); s?.classList.add('open');
  setVnDrawerA11y(true);
  pauseChoiceTimer();
  focusQuietly($('vnDrawerClose')); // 열린 드로어 첫 컨트롤(✕ 닫기)로 포커스 이동
}
function closeVnDrawer(opts) {
  const d = $('vnDrawer'), s = $('vnDrawerScrim'); if (!d) return;
  const wasOpen = d.classList.contains('open');
  const hadFocusInside = d.contains(document.activeElement);
  const backEl = (vnDrawerReturnFocus && vnDrawerReturnFocus.isConnected) ? vnDrawerReturnFocus : null;
  d.classList.remove('open'); s?.classList.remove('open');
  setVnDrawerA11y(false);
  vnDrawerReturnFocus = null;
  // 포커스 복귀: 실제로 열려 있었고(닫기 동작) 드로어 안에 포커스가 있었거나 복귀 대상이 있으면 되돌린다. 화면 이탈(opts.restoreFocus=false)이나 닫힌 상태 호출은 건드리지 않는다.
  if (wasOpen && !(opts && opts.restoreFocus === false) && (hadFocusInside || backEl)) {
    focusQuietly(backEl || $('vnMenuBtn'));
  }
  resumeChoiceTimer();
}
function toggleVnDrawer() { if ($('vnDrawer')?.classList.contains('open')) closeVnDrawer(); else openVnDrawer(); }
$('vnMenuBtn').onclick = toggleVnDrawer;
$('vnDrawerClose').onclick = (e) => { e.preventDefault(); e.stopPropagation(); closeVnDrawer(); };
$('vnDrawerClose').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); closeVnDrawer(); });
$('vnDrawerClose').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); closeVnDrawer(); }, { passive: false });
$('vnDrawerScrim')?.addEventListener('pointerdown', () => closeVnDrawer());
$('vnDrawerScrim')?.addEventListener('click', closeVnDrawer);
$('playSaveBtn').onclick = () => { openSaveSheet(); };
/* ---------- v2.41 — 보너스 키보드 단축키 (37회차 아사 『Cafelov』 $0 이식: 선택지 숫자키 · L 로그) ----------
   - 숫자 1~4: 선택지가 열려 있고(choices.pending 아님) 해당 인덱스가 존재할 때만 그 선택지를 고른다.
   - L: 백로그(LOG) 열기/닫기 토글. 힌트는 aria-keyshortcuts로만(별도 키캡 글리프 없음).
   - 안전 가드: 플레이 뷰 아님 · 모달/드로어/관찰 노트/도감·속마음/맵/설정/에피소드/엔딩 카드 열림 ·
     INPUT/TEXTAREA/SELECT/contentEditable 포커스 · HIDE(.ui-hidden) · Ctrl/Meta/Alt 조합 · key repeat에서 무시. */
function shortcutInputBlocked() {
  const ae = document.activeElement;
  if (!ae) return false;
  const tag = ae.tagName || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable) return true;
  return false;
}
function pickChoiceByKey(n) {
  if (currentView !== 'play') return false;
  if (shortcutInputBlocked() || choiceTimerBlocked()) return false;
  const box = $('vnChoices'); if (!box) return false;
  if (box.classList.contains('pending')) return false; // 타이핑·정착 전에는 무시
  const btns = Array.prototype.slice.call(box.querySelectorAll('.choice-btn'));
  const btn = btns[n - 1];
  if (!btn) return false;
  btn.click();
  return true;
}
function toggleVnLogByKey() {
  if (currentView !== 'play') return false;
  if (shortcutInputBlocked()) return false;
  const log = $('vnLogBack');
  if (log && log.classList.contains('open')) { closeVnLog(); return true; }
  if (choiceTimerBlocked()) return false; // 다른 오버레이·드로어가 열려 있으면 열지 않는다
  if (!$('vnLogList')) return false;
  openVnLog();
  return true;
}
document.addEventListener('keydown', (e) => {
  if (currentView !== 'play') return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.key >= '1' && e.key <= '4' && e.key.length === 1) {
    if (pickChoiceByKey(Number(e.key))) e.preventDefault();
    return;
  }
  if (e.key === 'l' || e.key === 'L') {
    if (toggleVnLogByKey()) e.preventDefault();
  }
});
document.addEventListener('keydown', (e) => {
  if (currentView !== 'play') return;
  if (e.key === 'Escape') {
    if ($('vnEndCardBack')?.classList.contains('open')) { closeEndingCardPreview(); return; }
    if ($('vnEpBack')?.classList.contains('open')) { closeEpilogue(); return; }
    if ($('vnNoteBack')?.classList.contains('open')) { closeNoteBook(); return; }
    if ($('vnSettingsBack')?.classList.contains('open')) { closeVnSettings(); return; }
    if ($('vnStatusBack')?.classList.contains('open')) { closeStatusDash(); return; }
    if ($('vnPovReader')?.classList.contains('open')) { closePovReader(); return; }
    if ($('vnPovBack')?.classList.contains('open')) { closePovAlbum(); return; }
    if ($('vnMapBack')?.classList.contains('open')) { closeChapterMap(); return; }
    if ($('vnLogBack')?.classList.contains('open')) closeVnLog();
    closeVnDrawer();
    return;
  }
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
    const tag = document.activeElement?.tagName || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    if ($('vnLogBack')?.classList.contains('open')) return;
    if ($('vnMapBack')?.classList.contains('open')) return;
    if ($('vnPovBack')?.classList.contains('open') || $('vnPovReader')?.classList.contains('open')) return;
    if ($('vnSettingsBack')?.classList.contains('open') || $('vnStatusBack')?.classList.contains('open')) return;
    if ($('vnNoteBack')?.classList.contains('open') || $('vnEpBack')?.classList.contains('open')) return;
    if ($('vnEndCardBack')?.classList.contains('open')) return;
    e.preventDefault(); advanceStory();
  }
});
$('workBtn').onclick = startWorkJob;
$('playWorkBtn').onclick = startWorkJob;
$('playSaveBtn').onclick = openSaveSheet;
$('playLoadBtn').onclick = openLoadSheet;
$('playQuestionBtn').onclick = () => {
  const m = getMeta();
  showModal({
    title: `질문권 ${m.inv.question}개 보유`,
    msg: `질문권은 배드엔딩 직전(호감도 25 미만) 또는 마지막 선택에서 사용해요.\n위기를 넘기거나 ${getChar(activeCharId)?.name || '상대'}의 진심을 물어볼 수 있어요.\n\n보유 슬레이트 ${state.slates}개 · 질문권 단가 슬레이트 ${ITEM_PRICES.question}개 (프로토타입 예시값)`,
    buttons: [{ label: '닫기', cls: 'ghost' }, { label: '질문권 1개 구매', onClick: () => buyItem('question') }]
  });
};
$('playToCollectionBtn').onclick = () => { collectionCharId = activeCharId; collectionTab = 'endings'; switchView('collection'); };
$('playFeedbackBtn').onclick = openFeedbackFromScene;
$('fbScrollFormBtn').onclick = () => {
  $('fbFormPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => { try { $('fbTitle')?.focus({ preventScroll: true }); } catch {} }, 320);
};
$('fbTitle').addEventListener('input', updateFeedbackCounters);
$('fbBody').addEventListener('input', updateFeedbackCounters);
$('fbSubmitBtn').onclick = submitFeedback;
$('goShopItemsBtn').onclick = () => openShopGuarded();
$('heroStartBtn')?.addEventListener('click', () => { startStoryFromHome(); });
$('heroContinueBtn')?.addEventListener('click', () => {
  const hc = getChar(activeCharId) || getChar('haru');
  if (!hc) return;
  if (routeUnlocked(hc.id)) switchView('play');
  else toast('아직 시작 전이에요. 「이야기 시작」을 눌러 주세요.');
});

/* v2.16 — 4대메뉴 [스토리](data-view="play")는 서브탭(스토리|도감)이 보이는 스토리 허브로 먼저 연다 */
document.querySelectorAll('.main-tab').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view === 'play' ? 'story' : b.dataset.view)));
/* v2.16 — 4대메뉴 서브탭(스토리|도감 · 보이스 샵|굿즈샵): 해당 뷰로 이동하면 대메뉴·서브탭 활성은 renderTabs()가 맞춘다 */
document.querySelectorAll('.main-subtab').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
/* v2.15 — 고객센터 미니 탭 (스트리머 입점안내 ↔ 제보·게시판) */
document.querySelectorAll('#supportTabs [data-stab]').forEach(b => b.addEventListener('click', () => { supportTab = b.dataset.stab === 'feedback' ? 'feedback' : 'entry'; renderSupport(); }));
document.querySelectorAll('[data-ctab]').forEach(b => b.addEventListener('click', () => { collectionTab = b.dataset.ctab; renderCollection(); }));
/* v2.37 — 도감 「인물 노트」 캐릭터 필터(전체 · 극야 · 쿄돌) — 순수 다시 그리기(저장·진행 무변경) */
document.querySelectorAll('[data-cnote]').forEach(b => b.addEventListener('click', () => {
  collectionNoteFilter = (b.dataset.cnote === 'haru' || b.dataset.cnote === 'kyodol') ? b.dataset.cnote : 'all';
  renderCharNotes();
}));

$('entrySubmitBtn').onclick = () => {
  if (!uid) { toast('연결 중이에요. 잠시 후 다시 시도해 주세요.'); return; }
  const name = $('entryName').value.trim();
  const contact = $('entryContact').value.trim();
  const field = $('entryField').value.trim();
  const intro = $('entryIntro').value.trim();
  if (!name) { toast('활동명을 입력해 주세요.'); return; }
  if (!contact || !EMAIL_RE.test(contact)) { toast('연락처 이메일 형식을 확인해 주세요.'); return; }
  setMeta({ djApplication: { name, contact, field, intro, at: Date.now() } }, { immediate: true });
  $('entryName').value = ''; $('entryContact').value = ''; $('entryField').value = ''; $('entryIntro').value = '';
  toast('입점 신청이 접수됐어요! (프로토타입 프리뷰)');
  renderEntry();
};

/* ---------- 인증 모달 이벤트 ---------- */
document.querySelectorAll('.auth-tab').forEach(t => t.addEventListener('click', () => {
  if (authBusy) return;
  authMode = AUTH_COPY[t.dataset.authTab] ? t.dataset.authTab : 'login';
  renderAuthModal();
}));
$('authForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (authBusy) return;
  const email = $('authEmail').value.trim();
  const pw = $('authPw').value;
  const pw2 = $('authPw2').value;
  const nick = $('authNick').value.trim();
  setAuthMsg('');
  if (!email) { setAuthMsg('이메일을 입력해 주세요.', 'err'); $('authEmail').focus(); return; }
  if (!EMAIL_RE.test(email)) { setAuthMsg('이메일 형식이 올바르지 않아요. (예: name@example.com)', 'err'); $('authEmail').focus(); return; }
  if (authMode === 'reset') { doPasswordReset(email); return; }
  if (!pw) { setAuthMsg('비밀번호를 입력해 주세요.', 'err'); $('authPw').focus(); return; }
  if (authMode === 'signup') {
    if (pw.length < 6) { setAuthMsg('비밀번호는 6자 이상으로 만들어 주세요.', 'err'); $('authPw').focus(); return; }
    if (pw !== pw2) { setAuthMsg('비밀번호가 서로 달라요. 두 칸을 똑같이 입력해 주세요.', 'err'); $('authPw2').focus(); return; }
    doEmailSignup(email, pw, nick);
  } else {
    doEmailLogin(email, pw);
  }
});
$('authGoogleBtn').addEventListener('click', doGoogleAuth);
$('authCloseBtn').addEventListener('click', closeAuthModal);
$('authBack').addEventListener('click', (e) => { if (e.target === $('authBack')) closeAuthModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('authBack').classList.contains('open')) closeAuthModal(); });
/* v2.27.2 — 모바일 Safari 하단 잘림 수정: 보이는 뷰포트 높이(visualViewport 우선)를 --vn-vh로 내려
   .vn-stage가 주소창·하단 바 뒤로 밀리지 않게 한다. (CSS 폴백: 100dvh, 미지원 시 100vh) */
function setVnViewportHeight() {
  try {
    const vv = window.visualViewport;
    const h = Math.round((vv && vv.height) || window.innerHeight || 0);
    if (h > 0) document.documentElement.style.setProperty('--vn-vh', `${h}px`);
  } catch (_) { /* CSS 100dvh/100vh 폴백 */ }
}
setVnViewportHeight();
window.addEventListener('resize', setVnViewportHeight);
window.addEventListener('resize', () => { const tip = $('clueSparkleTip'); if (tip && !tip.hidden) positionClueSparkleTip(); }); // v2.41 — 열린 툴팁 위치 재계산
window.addEventListener('orientationchange', () => setTimeout(setVnViewportHeight, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', setVnViewportHeight);
  window.visualViewport.addEventListener('scroll', setVnViewportHeight);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pauseChoiceTimer(); return; }
  renderAll();
  resumeChoiceTimer();
});

/* ---------- 부팅: 익명 게스트 → 회원 로그인/가입(uid 승격) → 내 문서 보장 → 실시간 구독 ---------- */
function resetUserState() {
  betaGrantPending = false;
  // v2.22 — 슬레이트는 인증 전환에서 비우지 않는다(같은 소유자 캐시는 유지, 다른 소유자면 onAuthStateChanged가 폐기).
  // 확정 플래그는 계정이 바꿔기 전까지 유지하고, 문서가 도착하면 applyUserDocSnapshot이 다시 확정한다.
  state.unlocks = emptyUnlocks();
  state.progress = {};
  state.orders = [];
  lastLocalUpdatedAt = 0;
  userHydrated = false;
  coinsConfirmed = false; // v2.31 — 진행이 비면 같은 소유자 코인 캐시(provisional)로 이어 그려 0 깜빡임 방지
  pendingPlayRequest = false;
}
function cleanupUserSubs() {
  try { if (unsubUser) unsubUser(); } catch {}
  try { if (unsubOrders) unsubOrders(); } catch {}
  unsubUser = null; unsubOrders = null;
}
function startGlobalSubs() {
  if (globalSubsStarted) return;
  globalSubsStarted = true;
  subscribeSettings();
  subscribeChars();
  subscribeFeedback();
}

loadVnSettings();
applyVnSettings();
syncVnControls();
// v2.22 — 첫 페인트 슬레이트 단일 소스: 같은 소유자 캐시(uid 있음)가 있으면 그 값을 바로, 없으면 플레이스홀더 '···'를 보여 준다.
(function primeCachedSlates() {
  const c = readSlatesCache();
  if (c && c.uid) { slatesProvisional = c; slatesOwnerUid = c.uid; state.slates = c.n; }
})();
// v2.31 — 첫 페인트 코인: 같은 소유자 캐시를 provisional로 잡아 renderTop이 0으로 덮지 않게 한다(캐시 없으면 기본값 0)
(function primeCachedCoins() {
  const c = readCoinsCache();
  if (c && c.uid) { coinsProvisional = c; coinsOwnerUid = c.uid; }
})();
renderAll();
renderAuthArea();

onAuthStateChanged(auth, async (user) => {
  currentUser = user || null;
  renderAuthArea();
  if (!user) {
    uid = null; subscribedUid = null;
    cleanupUserSubs(); resetUserState(); renderAll();
    try { await signInAnonymously(auth); }
    catch (e) { console.error('[miyeonsi] anonymous sign-in failed', e); toast('연결에 실패했어요. 잠시 후 새로고침해 주세요.'); }
    return;
  }
  startGlobalSubs();
  if (user.uid === subscribedUid) { renderAll(); return; }
  subscribedUid = user.uid;
  uid = user.uid;
  // v2.22 — 캐시/확정 값이 다른 계정의 것이면 즉시 폐기(다른 사람 숫자를 보여 주지 않는다) → 문서를 기다린다
  if (slatesOwnerUid && slatesOwnerUid !== user.uid) {
    slatesProvisional = null; slatesConfirmed = false; slatesOwnerUid = ''; state.slates = DEFAULT_SLATES; slatesFallback = false;
  }
  slatesConfirmed = false; // 이 계정의 문서로 다시 확정하기 전까지는 캐시(provisional)만 표시
  // v2.31 — 코인 캐시도 같은 규칙: 다른 계정이면 즉시 폐기, 같은 계정이면 문서 도착까지 캐시를 보여 준다
  if (coinsOwnerUid && coinsOwnerUid !== user.uid) { coinsProvisional = null; coinsConfirmed = false; coinsOwnerUid = ''; }
  coinsConfirmed = false;
  cleanupUserSubs(); resetUserState(); renderAll();
  let ud = null;
  try { ud = await ensureUserDoc(user.uid); }
  catch (e) { console.error('[miyeonsi] ensureUserDoc', e); }
  if (subscribedUid !== user.uid) return;
  if (!ud && !slatesDisplayKnown()) { slatesFallback = true; state.slates = DEFAULT_SLATES; renderAll(); } // 문서 조회 실패 → 기본값 표시(영원히 '···' 방지)
  // v2.13 — 구독 첫 스냅샷을 기다리기 전에 지금 읽은 문서로 상태를 먼저 채운다 (부팅 직후 '미해금' 오판 방지)
  if (applyUserDocSnapshot(ud, user.uid)) { renderAll(); flushPendingPlay(); }
  subscribeUser(user.uid);
  subscribeOrders(user.uid);
});
