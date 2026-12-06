# Android 출시 자동화 (fastlane) — 설계

> **상태**: 승인됨 (2026-12-06) — reviewer 검토와 사용자 확인을 반영. 같은 날 사용자 피드백(mise task 등록 규칙)으로 진입점을 보강. 구현 실측 반영 (2026-12-06)

## 목차

- [의도](#의도)
- [목표](#목표)
- [비목표](#비목표)
- [안티목표](#안티목표)
- [제약](#제약)
- [접근 방식](#접근-방식)
- [설계](#설계)
- [출시 절차](#출시-절차)
- [검증](#검증)
- [builder에게 남기는 것](#builder에게-남기는-것)
- [위험](#위험)

## 의도

tag 하나로 Android 서명 빌드(AAB)를 만들고 Play `internal` 트랙에 올리는 것까지 fastlane lane 하나로 끝낸다. 1차 목표는 Play Store 출시다. iOS lane과 GitHub Actions 이전은 후속 단계다.

**Why**: 지금 release는 수동 조각이다. 버전 bump commit → `git:tag-release`(tag·GitHub Release notes) → 로컬 `gradlew assembleRelease` → adb 설치. 이 절차로 만든 release APK는 debug key로 서명되고(`android/app/build.gradle` 생성본의 release buildType이 `signingConfigs.debug`를 사용) 스토어에 올릴 수 없다. 스토어 배포는 아직 0회다.

**사용자가 정한 것**: fastlane으로 Android·iOS를 한 `Fastfile`에서 관리한다. 1차 목표는 Play Store다. versionCode는 빌드 시각 기반 규칙을 따른다. 새 명령은 `mise.toml` task로 등록한다.

## 목표

1. `mise run release:build` 한 번에 tag 시점 소스의 서명된 AAB·APK를 산출한다
2. upload key는 repo 밖에 두고 config plugin이 주입한다. 키가 없는 환경의 dev 빌드는 기존과 같이 debug 서명으로 동작한다
3. `mise run release:upload`가 AAB를 Play `internal` 트랙에 올린다
4. 사람이 따라 할 수 있는 How-to 문서를 남긴다

## 비목표

- versionCode 부여 규칙 — [2026-12-06-version-code-design.md](2026-12-06-version-code-design.md)(빌드 시각 기반)가 담당한다
- iOS lane, GitHub Actions 워크플로
- 스토어 메타데이터(스크린샷·설명·change log) 관리 — notes의 Source of Truth는 GitHub Release다. 2026-12-07 변경: 사용자 요청으로 텍스트·이미지를 올리는 lane(`release:metadata`)을 추가했다. 출시 노트는 2026-12-07부터 언어별 `changelogs/default.txt`로 올린다
- production 승격 자동화 — Play Console에서 사람이 승격한다. 2026-12-07 변경: 사용자 요청으로 `release:upload`에 `track:` 옵션을 추가해 프로덕션 트랙에도 올릴 수 있게 했다
- GitHub Release에 APK 첨부, 사이드로드 채널
- 버전 bump 절차 변경 — 현행(수동 commit)을 유지한다
- 홈페이지 다운로드 링크(`website/index.html:95`) 교체 — Play 등록 뒤 별도로 결정한다

## 안티목표

- dev 빌드(`expo run:android`)의 빌드 방식과 서명 키가 바뀐다
- 빌드가 다른 세션의 작업 트리(`android/`, `node_modules`)를 건드린다
- 키·비밀번호·서비스 계정 JSON이 repo에 커밋된다
- debug key로 서명된 AAB가 Play에 올라간다

## 제약

확인 기준일 2026-12-06.

| 항목 | 내용 | 근거 |
| :--- | :--- | :--- |
| CNG | `android/`·`ios/`는 gitignore·재생성 대상이다. 네이티브 변경은 `plugins/` config plugin만 가능하다 | `.ai/RULES.md` |
| 도구 | Expo 57.0.15, Node 24·pnpm 12·Java 21(mise) | `package.json`, `mise.toml` |
| versionCode | 빌드 시각 기반 `YYMMDDhh[0-5]`(KST), 전 variant. 다른 spec이 구현한다 | `2026-12-06-version-code-design.md` |
| Play 패키지 | 신규 앱은 AAB만 가능하다 | developer.android.com App Bundle 가이드 |
| Play targetSdk | 신규 앱은 API 36 이상이어야 한다(2026-08-31부터). Expo 57 기본값은 36이다 | Play Console Help, `expo-modules-core` 57.0.12 |
| Play 서명 | 첫 AAB 업로드 때 Play App Signing에 자동 등록된다(Google 관리 app signing key). upload key는 분실 시 Google이 재발급한다 | Play Console Help |
| 첫 업로드 | `supply`는 앱을 먼저 수동 등록하고 빌드 1개를 올린 뒤에 동작한다 | fastlane supply 문서 |
| 계정 | Play Console 조직 계정 가입 완료·업로드 가능. 폐쇄 테스트 요건은 개인 계정에만 적용된다 | 사용자 확인, Play Console Help |
| fastlane | Homebrew formula 2.242.0(Ruby 의존). `supply` 인증은 service account JSON이다 | `brew info fastlane`, supply 문서 |
| Gradle 속성 주입 | `ORG_GRADLE_PROJECT_<이름>` 환경변수가 project property가 된다. 미설정 시 `hasProperty()`는 false다 | Gradle User Manual |
| mise | task 이름 뒤의 인자가 `run` 명령에 그대로 붙는다 | `mise run --dry-run android:prebuild tag:v99.99.99` |
| repo | public이라 secret 평문 금지다 | `.gitleaks.toml`, `.ai/RULES.md` |

## 접근 방식

### A. 실행 위치 — 1번 선택 (제 판단)

1. **로컬 우선, 이후 Actions 이전**: 같은 `Fastfile`을 Mac에서 먼저 검증한다. 키·계정이 로컬에 있고 빌드 캐시가 따뜻하다. Actions는 `fastlane` 호출을 job에 넣는 정도라 이전 비용이 작다
2. Actions 바로: tag push가 전부 수행하고 public repo라 standard runner는 무료다. 키·API key를 Actions secrets에 올려야 하고 cold 빌드라 feedback이 느리다
3. 로컬 고정: CI 없이 Mac만 쓴다. 구성은 가장 단순하지만 Mac이 꺼져 있으면 출시할 수 없다

### B. 서명 키·배포 채널 — 1번 선택 (제 판단, E의 1번과 묶여 유지)

1. **Play 단일 + Google 관리 app signing key**: Play 기본값이다. 로컬에는 upload key만 둔다
2. 1번과 같은 키 구성 + Play Console에서 서명된 universal APK를 수동으로 받아 사이드로드용으로 첨부한다
3. 자체 app signing key: AAB·APK를 한 키로 서명하고 GitHub Release에 자동 첨부한다. 키를 잃으면 재발급이 안 된다

production 출시 전까지는 B를 바꿀 수 있다.

### C. versionCode — 1번 선택 (사용자 선택)

1. **빌드 시각 기반 (다른 spec)**: `YYMMDDhh × 10 + 분÷10`. 로컬 `gradlew`와 fastlane 모두에 자동 적용되고 같은 tag를 다시 업로드할 수 있다. tag를 다시 빌드하면 번호가 달라진다
2. version 기반: `0.4.0` → `400`. tag마다 번호가 고정되지만 같은 version의 재업로드에 bump가 필요하고 다른 spec과 충돌한다
3. commit 수 기반: 재현 가능하고 단조 증가하지만 날짜나 version을 읽을 수 없다

### D. 빌드 입력 — 1번 선택 (제 판단)

1. **`git archive`로 tag export**: repo 밖 임시 디렉터리에 tag 시점 소스만 꺼낸다. git 메타데이터와 작업 트리에 영향이 없다
2. 작업 트리에서 바로 빌드: `expo prebuild`가 `android/`를 재생성해 다른 세션과 충돌한다
3. `git worktree`: 비슷하지만 `.git/worktrees`를 건드리고 뒷정리가 필요하다

### E. dev 빌드와 Play 설치본의 기기 공존 — 1번 선택 (사용자 답변 "1"을 두 질문 공통 1번으로 해석)

1. **감수하고 기기 역할 분리**: 코드 변경 없이 How-to에 주의사항을 적는다
2. 자체 app signing key + dev 빌드도 같은 키: 전부 서로 교체할 수 있지만 키를 잃으면 재발급이 안 되고 plugin·lane 설계가 커진다
3. debug build에 `applicationIdSuffix`: dev 앱을 다른 package로 나란히 설치한다. E2E flow와 deep link에 영향이 있어 범위가 커진다

## 설계

### 파일 구성

```text
fastlane/
  Fastfile                       # platform :android lanes
  Appfile                        # package_name
plugins/
  withAndroidReleaseSigning.js   # config plugin
__tests__/
  releaseSigningPlugin.test.js   # build.gradle 주입 결과 단위 테스트
app.json                         # plugins에 서명 plugin 등록
mise.toml                        # [tasks] release:build·release:upload·release:publish
docs/okf/how-to/android-release.md
docs/okf/README.md               # How-to 목록 항목 추가
.ai/RULES.md                     # release 명령·함정 추가
```

### lane

| 명령 | 하는 일 | 끝점 |
| :--- | :--- | :--- |
| `mise run release:build` (`tag:` 또는 `ref:`) | preflight → export → install → prebuild → Gradle → 결과 확인 | `build/releases/<이름>/`에 `app-release.aab`, `app-release.apk` |
| `mise run release:upload tag:vX.Y.Z` (`validate_only:true` 가능) | preflight → APK 서명 확인 → `supply` | Play `internal` 트랙 |
| `mise run release:publish` | `build` → `upload` | 같음 |

- **진입점**: 명령은 `mise.toml` `[tasks]`에 등록하고 task는 lane을 감싸기만 한다(`fastlane android build`·`upload`·`release`). 문서는 task를 가리킨다
- **preflight**: `tag` 인자가 없으면 `package.json`의 version으로 `v<version>` tag를 찾는다. HEAD가 tag 뒤의 docs-only commit이어도 tag commit을 빌드한다. tag가 없으면 즉시 실패한다(`git:tag-release`를 먼저 실행)
- **ref 인자**: `build` 전용이다. tag를 만들기 전 검증에 쓴다. `upload`·`release`는 `refs/tags/`에 있는 tag만 받는다(tag가 아니면 빌드 전에 `[tag 없음]`으로 멈춘다)
- **자격 정보**: `build`는 upload key가 없으면, `upload`는 service account JSON이 없으면 즉시 실패한다. `upload`의 산출물 확인은 그 뒤에 온다. debug 서명 산출물은 만들지 않는다
- **환경**: `ANDROID_HOME`·`JAVA_HOME`이 없으면 즉시 실패한다. `JAVA_HOME`은 mise가 주입한다. 경로를 `Fastfile`에 하드코딩하지 않는다
- **export**: `git archive <ref> | tar -x -C <임시 디렉터리>`. 임시 디렉터리는 repo 밖이고 lane 종료 때 지운다
- **설치·prebuild**: `pnpm install --frozen-lockfile`, `pnpm exec expo prebuild --platform android --no-install` (비대화형)
- **빌드**: `android/gradlew -p android bundleRelease assembleRelease`
- **서명 주입**: 자격 정보를 `ORG_GRADLE_PROJECT_ARIADM_UPLOAD_*` 환경변수로 Gradle에 넘긴다. 환경변수는 `Fastlane::Helper.with_env_values` 블록으로 넘긴다(fastlane 2.242.0은 `sh(env:)`를 무시한다). lane의 작업 디렉터리는 `fastlane/`이라 경로는 repo root 기준으로 계산한다. 값은 로그에 출력하지 않는다
- **결과 확인**: APK의 `apksigner verify --print-certs` 결과가 Android Debug 인증서면 실패한다. versionCode는 APK 옆 `output-metadata.json`에서 읽는다(AAB 옆에는 없다) — `YYMMDDhh[0-5]` 형식이 아니면 실패한다
- **upload**: `supply(aab:, package_name: "com.zzizily.ariadm", json_key:, track: "internal", release_status: "completed", skip_upload_metadata: true, skip_upload_changelogs: true, skip_upload_images: true, skip_upload_screenshots: true, validate_only:)`. 먼저 `validate_play_store_json_key`로 인증을 확인한다
- **문서 자동 생성 끔**: `before_all { skip_docs }` — lane 실행마다 `fastlane/README.md`가 재생성되지 않게 한다. lane 설명은 `Fastfile`의 `desc`와 How-to가 담당한다

### 서명 주입 — `plugins/withAndroidReleaseSigning.js`

`withAppBuildGradle`로 생성되는 `android/app/build.gradle`을 두 곳 바꾼다. React Native 공식 문서의 패턴이다.

1. `signingConfigs`에 `release` block을 추가한다. `project.hasProperty('ARIADM_UPLOAD_STORE_FILE')`일 때만 `storeFile`·`storePassword`·`keyAlias`·`keyPassword`를 설정한다
2. release buildType의 `signingConfig signingConfigs.debug`를 조건문으로 교체한다. 속성이 있으면 `signingConfigs.release`, 없으면 `signingConfigs.debug`다

속성 이름은 `ARIADM_UPLOAD_STORE_FILE`, `ARIADM_UPLOAD_STORE_PASSWORD`, `ARIADM_UPLOAD_KEY_ALIAS`, `ARIADM_UPLOAD_KEY_PASSWORD`다. 속성이 없는 환경(dev)은 현행과 같다.

### versionCode — 다른 spec을 따름

- 이 설계는 `plugins/withVersionCode.js`가 구현돼 있다고 전제한다. 규칙의 설계·검증은 [2026-12-06-version-code-design.md](2026-12-06-version-code-design.md)를 따른다
- 서명 plugin과 versionCode plugin은 build.gradle의 다른 영역을 바꿔서 충돌하지 않는다
- 같은 tag를 다시 빌드하면 versionCode가 달라진다. 보장 대상은 "tag 시점 소스에서 빌드"이지 산출물의 재현이 아니다
- 같은 10분 안의 재빌드는 같은 번호다. Play가 거부하면 다음 슬롯까지 기다린다

### 기기 운용

- lane 산출 APK와 Play 설치본은 dev 빌드와 서명이 달라 같은 기기에서 교체 설치가 안 된다. uninstall하면 앱에 등록한 프로필이 사라진다
- dev용 기기와 Play 테스트용 기기를 나눠 쓴다. 어느 기기가 어느 역할인지는 사용자가 정한다
- 기존 설치본(debug key)에서 처음 옮길 때는 uninstall이 1회 필요하다. How-to에 적는다

### 로컬 자격 정보

repo 밖 `~/.config/ariadm/`에 둔다. 사용자 규칙의 `~/.config/<app>/credentials.json` 방식이다.

```text
~/.config/ariadm/
  signing/android-upload-key.jks
  google-play-service-account.json
  credentials.json
```

```json
{
  "android": {
    "storeFile": "~/.config/ariadm/signing/android-upload-key.jks",
    "storePassword": "...",
    "keyAlias": "ariadm-upload",
    "keyPassword": "..."
  },
  "googlePlay": { "jsonKey": "~/.config/ariadm/google-play-service-account.json" }
}
```

- 권한은 파일 600, 디렉터리 700이다
- upload key 생성은 1회 사람 작업이다: `keytool -genkeypair -v -storetype PKCS12 -keystore <경로> -alias ariadm-upload -keyalg RSA -keysize 4096 -validity 10000`
- service account는 Google Cloud 프로젝트에서 Play Developer API를 활성화하고 만든 뒤 Play Console Users and permissions에서 초대한다
- 백업은 사용자 책임이다. 잃어도 upload key는 Google이 재발급한다

### 문서

- `docs/okf/how-to/android-release.md` (How-to): 사전 준비(fastlane 설치, 키 생성, `credentials.json`, service account), 첫 업로드(Play Console 수동), 이후 release 절차, 기기 운용, 문제 해결
- 스토어 등록 양식 항목은 Play Console 안내 기준으로 안내하고 메뉴명은 특정하지 않는다. 사전 준비 항목(개인정보처리방침 URL, 그래픽 자산, 데이터 안전 등)은 식별값 없이 How-to에 직접 적는다. `docs/archive/ZetLabs.txt`는 링크하지 않는다 — 그 파일의 commit 여부와 무관하게 동작해야 한다 (제 판단)
- `docs/okf/README.md` How-to 목록에 항목을 추가한다
- `.ai/RULES.md`에 `mise run release:*` 명령 3개, `ANDROID_HOME` 필수, 서명 폴백을 적는다. `android:release`(로컬 APK)와 `release:*`(스토어 배포)를 구분해 적는다

## 출시 절차

완성 뒤 release 하나의 흐름이다.

```mermaid
graph LR
  A[1. 버전 bump commit] --> B[2. git tag-release - tag와 GitHub Release]
  B --> C[3. mise run release:publish]
  C --> D[4. Play internal 트랙]
  D --> E[5. 사람 - Play Console에서 production 승격]
```

첫 release만 다르다. `mise run release:build tag:<tag>`로 AAB를 만들고 Play Console에 수동 업로드한 뒤 스토어 등록 양식을 채운다.

## 검증

전제: `plugins/withVersionCode.js`(다른 spec)가 구현돼 있다.

1. 서명 plugin 단위 테스트 → verify: `pnpm test`, `pnpm typecheck` 통과. 주입 결과와 "속성이 없을 때 debug 폴백 유지"를 확인한다
2. `fastlane lanes`, `mise tasks ls` → verify: lane과 task가 각각 표시된다 (Ruby 4.0 + fastlane 동작 확인)
3. export 디렉터리의 toolchain → verify: 임시 디렉터리에서 비대화형으로 `mise exec -- node -v`, `pnpm -v`가 mise.toml 버전으로 나온다
4. `mise run release:build ref:<구현 commit>` → verify: AAB·APK 산출, 서명자가 upload key, versionCode가 `YYMMDDhh[0-5]` 형식, 작업 트리 `git status` 변화 없음
5. APK 실기기 기동 (사람) → verify: 기기에서 실행된다
6. 다음 release에서 `mise run release:publish validate_only:true` → verify: dry-run 통과. 첫 수동 업로드한 tag로는 확인하지 않는다 — `validate_only`도 AAB를 draft edit에 올린다
7. 다음 release에서 `mise run release:publish` → verify: Play Console `internal` 트랙에 빌드가 보인다

### 인도 단계 (제 판단)

- **1단계**: 검증 1~5까지. 전제는 `brew install fastlane`과 upload key 생성이다
- **2단계**: 검증 6~7. 전제는 사용자의 service account 준비, Play 앱 생성, 첫 수동 업로드이다
- 2단계 전제가 없으면 `upload`·`release` lane은 구현만 하고 Unverified로 표기한다

## builder에게 남기는 것

- `Fastfile`의 Ruby 구현 세부와 로그 형식
- `android/app/build.gradle` 문자열 교체의 정확한 패턴
- `apksigner` 경로 탐색, AAB versionCode 읽는 방법, 임시 디렉터리 정리 시점
- How-to 문구, `.ai/RULES.md` 반영 위치

## 위험

- Ruby 4.0 + fastlane 2.242.0을 이 프로젝트에서 아직 못 돌려봤다 → 검증 2
- (실측) `mise exec`는 trust 단계 없이 임시 디렉터리에서 동작한다. 빌드는 Gradle 캐시가 따뜻하면 약 4~5분이다. `validate_play_store_json_key`는 실패해도 lane을 멈추지 않는다 — 잘못된 키는 `supply`가 업로드 전에 멈춘다
- export 디렉터리의 첫 빌드는 `node_modules` 설치와 Gradle 설정이 추가돼 캐시가 따뜻할 때(약 4~5분)보다 길다
- 첫 AAB의 서명자가 upload key로 등록된다. 첫 업로드는 lane이 만든 AAB여야 한다
- versionCode spec의 구현이 뒤처지면 검증 4가 막힌다. versionCode spec을 먼저 구현한다. 두 spec이 `app.json` plugins·`mise.toml`·`.ai/RULES.md`를 함께 건드리므로 먼저 merge된 쪽에 맞춘다
- 같은 working tree에서 다른 Claude 세션이 작업 중이다. 구현은 격리된 worktree에서 하고 commit은 논리 단위별로 나눈다
