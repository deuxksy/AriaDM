# Privacy Policy 페이지 — 설계

> **상태**: 승인됨 (2026-12-06) — 사용자가 운영자·문의처·실명 미표기를 확인하고 설계안을 승인함

- [의도](#의도)
- [목표](#목표)
- [비목표](#비목표)
- [제약](#제약)
- [접근 방식](#접근-방식)
- [설계](#설계)
- [정책에 적을 사실](#정책에-적을-사실)
- [검증](#검증)
- [builder에게 남기는 것](#builder에게-남기는-것)
- [위험](#위험)

## 의도

Play Console에 등록할 개인정보처리방침을 AriaDM 홈페이지의 `/privacy/` 주소에 만든다. Play는 스토어 등록정보와 앱 안에 privacy policy 링크를 표시하라고 요구하고, URL은 로그인·지역 제한 없이 공개 접속되는 웹페이지여야 한다.

**사용자가 정한 것**: 홈페이지에 `privacy` 경로로 만든다. 기본 언어는 영어이고 브라우저 언어를 감지한다. 운영자는 `ZetLabs`, 문의는 `support@zetlabs.net`. 실명은 표기하지 않는다. 정책의 근거가 되는 앱의 데이터 처리 사실은 코드에서 확인한다.

## 목표

1. `https://ariadm.zzizily.com/privacy/` 에서 한국어·영어로 읽을 수 있는 개인정보처리방침을 제공한다
2. 문구가 앱의 실제 동작과 일치한다 — 코드로 확인한 사실만 적는다
3. 홈페이지에서 정책으로 갈 수 있다

## 비목표

- 앱 안의 privacy 링크 — 다음 앱 빌드에서 넣는다
- zh/ja 번역
- Play 데이터 안전 설문, 앱 액세스 등 다른 Play 선언
- OS 백업 제외(`allowBackup`), template 권한(`SYSTEM_ALERT_WINDOW`) 제거 — 앱 변경은 별도 작업
- 법률 검토 — 최종 문구는 사용자가 확인한다

## 제약

- 홈페이지는 GitHub Pages 정적 사이트(`website/`)이고 `.github/workflows/website.yml`이 `website/**` 변경 시 배포한다
- 언어 전환은 `main.js` 방식만 쓴다: 영어 본문 + `data-ko` 한글 문구. 우선순위는 `?lang=` → localStorage → 브라우저 언어 → 영어
- `main.js`는 `#lang-toggle` 요소가 있어야 동작한다
- 긴 글을 읽기 좋은 폭으로 보여주는 CSS가 없다 — `style.css`에 소량 추가가 필요하다
- `ariadm.zzizily.com`의 HTML 페이지는 Cloudflare challenge를 반환해 curl로 확인할 수 없다

## 접근 방식

| 방식 | 내용 | 판단 |
| :--- | :--- | :--- |
| A. 정적 페이지 | `website/privacy/index.html`를 만들고 `style.css`·`main.js`를 재사용 | 채택 — 기존 구조·언어 전환을 그대로 쓰고 주소가 `/privacy/`로 나온다 |
| B. GitHub markdown 링크 | repo의 markdown 문서를 Play에 등록 | 탈락 — 홈페이지가 아니고 언어 전환·디자인이 없다 |
| C. 홈페이지 앵커 | `index.html` 안에 `#privacy` 섹션 | 탈락 — `/privacy` 주소가 나오지 않고 홈페이지가 길어진다 |

## 설계

- 파일: `website/privacy/index.html`. `website/index.html` footer에 Privacy 링크 한 줄, `website/style.css`에 문서형 레이아웃 클래스
- 구조: 기존 nav(브랜드, 언어 토글, GitHub) → 제목과 시행일 → 항목 → footer
- 경로: 하위 폴더이므로 `../style.css`, `../main.js`, `../assets/`를 쓰고 홈은 `/`로 간다
- 운영자: ZetLabs, 문의: support@zetlabs.net. 개인정보 보호책임자는 실명 대신 운영자명으로 표기한다

항목:

1. 개요 — 앱이 무엇인지, 누가 운영하는지
2. 수집하지 않는 정보 — 계정, 분석, 광고, 크래시 리포팅, 원격 푸시, 결제, 개발자 서버 전송
3. 사용자가 입력하는 정보와 전송 대상
4. 기기에 저장되는 정보와 OS 백업
5. 권한
6. 제3자 서비스
7. 홈페이지
8. 아동
9. 변경 내용 공지
10. 문의

## 정책에 적을 사실

근거는 2026-12-06 코드 조사다. 실제 트래픽 캡처는 하지 않았다.

| 사실 | 근거 |
| :--- | :--- |
| 네트워크 요청은 사용자가 등록한 서버 주소로만 간다 (WebSocket·HTTP POST `/jsonrpc`, 프로필 진단) | `core/rpc/connection.ts`, `features/profiles/diagnose.ts` |
| 요청에 RPC 비밀번호, 다운로드 URL·마그넷, 토렌트 파일 내용, 저장 경로가 담긴다 | `core/rpc/connection.ts`, `core/rpc/methods.ts`, `features/new-download/AddForm.tsx` |
| HTTP(암호화 없음)와 HTTPS 중 사용자가 고른다. 기본은 HTTPS | `plugins/withCleartextHttp.js`, `features/profiles/ProfileForm.tsx` |
| RPC 비밀번호는 OS 보안 저장소(SecureStore), 그 외는 앱 저장소(MMKV): 프로필, 설정(알림·언어·테마), 완료 항목 ID 최근 300개 | `features/profiles/storage.ts`, `features/settings/store.ts`, `core/notifications/background.ts` |
| Android OS 백업에 포함될 수 있다(`allowBackup="true"` 기본값) | `android/app/src/main/AndroidManifest.xml` |
| 실행 중에 요청하는 권한은 알림뿐 | `core/notifications/notifications.ts` |
| 계정, 분석, 광고, 원격 푸시, 결제가 없다 | `core/iap/entitlement.ts`(`isPro` 상수 false), `package.json` 의존성 |
| 백그라운드에서 15분 간격으로 활성 프로필을 조회해 완료 알림을 로컬로 표시한다 | `core/notifications/background.ts` |
| 홈페이지는 쿠키·분석이 없고 언어 선택(`ariadm-lang`)만 localStorage에 저장한다. 외부 이미지는 shields.io 배지다 | `website/main.js`, `website/index.html` |

## 검증

1. 페이지 구조: 로컬 정적 서버로 `/privacy/`가 200인지, 한국어·영어 전환이 모든 문구에 대응하는지, 링크가 깨지지 않는지 확인
2. 홈페이지: footer 링크가 `/privacy/`를 가리키는지, 변경 범위가 링크 한 줄인지 확인
3. 배포: push 뒤 Actions run 성공과 Pages 빌드 상태 확인. 페이지 자체는 Cloudflare challenge 때문에 브라우저로 최종 확인

## builder에게 남기는 것

- 정확한 문구(영어·한국어)와 표현 — 위 항목과 사실 표를 벗어나지 않는다
- `style.css`에 추가할 클래스 이름과 수치
- 시행일: 배포일

## 위험

- 문구가 사실과 다르면 Play 검토 거절 사유가 된다 — 광고·결제·분석을 추가할 때 이 페이지를 갱신해야 한다
- NetInfo·Firebase 메시징 라이브러리가 포함돼 있으나 앱이 호출하지 않는 것으로 보인다(미확인). 단정적 표현은 피한다
- iOS의 `NSAllowsArbitraryLoads` 위치가 `expo.infoPlist`여서 실효 여부가 미확인이다 — iOS는 이 문서에서 다루지 않는다
