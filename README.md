# 팔레트 : 미연시 — 유저용 게임 웹

방과 후 방송실 청춘 로맨스 비주얼 노벨. **유저용 게임 사이트**로, 관리자 기능·코드는 이 저장소에 없습니다.

- 유저용: 이 저장소 (`miyeonsi-user`)
- 관리자·정산 기능은 이 저장소에 없으며, 별도 저장소·별도 배포의 관리자 센터에서만 제공합니다.

## 구조

```
miyeonsi-user/
├── index.html        # 유저용 게임 UI (하늘색·연분홍 고등학교 방송부 테마)
├── js/app.js         # Firebase Auth(익명 게스트 · 이메일/Google 회원) + Firestore 실시간 DB 연동
├── js/defaults.js    # DB가 비어 있을 때의 기본 DJ(극야)·설정·슬레이트 패키지
├── assets/           # 배경 2 · DJ 스탠딩/시크릿 2 · 음성 2 (12초/25초)
├── firestore.rules   # atelier-select 프로젝트에 게시한 전체 보안 규칙 원본 (miyeonsi_* 포함)
├── robots.txt · vercel.json
```

## 데이터 (Firestore `atelier-select` 프로젝트 · `miyeonsi_*` 네임스페이스)

| 컬렉션 | 내용 |
|---|---|
| `miyeonsi_settings/global` | `{ title, bank, settleUnitPrice, updatedAt }` — 공개 읽기 |
| `miyeonsi_chars/{charId}` | DJ 문서 (이름·소개·멘트·대사·갤러리·보이스·단서) — 공개 읽기, 관리자 쓰기 |
| `miyeonsi_users/{uid}` | Auth uid(익명 게스트 또는 회원)별 `{ slates, baseSlates:3, unlocks:{routes,clues,gallery,voices}, progress, createdAt, updatedAt }` — 본인만 읽기/쓰기, 잔액 증가는 관리자만 |
| `miyeonsi_spend_logs/{logId}` | 슬레이트 소모 기록 `{ uid, charId, charName, category, itemTitle, slates, settled, settlementId, createdAt }` — 본인 생성, 관리자 정산 |
| `miyeonsi_orders/{orderId}` | 개인 계좌 입금(슬레이트 충전) 요청 `{ uid, depositor, count, price, status, createdAt }` — 본인 생성, 관리자 승인 |
| `miyeonsi_settlements/{settlementId}` | DJ 정산 기록 `{ charId, charName, slates, amount, settledLogIds, settledAt, settledBy }` — 관리자 전용 |
| `miyeonsi_feedback/{feedbackId}` | 오류 제보·건의 게시글 `{ type, status, author, uid, sceneRef, title, body, adminReply, createdAt, updatedAt, userAgent }` — 누구나 읽기, 로그인한 유저만 작성(`status:'접수'`), 상태·답변 변경·삭제는 관리자만 |

## 오류 제보 · 건의 게시판 (2026-12-23)

- 메인 탭 「제보 · 게시판」: 유형 선택(오타·대사 오류 / 버그·작동 오류 / 이미지·소리 / 아이디어·건의 / 자유 의견) · 닉네임(회원은 프로필명 자동, 게스트는 직접 입력 또는 `익명 테스터`) · 관련 장면(선택) · 제목(−80자) · 내용(−2,000자) · 10초 연속 등록 쿨다운
- 스토리 화면 ☰ 드로어의 「오류 제보하기 · 현재 장면 자동 입력」으로 들어오면 현재 장면(`Ch.X-Y · 장면제 · 현재/39`)이 `관련 장면` 칸에 자동으로 채워짐
- 상단 요약 배지(전체 / 접수 / 확인 중 / 수정 완료=상태 필터), 분류 필터(전체 / 오타·대사 / 버그 / 이미지·소리 / 건의 / 자유), 최신순 목록, 클릭 시 본문 + 관리자 답변 박스 상세 보기
- 모든 사용자 입력은 `textContent`로만 렌더링(XSS 방지) · 실시간 `onSnapshot`으로 게시판과 관리자 답변이 즉시 반영

## 규칙

- 슬레이트 패키지: 1개 2,200원 / 5개 10,000원 / 10개 20,000원
- 음성 잠금 해제: `max(1, floor(초/10))` 슬레이트 (12초=1, 19초=1, 20초=2, 25초=2)
- 루트 입장 `entryCost`(기본 1) · 히든 단서 `clueCost`(기본 1) · 비공개 컷 `cost`(기본 2)
- DJ 정산: 미정산 소모 슬레이트 × 1,500원
- 신규 방문자(익명 계정)에게 슬레이트 3개 지급
- 입금 요청 → 관리자 1클릭 승인 시 해당 유저 잔액에 즉시 충전

## 회원 인증 (게스트 유지 + 선택 가입)

- 첫 방문자는 익명(게스트) 세션으로 바로 둘러보고 슬레이트 3개를 받습니다. 헤더 우측 「로그인」 버튼으로 이메일/비밀번호 회원가입·로그인, Google 로그인, 비밀번호 재설정 이메일을 이용할 수 있습니다.
- 회원가입·Google 로그인은 익명(게스트) uid에 `linkWithCredential` / `linkWithPopup`으로 연결해 보유 슬레이트·해금 기록을 그대로 승격합니다. 이미 있는 계정이면 `signInWithEmailAndPassword` / `signInWithCredential`로 전환 로그인해 그 계정의 데이터를 불러옵니다.
- 로그인 후 헤더에 닉네임(또는 이메일 앞부분)과 「로그아웃」이 표시됩니다. 로그아웃하면 새 게스트 세션으로 돌아갑니다.
- 게스트도 스토리·비공개 컷·보이스 룸을 이용할 수 있지만, 슬레이트 충전·입금 요청은 로그인 안내 모달을 거쳐야 합니다(기기 변경 시 충전 내역·해금 콘텐츠 유지).


## 프로토타입 v4 반영 내용 (2026-12-23)

- **브랜드**: `팔레트 : 미연시` (외부 UI·코드·카피에 조직/플랫폼 실명 없음 · DB의 옛 제목은 `safeTitle()`로 차단)
- **슬레이트 + 인게임 코인(출근 알바)**: 슬레이트는 입장(1)·랜덤 히든 대사 해금(1)·보이스(10초당 1)·MBTI 변경(최대 2회, 회당 1)·세이브 아이템/질문권(각 2)에 사용. 인게임 코인은 `[출근해서 코인 벌기]`(5초, 초당 3코인)로 무료 적립되며 호감도 조건 아이템(호감도 30%↑ · 코인 30)과 "돈으로 굴복" 엔딩(코인 100)에 쓰임. 강제 과금 퀘스트 없음.
- **MBTI 상성**: 16종 선택(최초 무료) · 극야(ENFP) 기준 선호(쉬움: 호감도 ×1.1 / 히든 엔딩 확률 ↓)·혐오(어려움: 호감도 ×0.8 / 고등급 일러스트 확률 ↑)·보통.
- **스토리**: `js/defaults.js`의 `STORY`(s1~s10) 완주 데모 — 기억 체크(복숭아 알레르기 오답 시 호감도 0), 호감도 30% 조건 아이템, 랜덤 히든 대사(장면별 65% 등장 · 데모 최소 1회 보장 · 슬레이트 1개 해금), 배드엔딩 직전 질문권 구제, 최종 선택(고백/질문권/코인 100 돈으로 굴복/선후배).
- **엔딩 8종**: 배드 4(기억 실패·차가운 작별·억지 고백·돈으로 굴복) · 히든 1(비밀 주파수) · 노말 2 · 맥스 1(호감도 MAX — **호감도 100 ≠ 결혼**). 도감에 달성 여부·힌트 표시.
- **일러스트 등급제**: 노말 5 · 에픽 4 · 레전더리 3 (기존 v3 일러스트 + CSS 필터 변주). 플레이 선택/엔딩/상성 확률로 해금, 잠긴 카드는 슬레이트로 직접 소장(1/2/3).
- **보이스 샵**: `VOICE_CLIPS` 5종, `calcVoiceCost`(10초당 1개) 자동 계산, 해금 시 실제 `<audio>` 재생 + 자막 프리뷰.
- **굿즈샵**: 카드 수집 커트라인(레전더리 10 · 에픽 20 · 노말 30 — 프로토타입 예시값) 진행률 바 + 미달 시 잠금.
- **DLC/시즌·DJ 입점**: 출시 예정·예시 가격 표기, 입점 신청은 `progress.meta.djApplication`에 저장(실제 결제 없음).
- **저장 구조**: 새 상태는 모두 `miyeonsi_users/{uid}.progress`(자유 맵) 아래에 저장 → 기존 보안 규칙 변경 없이 동작. `progress.meta = { coins, mbti, mbtiChanges, endings, inv:{save,question}, saves, dlcWish, djApplication }`, `progress.haru = { scene, line, aff, flags, hiddenRoll, ended, endingId, lastRewards }`. 해금은 기존 `unlocks`의 `routes/clues(히든 대사 hl_*)/gallery(카드 id)/voices` 맵 사용.
- **주의**: `saveProgress()`는 단조 증가 `updatedAt`을 기록하고, 스냅샷 에코가 과거 `updatedAt`이면 무시해 연속 저장 레이스(이전 장면 덮어쓰기)를 막는다. 슬레이트 소모 로그(`miyeonsi_spend_logs.category`)는 규칙상 4종(route/clue/gallery/voice)을 유지하며, 히든 대사·MBTI 변경은 clue, 카드·아이템은 gallery, 보이스는 voice로 기록된다.
