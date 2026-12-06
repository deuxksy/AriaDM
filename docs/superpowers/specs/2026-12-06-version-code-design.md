# Android versionCode 빌드 시각 기반 부여 — 설계

## 의도

Android `versionCode`를 빌드 시각(KST) 기준 `YYMMDDhh`×10 + 분÷10(0–5)으로 자동 부여한다. 예) 2026-12-06 18:13 빌드 → `261206181`.

**Why**: 스토어 업로드마다 versionCode가 증가해야 하는데 현재는 `app.json`에 `1`로 고정돼 수동 bump에 의존한다. 날짜를 읽을 수 있는 번호를 원했고, 원안 `YYMMDDhhmm`(`2612061803`)은 32-bit 정수 한도(2,147,483,647)와 Play 한도(2,100,000,000)를 넘어 분을 10분 구간 한 자리로 줄였다.

## 접근 비교

| 접근 | 내용 | 판단 |
| :--- | :--- | :--- |
| Gradle 빌드 시각에 계산 (채택) | config plugin이 `android/app/build.gradle`에 계산 코드를 주입 | 빌드 명령어 변경 없음, 로컬 `gradlew`·fastlane 모두 자동 적용 |
| prebuild 시각에 계산 | `app.config.ts`가 `android.versionCode`를 계산 | 빌드마다 prebuild 필요, 생략하고 재빌드하면 옛 번호 재사용 |
| release 스크립트가 전달 | 환경변수로 versionCode를 넘김 | 전달을 빠뜨리면 조용히 1로 빌드 |

## 설계

- **계산식**: `YYMMDDhh`(Asia/Seoul) × 10 + `minute / 10`(정수 나눗셈). 최댓값은 2099-12-31 23:5x 빌드의 `991231235`로 Play 한도 이내
- **적용 범위**: debug·release 전 variant. release(큰 번호) 설치 뒤 dev(1) 설치가 downgrade로 막히는 것을 방지
- **계산 시점**: Gradle configuration 시점. `android/gradle.properties`에 configuration cache가 없어서 유효하며, 캐시를 켜면 재사용 시 옛 번호가 남으니 그 전에 provider 기반으로 바꿔야 한다
- **주입 방식**: `defaultConfig`의 `versionCode <정수>` 행을 `versionCode buildTimeVersionCode`로 바꾸고, 계산 헬퍼를 `android {` 블록 앞에 넣는다
- **실패 방식**: 바꿀 행이나 `android {` 블록을 못 찾으면 조용히 건너뛰지 않고 prebuild에서 오류로 멈춘다 (Expo 템플릿 변경 감지)
- **멱등성**: prebuild마다 Expo가 파일의 첫 `versionCode.*` 행을 `app.json` 값(1)으로 되돌린 뒤 plugin이 실행된다. plugin은 "헬퍼가 없으면 넣고, 행은 항상 계산식으로 맞춘다"로 동작해 prebuild를 반복해도 결과가 같다 (단위 테스트·실제 mod chain 검증, 격리 사본에서 `--no-clean` prebuild 2회 확인). 주입 블록에는 소문자 `versionCode`·`versionName "`를 쓰지 않아 Expo의 되돌리기 정규식과 겹치지 않는다
- **mise task**: 반영과 빌드 명령을 `mise.toml`에 등록한다 — `android:prebuild`(`expo prebuild --no-clean`), `android:release`(prebuild 의존 + `assembleRelease`, APK), `android:bundle`(prebuild 의존 + `bundleRelease`, Play 업로드용 AAB). SDK 57은 `expo prebuild`가 기본으로 `android/`를 지우고 재생성하므로(`--no-clean`을 줘야 기존 폴더에 반영), 반영용 task는 `--no-clean`을 쓴다 — 재생성하면 `local.properties`·빌드 캐시가 사라지고 symlink로 연결한 `android/`가 실제 디렉터리로 바뀐다. `mise run` 안에서는 `JAVA_HOME`이 mise JDK로 주입돼 기존 `$(mise where java)` 우회가 필요 없다

## 변경 범위

1. `plugins/withVersionCode.js` (신규) — `withAppBuildGradle` 주입
2. `app.json` — `plugins`에 `./plugins/withVersionCode` 등록
3. `__tests__/versionCodePlugin.test.js` (신규) — 주입 결과·멱등성·Expo 되돌림 후 복원·anchor 부재 시 오류
4. `mise.toml` — `[tasks."android:prebuild"]`, `[tasks."android:release"]`, `[tasks."android:bundle"]`
5. `.ai/RULES.md` — Android 빌드 섹션: release 명령을 `mise run android:release`로, versionCode 자동 부여 한 줄
6. `docs/superpowers/` — 본 spec과 plan

## 비목표

- `ios.buildNumber` 자동화 — Apple Developer 가입이 미정. 올릴 때마다 수동 증가 필요
- `app.json` `android.versionCode: 1` 제거 — prebuild 생성 기본값으로 유지 (실제 빌드는 항상 덮어씀)
- 같은 10분 안 재빌드 충돌 해소 — 같은 슬롯은 같은 번호, 스토어 업로드가 거부되면 다음 슬롯까지 대기
- release 빌드 How-to 문서 — docs backlog 항목

## 검증

- `pnpm test -- versionCodePlugin` — 주입·멱등·복원·오류 종류 통과
- 격리 사본에서 `expo prebuild --platform android --no-install --no-clean` 2회 — 오래된 상태(versionName·versionCode 1)에서 `versionName`이 `app.json` 값으로 동기화되고 `versionCode buildTimeVersionCode` 유지, 헬퍼 1회, `Clearing` 0회, `local.properties` 보존. (2026-12-06 정정: 초기 검증은 `--no-clean` 없이 실행돼 매번 재생성된 결과였다)
- `pnpm typecheck && pnpm test` — 기존 테스트 회귀 없음
- `mise tasks ls`·`mise run --dry-run android:release` — task 등록과 의존 순서 확인
- S25 실빌드 후 `adb shell dumpsys package com.zzizily.ariadm | grep versionCode` — 설치값이 `YYMMDDhh[0-5]` 형식이고 시각(KST)이 빌드 시점과 일치
