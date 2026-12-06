# Android 출시 가이드 (fastlane)

> **Date**: 2026-12-07
> **Type**: How-to guide
> **목적**: upload key로 서명한 AAB를 fastlane으로 빌드해 Google Play internal 트랙에 올리기까지 — 사전 준비, 첫 업로드, 이후 release 절차, 기기 운용

## 목차

- [전제 조건](#전제-조건)
- [첫 업로드](#첫-업로드)
- [이후 release 절차](#이후-release-절차)
- [스토어 메타데이터](#스토어-메타데이터)
- [기기 운용](#기기-운용)
- [문제 해결](#문제-해결)
- [출처](#출처)

## 전제 조건

| 항목 | 내용 |
| :--- | :--- |
| fastlane | `brew install fastlane` — mise registry에 fastlane이 없어 brew로 설치한다 (확인 기준일 2026-12-06: fastlane 2.242.0) |
| `ANDROID_HOME` | 셸에 export한다. brew `android-commandlinetools`이면 `export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools` — lane이 빌드와 서명 확인(`$ANDROID_HOME/build-tools/*/apksigner`)에 쓴다 |
| `JAVA_HOME` | `mise run`으로 실행하면 mise가 주입한다. `fastlane`을 직접 부를 때만 따로 export한다 |
| upload key | 1회 생성 — repo 밖 `~/.config/ariadm/`에 둔다 |
| `credentials.json` | 서명 값과 service account JSON 경로 |
| service account | Play 업로드용 — Google Play Developer API |

### upload key 생성

```bash
mkdir -p ~/.config/ariadm/signing
keytool -genkeypair -v -storetype PKCS12 \
  -keystore ~/.config/ariadm/signing/android-upload-key.jks \
  -alias ariadm-upload -keyalg RSA -keysize 4096 -validity 10000
```

- keystore 비밀번호(6자 이상)와 DN(이름·조직 등)을 묻는다. `keytool`은 JDK에 있다 — PATH에 없으면 `"$(mise where java)/bin/keytool"`
- PKCS12는 key 암호와 store 암호가 같다 (`-keypass`를 따로 주면 무시된다). `credentials.json`의 `keyPassword`에 `storePassword`와 같은 값을 넣는다
- Play App Signing을 쓰므로 이 키는 upload key다. 잃으면 Google에 재발급을 요청한다 — 백업은 본인 책임

### 자격 정보 파일

```text
~/.config/ariadm/
  signing/android-upload-key.jks
  google-play-service-account.json
  credentials.json
```

`credentials.json` 형식:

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

디렉터리는 700, 파일은 600으로 제한한다:

```bash
chmod 700 ~/.config/ariadm ~/.config/ariadm/signing
chmod 600 ~/.config/ariadm/credentials.json ~/.config/ariadm/google-play-service-account.json ~/.config/ariadm/signing/android-upload-key.jks
```

- `storeFile`·`googlePlay.jsonKey`는 절대 경로 또는 `~`로 시작해야 한다 — 상대 경로는 `fastlane/` 디렉터리 기준으로 풀린다
- 기본 경로는 `~/.config/ariadm/credentials.json`이다. 환경변수 `ARIADM_CREDENTIALS`로 다른 파일을 가리킬 수 있다
- 키·비밀번호·service account JSON은 repo 밖에만 둔다 — repo는 public이다

### service account 준비

1. Google Cloud 프로젝트에서 Google Play Developer API를 활성화한다
2. service account를 만들고 JSON key를 발급받아 `~/.config/ariadm/google-play-service-account.json`으로 저장한다
   - 키 생성이 `iam.disableServiceAccountKeyCreation`으로 막히면 조직 정책 페이지(`https://console.cloud.google.com/iam-admin/orgpolicies`)에서 프로젝트 단위로 상위 정책을 재정의해 잠깐 해제하고, 키를 만든 뒤 다시 적용한다. 2024-05-03 이후 생성 조직은 이 제약이 기본 적용된다
3. Play Console의 개발자 계정 화면에서 service account 이메일을 초대하고 앱 권한(테스트 트랙에 앱 출시)을 부여한다 — 사용자 및 권한 페이지(`https://play.google.com/console/users-and-permissions`)의 새 사용자 초대. 초대 전이나 반영 전에는 `The caller does not have permission`으로 거절된다(2026-12-07 실측: 초대 뒤 수분 안에 반영). API 설정 절차는 [Google Play Developer API 시작하기](https://developers.google.com/android-publisher/getting_started) 기준

## 첫 업로드

첫 release도 lane으로 올린다. service account에 앱 권한이 있으면 빌드 0개인 앱에도 `release:upload`가 동작한다(2026-12-07 실측 — Play Console 수동 업로드는 필요 없다).

1. **앱 생성** — Play Console에서 앱 이름·기본 언어·앱 유형(무료/유료)을 지정한다. 신규 앱은 Play App Signing이 기본이다 — Google이 app signing key를 관리하고 로컬에는 upload key만 둔다
2. **AAB 빌드** — tag를 만든 뒤(`git:tag-release` — `v<version>` annotated tag와 GitHub Release를 만드는 작업, 수동이면 `git tag -a v<version>`) `mise run release:build tag:<tag>`. 산출물은 `build/releases/<tag>/app-release.aab`
3. **업로드** — `mise run release:upload tag:<tag>`. 첫 AAB의 서명자(upload key)가 이 앱의 upload key로 등록된다 — 다른 키로 서명한 AAB를 먼저 올리지 않는다. lane은 테스터를 등록하지 않는다 — 테스터는 Play Console의 내부 테스트 > 테스터 탭에서 이메일 목록으로 추가한다. 스토어 문구·이미지는 `mise run release:metadata`로 올린다
4. **스토어 등록 양식** — 항목·화면은 Play Console 안내 기준. 미리 준비할 것: 개인정보처리방침 URL(공개 접근 가능), 그래픽 자산(app icon 512×512, feature graphic 1024×500), 데이터 안전(Data safety) 설문, 앱 설명·스크린샷, 콘텐츠 등급·타겟층 설문, 광고 선언, 연락처
5. **업로드 경로 확인** — 올린 tag와 같은 AAB는 versionCode가 같아 lane으로 다시 올릴 수 없다(`validate_only:true`도 AAB를 Play의 draft edit에 올린다). 확인은 다음 release에서 한다
   - `mise run release:publish validate_only:true`로 흐름을 본 뒤 `mise run release:publish`를 실행한다
   - 아직 미실측(2026-12-07 기준): dry-run의 Play 반영 여부, 같은 tag 재업로드 거절 동작, lane 산출 APK의 실기기 부팅

## 이후 release 절차

1. **버전 bump** — `package.json`의 `version`을 올린 commit (현행 절차)
2. **tag·GitHub Release** — `git:tag-release`로 `v<version>` annotated tag와 Release notes를 만든다 (수동이면 `git tag -a v<version>`)
3. **빌드·업로드** — `mise run release:publish`
4. **production 출시** — 앱이 초안 상태(첫 심사 통과 전)면 `mise run release:upload tag:<tag> track:production release_status:draft`로 프로덕션 트랙에 draft 출시를 만든 뒤 Play Console에서 검토를 제출한다. 2026-12-07 실측: 초안 상태에서 `completed`는 `Only releases with status draft may be created on draft app`으로 거절되고, `draft`는 올라간다. 심사를 통과한 뒤에는 `release_status:` 없이 올리는지 아직 실측하지 못했다. Play Console에서 internal 트랙 빌드를 승격해도 된다

3단계 메모:

- `tag:`를 생략하면 `package.json`의 version으로 `v<version>` tag를 찾는다. HEAD가 tag 뒤의 docs-only commit이어도 tag 시점 소스를 빌드한다
- 빌드는 `git archive`로 tag 소스를 repo 밖 임시 디렉터리에 꺼내 한다 — 작업 트리(`android/`, `node_modules`)는 건드리지 않는다
- Gradle 캐시가 따뜻하면 약 4~5분(기준 머신 기준). 새 기계의 첫 빌드는 더 길다
- 산출물 `build/releases/<tag>/` — `app-release.aab`, `app-release.apk`, `output-metadata.json` (`build/`은 gitignore 대상)
- 서명과 versionCode 확인은 APK로 한다 — 서명은 `apksigner`, versionCode는 APK 옆의 `output-metadata.json`(AAB 옆에는 없다). Play에 올라가는 AAB는 같은 빌드의 산출물이고 따로 검증하지 않는다
- 분리 실행: `mise run release:build tag:<tag>` → `mise run release:upload tag:<tag>`. 트랙은 기본 `internal`이고 `track:<track>`으로 바꾼다. 이미 올라간 빌드를 다른 트랙으로 옮길 때는 `mise run release:upload tag:<tag> promote_from:<트랙> version_code:<versionCode>`를 쓴다. tag 전 검증은 `mise run release:build ref:<commit>` — `upload`·`publish`는 `ref:`를 받지 않는다
- 업로드 전에 흐름을 확인하려면 `validate_only:true` dry-run — [문제 해결](#문제-해결) 참고

## 스토어 메타데이터

스토어 등록정보(앱 이름·설명·아이콘·그래픽 이미지·스크린샷)는 `fastlane/metadata/android/`에 두고 `mise run release:metadata`로 올린다. 빌드는 올리지 않는다.

```text
fastlane/metadata/android/
  en-US/
    title.txt, short_description.txt, full_description.txt, changelogs/default.txt
    images/icon.png, images/featureGraphic.png
    images/phoneScreenshots/*.png
  ko-KR/, zh-CN/, ja-JP/   같은 구조
```

- 언어 폴더는 Play locale 코드다. 아이콘과 그래픽 이미지는 지역화 대상이 아니라서 `en-US/images/`에만 둔다
- 규격: 앱 아이콘 512×512 32비트 PNG(알파 있음, 1MB 이하), 그래픽 이미지 1024×500 JPEG 또는 24비트 PNG(알파 없음), 스크린샷은 각 변 320~3,840px이고 긴 변이 짧은 변의 2배 이하, 2장 이상 (확인 기준일 2026-12-07)
- `__tests__/storeMetadata.test.js`(`pnpm test`)가 글자 수(앱 이름 30자, 간단한 설명 80자, 자세한 설명 4,000자)와 이미지 규격을 검증한다
- 흐름만 확인하려면 `mise run release:metadata validate_only:true`
- release 인자 없이 실행하면 트랙(기본 `internal`)의 최신 빌드에 붙여 올린다. 다른 빌드나 트랙은 `version_code:<n>`, `track:<track>`으로 지정한다
- 출시 노트는 언어별 `changelogs/default.txt`(500자 이내)에 쓰고 release마다 갱신한다 — 한국어, 영어, 중국어, 일본어 순으로 관리한다. GitHub Release notes와는 별개다. 초안 상태 앱의 프로덕션 draft에 넣을 때는 `mise run release:metadata track:production version_code:<n>`
- supply는 로컬에 없는 스크린샷을 Play에서 지운다(기본 동작). 스크린샷을 유지하려면 로컬 폴더에 파일을 남겨 둔다

## 기기 운용

dev 앱과 prod 앱은 package가 달라 한 기기에 함께 설치된다. 같은 package에서는 서명이 같아야 교체 설치된다 (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`).

| 설치본 | package | 서명 |
| :--- | :--- | :--- |
| dev 빌드 — `pnpm android` (debug) | `com.zzizily.ariadm.dev`, 이름 `[DEV]AriaDM`, versionName에 `-dev` | debug key |
| 로컬 release — `mise run android:release`·`android:bundle` | `com.zzizily.ariadm` | debug key |
| `release:build` 산출 APK (`app-release.apk`) | `com.zzizily.ariadm` | upload key |
| Play 설치본 | `com.zzizily.ariadm` | app signing key (Play App Signing, Google 관리) |

- dev 앱의 접미사는 `plugins/withDevAppIdentity.js`가 debug buildType에 넣는다. plugin이나 `app.json`을 바꾼 뒤 `mise run android:prebuild` 1회가 필요하다 — `pnpm android`는 `android/`가 있으면 prebuild를 건너뛴다
- 같은 package에서 서명이 다른 조합(로컬 release ↔ lane APK ↔ Play 설치본)은 uninstall이 먼저다. lane APK끼리와 Play 업데이트는 교체 설치된다
- 접미사 적용 전에 설치된 dev 앱은 package가 `com.zzizily.ariadm`이다. Play 앱을 설치하려면 `adb uninstall com.zzizily.ariadm` 1회가 필요하다 — 프로필·설정이 사라지므로 접속 정보를 미리 옮겨 두고, 새 dev 앱(`[DEV]AriaDM`)에 다시 입력한다
- lane APK 설치: `adb install build/releases/<tag>/app-release.apk`
- 설치된 빌드 확인: `adb shell dumpsys package com.zzizily.ariadm.dev | grep versionName`

## 문제 해결

lane은 원인을 `[접두] 메시지` 형태로 출력하고 즉시 멈춘다. 대부분은 빌드 전 preflight에서 걸리고, `[서명 오류]`·`[versionCode 오류]`는 빌드 뒤 산출물 확인에서 걸린다 — build lane에서는 둘 다 산출물을 `build/releases/`로 옮기기 전이다. `[서명 오류]`는 `upload` lane도 이미 복사된 산출물에 대해 낸다.

| 출력 | 원인 | 조치 |
| :--- | :--- | :--- |
| `[서명 오류] app-release.apk이(가) Android Debug 인증서로 서명되었다` | tag 시점 소스에 서명 plugin(`plugins/withAndroidReleaseSigning.js`)이 없다(plugin 추가 전의 옛 tag), 또는 `storeFile`이 debug keystore를 가리킨다 | 서명 plugin이 들어간 tag를 쓴다. `storeFile`이 upload key를 가리키는지 확인한다 |
| `[versionCode 오류] <경로>: <값>` | tag 시점 소스에 versionCode plugin(`plugins/withVersionCode.js`)이 없다 | versionCode plugin이 들어간 tag를 쓴다 |
| `[환경 없음] ANDROID_HOME` | `ANDROID_HOME`이 export되지 않았다 | [전제 조건](#전제-조건)대로 export |
| `[환경 없음] JAVA_HOME` | `mise run` 없이 `fastlane`을 직접 불렀다 — `build`·`upload` lane이 apksigner(Java)에 쓴다 | `mise run release:*`로 실행 |
| `[환경 없음] ANDROID_HOME/build-tools 아래에 안정 버전 apksigner를 찾을 수 없습니다` | `$ANDROID_HOME/build-tools/`에 안정 버전(점으로 이어진 이름)이 없다 — `-rc`·`-preview`는 후보에서 제외된다 | `sdkmanager`로 안정 버전 build-tools를 설치한다 |
| `[tag 없음] <ref>` | tag(또는 ref)가 없다 | `git:tag-release`(`v<version>` annotated tag와 GitHub Release를 만드는 작업, 수동이면 `git tag -a v<version>`) 뒤 다시 실행, tag명 확인 |
| `[tag 없음] <tag> — tag가 아닙니다(refs/tags에 없음)` | `upload`·`publish`에 tag가 아닌 값(branch명 등)을 넘겼다 — 둘은 `refs/tags/`에 있는 tag만 받는다 | tag를 만든 뒤 tag명을 확인한다 |
| `[자격 정보 없음] <경로>` | `credentials.json`이 없다 | [자격 정보 파일](#자격-정보-파일)대로 만든다 |
| `[자격 정보 오류] <경로>` | `credentials.json`을 JSON으로 파싱할 수 없다 | JSON 문법 확인 |
| `[자격 정보 부족] <키 목록>` | `android` 키 또는 `googlePlay.jsonKey`가 비어 있다 | 빠진 값을 채운다 |
| `[자격 정보 부족] googlePlay.jsonKey 파일이 없다: <경로>` | service account JSON 경로가 틀리다 | 절대 경로 또는 `~` 경로인지, 파일이 있는지 확인 |
| `[산출물 없음] <디렉터리> — <파일>` | `release:upload`인데 해당 tag 빌드 산출물이 없다 | `mise run release:build tag:<tag>` 먼저 |
| `[ref 불가] ref는 release:build 전용이다: <ref>` | `upload`·`publish`에 `ref:`를 넘겼다 | `tag:`를 쓴다 |
| `Google Api Error: Invalid request - The caller does not have permission` | service account가 Play Console에 초대되지 않았거나 앱 권한이 없다 | [service account 준비](#service-account-준비)대로 초대하고 몇 분 뒤 다시 실행한다 |
| `Could not find release for version code '' to update changelog` | supply 2.242가 빌드 없이 메타데이터만 올릴 때 release를 찾을 `version_code`를 요구한다 | `supply`를 직접 부르지 않고 `mise run release:metadata`를 쓴다 — lane이 트랙의 최신 빌드 번호를 넘긴다 |
| `Only releases with status draft may be created on draft app` | 초안 상태 앱(첫 심사 통과 전)의 프로덕션 트랙에 `completed` 출시를 만들려 했다 | `release_status:draft`를 붙여 올리고 Play Console에서 검토를 제출한다 |
| `Version code <n> has already been used` | 이미 올라간 빌드를 다시 올렸다 | `promote_from:<트랙> version_code:<n>`으로 트랙을 옮긴다 |
| `A change was made to the application outside of this Edit, please create a new edit` | lane이 edit를 연 뒤 Play Console 등에서 앱이 변경됐다 | Console 작업을 멈추고 다시 실행한다(2026-12-07 실측: 재실행으로 성공) |

### Could not establish a connection to Google Play Store

service account key가 잘못됐다. `validate_play_store_json_key`는 실패해도 lane을 멈추지 않고 오류 로그만 남긴다. lane은 이어지는 `supply` 단계에서 업로드 전에 멈춘다 — 아무것도 올라가지 않는다. `googlePlay.jsonKey`가 가리키는 파일과 Play Console의 service account 권한을 확인한다.

### `--verbose`로 upload lane을 돌리지 않는다

`--verbose`면 fastlane이 Google API client 객체를 그대로 출력하는데 service account 서명 key 객체가 포함될 수 있다. `release:upload`·`release:publish`에는 `--verbose`를 붙이지 않는다.

### 전체 흐름 dry-run

`mise run release:publish validate_only:true` — 빌드는 실제로 돌리고 업로드는 검증만 한다. AAB는 Play의 draft edit에 올라가고 commit되지 않으므로 Play Console에 반영되는 것이 없다. Play에 반영되지 않는다는 점은 2단계 실측에서 확인한다. 빌드 산출물이 이미 있으면 `mise run release:upload tag:<tag> validate_only:true`로 업로드 경로만 확인한다.

### 기타

- lane 실행마다 `fastlane/report.xml`이 남는다 — gitignore 대상이라 무시한다. `fastlane/README.md`는 생성되지 않는다
- Gradle 경고 `Deprecated Gradle features were used in this build, making it incompatible with Gradle 10.`은 template·plugin에서 오는 정보성 경고다 — 빌드는 성공한다

## 출처

- [React Native — Publishing to Google Play Store (signed-apk-android)](https://reactnative.dev/docs/signed-apk-android)
- [fastlane — supply](https://docs.fastlane.tools/actions/supply/)
- [Google Play Console Help — Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)
- [Google Play Developer API — Getting Started](https://developers.google.com/android-publisher/getting_started)
