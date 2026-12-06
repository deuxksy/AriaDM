# Android versionCode 자동 부여 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android `versionCode`를 빌드 시각(KST) 기준 `YYMMDDhh`×10 + 분÷10으로 자동 부여하고, 반영·빌드 명령을 mise task로 등록한다.

**Architecture:** config plugin `plugins/withVersionCode.js`가 prebuild 때 `android/app/build.gradle`에 계산 헬퍼를 넣고 `defaultConfig`의 versionCode 행을 헬퍼 호출로 바꾼다. 값은 Gradle configuration 시점에 계산되므로 로컬 `gradlew`·fastlane 어느 빌드에도 자동 적용된다.

**Tech Stack:** Expo config plugins (`withAppBuildGradle`), Groovy, mise TOML tasks, Jest(jest-expo)

**Spec:** docs/superpowers/specs/2026-12-06-version-code-design.md

## Global Constraints

- 형식: `YYMMDDhh`(Asia/Seoul) × 10 + `minute / 10`(정수 나눗셈). 헬퍼 이름 `buildTimeVersionCode`
- 주입 블록에 소문자 `versionCode`와 `versionName "`를 쓰지 않는다 — Expo prebuild가 그 정규식의 첫 줄을 되돌린다
- 기존 plugin 관례: CommonJS, `require('expo/config-plugins')`, `module.exports = <함수>`
- 이 작업 트리에서 `expo prebuild`를 실행하지 않는다 — 검증은 격리 사본에서만. SDK 57은 `expo prebuild`가 기본으로 `android/`를 지우고 재생성하므로, 기존 폴더에 반영할 때는 `--no-clean`을 쓴다
- 커밋·push는 사용자 확인 뒤에만

## Review Focus

- prebuild 반복: Expo가 행을 1로 되돌린 뒤에도 계산식으로 복원되는가 → Task 1 Step 1 테스트 2개(멱등·복원), Step 6 격리 prebuild 3회
- 주입 블록과 Expo 되돌림 정규식의 충돌 → Task 1 Step 1 테스트 `주입 블록에는 Expo가 되돌리는 소문자 토큰이 없다`
- Expo 템플릿 변경으로 바꿀 행·`android {` 블록이 사라지는 경우 → Task 1 Step 1 테스트 `anchor를 못 찾으면 오류낸다`
- Gradle이 헬퍼를 실제로 평가하는가(KST 시각·자릿수) → Task 3 Step 4 S25 설치값과 빌드 시각 대조
- mise task 배선(의존 순서·`JAVA_HOME` 주입) → Task 2 Step 3·4 `mise run --dry-run`·격리 사본에서 `mise run android:prebuild`

---

### Task 1: versionCode config plugin + app.json 등록

**Files:**
- Create: `plugins/withVersionCode.js`
- Create: `__tests__/versionCodePlugin.test.js`
- Modify: `app.json:37-44` (`plugins` 배열)

**Interfaces:**
- Produces: `applyBuildTimeVersionCode(contents: string): string` — `require('../plugins/withVersionCode').applyBuildTimeVersionCode`. plugin default export는 `withVersionCode(config)`. Task 3가 이 함수로 기존 `android/app/build.gradle`에 같은 변환을 적용한다.

- [ ] **Step 1: 실패 테스트 작성** — `__tests__/versionCodePlugin.test.js`

```js
const withVersionCode = require('../plugins/withVersionCode');
const { applyBuildTimeVersionCode } = withVersionCode;

// expo-template-bare-minimum app/build.gradle 의 version 관련 부분만 남긴 축약본
const TEMPLATE = [
  'def jscFlavor = ...',
  '',
  'android {',
  '    defaultConfig {',
  '        applicationId "com.example"',
  '        versionCode 1',
  '        versionName "0.3.1"',
  '    }',
  '}',
  '',
].join('\n');
const helperOf = (contents) => contents.split('\nandroid {')[0];

test('defaultConfig의 versionCode 행을 계산식으로 바꾸고 헬퍼를 android 블록 앞에 넣는다', () => {
  const out = applyBuildTimeVersionCode(TEMPLATE);
  expect(out).toMatch(/^\s*versionCode buildTimeVersionCode$/m);
  expect(out).not.toMatch(/versionCode \d/);
  expect(out).toContain('\nandroid {');
});

test('헬퍼는 KST 기준 YYMMDDhh × 10 + 분/10 을 계산한다', () => {
  const helper = helperOf(applyBuildTimeVersionCode(TEMPLATE));
  expect(helper).toContain("TimeZone.getTimeZone('Asia/Seoul')");
  expect(helper).toContain("String.format(Locale.ROOT, '%ty%tm%td%tH'");
  expect(helper).toContain('* 10 + kst.get(Calendar.MINUTE).intdiv(10)');
});

test('주입 블록에는 Expo가 되돌리는 소문자 토큰이 없다', () => {
  const helper = helperOf(applyBuildTimeVersionCode(TEMPLATE));
  expect(helper).not.toContain('versionCode');
  expect(helper).not.toContain('versionName "');
});

test('두 번 적용해도 결과가 같다', () => {
  const once = applyBuildTimeVersionCode(TEMPLATE);
  expect(applyBuildTimeVersionCode(once)).toBe(once);
});

test('Expo prebuild가 행을 app.json 값으로 되돌린 뒤에도 계산식으로 복원된다', () => {
  const once = applyBuildTimeVersionCode(TEMPLATE);
  const reverted = once.replace('versionCode buildTimeVersionCode', 'versionCode 1');
  expect(applyBuildTimeVersionCode(reverted)).toBe(once);
});

test('anchor를 못 찾으면 오류낸다', () => {
  expect(() => applyBuildTimeVersionCode(TEMPLATE.replace('        versionCode 1\n', ''))).toThrow(/versionCode/);
  expect(() => applyBuildTimeVersionCode(TEMPLATE.replace('\nandroid {', '\nandroidites {'))).toThrow(/android/);
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm test -- versionCodePlugin`
Expected: FAIL — `Cannot find module '../plugins/withVersionCode'`

- [ ] **Step 3: `plugins/withVersionCode.js` 구현**

`applyBuildTimeVersionCode(contents: string): string`와 `withVersionCode(config)`를 정의하고 `module.exports = withVersionCode; module.exports.applyBuildTimeVersionCode = applyBuildTimeVersionCode;`. 변환 규칙 3가지:

1. `^android \{$/m` 이 없으면 `Error` (메시지에 `android {` 포함)
2. `def buildTimeVersionCode =` 이 없으면 아래 블록을 `android {` 줄 앞에 넣는다 (있으면 건드리지 않는다)
3. `^([ \t]*)versionCode[ \t]+(?:\d+|buildTimeVersionCode)[ \t]*$/m` 를 `$1versionCode buildTimeVersionCode`로 바꾼다. 매치가 없으면 `Error` (메시지에 `versionCode` 포함)

주입 블록 (들여쓰기·따옴표 그대로):

```groovy
def buildTimeVersionCode = {
    def kst = Calendar.getInstance(TimeZone.getTimeZone('Asia/Seoul'))
    String.format(Locale.ROOT, '%ty%tm%td%tH', kst, kst, kst, kst).toInteger() * 10 + kst.get(Calendar.MINUTE).intdiv(10)
}()
```

`withVersionCode`는 기존 plugin과 같은 형태: `withAppBuildGradle(config, (config) => { contents 변환; return config; })`.

- [ ] **Step 4: 테스트 통과 확인**

Run: `pnpm test -- versionCodePlugin`
Expected: PASS — 6 tests

- [ ] **Step 5: `app.json` 등록**

`plugins` 배열에서 `"./plugins/withCleartextHttp"` 다음 줄에 `"./plugins/withVersionCode"` 추가.

- [ ] **Step 6: 격리 prebuild로 등록·멱등 확인** (본 트리 `android/`는 건드리지 않는다)

```bash
REPO=$PWD; LAB="$CLAUDE_JOB_DIR/tmp/plan-lab"; rm -rf "$LAB"; mkdir -p "$LAB"
cp "$REPO/app.json" "$REPO/package.json" "$LAB/"; cp -R "$REPO/plugins" "$LAB/plugins"
ln -s "$REPO/node_modules" "$LAB/node_modules"; ln -s "$REPO/assets" "$LAB/assets"
for n in 1 2; do (cd "$LAB" && CI=1 pnpm exec expo prebuild --platform android --no-install --no-clean); done
(cd "$LAB" && CI=1 pnpm exec expo prebuild --platform android --no-install --clean)
grep -c 'def buildTimeVersionCode =' "$LAB/android/app/build.gradle"
grep -n 'versionCode' "$LAB/android/app/build.gradle"
```

Expected: 마지막 두 명령이 `1` 과 `versionCode buildTimeVersionCode` 한 줄. `versionCode 1` 잔여 없음. `--no-clean` 실행에서는 `Clearing android`이 출력되지 않는다.

- [ ] **Step 7: 커밋 (사용자 확인 뒤)**

```bash
git add plugins/withVersionCode.js __tests__/versionCodePlugin.test.js app.json
git commit -m "feat: Android versionCode를 빌드 시각 기반으로 자동 부여"
```

---

### Task 2: mise task 등록 + RULES 반영

**Files:**
- Modify: `mise.toml` (`[hooks]` 뒤에 `[tasks]` 2개)
- Modify: `.ai/RULES.md` (Android 빌드 (로컬) 섹션)

**Interfaces:**
- Consumes: Task 1의 plugin (prebuild 때 적용)
- Produces: mise task `android:prebuild`, `android:release` (`depends = ["android:prebuild"]`)

- [ ] **Step 1: `mise.toml` 에 task 추가**

```toml
[tasks."android:prebuild"]
description = "app.json·config plugin을 기존 android/에 반영 (versionName·versionCode 포함)"
run = "pnpm exec expo prebuild --platform android --no-clean"

[tasks."android:release"]
description = "Android release APK 빌드 — prebuild 포함, versionCode는 빌드 시각 기반 자동 부여"
depends = ["android:prebuild"]
run = "android/gradlew -p android assembleRelease"

[tasks."android:bundle"]
description = "Android App Bundle(AAB) 빌드 — Play 업로드용, prebuild 포함"
depends = ["android:prebuild"]
run = "android/gradlew -p android bundleRelease"
```

- [ ] **Step 2: `.ai/RULES.md` Android 빌드 섹션 수정**

release 줄을 아래 두 줄로 바꾼다 (첫 줄은 기존 release 줄과 치환, 둘째 줄은 신규):

```markdown
- release: `mise run android:release` (prebuild → `assembleRelease`, mise가 `JAVA_HOME` 주입) — 산출물 `android/app/build/outputs/apk/release/app-release.apk`. mise 없이는 `JAVA_HOME=$(mise where java) android/gradlew -p android assembleRelease` (macOS `java_home`은 mise JDK 미인식 — temurin-17로 폴백)
- versionCode는 빌드 시각(KST) 기준 `YYMMDDhh`×10 + 분/10으로 자동 부여(`plugins/withVersionCode.js`) — 수동 bump 금지. plugin 반영·versionName 동기화는 `mise run android:prebuild` 필요
```

- [ ] **Step 3: task 등록·의존 순서 확인**

Run: `mise tasks ls && mise run --dry-run android:release`
Expected: task 2개 표시, `android:prebuild` 뒤 `android:release` 순서

- [ ] **Step 4: 격리 사본에서 task 실행 확인**

```bash
cp mise.toml "$CLAUDE_JOB_DIR/tmp/plan-lab/mise.toml"
(cd "$CLAUDE_JOB_DIR/tmp/plan-lab" && MISE_YES=1 mise run android:prebuild)
grep -c 'def buildTimeVersionCode =' "$CLAUDE_JOB_DIR/tmp/plan-lab/android/app/build.gradle"
```

Expected: rc=0, `1`

- [ ] **Step 5: 커밋 (사용자 확인 뒤)**

```bash
git add mise.toml .ai/RULES.md
git commit -m "chore: Android prebuild·release 빌드를 mise task로 등록"
```

---

### Task 3: S25 실빌드로 계산값 확인

**Files:**
- 없음 (gitignore된 `android/app/build.gradle`에만 변환 적용)

**Interfaces:**
- Consumes: `applyBuildTimeVersionCode` (Task 1)

- [ ] **Step 1: 기기 연결 정리**

S25가 USB·Wi-Fi 두 전송으로 잡혀 있으면 하나만 남긴다: `adb disconnect 192.168.221.184:5555`
Run: `adb devices -l` — Expected: `R3KL100Y7DV device` 한 줄

- [ ] **Step 2: 기존 `android/app/build.gradle`에 변환 적용**

```bash
cp android/app/build.gradle "$CLAUDE_JOB_DIR/tmp/build.gradle.bak"
node -e "const fs=require('fs');const f='android/app/build.gradle';fs.writeFileSync(f,require('./plugins/withVersionCode').applyBuildTimeVersionCode(fs.readFileSync(f,'utf8')))"
grep -n 'versionCode\|buildTimeVersionCode =' android/app/build.gradle
```

Expected: 헬퍼 정의 1줄, `versionCode buildTimeVersionCode` 1줄

- [ ] **Step 3: debug 빌드·설치**

Run: `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools pnpm exec expo run:android --device SM_S931N --no-bundler`
Expected: `BUILD SUCCESSFUL`, `Installing ... app-debug.apk`

- [ ] **Step 4: 설치된 versionCode 확인**

```bash
adb -s R3KL100Y7DV shell dumpsys package com.zzizily.ariadm | grep versionCode
TZ=Asia/Seoul date +%y%m%d%H
```

Expected: `versionCode=<9자리>`. 앞 8자리가 빌드 시각(KST)의 `yyMMddHH`와 같고, 마지막 자리가 0–5.

- [ ] **Step 5: 전체 회귀**

Run: `pnpm typecheck && pnpm test`
Expected: typecheck 오류 없음, 테스트 18 suites 전부 통과

- [ ] **Step 6: Wi-Fi 전송 복원**

`adb connect 192.168.221.184:5555 && adb -s 192.168.221.184:5555 reverse tcp:8081 tcp:8081`
