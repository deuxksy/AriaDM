# dev 빌드 식별자 분리 — 설계

> **상태**: 승인됨 (2026-12-07) — 사용자가 접근 방식 1번(debug 빌드 접미사)과 앱 이름 `[DEV]AriaDM`을 확인함

- [의도](#의도)
- [목표](#목표)
- [비목표](#비목표)
- [제약](#제약)
- [접근 방식](#접근-방식)
- [설계](#설계)
- [검증](#검증)
- [builder에게 남기는 것](#builder에게-남기는-것)
- [위험](#위험)

## 의도

개발용 빌드와 운영용(Google Play) 빌드를 한 기기에 같이 설치하고 바로 구분할 수 있게 한다.

**사용자가 정한 것**: dev와 prod를 구분하는 접미사를 붙인다. Play package `com.zzizily.ariadm`은 유지한다. dev 앱 이름은 `[DEV]AriaDM`이다.

## 목표

1. `pnpm android`(debug 빌드)가 prod 앱과 다른 package로 설치된다
2. 런처, 최근 앱, 알림에서 dev 앱이 `[DEV]AriaDM`으로 보인다
3. release 빌드와 Play package, 서명은 바뀌지 않는다
4. `expo prebuild`를 다시 해도 설정이 유지된다

## 비목표

- iOS 번들 식별자 분리 — iOS lane과 함께 후속
- 딥링크 scheme 분리 — `ariadm://`를 쓰는 코드가 없어 그대로 둔다
- 환경별 서버 주소·기능 플래그

## 제약

- `android/`는 prebuild마다 재생성될 수 있어 네이티브 설정은 `plugins/`의 config plugin으로만 넣는다
- Expo `withVersion`이 `versionName "…"`와 `versionCode…`의 첫 매치 줄을 app.json 값으로 덮어쓴다 — 주입 코드에 이 토큰을 쓰지 않는다
- SDK 57의 `modResults`는 `{ path, contents, language }` 객체다

## 접근 방식

| 방식 | 내용 | 판단 |
| :--- | :--- | :--- |
| A. debug buildType 접미사 | config plugin이 debug buildType에 `applicationIdSuffix ".dev"`·`versionNameSuffix "-dev"`를 넣고 debug source set의 `app_name`을 덮는다 | 채택 — prebuild 한 번으로 dev·prod가 같이 있고 release lane·Play package가 바뀌지 않는다 |
| B. 환경변수 variant 분기 | `APP_VARIANT`를 `app.config.ts`에서 읽는 Expo 공식 패턴 | 탈락 — `app.json`을 동적 설정으로 바꿔야 하고 variant를 바꿀 때마다 prebuild가 다시 필요하다 |
| C. Gradle product flavor | dev·prod flavor | 탈락 — Expo prebuild와 맞지 않고 lane·mise task를 전면 고쳐야 한다 |

## 설계

- dev (debug): package `com.zzizily.ariadm.dev`, 이름 `[DEV]AriaDM`, versionName에 `-dev` 접미사
- prod (release·Play): package `com.zzizily.ariadm`, 이름 `AriaDM` (변경 없음)
- 구현: `plugins/withDevAppIdentity.js`
  - `withAppBuildGradle`로 debug 블록에 접미사 두 줄을 넣는다
  - `withDangerousMod`로 `android/app/src/debug/res/values/strings.xml`의 `app_name`을 쓴다 — debug source set의 리소스가 main을 덮는다
  - `app.json`의 `plugins`에 등록한다
- 함께 고칠 것: `.maestro` 플로우의 `appId`(dev 빌드로 실행하므로 `.dev`), How-to의 기기 운용 표, `.ai/RULES.md`
- 기존 설치본: 지금 기기에 있는 debug key 서명의 `com.zzizily.ariadm`은 Play 앱과 package가 같아 Play 앱 설치 전 한 번 삭제해야 한다. 새 dev 앱은 별도로 설치되므로 프로필을 다시 입력한다

## 검증

1. 단위 테스트: debug 블록 주입, release 블록 불변, 재적용 무해, anchor 누락 시 오류, 금지 토큰 미포함
2. `mise run android:prebuild` 뒤 생성된 `build.gradle`과 debug `strings.xml` 확인
3. debug APK를 빌드해 `aapt2 dump badging`으로 package·versionName·label 확인
4. 전체 suite 통과

## builder에게 남기는 것

- 없음 — 값과 파일 위치는 위 설계대로다

## 위험

- debug 리소스의 `app_name` 덮어쓰기는 Expo mod 밖 파일이라 plugin이 직접 쓴다 — plugin 등록이 빠지면 prebuild 뒤 사라진다
- 로컬 release task(`android:release`·`android:bundle`)는 prod package에 debug 서명이므로 Play 앱과 교체 설치되지 않는다(기존 동작)
