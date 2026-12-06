# Privacy Policy 페이지 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈페이지 `/privacy/` 주소에 한국어·영어 개인정보처리방침 페이지를 만들고 홈페이지 footer에서 연결한다.

**Architecture:** 정적 HTML 한 파일(`website/privacy/index.html`)을 추가하고 기존 `style.css`·`main.js`를 재사용한다. 언어 전환은 홈페이지와 같은 방식(영어 본문 + `data-ko` 한글 문구)이고, 글을 읽기 좋은 폭은 `style.css`의 문서형 클래스로 맞춘다. 페이지 구조는 Jest 테스트 하나가 지킨다.

**Tech Stack:** 정적 HTML/CSS/JS(GitHub Pages), Jest(jest-expo preset, 기존 설정)

**Spec:** [2026-12-06-privacy-policy-page-design.md](../specs/2026-12-06-privacy-policy-page-design.md)

## Global Constraints

- 언어 전환은 `main.js` 방식만 쓴다 — 영어 본문 + `data-ko` 한글 문구. 새 JS 파일이나 프레임워크를 추가하지 않는다
- 운영자는 `ZetLabs`, 문의는 `support@zetlabs.net`. 실명은 표기하지 않는다
- 문구의 사실 관계는 spec의 "정책에 적을 사실" 표만 근거로 한다. 표에 없는 단정(예: "어떤 데이터도 기기 밖으로 나가지 않는다")은 쓰지 않는다
- 주소는 `https://ariadm.zzizily.com/privacy/` 이고 파일은 `website/privacy/index.html` 이다
- 하위 폴더이므로 스타일·스크립트·아이콘은 `../style.css`, `../main.js`, `../assets/...` 로 참조하고 홈은 `/` 로 간다
- 시행일은 배포일(2026-12-06)로 적는다
- 속성 값에 `"` 나 `>` 를 넣지 않는다 — 필요하면 `&quot;`·`&gt;`
- Commit 은 Conventional Commits(type 영어, 설명 한국어)

## Review Focus

1. 본문 요소에 `data-ko` 가 없으면 한국어 모드에서 영어로 남는다 — Task 1 테스트
2. `data-ko` 요소 안에 `<a>` 같은 하위 태그가 있으면 언어 전환 때 사라진다(`main.js`가 `textContent` 를 통째로 바꾼다) — Task 1 테스트
3. `#lang-toggle` 이 없으면 `main.js` 가 TypeError 로 죽는다 — Task 1 테스트
4. 하위 폴더에서 상대 경로가 틀리면 스타일·스크립트가 빠진다 — Task 1 테스트
5. footer 링크가 없는 파일을 가리키면 404 다 — Task 2 테스트

---

### Task 1: privacy 페이지와 문서형 레이아웃

**Files:**
- Create: `website/privacy/index.html`
- Modify: `website/style.css` (끝에 `.policy` 블록 추가)
- Create: `__tests__/websitePrivacy.test.js`

**Interfaces:**
- Consumes: `website/main.js`(기존), `website/style.css` 의 색상 변수(기존)
- Produces: `website/privacy/index.html` — Task 2 의 footer 링크가 가리키는 파일. 테스트 헬퍼 `missingLocalRefs(html, from)` — Task 2 가 같은 파일에서 다시 쓴다

- [ ] **Step 1: 실패하는 테스트 작성** — `__tests__/websitePrivacy.test.js`

```js
const fs = require('fs');
const path = require('path');

const WEBSITE = path.join(__dirname, '..', 'website');
const read = (rel) => fs.readFileSync(path.join(WEBSITE, rel), 'utf8');

// href·src를 website/ 아래 실제 파일로 풀어 존재하지 않는 것만 돌려준다 (외부 URL·mailto·#앵커 제외)
const missingLocalRefs = (html, from) =>
  [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((url) => !/^(https?:|mailto:|#)/.test(url)))
    .filter((url) => {
      const clean = url.split(/[?#]/)[0];
      const target = clean.startsWith('/')
        ? path.join(WEBSITE, clean)
        : path.resolve(path.dirname(path.join(WEBSITE, from)), clean);
      const file = clean.endsWith('/') ? path.join(target, 'index.html') : target;
      return !fs.existsSync(file);
    });

describe('website/privacy 페이지', () => {
  const html = read('privacy/index.html');

  test('로컬 리소스와 내부 링크가 가리키는 파일이 있다', () => {
    expect(missingLocalRefs(html, 'privacy/index.html')).toEqual([]);
  });

  test('언어 토글이 동작하려면 #lang-toggle이 있어야 한다', () => {
    expect(html).toMatch(/<button[^>]*id="lang-toggle"/);
  });

  test('본문 문단·항목·제목은 비어 있지 않은 data-ko를 갖고 하위 태그가 없다', () => {
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const tags = [...main.matchAll(/<(p|li|h1|h2)\b([^>]*)>/g)];
    const textOnly = [...main.matchAll(/<(p|li|h1|h2)\b([^>]*)>([^<]+)<\/\1>/g)];
    expect(tags).toHaveLength(textOnly.length);
    tags.forEach(([, , attrs]) => expect(attrs).toMatch(/\bdata-ko="[^"]+"/));
  });

  test('운영자와 문의 이메일이 있다', () => {
    expect(html).toContain('ZetLabs');
    expect(html).toContain('href="mailto:support@zetlabs.net"');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm test -- __tests__/websitePrivacy.test.js`
Expected: FAIL — `ENOENT ... website/privacy/index.html`

- [ ] **Step 3: 페이지와 스타일 구현**

`website/privacy/index.html` 구조:

- `<head>`: `<html lang="en">`, `<title>Privacy Policy — AriaDM</title>`, `<link rel="canonical" href="https://ariadm.zzizily.com/privacy/">`, favicon `../assets/favicon.png`, stylesheet `../style.css`
- `<nav>`: `index.html` 과 같은 구성. 브랜드 `href="/"`, 아이콘 `../assets/favicon.png`, `<button id="lang-toggle">`, GitHub 링크
- `<main><section class="policy">`: `<h1 data-ko="개인정보처리방침">Privacy Policy</h1>`, 시행일·운영자를 적은 `<p class="meta">`, 그 뒤로 `<h2>` + `<p>`/`<ul><li>` 로 spec의 항목 1~10
- 연락처는 `<address><a href="mailto:support@zetlabs.net">support@zetlabs.net</a></address>` — `<p>` 안에 넣지 않는다(하위 태그 금지)
- `<footer>` 와 `<script src="../main.js" defer></script>` 는 `index.html` 과 같다

`website/style.css` 끝에 추가:

```css
/* ---- Privacy (문서형 페이지) ---- */
.policy { max-width: 760px; }
.policy h1 { font-size: clamp(28px, 5vw, 40px); font-weight: 800; letter-spacing: -0.02em; }
.policy .meta { color: var(--muted); font-size: 14px; margin-top: 8px; }
.policy h2 { font-size: 20px; font-weight: 700; margin: 40px 0 8px; }
.policy p, .policy li { font-size: 16px; }
.policy p + p { margin-top: 12px; }
.policy ul { margin: 8px 0 0 20px; }
.policy li + li { margin-top: 4px; }
.policy a { text-decoration: underline; }
.policy address { font-style: normal; margin-top: 8px; }
```

- [ ] **Step 4: 테스트가 통과하는지 확인**

Run: `pnpm test -- __tests__/websitePrivacy.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add website/privacy/index.html website/style.css __tests__/websitePrivacy.test.js
git commit -m "feat: privacy policy 페이지 추가"
```

### Task 2: 홈페이지 footer 링크

**Files:**
- Modify: `website/index.html` (`<footer>` 안, MIT License 링크 앞)
- Modify: `__tests__/websitePrivacy.test.js` (describe 블록 추가)

**Interfaces:**
- Consumes: `missingLocalRefs(html, from)` (Task 1), `website/privacy/index.html` (Task 1)
- Produces: 없음

- [ ] **Step 1: 실패하는 테스트 작성** — `__tests__/websitePrivacy.test.js` 에 추가

```js
describe('website/index 홈페이지', () => {
  const html = read('index.html');

  test('footer에 privacy 페이지 링크가 있다', () => {
    const footer = html.slice(html.indexOf('<footer>'), html.indexOf('</footer>'));
    expect(footer).toContain('<a href="/privacy/" data-ko="개인정보처리방침">Privacy Policy</a>');
    expect(missingLocalRefs(footer, 'index.html')).toEqual([]);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm test -- __tests__/websitePrivacy.test.js`
Expected: FAIL — footer 테스트만 `expect(received).toContain(...)` 실패

- [ ] **Step 3: 링크 한 줄 추가** — `website/index.html` footer 의 Roadmap 링크 뒤

```html
  <a href="/privacy/" data-ko="개인정보처리방침">Privacy Policy</a>
```

- [ ] **Step 4: 테스트가 통과하는지 확인**

Run: `pnpm test -- __tests__/websitePrivacy.test.js`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add website/index.html __tests__/websitePrivacy.test.js
git commit -m "feat: 홈페이지 footer에 privacy 링크 추가"
```
