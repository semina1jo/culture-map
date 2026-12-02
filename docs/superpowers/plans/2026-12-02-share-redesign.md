# 공유 기능 개선 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 가기 전 공유(장소·찜 묶음 링크)를 작동시키고, 다녀온 뒤 공유에서 돈이 기본으로 앞에 나오지 않게 하며, 앱 이름·문구를 설정 파일 하나로 관리한다.

**Architecture:** 정적 사이트(index.html + src/*.js, build.mjs로 dist 복사). 이름·문구는 `brand.config.json` → 빌드/개발 서버가 `<title>`·og 메타를 치환하고 `window.__BRAND__`를 env.js에 넣는다. 링크 만들기·읽기는 `src/ui/share.js`(브라우저+Node 겸용 순수 함수).

**Tech Stack:** 바닐라 JS, Node 스크립트 테스트(`node scripts/test-share.mjs`), Playwright 스크린샷 확인.

**Spec:** docs/superpowers/specs/2026-12-02-share-redesign-design.md

## Global Constraints
- 앱 이름·캐치프레이즈·링크 미리보기 문구·공유 안내 문구는 `brand.config.json` 한 곳에서만 정의 (내일 바뀔 가능성 큼)
- 받는 사람 화면에서 가격은 보조 정보로 표시(숨기지 않음)
- 새 DB 테이블 없음, 기존 데이터 변경 없음
- 기존 `#<id>` 링크도 계속 열리게

## Review Focus
- 링크의 id가 지도에 없을 때(종료·삭제된 행사) → 안내 토스트, 앱은 정상
- 찜 묶음 링크에 id가 너무 많거나 이상한 문자 → 30개 제한, 문자열 정리
- navigator.share 미지원(데스크톱·앱 내 브라우저) → 링크 복사, 복사도 실패하면 링크를 시트에 보여줌
- 공유 시트 취소(AbortError) → 아무것도 안 함
- 데이터가 원격에서 늦게 올 때 → ready 이후 처리

---

### Task 1: 브랜드 설정 파일
**Files:** Create `brand.config.json`, `scripts/brand.mjs`; Modify `scripts/build.mjs`, `scripts/dev-server.mjs`, `index.html`(title/og 블록 마커)
- `applyBrand(html, cfg) -> string`: `<!--BRAND-META-->…<!--/BRAND-META-->` 사이를 title·description·og:title·og:description·og:site_name·og:type으로 다시 씀
- `brandScript(cfg) -> string`: `window.__BRAND__=…;`
- index.html의 공유 이미지 로고 글자·월 기록 글자는 `BRAND.appName` 사용
- 확인: `npm run build` 후 dist/index.html에 새 title, dist/env.js에 `__BRAND__`

### Task 2: 링크 모듈 + 테스트
**Files:** Create `src/ui/share.js`, `scripts/test-share.mjs`
- `placeUrl(base, id)`, `collectionUrl(base, name, ids)`, `parseIncoming(search, hash) -> {type:"place",id}|{type:"collection",name,ids}|null`, `shareOrCopy({title,text,url}, ui)`
- 테스트: 왕복(id에 한글·공백), 30개 제한, 빈 값 → null, 레거시 `#id`

### Task 3: 장소·찜 묶음 공유 + 받는 사람 화면
**Files:** Modify `index.html`(#dShare, 상세 상단 안내, 들어오는 링크 처리), `src/ui/collections.js`(공유 버튼, 받은 묶음 시트)
- 확인: Playwright로 `/?p=<id>` 상세 열림·안내 보임, `/?c=..&ids=..` 목록 시트 보임 스크린샷

### Task 4: 다녀온 뒤 공유 기본값
**Files:** Modify `index.html`(OMW_DEFAULT.big="nth", 월 기록 공유 전 선택 시트, 아낀 금액 기본 꺼짐)
- 확인: 오문완 시트 '크게 보일 숫자'에 n번째 선택됨, 월 기록 이미지 두 경우 렌더링

### Task 5: 미리보기 브랜치 배포
- 브랜치 `share-redesign` push → Vercel 미리보기 링크 확인
