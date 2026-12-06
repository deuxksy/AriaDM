# Android 출시 자동화 (fastlane) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** tag 시점 소스에서 upload key로 서명한 AAB·APK를 fastlane lane으로 빌드하고, Play `internal` 트랙에 업로드한다. 명령은 `mise.toml` task로 제공한다.

**Architecture:** config plugin이 prebuild 때 `android/app/build.gradle`에 release 서명 block을 넣고 속성이 없으면 debug 서명으로 돌아가게 한다. `fastlane/Fastfile`의 `build` lane이 `git archive`로 tag 소스를 repo 밖 임시 디렉터리에 꺼내 빌드한다. `upload` lane이 산출 AAB를 `supply`로 올린다. `mise.toml` task(`release:build`·`release:upload`·`release:publish`)가 lane을 감싼다. versionCode는 다른 plan([2026-12-06-version-code.md](2026-12-06-version-code.md))의 plugin이 부여한다.

**Tech Stack:** fastlane 2.242.0(Homebrew, Ruby), mise tasks, Expo config plugins (`withAppBuildGradle`), Gradle(`ORG_GRADLE_PROJECT_*`), Jest(jest-expo)

**Spec:** docs/superpowers/specs/2026-12-06-release-automation-design.md

## Global Constraints

- 속성 이름: `ARIADM_UPLOAD_STORE_FILE`, `ARIADM_UPLOAD_STORE_PASSWORD`, `ARIADM_UPLOAD_KEY_ALIAS`, `ARIADM_UPLOAD_KEY_PASSWORD`. Gradle에는 앞에 `ORG_GRADLE_PROJECT_`를 붙인 환경변수로 넘긴다
- 주입 코드에 소문자 `versionCode`와 `versionName "`를 쓰지 않는다 — Expo prebuild가 그 정규식의 첫 줄을 되돌린다
- 기존 plugin 관례: CommonJS, `require('expo/config-plugins')`, `module.exports = <함수>`, 순수 함수를 `module.exports.<이름>`으로 함께 export, 주석은 한국어
- 새 명령은 `mise.toml` `[tasks]`에 `<영역>:<동작>` 이름으로 등록하고 task는 lane을 감싸기만 한다. mise는 task 이름 뒤의 인자를 `run` 명령에 그대로 붙인다(`mise run release:build tag:v0.4.0`)
- 다른 plan도 `mise.toml`(`android:prebuild`·`android:release`)과 `.ai/RULES.md`를 고치고 있다. 그 변경이 base에 들어온 뒤 Task 2·3·4를 시작한다
- 키·비밀번호·서비스 계정 JSON은 repo 밖 `~/.config/ariadm/`에만 둔다. repo는 public이다
- 실행은 격리 worktree에서 한다(superpowers:using-git-worktrees). worktree마다 `mise trust mise.toml`을 1회 실행한다. 이 작업 트리에서 `expo prebuild`·`gradlew`를 직접 실행하지 않는다 — 다른 세션이 같은 트리를 쓰고 prebuild가 `android/`를 클리어할 수 있다
- `ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`는 셸에 export한다(이 Mac 기준). `JAVA_HOME`은 mise가 주입한다. 둘 다 `Fastfile`에 하드코딩하지 않는다
- export 디렉터리의 node·pnpm 명령은 `mise exec --` 접두로 실행한다
- 비밀번호·경로는 명령 문자열에 조립하지 않고 `Fastlane::Helper.with_env_values` 블록과 `Shellwords.shellescape`로만 넘긴다. lane의 작업 디렉터리는 `fastlane/`이라 경로는 `Fastfile` 위치(repo root) 기준으로 잡는다
- 커밋·push는 사용자 확인 뒤에만(`git:commit` skill 절차)
- 전제: base branch에 `plugins/withVersionCode.js`가 이미 있다. 없으면 Task 2를 시작하지 않는다

## Review Focus

- 비밀번호의 shell 특수문자(`$`, `"`, 공백)와 `~`로 시작하는 경로 — 그대로 Gradle에 닿아야 한다 → Task 2 Step 7·10
- 서명 plugin이 없는 옛 tag(`v0.3.1`) — debug 서명 산출물이 만들어져도 lane이 실패해야 한다 → Task 2 Step 11
- 속성이 없는 환경의 release buildType — 현행처럼 debug 서명이어야 한다(dev 회귀 방지) → Task 1 Step 1 테스트 `release buildType은 …`, Task 2 Step 9 `signingReport`
- `ANDROID_HOME`·`JAVA_HOME` 누락, `credentials.json` 없음·깨진 JSON — 빌드 시작 전 명확한 오류로 중단 → Task 2 Step 6
- mise task 인자 누락 — 인자가 lane에 닿지 않으면 기본 tag를 조용히 빌드한다 → Task 2 Step 6의 `--dry-run`과 `[tag 없음] v99.99.99`

---

### Task 1: 서명 주입 config plugin

**Files:**
- Create: `plugins/withAndroidReleaseSigning.js`
- Create: `__tests__/releaseSigningPlugin.test.js`
- Modify: `app.json` (`expo.plugins` 배열 — `"./plugins/withDevSigning"` 다음 줄)

**Interfaces:**
- Consumes: `withAppBuildGradle` (`expo/config-plugins`)
- Produces: `applyReleaseSigning(contents: string): string` — `require('../plugins/withAndroidReleaseSigning').applyReleaseSigning`. 멱등이고 anchor가 없으면 `Error`를 던진다. plugin default export는 `withAndroidReleaseSigning(config)`.

- [ ] **Step 1: 실패하는 테스트 작성** — `__tests__/releaseSigningPlugin.test.js`

```js
const { applyReleaseSigning } = require('../plugins/withAndroidReleaseSigning');

// Expo 57 template android/app/build.gradle 의 signingConfigs·buildTypes 부분만 남긴 축약본
const TEMPLATE = [
  'android {',
  '    signingConfigs {',
  '        debug {',
  "            storeFile file('debug.keystore')",
  "            storePassword 'android'",
  "            keyAlias 'androiddebugkey'",
  "            keyPassword 'android'",
  '        }',
  '    }',
  '    buildTypes {',
  '        debug {',
  '            signingConfig signingConfigs.debug',
  '        }',
  '        release {',
  '            // Caution! In production, you need to generate your own keystore file.',
  '            signingConfig signingConfigs.debug',
  '            minifyEnabled enableMinifyInReleaseBuilds',
  '        }',
  '    }',
  '}',
  '',
].join('\n');
const signingConfigsOf = (c) => c.split('    signingConfigs {')[1].split('    buildTypes {')[0];
const releaseBuildTypeOf = (c) => c.split('    buildTypes {')[1].split('        release {')[1];
const debugBuildTypeOf = (c) => c.split('    buildTypes {')[1].split('        release {')[0];

test('signingConfigs에 upload key 속성이 있을 때만 값을 넣는 release block을 추가한다', () => {
  const block = signingConfigsOf(applyReleaseSigning(TEMPLATE));
  expect(block).toContain("project.hasProperty('ARIADM_UPLOAD_STORE_FILE')");
  expect(block).toContain('storeFile file(ARIADM_UPLOAD_STORE_FILE)');
  expect(block).toContain('storePassword ARIADM_UPLOAD_STORE_PASSWORD');
  expect(block).toContain('keyAlias ARIADM_UPLOAD_KEY_ALIAS');
  expect(block).toContain('keyPassword ARIADM_UPLOAD_KEY_PASSWORD');
});

test('debug 서명 설정은 그대로 둔다', () => {
  const block = signingConfigsOf(applyReleaseSigning(TEMPLATE));
  expect(block).toContain("storeFile file('debug.keystore')");
  expect(block).toContain("keyAlias 'androiddebugkey'");
});

test('release buildType은 속성이 있으면 release 서명, 없으면 debug 서명으로 분기한다', () => {
  expect(releaseBuildTypeOf(applyReleaseSigning(TEMPLATE))).toMatch(
    /if \(project\.hasProperty\('ARIADM_UPLOAD_STORE_FILE'\)\) \{\n\s+signingConfig signingConfigs\.release\n\s+\} else \{\n\s+signingConfig signingConfigs\.debug\n\s+\}/,
  );
});

test('debug buildType과 release의 다른 설정은 그대로 둔다', () => {
  const out = applyReleaseSigning(TEMPLATE);
  expect(debugBuildTypeOf(out)).toBe(debugBuildTypeOf(TEMPLATE));
  expect(releaseBuildTypeOf(out)).toContain('minifyEnabled enableMinifyInReleaseBuilds');
});

test('두 번 적용해도 결과가 같다', () => {
  const once = applyReleaseSigning(TEMPLATE);
  expect(applyReleaseSigning(once)).toBe(once);
});

test('주입 코드에는 Expo가 되돌리는 소문자 토큰이 없다', () => {
  const templateLines = TEMPLATE.split('\n');
  const added = applyReleaseSigning(TEMPLATE).split('\n').filter((line) => !templateLines.includes(line));
  expect(added.join('\n')).not.toContain('versionCode');
  expect(added.join('\n')).not.toContain('versionName "');
});

test('anchor를 못 찾으면 오류낸다', () => {
  expect(() => applyReleaseSigning(TEMPLATE.replace('    signingConfigs {\n', ''))).toThrow(/signingConfigs/);
  expect(() => applyReleaseSigning(TEMPLATE.replace('        release {\n', '        deploy {\n'))).toThrow(/release/);
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm test -- releaseSigningPlugin`
Expected: FAIL — `Cannot find module '../plugins/withAndroidReleaseSigning'`

- [ ] **Step 3: `applyReleaseSigning` 구현** — `plugins/withAndroidReleaseSigning.js`

- `    signingConfigs {` 줄 바로 뒤에 아래 block을 넣는다. 이미 `storeFile file(ARIADM_UPLOAD_STORE_FILE)`이 있으면 넣지 않는다

```groovy
        release {
            if (project.hasProperty('ARIADM_UPLOAD_STORE_FILE')) {
                storeFile file(ARIADM_UPLOAD_STORE_FILE)
                storePassword ARIADM_UPLOAD_STORE_PASSWORD
                keyAlias ARIADM_UPLOAD_KEY_ALIAS
                keyPassword ARIADM_UPLOAD_KEY_PASSWORD
            }
        }
```

- `buildTypes`의 `        release {` 뒤에 오는 첫 `            signingConfig signingConfigs.debug` 줄을 아래 5줄로 바꾼다. debug buildType의 줄은 건드리지 않는다. release block에 이미 `signingConfig signingConfigs.release`가 있으면 건드리지 않는다

```groovy
            if (project.hasProperty('ARIADM_UPLOAD_STORE_FILE')) {
                signingConfig signingConfigs.release
            } else {
                signingConfig signingConfigs.debug
            }
```

- 두 anchor 중 하나를 못 찾으면 `[withAndroidReleaseSigning]`로 시작하는 한국어 `Error`를 던진다
- 파일 머리 주석으로 왜 이 plugin이 있는지 적는다: 스토어용 서명을 prebuild 뒤에도 유지하고, 속성이 없는 dev 환경은 debug 서명으로 돌아가게 하기 위해서다

- [ ] **Step 4: 테스트 통과 확인**

Run: `pnpm test -- releaseSigningPlugin`
Expected: PASS 7개

- [ ] **Step 5: `app.json`의 `expo.plugins`에 `"./plugins/withAndroidReleaseSigning"` 등록 후 회귀 확인**

Run: `pnpm typecheck && pnpm test`
Expected: 종료 코드 0, 기존 suite 수 + 1

- [ ] **Step 6: Commit**

```bash
git add -- plugins/withAndroidReleaseSigning.js __tests__/releaseSigningPlugin.test.js app.json
git commit -m "feat: Android release 서명 주입 config plugin 추가"
```

---

### Task 2: `build` lane + `release:build` task

**Files:**
- Create: `fastlane/Appfile`
- Create: `fastlane/Fastfile`
- Modify: `mise.toml` (`[tasks."android:release"]` 뒤에 task 1개)
- Modify: `.gitignore` (`build/` 줄 뒤에 `fastlane/report.xml` 추가)

**Interfaces:**
- task: `mise run release:build [tag:vX.Y.Z | ref:<commit>]` → `fastlane android build <인자>`
- lane: `fastlane android build` — options `tag` (String), `ref` (String)
- Produces (Fastfile 최상위 Ruby 메서드 — Task 3가 그대로 쓴다):
  - `default_tag() -> String` — `package.json`의 `version`으로 `v<version>`
  - `resolve_ref(options) -> String` — `options[:ref]` > `options[:tag]` > `default_tag`
  - `verify_ref!(ref) -> nil` — `git rev-parse -q --verify "<ref>^{commit}"`이 실패하면 `[tag 없음] <ref>`로 `UI.user_error!`
  - `require_env!(name) -> String` — 비어 있으면 `[환경 없음] <name>`으로 `UI.user_error!`
  - `load_credentials() -> Hash` — `ENV["ARIADM_CREDENTIALS"] || "~/.config/ariadm/credentials.json"`을 `File.expand_path`해 읽는다. 파일 없음은 `[자격 정보 없음]`, 파싱 실패는 `[자격 정보 오류]`
  - `signing_env(android: Hash) -> Hash` — `ORG_GRADLE_PROJECT_ARIADM_UPLOAD_STORE_FILE`·`_STORE_PASSWORD`·`_KEY_ALIAS`·`_KEY_PASSWORD`. `storeFile`은 `File.expand_path`. `android`가 `nil`이거나 키가 하나라도 없으면 `[자격 정보 부족]`
  - `find_apksigner() -> String` — `$ANDROID_HOME/build-tools/*/apksigner` 중 버전이 가장 높은 것
  - `assert_upload_signed!(apk:, apksigner:) -> nil` — `apksigner verify --print-certs` 출력에 `CN=Android Debug`가 있으면 `[서명 오류]`로 `UI.user_error!`
  - `assert_version_code!(metadata_json:) -> Integer` — `elements[0].versionCode`가 `/\A\d{9}\z/`가 아니면 `[versionCode 오류]`로 `UI.user_error!`
  - `artifacts_dir(name) -> String` — `<repo>/build/releases/<name>`
- 산출물: `artifacts_dir(<ref 이름>)`에 `app-release.aab`, `app-release.apk`, `output-metadata.json`(APK 쪽 — AGP가 AAB 폴더에는 .aab만 남긴다). ref 이름은 `tag:`면 tag명, `ref:`면 `git rev-parse --short` 결과

- [ ] **Step 1: fastlane 설치** — 사용자 승인 뒤 실행

Run: `brew install fastlane && fastlane --version`
Expected: `fastlane 2.242.0` (갱신 확인 prompt가 뜨면 `FASTLANE_SKIP_UPDATE_CHECK=1`을 붙인다)

- [ ] **Step 2: `fastlane/Appfile` 작성**

```ruby
package_name("com.zzizily.ariadm")
```

- [ ] **Step 3: `.gitignore`에 `fastlane/report.xml` 추가**

- [ ] **Step 4: `fastlane/Fastfile` 작성** — `default_platform(:android)`, 위 Interfaces의 메서드, `platform :android`의 `lane :build`

`build` lane 순서와 고정값:

1. `resolve_ref` → `verify_ref!` → `require_env!("ANDROID_HOME")`, `require_env!("JAVA_HOME")` → `signing_env(android: load_credentials["android"])` — 이 순서를 지킨다(Step 6 검증이 순서에 의존한다). `fetch`를 쓰지 않는다 — `android` 항목이 없을 때 KeyError로 죽지 않고 `[자격 정보 부족]`으로 멈춰야 한다
2. `Dir.mktmpdir("ariadm-release-")`, `ensure FileUtils.remove_entry(tmp)`
3. `sh("git -C <repo root> archive <ref> | tar -x -C <tmp>")` — `git archive`는 cwd 아래 경로만 묶는데 lane의 cwd는 `fastlane/`이라 `-C`로 repo root를 짚는다. ref·경로는 `Shellwords.shellescape`
4. `Dir.chdir(tmp)` 안에서 `Fastlane::Helper.with_env_values(signing_env)` 블록으로 실행한다(fastlane 2.242.0은 `sh(..., env:)`를 무시한다): `mise exec -- pnpm install --frozen-lockfile` → `CI=1`으로 `mise exec -- pnpm exec expo prebuild --platform android --no-install` → `android/gradlew -p android bundleRelease assembleRelease`
5. `assert_upload_signed!`(APK) → `assert_version_code!`(`android/app/build/outputs/apk/release/output-metadata.json`) — 서명을 먼저 확인한다
6. 산출물 3개를 `artifacts_dir`로 복사하고 `UI.success("빌드 완료: <디렉터리>")`

`mise exec`가 임시 디렉터리에서 trust 오류로 막히면(Step 8에서 확인) 접두를 빼고 Task 4의 How-to·RULES에 함정을 적는다.

- [ ] **Step 5: `mise.toml`에 task 등록** — `[tasks."android:release"]` 뒤에

```toml
[tasks."release:build"]
description = "tag 시점 소스를 upload key로 서명해 AAB·APK 빌드 — fastlane android build"
run = "fastlane android build"
```

- [ ] **Step 6: 실패 경로·배선 검증** — 빌드 없이 끝나야 한다

```bash
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
fastlane lanes
mise tasks ls | grep release
mise run --dry-run release:build tag:v99.99.99
mise run release:build tag:v99.99.99
env -u ANDROID_HOME mise run release:build tag:v0.3.1
env -u JAVA_HOME fastlane android build tag:v0.3.1
printf '{' > /tmp/broken.json
ARIADM_CREDENTIALS=/tmp/broken.json mise run release:build tag:v0.3.1
ARIADM_CREDENTIALS=/tmp/nonexistent.json mise run release:build tag:v0.3.1
printf '{}' > /tmp/empty.json
ARIADM_CREDENTIALS=/tmp/empty.json mise run release:build tag:v0.3.1
```

Expected: `fastlane lanes`에 `android build`, `mise tasks ls`에 `release:build`, dry-run 출력은 `fastlane android build tag:v99.99.99`. 나머지는 0이 아닌 종료 코드와 각각 `[tag 없음] v99.99.99`, `[환경 없음] ANDROID_HOME`, `[환경 없음] JAVA_HOME`, `[자격 정보 오류]`, `[자격 정보 없음]`, `[자격 정보 부족]`

- [ ] **Step 7: 검증용 1회용 keystore와 자격 정보 만들기** — 특수문자 비밀번호와 `~` 경로를 함께 검증한다

```bash
TMPD=/tmp/ariadm-release-verify
rm -rf "$TMPD" && mkdir -p "$TMPD" ~/.cache/ariadm-release-test
"$(mise where java)/bin/keytool" -genkeypair -v -storetype PKCS12 \
  -keystore ~/.cache/ariadm-release-test/upload-test.jks -alias ariadm-upload \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass 'p$ss "word" 1' -keypass 'p$ss "word" 1' -dname 'CN=AriaDM Test, O=ZetLabs, C=KR'
cat > "$TMPD/credentials.json" <<'EOF'
{
  "android": {
    "storeFile": "~/.cache/ariadm-release-test/upload-test.jks",
    "storePassword": "p$ss \"word\" 1",
    "keyAlias": "ariadm-upload",
    "keyPassword": "p$ss \"word\" 1"
  }
}
EOF
```

- [ ] **Step 8: 격리 사본을 만들고 임시 디렉터리에서 `mise exec` 동작 확인**

```bash
SCRATCH=/tmp/ariadm-release-scratch
rm -rf "$SCRATCH" && mkdir -p "$SCRATCH" && git archive HEAD | tar -x -C "$SCRATCH"
cd "$SCRATCH" && mise exec -- node -v && mise exec -- pnpm -v
```

Expected: Node `v24.x`, pnpm `12.x`

- [ ] **Step 9: 격리 사본에서 `signingReport`로 서명 폴백·전환 확인**

```bash
cd /tmp/ariadm-release-scratch
mise exec -- pnpm install --frozen-lockfile
CI=1 mise exec -- pnpm exec expo prebuild --platform android --no-install
mise exec -- android/gradlew -p android signingReport | grep -A1 'Variant: release'
ORG_GRADLE_PROJECT_ARIADM_UPLOAD_STORE_FILE="$HOME/.cache/ariadm-release-test/upload-test.jks" \
ORG_GRADLE_PROJECT_ARIADM_UPLOAD_STORE_PASSWORD='p$ss "word" 1' \
ORG_GRADLE_PROJECT_ARIADM_UPLOAD_KEY_ALIAS=ariadm-upload \
ORG_GRADLE_PROJECT_ARIADM_UPLOAD_KEY_PASSWORD='p$ss "word" 1' \
mise exec -- android/gradlew -p android signingReport | grep -A1 'Variant: release'
```

Expected: 첫 결과는 `Config: debug`, 속성을 준 결과는 `Config: release`. 끝나면 `rm -rf /tmp/ariadm-release-scratch`

- [ ] **Step 10: 실제 빌드 성공 검증**

```bash
TMPD=/tmp/ariadm-release-verify
ARIADM_CREDENTIALS="$TMPD/credentials.json" mise run release:build ref:HEAD
D=$(ls -d build/releases/* | tail -1)
ls "$D"
APKSIGNER=$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner | tail -1)
"$APKSIGNER" verify --print-certs "$D/app-release.apk" | grep 'DN:'
node -p "require('./$D/output-metadata.json').elements[0].versionCode"
git status --short
```

Expected: `빌드 완료:` 출력과 3개 파일. 인증서 DN은 `CN=AriaDM Test, O=ZetLabs, C=KR`이고 `Android Debug`가 없다. versionCode는 오늘(KST) 날짜로 시작하는 9자리 숫자. `git status --short`에 새 항목이 없다

- [ ] **Step 11: 옛 tag의 debug 서명 산출물이 막히는지 검증** — 서명 plugin이 없는 tag

```bash
TMPD=/tmp/ariadm-release-verify
ARIADM_CREDENTIALS="$TMPD/credentials.json" mise run release:build tag:v0.3.1; echo "exit=$?"
ls -d "${TMPDIR:-/tmp}"/ariadm-release-* 2>/dev/null | wc -l
ls build/releases
```

Expected: `exit=1`과 `[서명 오류]`. 임시 디렉터리는 `0`. `build/releases`에 `v0.3.1`이 없다

- [ ] **Step 12: 정리**

Run: `rm -rf /tmp/ariadm-release-verify /tmp/ariadm-release-scratch ~/.cache/ariadm-release-test /tmp/broken.json /tmp/empty.json build/releases`
Expected: 삭제 확인

- [ ] **Step 13: (사람, 선택) 실기기 기동 확인** — Step 10의 APK를 기기에 설치해 실행한다. 기존 설치본은 debug key라 uninstall이 먼저 필요하다

- [ ] **Step 14: Commit**

```bash
git add -- fastlane/Appfile fastlane/Fastfile mise.toml .gitignore
git commit -m "feat: fastlane Android build lane 추가"
```

---

### Task 3: `upload`·`release` lane + task 2개

**Files:**
- Modify: `fastlane/Fastfile`
- Modify: `mise.toml` (`[tasks."release:build"]` 뒤에 task 2개)

**Interfaces:**
- Consumes: Task 2의 `default_tag`, `verify_ref!`, `require_env!`, `load_credentials`, `find_apksigner`, `assert_upload_signed!`, `artifacts_dir`
- Produces: `verify_tag!(tag) -> nil` — `git rev-parse -q --verify "refs/tags/<tag>^{commit}"`이 실패하면 `[tag 없음] <tag> — tag가 아닙니다(refs/tags에 없음)`로 `UI.user_error!`
- Produces: `require_google_play_credentials!(credentials: Hash) -> String` — `credentials.dig("googlePlay", "jsonKey")`를 `File.expand_path`해 돌려준다. 키나 파일이 없으면 `[자격 정보 부족]`으로 `UI.user_error!`
- task: `mise run release:upload [tag:vX.Y.Z] [validate_only:true]`, `mise run release:publish [tag:vX.Y.Z]`
- lane: `fastlane android upload` — options `tag` (String, 기본 `default_tag`), `validate_only` (Boolean, 기본 `false`)
- lane: `fastlane android release` — options `tag` (String). `ref`가 들어오면 `[ref 불가]`로, tag가 `refs/tags/`에 없으면 빌드 전에 `[tag 없음]`으로 `UI.user_error!`

- [ ] **Step 1: 두 lane과 task 2개 작성**

`upload` lane 순서: tag 확정 → `verify_ref!` → `verify_tag!` → `require_env!("ANDROID_HOME")` → `require_env!("JAVA_HOME")` → `require_google_play_credentials!(credentials: load_credentials)` → 산출물 확인 → `assert_upload_signed!` → `validate_play_store_json_key` → `supply`. 산출물(`app-release.aab`, `app-release.apk`)이 없으면 `[산출물 없음]`으로 `UI.user_error!`.

```ruby
supply(
  aab: aab, package_name: "com.zzizily.ariadm", json_key: json_key,
  track: "internal", release_status: "completed",
  skip_upload_metadata: true, skip_upload_changelogs: true,
  skip_upload_images: true, skip_upload_screenshots: true,
  validate_only: options[:validate_only] || false,
)
```

`release` lane은 `[ref 불가]` 확인 → `verify_tag!` → `build(options)` → `upload(options)` 순서다. tag 확인을 `build` 앞에 둬야 tag가 아닌 값이 몇 분짜리 빌드를 시작하지 않고 멈춘다.

```toml
[tasks."release:upload"]
description = "산출 AAB를 Play internal 트랙에 업로드 — fastlane android upload"
run = "fastlane android upload"

[tasks."release:publish"]
description = "빌드 뒤 Play internal 트랙에 업로드 — fastlane android release"
run = "fastlane android release"
```

- [ ] **Step 2: 실패 경로 검증** — 빌드·업로드 없이 끝나야 한다

```bash
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
fastlane lanes
mise tasks ls | grep release
printf '{"android":{"storeFile":"/tmp/none.jks"}}' > /tmp/creds-android.json
printf '{"googlePlay":{"jsonKey":"/tmp/fake-play.json"}}' > /tmp/creds-play.json
printf '{}' > /tmp/fake-play.json
mise run release:upload tag:v99.99.99
mise run release:publish tag:main
ARIADM_CREDENTIALS=/tmp/creds-android.json mise run release:upload tag:v0.3.1
ARIADM_CREDENTIALS=/tmp/creds-play.json mise run release:upload tag:v0.3.1
mise run release:publish ref:HEAD
rm -f /tmp/creds-android.json /tmp/creds-play.json /tmp/fake-play.json
```

Expected: `fastlane lanes`에 lane 3개, `mise tasks ls`에 task 3개. 나머지는 0이 아닌 종료 코드와 각각 `[tag 없음] v99.99.99`, `[tag 없음] main — tag가 아닙니다(refs/tags에 없음)`(빌드를 시작하지 않고 멈춘다), `[자격 정보 부족]`, `[산출물 없음]`, `[ref 불가]`

- [ ] **Step 3: `validate_only` 검증** — 2단계 전제(service account, Play 앱 생성, 첫 수동 업로드)가 있을 때만

Run: `ARIADM_CREDENTIALS=~/.config/ariadm/credentials.json mise run release:upload tag:<tag> validate_only:true`
Expected: 종료 코드 0, `validate_only` 로그와 함께 Play에 변경사항이 없다. 전제가 없으면 이 단계와 Step 4를 건너뛴다

- [ ] **Step 4: 실제 업로드 검증** — 다음 release에서

Run: `mise run release:publish`
Expected: 종료 코드 0, Play Console `internal` 트랙에 빌드가 보인다

- [ ] **Step 5: Commit**

```bash
git add -- fastlane/Fastfile mise.toml
git commit -m "feat: fastlane Play 업로드 lane 추가"
```

Step 3·4를 건너뛰었다면 commit 본문에 `upload lane은 validate_only·실제 업로드 미검증`을 적는다.

---

### Task 4: How-to·허브·RULES

**Files:**
- Create: `docs/okf/how-to/android-release.md`
- Modify: `docs/okf/README.md` (How-to 목록)
- Modify: `.ai/RULES.md` (`## Android 빌드 (로컬)` 섹션 뒤에 신규 섹션)

- [ ] **Step 1: `docs/okf/how-to/android-release.md` 작성**

머리는 기존 How-to와 같은 꼴이다: `# Android 출시 가이드 (fastlane)`, `> **Date**: 2026-12-06`, `> **Type**: How-to guide`, `> **목적**: …`, 150줄 이상이므로 `## 목차` 섹션. 섹션은 아래 6개만 둔다.

| 섹션 | 내용 |
| :--- | :--- |
| `## 전제 조건` | fastlane 설치, `ANDROID_HOME` export, upload key 생성 명령, `~/.config/ariadm/` 구조와 `credentials.json` 형식(값은 `...`, 파일 600·디렉터리 700), service account 준비 |
| `## 첫 업로드 (Play Console 수동)` | 앱 생성, `mise run release:build tag:<tag>` 산출물의 AAB 수동 업로드, 스토어 등록 양식 체크리스트(개인정보처리방침 URL, 그래픽 자산, 데이터 안전 등 — 메뉴명과 식별값 없이) |
| `## 이후 release 절차` | 버전 bump → `git:tag-release` → `mise run release:publish` → Play Console에서 production 승격 |
| `## 기기 운용` | 서명이 달라 교체 설치가 안 되는 조합, 기기 역할 분리, 첫 전환에 uninstall 1회 |
| `## 문제 해결` | `[서명 오류]`, `[versionCode 오류]`, `ANDROID_HOME` 누락, `--verbose` 금지, 잘못된 service account 키 증상 |
| `## 출처` | React Native signed-apk-android, fastlane supply, Play App Signing, Google Play Developer API Getting Started |

- [ ] **Step 2: `docs/okf/README.md`의 How-to 목록에 항목 추가**

```markdown
- [Android 출시 가이드](how-to/android-release.md) — fastlane으로 AAB 서명 빌드부터 Play internal 트랙 업로드까지
```

- [ ] **Step 3: `.ai/RULES.md`에 `## Android 출시 (fastlane)` 섹션 추가** — `mise run release:build|upload|publish` 명령, 사전 export할 `ANDROID_HOME`, 속성이 없으면 debug 서명으로 돌아간다는 규칙, 산출물 경로. `android:release`는 로컬 APK(debug 서명), `release:*`은 스토어 배포로 구분해 적는다. 절차 세부는 How-to로 링크만 한다(중복 금지)

- [ ] **Step 4: 검증**

Run: `test -f docs/okf/how-to/android-release.md && pnpm typecheck && pnpm test && git diff --check`
Expected: 종료 코드 0

- [ ] **Step 5: Commit**

```bash
git add -- docs/okf/how-to/android-release.md docs/okf/README.md .ai/RULES.md
git commit -m "docs: Android 출시 How-to 추가 및 RULES 반영"
```
