# 팔레트 : 미연시 — 유저용 게임 웹

방과 후 방송실·도서관 청춘 로맨스 비주얼 노벨. **유저용 게임 사이트**로, 관리자 기능·코드는 이 저장소에 없습니다.

- 유저용: 이 저장소 (`miyeonsi-user`) · 캐시 버스트 `?v=v2_3`
- 관리자·정산 기능은 이 저장소에 없으며, 별도 저장소·별도 배포의 관리자 센터에서만 제공합니다.
- 이 문서(`README.md`)와 `firestore.rules`는 `.vercelignore`로 정적 배포에서 제외됩니다(라이브 404).

## 구조

```
miyeonsi-user/
├── index.html            # 유저용 게임 UI (탭 9개 · VN 화면 · 관찰 노트 · 에필로그 오버레이)
├── css/vn.css            # 시네마틱 VN 스타일 (HUD·대사창·관찰 노트·에필로그·모바일 390px)
├── js/app.js             # Firebase Auth/Firestore · 스토리 엔진(게이트·단서·추리·엔딩) · 세이브 JSON · 엔딩 카드
├── js/defaults.js        # 기본 캐릭터·엔딩 17종(등급 rank)·카드·보이스·상성·요금 예시값
├── js/story-haru.js      # 극야 「심야 주파수 10PM」 38노드 (G1~G7)
├── js/story-kyodol.js    # 쿄돌 「열두 번째 서가」 37노드 (K1~K7)
├── js/story-xover.js     # 공용 히든 에필로그 「10시 12분의 교실」 EP-X 6노드
├── js/deductions.js      # 관찰 노트 추리 8문항 · 확정 문구 · 관찰 메모 5종
├── js/pov.js             # 캐릭터 속마음 4+4장 · 관점 전환 3장(pov_x1~x3, 순서 잠금)
├── js/audio.js           # Web Audio 합성 BGM·SFX (볼륨·음소거)
├── assets/               # 배경 7 · 표정 6종(교복) · 음성 2
├── firestore.rules       # 보안 규칙 원본 (배포 제외)
├── robots.txt · vercel.json · .vercelignore
```

## 서사 v2 (2026-12-25, `?v=v2_0` → `?v=v2_3`)

- **두 루트 완전 분리**: 극야 「심야 주파수 10PM」(4월·밤·오디오 미스터리, 38노드, Day 3 2갈래) / 쿄돌 「열두 번째 서가」(10월·낮·기록 청춘 반전, 37노드, Day 2 2갈래). 씬 ID `g{n}_{m}` · `k{n}_{m}`.
- **자백 0 · 관찰 100**: 취향·약점을 대사로 말하지 않고, 관찰 단서 **24개**(8대상 × 3: 자동 16 · 관찰 선택 8) + 관찰 메모 5종을 모아 「📓 관찰 노트」에서 추리 8문항에 답해 「확정」한다. 단서 2개 이상이면 추리 가능, 첫 오답에만 호감도 −2, 정답 +5, 추리는 무료.
- **Day 5 기억 체크**: 확정한 대상은 보기 2지 + 근거 캡션, 미확정은 3지. 오답 시 호감도 0 → `bad_memory`(질문권으로만 구제).
- **크로스오버 4접점**: XO-1 `g2_5`↔`k2_4` · XO-2 `g4_3`↔`k4_3` · XO-3 `g6_2·g6_3`↔`k6_2·k6_3`(해금판 열람만 완료로 인정) · XO-4 관점 전환 3장(시점 1→2→3 순서 잠금) + EP-X 6노드. 게이트는 `unlockIf` 식(`*_seen` · `xo1_open` · `deduced:cid:target`)으로 판정하며, 양 루트 Day 4 위기 장면(`g4_5`/`k4_5`)은 자동 통과해도 열람 기록에 남는다.
- **엔딩 17종**: 루트별 8종(TRUE/GOOD/NORMAL/BAD/HIDDEN) + 공용 `x_epilogue` 1종. TRUE 조건 = 호감도 100 + 기억 체크 3/3 + 관찰 노트 4/4 + 마지막 선택(`receiverOff`/`memoLeft`). EP-X는 「양 루트 GOOD 이상(히든 포함) + 관점 전환 3장 열람」.
- **관찰 노트 완독**: 4/4 확정 시 히든 대사 1종 자동 해금. 관찰 노트 헤더와 관계·상태 대시보드에 금빛 배지(`🏅 관찰 완독 · 히든 대사 해금`)가 뜨고, 0~3/4는 `n / 4 · %` 진행률 바로 보여 준다.
- **v1 세이브 마이그레이션**: v1 씬/`sv<2`는 진행만 리셋(엔딩 도감·카드·재화·MBTI·설정 보존) 후 1회 안내 모달. v1 슬롯은 목록에서 제외.
- **세이브 JSON**: `{ app: 'miyeonsi-save', version: 2 }` — 숫자 버전만 허용, 최대 512KB 초과 차단. `progress`(장면·호감도·flags — `memAll` 0~3·`coldCount` 0~9 클램프), `chapterSeen`(≤80), `saves`(슬롯), `meta.deduced`/`meta.xover`(허용 키만, 교체 방식)·`endings`(타임스탬프 보정, `x_epilogue`는 조건 충족 시에만), `activeCharId` 복원.
- **프롤로그 스킵**: 첫 챕터(제1회/제1장)에서만 노출, 확인 모달 1회 후 다음 챕터 첫 장면으로 점프. 건너뛴 챕터의 자동 관찰 단서는 함께 기록된다.
- **⏭ 선택지**: 현재 장면의 대사를 빠르게 넘겨 다음 선택지(기억 체크 포함)·엔딩·관찰 단서 줄 직전에서 멈춘다. 기존 진행 함수를 그대로 타서 단서 획득·열람 기록·선택지 타이머가 정상 동작하고, 버튼을 다시 누르면 중지된다.
- **엔딩 카드 PNG**: Canvas 1080×1350, `Jua`·`Noto Sans KR` 웹폰트(Google Fonts) 로드 후 그린다.

## 데이터 (Firestore `atelier-select` 프로젝트 · `miyeonsi_*` 네임스페이스)

| 컬렉션 | 내용 |
|---|---|
| `miyeonsi_settings/global` | `{ title, bank, settleUnitPrice, updatedAt }` — 공개 읽기 |
| `miyeonsi_chars/{charId}` | DJ 문서 (이름·소개·멘트·대사·갤러리·보이스·단서) — 공개 읽기, 관리자 쓰기. v2 카피는 앱의 로컬 기본값 우선 |
| `miyeonsi_users/{uid}` | Auth uid별 `{ slates, baseSlates, unlocks:{routes,clues,gallery,voices}, progress:{ meta, haru, kyodol }, createdAt, updatedAt }` — 본인만 읽기/쓰기, 잔액 증가는 관리자만 |
| `miyeonsi_spend_logs/{logId}` | 슬레이트 소모 기록 — 본인 생성, 관리자 정산 |
| `miyeonsi_orders/{orderId}` | 개인 계좌 입금(슬레이트 충전) 요청 — 본인 생성, 관리자 승인 |
| `miyeonsi_settlements/{settlementId}` | DJ 정산 기록 — 관리자 전용 |
| `miyeonsi_feedback/{feedbackId}` | 오류 제보·건의 게시글 — 누구나 읽기, 로그인한 유저만 작성(`status:'접수'`), 상태·답변 변경·삭제는 관리자만 |

`progress.meta = { coins, mbti, mbtiChanges, endings, inv:{save,question}, saves, deduced, xover, dedWrong, storyV2, dlcWish, djApplication }`, `progress.haru|kyodol = { scene, line, aff, flags:{clues,memos,coldCount,memAll,receiverOff,memoLeft,…}, hiddenRoll, ended, endingId, sv }`.

## 규칙

- 슬레이트 패키지: 1개 2,200원 / 5개 10,000원 / 10개 20,000원 (프로토타입 예시값) · 신규/기본 유저 베타 1회 99개 지급
- 음성 잠금 해제: `max(1, floor(초/10))` 슬레이트 (12초=1, 25초=2)
- 루트 입장 `entryCost`(기본 1) · 히든 단서 `clueCost`(기본 1) · 비공개 컷 `cost`(기본 2) · 랜덤 히든 대사 1 · MBTI 변경 최대 2회(회당 1) · 세이브 아이템/질문권 각 2
- 인게임 코인: `출근해서 코인 벌기`(5초, 초당 3코인) · 호감도 30%↑ 아이템(코인 30) · `bad_money` 엔딩(코인 100)
- DJ 정산: 미정산 소모 슬레이트 × 1,500원

## 회원 인증 (게스트 유지 + 선택 가입)

- 첫 방문자는 익명(게스트) 세션으로 바로 둘러봅니다. 헤더 우측 「로그인」 버튼으로 이메일/비밀번호 회원가입·로그인, Google 로그인, 비밀번호 재설정 이메일을 이용할 수 있습니다.
- 회원가입·Google 로그인은 익명(게스트) uid에 `linkWithCredential` / `linkWithPopup`으로 연결해 보유 슬레이트·해금 기록을 그대로 승격합니다. 이미 있는 계정이면 `signInWithEmailAndPassword` / `signInWithCredential`로 전환 로그인합니다.
- 게스트도 스토리·비공개 컷·보이스 룸을 이용할 수 있지만, 슬레이트 충전·입금 요청은 로그인 안내 모달을 거쳐야 합니다.

## 오류 제보 · 건의 게시판

- 메인 탭 「제보 · 게시판」: 유형 선택 5종 · 닉네임 · 관련 장면(드로어 「오류 제보하기」에서 현재 장면 자동 입력) · 제목(−80자) · 내용(−2,000자) · 10초 연속 등록 쿨다운
- 실시간 `onSnapshot` 목록·관리자 답변 표시, 모든 사용자 입력은 `textContent`/이스케이프 렌더링

## 변경 이력 (요약)

- 2026-12-23: 프로토타입 v4 골격 · 로그인 · 제보 게시판 · 쿄돌 루트 · POV·시간대 배지 · 타이머
- 2026-12-24: 설정·관계·상태·프롤로그 스킵·세이브 JSON(version 1)·엔딩 카드 · 4.5차 보안 핫픽스(`.vercelignore`) · 5차 통합 패치
- 2026-12-25: **서사 v2 전면 이식**(`?v=v2_0`, `3443b77`) → **v2.1 교차 QA 통합 패치**(`?v=v2_1`): XO-3 해금 게이트 정상화(자동 통과 장면 열람 기록 + 해금판 열람 기준), HIDDEN 엔딩 EP-X 인정, `g6_4` 연속성·시간선 정리, GY-LE 자동 단서 보강, `KD-AL` 카드 이중 접두 수정, 관찰 노트 안내·중복 반응·EP-X 문구 정리, Day 7 약점 대사 `deduced` 게이트, 경계선 자백성 대사 순화, 세이브 JSON 방어 강화(version 2·`memAll` 클램프·xover 교체·EP-X 조건 검증·상한), 프롤로그 스킵 자동 단서 보장, 관점 전환 순서 잠금, 모바일 터치 영역·근거 캡션 확대, 엔딩 카드 웹폰트 로드
- 2026-12-25: **v2.2 마감 패치**(`?v=v2_2`): 관찰 노트 완독 배지·진행률 바, EP-X 안내 문구 자연화(GOOD 이상(히든 포함)·개발자 문구 제거), 엔딩 카드 `Jua` 웹폰트 실제 글리프 로드 보강
- 2026-12-25: **v2.3 선택지 점프·단일 선택지 감사**(`?v=v2_3`): `⏭ 선택지` 버튼(컨트롤 바·드로어) — 다음 선택지·기억 체크·엔딩·관찰 단서 직전 정지(기존 진행 경로 통과), 단일 선택지 0건 감사 + 동일 결과 2택 5쌍 호감도 차등 정리, `g5_6` 시간대 연속성·`k4_3`→`k4_4` 선택지 흐름 정리, 엔딩 도감 문단 분리, HUD 프롤로그 스킵↔초기화 버튼 간격 보강
