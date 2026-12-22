# EDIT : 너와 나의 편집점 — 유저용 게임 웹 (`팔레트 : 미연시`)

방과 후 방송실 청춘 로맨스 비주얼 노벨. **유저용 게임 사이트**로, 관리자 기능·코드는 이 저장소에 없습니다.

- 유저용: 이 저장소 (`miyeonsi-user`)
- 독립 관리자·정산 센터: `miyeonsi-admin` 저장소 (별도 배포 · `atelier.select.kr@gmail.com` Firebase Auth 로그인 전용)

## 구조

```
miyeonsi-user/
├── index.html        # 유저용 게임 UI (하늘색·연분홍 고등학교 방송부 테마)
├── js/app.js         # Firebase Auth(익명) + Firestore 실시간 DB 연동
├── js/defaults.js    # DB가 비어 있을 때의 기본 DJ(하루)·설정·슬레이트 패키지
├── assets/           # 배경 2 · DJ 스탠딩/시크릿 2 · 음성 2 (12초/25초)
├── firestore.rules   # atelier-select 프로젝트에 게시한 전체 보안 규칙 원본 (miyeonsi_* 포함)
├── robots.txt · vercel.json
```

## 데이터 (Firestore `atelier-select` 프로젝트 · `miyeonsi_*` 네임스페이스)

| 컬렉션 | 내용 |
|---|---|
| `miyeonsi_settings/global` | `{ title, bank, settleUnitPrice, updatedAt }` — 공개 읽기 |
| `miyeonsi_chars/{charId}` | DJ 문서 (이름·소개·멘트·대사·갤러리·보이스·단서) — 공개 읽기, 관리자 쓰기 |
| `miyeonsi_users/{uid}` | 익명 Auth uid별 `{ slates, baseSlates:3, unlocks:{routes,clues,gallery,voices}, progress, createdAt, updatedAt }` — 본인만 읽기/쓰기 |
| `miyeonsi_spend_logs/{logId}` | 슬레이트 소모 기록 `{ uid, charId, charName, category, itemTitle, slates, settled, settlementId, createdAt }` — 본인 생성, 관리자 정산 |
| `miyeonsi_orders/{orderId}` | 개인 계좌 입금(슬레이트 충전) 요청 `{ uid, depositor, count, price, status, createdAt }` — 본인 생성, 관리자 승인 |
| `miyeonsi_settlements/{settlementId}` | DJ 정산 기록 `{ charId, charName, slates, amount, settledLogIds, settledAt, settledBy }` — 관리자 전용 |

## 규칙

- 슬레이트 패키지: 1개 2,200원 / 5개 10,000원 / 10개 20,000원
- 음성 잠금 해제: `max(1, floor(초/10))` 슬레이트 (12초=1, 19초=1, 20초=2, 25초=2)
- 루트 입장 `entryCost`(기본 1) · 히든 단서 `clueCost`(기본 1) · 비공개 컷 `cost`(기본 2)
- DJ 정산: 미정산 소모 슬레이트 × 1,500원
- 신규 방문자(익명 계정)에게 슬레이트 3개 지급
- 입금 요청 → 관리자 1클릭 승인 시 해당 유저 잔액에 즉시 충전
