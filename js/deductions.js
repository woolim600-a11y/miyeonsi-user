/* ============================================================
   팔레트 : 미연시 — 서사 v2 「관찰 노트」 추리 데이터
   - 인물은 자기 약점·취향을 말로 알려 주지 않는다 (자백 0 · 관찰 100)
   - 관찰 단서 24개 (8대상 × 3) → 수첩 추리 8문항 → 「확정」 등재
   - 확정 시: 수첩 · 관계·상태 대시보드 · Day 5 기억 체크(보기 2지 + 근거 캡션)
   - 추리 시도는 무료($0 · 슬레이트 0). 같은 문항의 첫 오답에만 호감도 −2.
   ============================================================ */

/* 대상별 확정 결과 문구 · 수첩 분류 라벨 */
export const DEDUCTION_TARGETS = {
  haru: ['GY-AL', 'GY-LE', 'GY-JX', 'GY-WK'],
  kyodol: ['KD-AL', 'KD-CO', 'KD-JX', 'KD-WK']
};

/* 수첩 분류 라벨 (확정 시 표시) */
export const TARGET_NOTE = {
  'GY-AL': '위험 신호', 'GY-LE': '기호', 'GY-JX': '습관', 'GY-WK': '약점',
  'KD-AL': '위험 신호', 'KD-CO': '기호', 'KD-JX': '습관', 'KD-WK': '약점'
};

/* 확정 문구 (관계·상태 대시보드 · 기억 체크 근거 캡션) */
export const TARGET_CONFIRMED = {
  'GY-AL': '복숭아 알레르기 — 라벨을 볼 때마다 손이 먼저 움직인다',
  'GY-LE': '레몬 사탕 — 방송 전 하나, 긴장한 날엔 두 개',
  'GY-JX': '방송 전 의식 — 오른쪽 헤드폰 → 마이크 세 번 톡톡',
  'GY-WK': '약점 — 자기 목소리 녹음을 끝까지 듣지 못한다',
  'KD-AL': '귤 알레르기 — 귤을 볼 때마다 손이 먼저 움직인다',
  'KD-CO': '커피 — 연하게, 설탕 두 숟갈',
  'KD-JX': '독서 전 의식 — 안경 두 번 → 책등 세 번 → 단풍잎 책갈피',
  'KD-WK': '약점 — 사람 앞에서 목소리가 떨린다 (그런데 읽고 싶어 한다)'
};

/* 관찰 메모(추리가 아닌 관찰 기록) */
export const MEMO_CLUES = {
  'M-ANT': '옥상 안테나가 도서관 쪽을 향해 있다 (88.7)',
  'M-MARGIN': '대본 여백 — 「10시, 누군가는 듣는다」',
  'M-1031': '0호 테이프 케이스의 도서관 장서표 — 반납 기한 10월 31일',
  'X-RADIO': '열두 번째 서가의 88.7 수신기 — 22:00에 저절로 켜진다',
  'X-MEMO': '오늘 날짜로 남긴 반송 메모 — 「여기서 듣고 있습니다」'
};

/* 추리 문항 8종 */
export const DEDUCTIONS = {
  'GY-AL': {
    character: 'haru', target: 'GY-AL', title: '복숭아를 피하는 이유',
    q: '극야가 복숭아를 유독 피하는 이유는?',
    a: [
      { text: '그냥 향이 싫어서', ok: false, react: '아니야. 싫어하는 것치고는 반응이 너무 빨랐어. 다시 보자.' },
      { text: '알레르기가 있어서', ok: true, react: '라벨을 볼 때마다 손이 먼저 움직였다 — 알레르기.' },
      { text: '다이어트 중이라서', ok: false, react: '그건 아닌 것 같아. 오늘 저녁도 간식을 먹었으니까.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 라벨을 볼 때마다 손이 먼저 움직였다',
    memoryQ: 'g5_2', card: 'n2'
  },
  'GY-LE': {
    character: 'haru', target: 'GY-LE', title: '방송 전에 먹는 것',
    q: '극야가 방송 전에 꼭 먹는 것은?',
    a: [
      { text: '초콜릿', ok: false, react: '작은 노란 포장지였어. 다시 보자.' },
      { text: '레몬 사탕', ok: true, react: '작고 노란 레몬 사탕. 긴장한 날엔 두 개.' },
      { text: '박하사탕', ok: false, react: '박하는 아니야. 라벨에 레몬 그림이 있었어.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 작고 노란 사탕, 긴장한 날엔 두 개째를 쥐고 있었다',
    memoryQ: 'g5_3', card: null
  },
  'GY-JX': {
    character: 'haru', target: 'GY-JX', title: '방송 직전 의식의 순서',
    q: '방송 직전 의식의 순서로 맞는 것은?',
    a: [
      { text: '왼쪽 헤드폰 → 마이크 두 번', ok: false, react: '그날은 30초가 비었어. 뭘 먼저 했더라.' },
      { text: '오른쪽 헤드폰 → 마이크 세 번', ok: true, react: '오른쪽 헤드폰 → 마이크 세 번 톡톡.' },
      { text: '마이크 세 번 → 헤드폰', ok: false, react: '순서가 반대야. 헤드폰이 먼저였어.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 오른쪽 헤드폰이 먼저, 마이크는 톡톡톡 세 번',
    memoryQ: 'g5_4', card: null
  },
  'GY-WK': {
    character: 'haru', target: 'GY-WK', title: '자기 녹음을 듣지 못하는 까닭',
    q: '극야가 자기 녹음을 끝까지 듣지 못하는 까닭은?',
    a: [
      { text: '방송이 부끄러워서', ok: false, react: '방송은 부끄러워하지 않아. 자기 목소리에서만 볼륨을 내렸어.' },
      { text: '자기 목소리를 견디지 못해서', ok: true, react: '녹음 버튼보다 삭제 버튼이 먼저 손에 닿는다 — 자기 목소리 혐오.' },
      { text: '시간이 없어서', ok: false, react: '파일은 늘 0:00이 되기 전에 사라졌어. 시간 문제가 아니야.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 「0:12」 파일을 듣지도 않고 지웠다, 자기 목소리에서 볼륨을 내렸다',
    memoryQ: 'g7_2', card: null
  },
  'KD-AL': {
    character: 'kyodol', target: 'KD-AL', title: '귤을 피하는 이유',
    q: '쿄돌이 귤을 유독 피하는 이유는?',
    a: [
      { text: '귤 냄새가 싫어서', ok: false, react: '싫어하는 것치고는 손이 너무 빨랐어. 다시 보자.' },
      { text: '알레르기가 있어서', ok: true, react: '귤을 볼 때마다 손이 먼저 움직인다 — 알레르기.' },
      { text: '손이 미끄러워서', ok: false, react: '잔을 덮는 손은 미끄러움 때문이 아니었어.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 손바닥이 먼저 잔을 덮었다, 대출대 아래 항히스타민제',
    memoryQ: 'k5_2', card: 'k_n2'
  },
  'KD-CO': {
    character: 'kyodol', target: 'KD-CO', title: '쿄돌이 마시는 커피',
    q: '쿄돌이 마시는 커피는?',
    a: [
      { text: '진하게, 설탕 없이', ok: false, react: '잔이 거의 투명했어. 다시 보자.' },
      { text: '연하게, 설탕 두 숟갈', ok: true, react: '연하게, 설탕 두 숟갈. 물을 한 모금 더 부어서.' },
      { text: '연하게, 설탕 없이', ok: false, react: '설탕 봉지가 늘 두 개였어. 거의 비어 있는 통 옆에.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 설탕 봉지 두 개, 뜨거운 물을 한 모금 더',
    memoryQ: 'k5_3', card: null
  },
  'KD-JX': {
    character: 'kyodol', target: 'KD-JX', title: '책을 펼치기 전의 순서',
    q: '쿄돌이 책을 펼치기 전의 순서는?',
    a: [
      { text: '안경 두 번 → 책등 세 번 → 단풍잎 책갈피', ok: true, react: '안경 두 번 → 책등 세 번 톡톡 → 단풍잎 책갈피.' },
      { text: '책등 두 번 → 안경 세 번 → 책갈피', ok: false, react: '책등은 세 번이었어. 다시 보자.' },
      { text: '안경 세 번 → 책갈피 → 책등', ok: false, react: '안경은 두 번. 그리고 책등이 책갈피보다 먼저였어.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 안경을 두 번 닦고, 책등을 세 번 두드리고, 책갈피를 끼웠다',
    memoryQ: 'k5_4', card: null
  },
  'KD-WK': {
    character: 'kyodol', target: 'KD-WK', title: '빈 도서관에서만 연습하는 까닭',
    q: '쿄돌이 빈 도서관에서만 연습하는 까닭은?',
    a: [
      { text: '사람 앞에서 목소리가 떨려서', ok: true, react: '사람 앞에서 목소리가 떨린다 — 그런데 읽고 싶어 한다.' },
      { text: '시간이 없어서', ok: false, react: '시간이 아니라 손이 떨렸어. 다시 보자.' },
      { text: '조용한 곳이 좋아서', ok: false, react: '조용한 곳을 좋아하는 것과, 사람 앞에서 못 읽는 것은 달라.' }
    ],
    aff: 5, firstWrongAff: -2,
    evidence: '관찰: 빈 열람실에서만 연습, 손끝이 떨렸다, 「웃을까 봐」',
    memoryQ: 'k7_2', card: null
  }
};

/* 단서 ID → 대상 ID ('GY-AL-2' → 'GY-AL', 'M-ANT' → 'M') */
export function clueTargetOf(clueId) {
  if (!clueId) return '';
  if (clueId.startsWith('M-') || clueId.startsWith('X-')) return 'M';
  return String(clueId).replace(/-\d$/, '');
}
