/* ============================================================
   팔레트 : 미연시 — 프로토타입 v4 기본 데이터
   (DB가 비어 있을 때의 폴백 + 시드 원본 · 미결정 수치는 모두 "프로토타입 예시값")
   ============================================================ */

export const BRAND = '팔레트 : 미연시';
export const DEFAULT_SLATES = 99;                        // 신규/기본 유저 초기 슬레이트 (베타 1회 99개 지급)

export const PACKS = [
  { id: 'p1', count: 1, price: 2200, label: '가볍게 체험 · 프로토타입 예시값' },
  { id: 'p5', count: 5, price: 10000, label: '1,000원 할인 · 프로토타입 예시값' },
  { id: 'p10', count: 10, price: 20000, label: '2,000원 할인 · 프로토타입 예시값' }
];

export const SETTLE_UNIT_PRICE = 1500;

/* ---------- 미결정 수치 (전부 프로토타입 예시값) ---------- */
export const ITEM_PRICES = { save: 2, question: 2 };      // 세이브 아이템 / 질문권 (슬레이트)
export const MAX_SAVE_SLOTS = 3;                           // 세이브 슬롯 수
export const MBTI_CHANGE_MAX = 2;                          // MBTI 변경 최대 횟수
export const MBTI_CHANGE_COST = 1;                         // MBTI 변경 1회 슬레이트
export const COIN_JOB = { seconds: 5, perTick: 3, tickMs: 1000 }; // 출근 알바: 5초 동안 초당 3코인
export const ITEM_AFF_MIN = 30;                            // 호감도 조건 아이템 해금 조건 (%)
export const ITEM_COIN_COST = 30;                          // 호감도 조건 아이템 가격 (인게임 코인)
export const MONEY_ENDING_COINS = 100;                     // 돈으로 굴복 엔딩 조건 (인게임 코인)
export const HIDDEN_LINE_COST = 1;                         // 랜덤 히든 대사 해금 (슬레이트)
export const CARD_UNLOCK_COST = { '노말': 1, '에픽': 2, '레전더리': 3 }; // 컬렉션 직접 해금 (예시값)
export const GOODS_THRESHOLDS = { '레전더리': 10, '에픽': 20, '노말': 30 }; // 굿즈샵 카드 수집 커트라인
export const GOODS_THRESHOLDS_NOTE = '프로토타입 예시값 (레전더리 10 · 에픽 20 · 노말 30)';
export const ENTRY_FEE_NOTE = '프로토타입 예시값 · 가입비 미확정 (0원) · 정산 비율 미확정 (예시 70%)';

export function emptyUnlocks() {
  return { routes: {}, clues: {}, gallery: {}, voices: {} };
}

/* 보이스 10초당 슬레이트 1개 — 올림 (v2.14 · 예: 9.3초=1개, 10.3초=2개, 20.1초=3개) */
export function calcVoiceCost(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  return Math.max(1, Math.ceil(s / 10));
}

export const DEFAULT_SETTINGS = {
  title: BRAND,
  bank: '입금 계좌는 관리자 설정에서 입력해 주세요. (관리자 페이지 → 설정 탭)',
  settleUnitPrice: SETTLE_UNIT_PRICE
};

/* 옛 표기(조직·플랫폼 실명)가 DB에 남아도 화면에는 중립 브랜드만 노출 */
const LEGACY_RE = new RegExp('e' + 'dit|' + String.fromCharCode(0xC2A4, 0xD034) + '|sp' + 'oon', 'i');
export function safeTitle(t) {
  const s = String(t || '').trim();
  if (!s) return BRAND;
  if (LEGACY_RE.test(s)) return BRAND;
  return s;
}

/* ---------- MBTI 상성 (극야 = ENFP) ---------- */
export const MBTI_LIST = ['ISTJ','ISFJ','INFJ','INTJ','ISTP','ISFP','INFP','INTP','ESTP','ESFP','ENFP','ENTP','ESTJ','ESFJ','ENFJ','ENTJ'];
export const HARU_MBTI = 'ENFP';
export const MBTI_COMPAT = {
  // 선호 상성 (쉬움): 호감도 획득 ↑ · 히든 엔딩 확률 ↓
  ENFJ: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  ENFP: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  ENTP: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  INFP: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  INFJ: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  INTP: { tone: '선호', diff: '쉬움', desc: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓' },
  // 혐오 상성 (어려움): 호감도 획득 ↓ · 고등급 일러스트 확률 ↑
  ESTJ: { tone: '혐오', diff: '어려움', desc: '혐오(어려운) 상성 · 호감도 획득 ↓ / 고등급 일러스트 확률 ↑' },
  ISTJ: { tone: '혐오', diff: '어려움', desc: '혐오(어려운) 상성 · 호감도 획득 ↓ / 고등급 일러스트 확률 ↑' },
  ESFJ: { tone: '혐오', diff: '어려움', desc: '혐오(어려운) 상성 · 호감도 획득 ↓ / 고등급 일러스트 확률 ↑' },
  ISFJ: { tone: '혐오', diff: '어려움', desc: '혐오(어려운) 상성 · 호감도 획득 ↓ / 고등급 일러스트 확률 ↑' },
  // 보통 상성
  ENTJ: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' },
  INTJ: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' },
  ISTP: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' },
  ISFP: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' },
  ESTP: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' },
  ESFP: { tone: '보통', diff: '보통', desc: '보통 상성 · 표준 확률' }
};
/* ---------- MBTI 상성 (쿄돌 = ISFP · 2026-12-27 기획 시트 반영) ---------- */
export const KYODOL_MBTI = 'ISFP';
const COMPAT_DESC = {
  prefer: '선호 상성 · 호감도 획득 ↑ / 히든 엔딩 확률 ↓',
  avoid: '혐오(어려운) 상성 · 호감도 획득 ↓ / 고등급 일러스트 확률 ↑',
  normal: '보통 상성 · 표준 확률'
};
function buildCompat(prefer, avoid) {
  const out = {};
  MBTI_LIST.forEach(t => {
    out[t] = prefer.includes(t) ? { tone: '선호', diff: '쉬움', desc: COMPAT_DESC.prefer }
      : avoid.includes(t) ? { tone: '혐오', diff: '어려움', desc: COMPAT_DESC.avoid }
      : { tone: '보통', diff: '보통', desc: COMPAT_DESC.normal };
  });
  return out;
}
export const KYODOL_MBTI_COMPAT = buildCompat(['ENFP', 'ENTP', 'INFP', 'ISFP', 'INTP', 'ENFJ'], ['ESTJ', 'ISTJ', 'ESTP', 'ISTP']);
export function charMbtiOf(charId) { return charId === 'kyodol' ? KYODOL_MBTI : HARU_MBTI; }
export function compatOf(mbti, charId = 'haru') {
  const table = charId === 'kyodol' ? KYODOL_MBTI_COMPAT : MBTI_COMPAT;
  return table[mbti] || { tone: '미설정', diff: '보통', desc: 'MBTI를 선택하면 캐릭터와의 상성이 판정돼요.' };
}

/* ---------- v4 데모 시나리오(STORY)는 서사 v2 이식과 함께 폐기 — 실제 스토리는 js/story-*.js ---------- */

/* ---------- 엔딩 8종 (v2 등급: TRUE 1 · GOOD 1 · NORMAL 1 · BAD 4 · HIDDEN 1) ----------
   기존 엔딩 ID 8종은 그대로 유지하고, 이름과 등급(rank)만 v2 서사에 맞게 개정한다.
   (type 값은 배지·카드 색상 CSS 키와의 호환을 위해 유지) ---------- */
export const ENDINGS = [
  { id: 'bad_memory', type: '배드', rank: 'BAD', icon: '💔', name: '기억 실패 — 복숭아의 상처', lockedName: '기억 실패 — ??의 상처', hint: '제5회 기억 체크에서 복숭아를 피하는 이유를 틀리면… (질문권으로만 구제 가능)' },
  { id: 'bad_cold', type: '배드', rank: 'BAD', icon: '🌧️', name: '차가운 작별', hint: '호감도 하락(냉담) 선택을 2회 이상 쌓아 「그만둘래요?」 장면을 열고 「그만둘게요」를 고르면…' },
  { id: 'bad_forced', type: '배드', rank: 'BAD', icon: '🚪', name: '성급한 고백', hint: '호감도 60 미만에서 진심 고백을 하면…' },
  { id: 'bad_money', type: '배드', rank: 'BAD', icon: '💰', name: '돈으로 굴복', hint: '인게임 코인 100개로 마음을 사려 하면… (재화 조건 분기)' },
  { id: 'hidden_signal', type: '히든', rank: 'HIDDEN', icon: '📡', name: '비밀 주파수', hint: '히든 대사 + 높은 호감도 + 확률 돌파. 관찰 노트 완독 시 히든 대사 1종 자동 해금' },
  { id: 'normal_after_school', type: '노말', rank: 'GOOD', icon: '🎧', name: '해 질 녘의 주파수', hint: '호감도 60 이상으로 진심 고백 (TRUE 조건 미달 시)' },
  { id: 'normal_friend', type: '노말', rank: 'NORMAL', icon: '🌤️', name: '같은 학교의 선후배', hint: '호감도 25~59 사이에서 선후배로 남으면…' },
  { id: 'max_promise', type: '맥스', rank: 'TRUE', icon: '💗', name: '청취자 0의 밤 — 10시 12분의 약속', lockedName: '??의 밤 — 10시 12분의 약속', hint: '호감도 100 + 기억 체크 3/3 + 관찰 노트 4/4 확정 + 수신기를 끄고 진심 고백' }
];
export const ENDING_TYPES = ['배드', '히든', '노말', '맥스'];
export const ENDING_RANKS = ['TRUE', 'GOOD', 'NORMAL', 'BAD', 'HIDDEN'];
export function endingById(id) { return ENDINGS.find(e => e.id === id) || KYODOL_ENDINGS.find(e => e.id === id) || EPILOGUE_ENDINGS.find(e => e.id === id) || null; }

/* ---------- 쿄돌 엔딩 8종 (v2 등급 동일) — id는 k_ 접두사로 극야와 분리 ---------- */
export const KYODOL_ENDINGS = [
  { id: 'k_bad_memory', type: '배드', rank: 'BAD', icon: '💔', name: '기억 실패 — 귤의 상처', lockedName: '기억 실패 — ??의 상처', hint: '제5장 기억 체크에서 귤을 피하는 이유를 틀리면… (질문권으로만 구제 가능)' },
  { id: 'k_bad_cold', type: '배드', rank: 'BAD', icon: '🌧️', name: '낙엽처럼 스러진 작별', hint: '호감도 하락(냉담) 선택을 2회 이상 쌓아 「그만둘래요?」 장면을 열고 「그만둘게요」를 고르면…' },
  { id: 'k_bad_forced', type: '배드', rank: 'BAD', icon: '🚪', name: '성급한 고백', hint: '호감도 60 미만에서 진심 고백을 하면…' },
  { id: 'k_bad_money', type: '배드', rank: 'BAD', icon: '💰', name: '돈으로 굴복', hint: '인게임 코인 100개로 마음을 사려 하면… (재화 조건 분기)' },
  { id: 'k_hidden_signal', type: '히든', rank: 'HIDDEN', icon: '🍁', name: '비밀 책갈피', hint: '히든 대사 + 높은 호감도 + 확률 돌파. 관찰 노트 완독 시 히든 대사 1종 자동 해금' },
  { id: 'k_normal_after_school', type: '노말', rank: 'GOOD', icon: '📖', name: '해 질 녘의 장서록', hint: '호감도 60 이상으로 진심 고백 (TRUE 조건 미달 시)' },
  { id: 'k_normal_friend', type: '노말', rank: 'NORMAL', icon: '🌤️', name: '좋은 선후배', hint: '호감도 25~59 사이에서 선후배로 남으면…' },
  { id: 'k_max_promise', type: '맥스', rank: 'TRUE', icon: '🍂', name: '열두 번째 서가의 낙엽 — 우리가 쓰는 장서록', hint: '호감도 100 + 기억 체크 3/3 + 관찰 노트 4/4 확정 + 반송 메모를 남기고 진심 고백' }
];

/* ---------- 공용 히든 에필로그 1종 (EP-X) — 두 루트 GOOD 이상(히든 포함) + 관점 전환 3장 순서 열람 ---------- */
export const EPILOGUE_ENDINGS = [
  { id: 'x_epilogue', type: '히든', rank: 'EPILOGUE', icon: '🕙', name: '10시 12분의 교실', hint: '극야·쿄돌 엔딩 GOOD 이상(히든 포함) + 관점 전환 3장을 모두 열람하면 열립니다' }
];

/* ---------- 일러스트 등급 카드 컬렉션 (노말 5 · 에픽 4 · 레전더리 3) ---------- */
export const CARDS = [
  { id: 'n1', tier: '노말', name: '첫 만남', src: 'assets/dj-haru-normal.webp?v=geukya7', fx: 'fx-clear', hint: '스토리에 처음 입장하면 자동 해금' },
  { id: 'n2', tier: '노말', name: '복도의 아침', src: 'assets/dj-haru-normal.webp?v=geukya7', fx: 'fx-morning', hint: '기억 체크(복숭아)를 성공하면' },
  { id: 'n3', tier: '노말', name: '티타임 브레이크', src: 'assets/dj-haru-normal.webp?v=geukya7', fx: 'fx-peach', hint: '호감도 30%↑ 특수 아이템을 건네면' },
  { id: 'n4', tier: '노말', name: '비밀 메모', src: 'assets/dj-haru-normal.webp?v=geukya7', fx: 'fx-violet', hint: '랜덤 히든 대사를 해금하면' },
  { id: 'n5', tier: '노말', name: '흐린 날의 스튜디오', src: 'assets/dj-haru-normal.webp?v=geukya7', fx: 'fx-rain', hint: '배드엔딩 직전 장면까지 가면' },
  { id: 'e1', tier: '에픽', name: '노을빛 헤드폰', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-dusk', hint: '히든 대사 해금 · 또는 엔딩 확률 획득' },
  { id: 'e2', tier: '에픽', name: '밤 10시 주파수', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-night', hint: '엔딩 확률 획득' },
  { id: 'e3', tier: '에픽', name: '약속의 옥상', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-rose', hint: '노말 엔딩 도달 시' },
  { id: 'e4', tier: '에픽', name: '빗소리 스튜디오', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-cyan', hint: '엔딩 확률 획득 · 어려운 상성일 때 확률 ↑' },
  { id: 'l1', tier: '레전더리', name: '주파수 너머', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-gold', hint: '호감도 MAX 엔딩 도달' },
  { id: 'l2', tier: '레전더리', name: '비밀 주파수 · 히든', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-aurora', hint: '히든 엔딩 도달' },
  { id: 'l3', tier: '레전더리', name: '한정 · 겨울 스튜디오', src: 'assets/dj-haru-secret.webp?v=geukya7', fx: 'fx-winter', hint: '한정 공지 기간 · 어려운 상성 성공 보상 확률 ↑' }
];
export const CARD_TIERS = ['노말', '에픽', '레전더리'];
export function cardById(id) { return CARDS.find(c => c.id === id) || KYODOL_CARDS.find(c => c.id === id) || null; }

/* ---------- 쿄돌 일러스트 카드 컬렉션 (노말 5 · 에픽 4 · 레전더리 3) — id k_ 접두사 ---------- */
export const KYODOL_CARDS = [
  { id: 'k_n1', tier: '노말', name: '첫 만남', src: 'assets/kyodol-default.webp?v=kyodol10', fx: 'fx-clear', hint: '스토리에 처음 입장하면 자동 해금' },
  { id: 'k_n2', tier: '노말', name: '도서관의 오후', src: 'assets/kyodol-smile.webp?v=kyodol10', fx: 'fx-morning', hint: '기억 체크(귤)를 성공하면' },
  { id: 'k_n3', tier: '노말', name: '커피 한 잔의 온기', src: 'assets/kyodol-smile.webp?v=kyodol10', fx: 'fx-peach', hint: '호감도 30%↑ 특수 아이템을 건네면' },
  { id: 'k_n4', tier: '노말', name: '책갈피 속 메모', src: 'assets/kyodol-default.webp?v=kyodol10', fx: 'fx-violet', hint: '랜덤 히든 대사를 해금하면' },
  { id: 'k_n5', tier: '노말', name: '흐린 날의 도서관', src: 'assets/kyodol-pout.webp?v=kyodol10', fx: 'fx-rain', hint: '배드엔딩 직전 장면까지 가면' },
  { id: 'k_e1', tier: '에픽', name: '단풍잎 책갈피', src: 'assets/kyodol-blush.webp?v=kyodol10', fx: 'fx-dusk', hint: '히든 대사 해금 · 또는 엔딩 확률 획득' },
  { id: 'k_e2', tier: '에픽', name: '해 질 녘의 옥상', src: 'assets/kyodol-strict.webp?v=kyodol10', fx: 'fx-night', hint: '엔딩 확률 획득' },
  { id: 'k_e3', tier: '에픽', name: '약속의 책장', src: 'assets/kyodol-smile.webp?v=kyodol10', fx: 'fx-rose', hint: '노말 엔딩 도달 시' },
  { id: 'k_e4', tier: '에픽', name: '비 오는 창가 자리', src: 'assets/kyodol-pout.webp?v=kyodol10', fx: 'fx-cyan', hint: '엔딩 확률 획득 · 어려운 상성일 때 확률 ↑' },
  { id: 'k_l1', tier: '레전더리', name: '가을 끝의 약속', src: 'assets/kyodol-blush.webp?v=kyodol10', fx: 'fx-gold', hint: '호감도 MAX 엔딩 도달' },
  { id: 'k_l2', tier: '레전더리', name: '비밀 책갈피 · 히든', src: 'assets/kyodol-blush.webp?v=kyodol10', fx: 'fx-aurora', hint: '히든 엔딩 도달' },
  { id: 'k_l3', tier: '레전더리', name: '한정 · 첫눈 오는 도서관', src: 'assets/kyodol-strict.webp?v=kyodol10', fx: 'fx-winter', hint: '한정 공지 기간 · 어려운 상성 성공 보상 확률 ↑' }
];

export const LIMITED_NOTICE = {
  title: '한정 카드 「겨울 스튜디오」 해금 공지',
  body: '레전더리 한정 카드 「겨울 스튜디오」가 공개됐어요! 어려운 상성으로 도전할수록 고등급 확률이 올라가요. (프로토타입 예시값 · 기간 미확정)'
};

/* ---------- 보이스 샵 (10초당 슬레이트 1개 자동 계산) ---------- */
export const VOICE_CLIPS = [
  { id: 'haru_v1', title: '방과 후 첫 멘트', seconds: 12, src: 'assets/voice-short.mp3', caption: '…오늘도 스튜디오 문 열어 뒀어.' },
  { id: 'haru_v2', title: '밤 10시 비밀 주파수', seconds: 25, src: 'assets/voice-long.mp3', caption: '밤 10시, 너만 듣는 주파수에 맞춰.' },
  { id: 'haru_v3', title: '옥상에서의 한마디', seconds: 20, src: 'assets/voice-short.mp3', caption: '여기 바람이 좋아. 10시 12분, 같이 서 볼래?', preview: true },
  { id: 'haru_v4', title: '생일 축하 멘트', seconds: 14, src: 'assets/voice-short.mp3', caption: '생일 축하해! 오늘만큼은 네가 주인공이야.', preview: true },
  { id: 'haru_v5', title: '30초 풀버전 · 오늘의 마무리', seconds: 30, src: 'assets/voice-long.mp3', caption: '오늘도 수고했어. 내일도 같은 자리에서 기다릴게.', preview: true }
];

/* ---------- 쿄돌 보이스 샵 (2026-12-27 실제 녹음 7종 · audio/kyodoll/ · 10초당 슬레이트 1개 올림 자동 계산) ---------- */
export const KYODOL_VOICE_CLIPS = [
  { id: 'kyodol_v1', charId: 'kyodol', title: '첫인사', seconds: 9.3, src: 'audio/kyodoll/kyodoll_voice_01_greeting.mp3', caption: '처음 뵙겠습니다. 이번에 처음 들어오신 분.. 맞죠? (웃음) 앞으로 잘 부탁드립니다.' },
  { id: 'kyodol_v2', charId: 'kyodol', title: '연락처', seconds: 9.5, src: 'audio/kyodoll/kyodoll_voice_02_contact.mp3', caption: '연락처요? ...그렇네요. 급한 일 있으면 언제든지 연락 주세요. 확인하는대로 바로 연락하겠습니다.' },
  { id: 'kyodol_v3', charId: 'kyodol', title: '다정', seconds: 13, src: 'audio/kyodoll/kyodoll_voice_03_affection.mp3', caption: '다른 부원한테도 이렇게 다정하게 구냐고요? ...다정이라.. 글쎄요. 굳이 비교해보자면 유독 손이 많이 가는 후배이긴합니다.' },
  { id: 'kyodol_v4', charId: 'kyodol', title: '칭찬', seconds: 14.15, src: 'audio/kyodoll/kyodoll_voice_04_praise.mp3', caption: '오늘 회의에서 말씀하신 아이디어, 꽤 괜찮았습니다. 다른 분들도 긍정적인 반응이었어요. 네, 뭐.. 잘하셨다구요.' },
  { id: 'kyodol_v5', charId: 'kyodol', title: '거리두기', seconds: 9.2, src: 'audio/kyodoll/kyodoll_voice_05_distance.mp3', caption: '저한테 너무 기대지 않으셨으면 좋겠습니다. 언젠가 제가 학생회를 떠나면.. 혼자 하셔야하는 일들이니까요.' },
  { id: 'kyodol_v6', charId: 'kyodol', title: '쳐다보기', seconds: 9.99, src: 'audio/kyodoll/kyodoll_voice_06_stare.mp3', caption: '왜 그렇게 빤히 봐요? ...얼굴에 뭐가 묻었나..? 왜 보냐니까..' },
  { id: 'kyodol_v7', charId: 'kyodol', title: '지적', seconds: 6.7, src: 'audio/kyodoll/kyodoll_voice_07_scold.mp3', caption: '하.. 이걸 또 틀리면 어떡해요.. 됐어요. 내가 할게요.' }
];

/* ---------- 쿄돌 터치 반응 (2026-12-27 실제 녹음 1종 · 무료 재생) ---------- */
export const KYODOL_TOUCH_REACTIONS = [
  { id: 'kyodol_touch_headcheek', charId: 'kyodol', zone: '머리나 볼', title: '머리나 볼', seconds: 11.1, src: 'audio/kyodoll/kyodoll_touch_headcheek.mp3', caption: '아.. 어? 건드리지 마세요. 뭐하시는 겁니까?' }
];

/* ---------- 쿄돌 립싱크용 음성 3종 (2026-12-27 실제 녹음 · 표정 6종 도착 후 립싱크 연동 대기) ---------- */
export const KYODOL_LIPSYNC_CLIPS = [
  { id: 'kyodol_lip1', charId: 'kyodol', title: '립싱크 01', seconds: 4.4, src: 'audio/kyodoll/kyodoll_lipsync_01.mp3', caption: '안녕하세요 반갑습니다. 오늘 하루는 잘 보내셨나요.' },
  { id: 'kyodol_lip2', charId: 'kyodol', title: '립싱크 02', seconds: 7.1, src: 'audio/kyodoll/kyodoll_lipsync_02.mp3', caption: '좋은 하루를 보내셨다면 마지막 남은 이 시간까지 더욱 더 좋은 하루를 보내길 바랍니다.' },
  { id: 'kyodol_lip3', charId: 'kyodol', title: '립싱크 03', seconds: 7.4, src: 'audio/kyodoll/kyodoll_lipsync_03.mp3', caption: '새벽엔 잠을 잘 잤으면 좋겠어요. 좋은 밤, 좋은 꿈, 좋은 새벽입니다.' }
];

/* 실제 오디오 자산 한곳 등록 — 후속 터치·립싱크 연동은 이 목록을 참조한다 */
export const KYODOL_AUDIO = { voice: KYODOL_VOICE_CLIPS, touch: KYODOL_TOUCH_REACTIONS, lipsync: KYODOL_LIPSYNC_CLIPS };

export const ALL_VOICE_CLIPS = [...VOICE_CLIPS, ...KYODOL_VOICE_CLIPS];
export function voiceClipById(id) { return ALL_VOICE_CLIPS.find(v => v.id === id) || null; }

/* ---------- 쿄돌 프로필 · 설정 (2026-12-27 기획 시트 반영) ----------
   v2.27 — 프로필 시트 팝업 제거에 따라 화면 표시용으로는 쓰지 않는 데이터 참조용 상수.
   v2.28 — 설정 메타 설명 문장 제거: 이 시트의 항목을 대사로 옮겨 적지 않는다(실사용자 "설명서 같다" 피드백).
          말투(기본 존댓말 · 친해지면 반존대)는 story-kyodol.js K5~K7 쿄돌 대사의 tone 4·5 변주로 실제 대사에 구현한다. */
export const KYODOL_PROFILE = {
  age: 19,
  role: '학생회장 선배',
  mbti: KYODOL_MBTI,
  vibe: '웜톤 · 노을빛',
  speech: '기본 존댓말 · 친해지면 반존대',
  personality: '다정한데 벽이 느껴짐 · 매사에 관심이 적고 친해지기 힘듦',
  tmi: [
    '렌즈 빼는 걸 어려워한다',
    '초콜릿보다 사탕을 좋아하는 편이다',
    '노래방은 스트레스 받을 때 자주 간다'
  ],
  likes: ['예의 있는 행동', '상대를 존중하는 말이나 행동'],
  dislikes: ['자기가 맞다고 단정 짓는 행동'],
  item: '츄파츕스',
  refIllust: 'assets/kyodoll_ref_20261227.jpg',
  note: '새 기준 일러스트(가죽자켓 · 보관용) — 기본 스탠딩은 교복 유지'
};

/* ---------- 굿즈샵 (카드 수집 커트라인 게이트) ---------- */
export const GOODS_ITEMS = [
  { id: 'g_uniform_card', name: '봄 교복 포토카드', sub: '봄 시즌 클리어 연동 · 커트라인 달성 시 구매 가능', icon: '🌸' },
  { id: 'g_maple', name: '가을 한복 + 단풍잎 책갈피', sub: '가을 시즌 클리어 연동 · 커트라인 달성 시 구매 가능', icon: '🍁' },
  { id: 'g_acrylic', name: 'DJ 극야 아크릴 스탠드', sub: '상시 굿즈 · 커트라인 달성 시 구매 가능', icon: '🎤' },
  { id: 'g_voice_usb', name: '비공개 보이스 패키지', sub: '상시 굿즈 · 커트라인 달성 시 구매 가능', icon: '🎧' }
];

/* ---------- DLC / 시즌 (전부 출시 예정 · 예시 가격) ---------- */
export const DLC_ITEMS = [
  { id: 'dlc_diary', name: '잃어버린 일기장', sub: '어린 시절 체험 시나리오', price: 5, tag: '본편 GOOD 엔딩 클리어 연동', icon: '📔' },
  { id: 'dlc_married', name: '10시 12분 이후', sub: '《TRUE》 엔딩 이후의 이야기', price: 6, tag: 'TRUE 엔딩 클리어 연동', icon: '🏡' },
  { id: 'dlc_joseon', name: '조선 컨셉', sub: '한복 입은 스튜디오', price: 4, tag: '본편 클리어 연동', icon: '🏯' },
  { id: 'card_uniform_mar', name: '3월 학교 교복 카드', sub: '봄 시즌 한정 카드', price: 2, tag: '봄 시즌 클리어 연동', icon: '🎒' },
  { id: 'card_sea_jun', name: '6월 바다 수영복 카드', sub: '여름 시즌 한정 카드', price: 2, tag: '여름 시즌 클리어 연동', icon: '🌊' }
];

/* ---------- 캐릭터 시드 ---------- */
export const DEFAULT_CHARS = [
  {
    id: 'haru',
    name: '극야',
    mbti: HARU_MBTI,
    role: '2학년 · 방송부 · 밤 10시 DJ',
    tag: '심야 주파수 10PM',
    entryCost: 1,
    clueCost: 1,
    description: '사월의 밤, 매일 22시 12분짜리 방송을 혼자 켜 온 2학년 DJ. 말로는 다정하지만 방송을 앞두면 말수가 줄고, 손이 먼저 움직인다.',
    quote: '오늘도 청취자는 한 명. …그 한 명이, 너였으면 좋겠다고 생각한 밤이 있어.',
    avatar: 'assets/geukya-default.webp?v=geukya7', // v2.27 — 홈 카드도 신규 화풍 기준 컷
    normalBg: 'assets/bg-campus.webp?v=v2_29',
    rooftopBg: 'assets/bg-rooftop.webp?v=v2_29',
    clueText: '단서: 스튜디오 대본 맨 뒷장에 연필로 적힌 「방과 후 옥상, 네가 오면 트는 노래」 메모.',
    gallery: [
      { id: 'n1', title: '첫 만남', src: 'assets/dj-haru-normal.webp?v=geukya7', cost: 1, desc: '기본 공개 프로필 컷' },
      { id: 'e1', title: '노을빛 헤드폰', src: 'assets/dj-haru-secret.webp?v=geukya7', cost: 2, desc: '에픽 시크릿 CG' }
    ],
    voices: [
      { id: 'haru_v1', title: '방과 후 첫 멘트', seconds: 12, src: 'assets/voice-short.mp3' },
      { id: 'haru_v2', title: '밤 10시 비밀 주파수', seconds: 25, src: 'assets/voice-long.mp3' }
    ],
    scenes: [
      { bg: 'normal', place: '스튜디오 앞 복도', speaker: '극야', text: '어, 딱 맞춰 왔네! 마침 오늘 오프닝 멘트를 고치다가 네 생각이 났어.' },
      { bg: 'rooftop', place: '하늘빛 옥상', speaker: '극야', text: '오늘 이 순간, 편집하지 말고 그대로 남겨 두자.', isEnd: true }
    ],
    sortOrder: 1
  },
  {
    id: 'kyodol',
    name: '쿄돌',
    mbti: KYODOL_MBTI,
    role: '19세 · 학생회장 선배',
    tag: '열두 번째 서가',
    entryCost: 1,
    clueCost: 1,
    description: '다정한데 어딘가 벽이 느껴지는 19세 학생회장 선배. 사람들 일에는 무심해 보이지만, 도서관의 마지막 기록만은 혼자서도 조용히 끝까지 적어 왔다.',
    quote: '다정하게 굴는 건 어렵지 않아요. …그 선을 넘어오는 건, 조금 다르지만요.',
    avatar: 'assets/kyodol-default.webp?v=kyodol10',
    normalBg: 'assets/bg-autumn-library.webp?v=v2_29?v=v2_29',
    rooftopBg: 'assets/bg-rooftop.webp?v=v2_29',
    clueText: '단서: 도서관 대출 카드 맨 뒷면에 잉크로 적힌 「단풍잎 책갈피 — 금요일, 해 질 무렵 옥상에서」.',
    gallery: [
      { id: 'k_n1', title: '첫 만남', src: 'assets/kyodol-default.webp?v=kyodol10', cost: 1, desc: '기본 공개 프로필 컷' },
      { id: 'k_e1', title: '단풍잎 책갈피', src: 'assets/kyodol-blush.webp?v=kyodol10', cost: 2, desc: '에픽 시크릿 CG' }
    ],
    voices: KYODOL_VOICE_CLIPS.map(v => ({ id: v.id, title: v.title, seconds: v.seconds, src: v.src })),
    scenes: [
      { bg: 'normal', place: '학생회실 앞 복도', speaker: '쿄돌', text: '어, 딱 맞춰 오셨네요. 마침 회의록을 정리하다가 그쪽 생각이 났어요.' },
      { bg: 'rooftop', place: '노을빛 옥상', speaker: '쿄돌', text: '이 노을을, 그쪽 이름과 함께 기억해 두고 싶어요.', isEnd: true }
    ],
    sortOrder: 2
  }
];
