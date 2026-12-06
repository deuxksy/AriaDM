# AriaDM 공통 규칙

## 스택

- Expo SDK 57 (expo ~57.0.15), React Native New Architecture, TypeScript strict
- SDK 버전은 `mise.toml` 고정 (node 24·pnpm 12·java 21) — enter hook이 `git pull --ff-only` 자동 실행
- Expo는 버전 간 변경이 크다 — 코드 작성 전 https://docs.expo.dev/versions/v57.0.0/ 버전별 문서를 확인한다

## 명령어 (pnpm만 사용 — npm/yarn 금지)

- `pnpm start` / `pnpm android` / `pnpm ios` — Metro 및 앱 실행
- `pnpm typecheck` — tsc --noEmit. `app/**`에 route 추가 후 새 경로를 못 찾으면 `pnpm start`를 1회 실행 — typed routes(`.expo/types/router.d.ts`)는 dev server만 재생성
- `pnpm test` — 단위 테스트 (jest-expo, jest 29 고정 — jest-expo 57 호환)
- `pnpm it:docker` — docker aria2 통합 테스트 (자동 기동/정리)
- `pnpm it:heritage` — 운영 서버에서 다운로드를 추가·제어하고 패턴으로 파일·대기열 항목을 정리한다. 운영 테스트를 요청받은 경우 실행한다. secret은 SSH로 런타임 조회한다.
- `maestro test .maestro/` — UI E2E (Maestro CLI). 에뮬레이터/실기기 dev build + docker aria2 기동 필요, 상세는 `docs/okf/how-to/dev-guide.md` E2E 섹션

## 구조

- `app/` — expo-router 라우팅
- `core/` — rpc(aria2 JSON-RPC)·notifications·iap
- `features/` — 기능별 로직 (profiles, downloads, new-download, settings)
- `shared/` — format·base64·i18n(ko/en/zh/ja)·theme(팔레트)·ThemeContext(공급)·ConnChip
- `plugins/` — Expo config plugin (네이티브 빌드 설정의 Single Source of Truth)
- `scripts/` — 테스트 보조 스크립트 · `docker/` — 통합 테스트 인프라 · `__tests__/` — 단위·통합 테스트 · `.maestro/` — UI E2E 플로우
- `website/` — 랜딩 페이지 (순수 HTML/CSS/JS · GitHub Pages `ariadm.zzizily.com` · 배포 `.github/workflows/website.yml`)

## iOS 빌드 (무료 Personal Team 서명)

- `aps-environment` entitlement 금지 — 무료 팀은 Push Notifications capability 미지원, `plugins/withNoApsEnvironment.js`가 제거
- `ENABLE_USER_SCRIPT_SANDBOXING=NO` 필수 — react-native-xcode.sh가 앱 번들에 ip.txt를 기록하는데 샌드박싱이 이를 거부해 빌드 실패 (`plugins/withDevSigning.js`)
- DEVELOPMENT_TEAM 등 네이티브 설정 변경은 반드시 `plugins/`의 config plugin으로 — `expo prebuild --clean`이 pbxproj를 재생성하므로 Xcode UI 직접 수정은 휘발된다
- `ios/`·`android/`는 gitignore — 없으면 `pnpm exec expo prebuild`로 재생성, 커밋 금지

## Android 빌드 (로컬)

- release: `mise run android:release` (prebuild → `assembleRelease`, mise가 `JAVA_HOME` 주입) — 산출물 `android/app/build/outputs/apk/release/app-release.apk`. mise 없이는 `JAVA_HOME=$(mise where java) android/gradlew -p android assembleRelease` (macOS `java_home`은 mise JDK 미인식 — temurin-17로 폴백)
- versionCode는 빌드 시각(KST) 기준 `YYMMDDhh`×10 + 분/10으로 자동 부여(`plugins/withVersionCode.js`) — 수동 bump 금지. plugin 반영·versionName 동기화는 `mise run android:prebuild` 필요
- AAB 로컬 빌드: `mise run android:bundle` (prebuild → `bundleRelease`) — 산출물 `android/app/build/outputs/bundle/release/app-release.aab`. upload key를 주입하지 않아 debug 서명이므로 Play에 올리지 않는다 — 스토어용은 아래 `release:*`
- `pnpm android`(`expo run:android`)는 `android/`가 있으면 prebuild를 건너뛴다 — `app.json`·plugin을 바꾼 뒤 `mise run android:prebuild` 1회 필수(없으면 옛 설정으로 빌드)
- dev 빌드(`pnpm android`, debug)는 package `com.zzizily.ariadm.dev`·이름 `[DEV]AriaDM`으로 설치된다(`plugins/withDevAppIdentity.js`) — prod(`com.zzizily.ariadm`, release·Play)와 한 기기에 함께 설치 가능. `.maestro/`의 appId도 `.dev`
- `org.gradle.configuration-cache`는 켜지 않는다 — versionCode가 configuration 시점에 고정돼 cache를 재사용하면 옛 번호가 APK에 남는다
- SDK 57은 `expo prebuild`가 기본으로 `android/`를 지우고 재생성한다 — `local.properties`·빌드 캐시가 사라지고 `android/` symlink도 실제 디렉터리로 바뀐다. 기존 폴더에 변경만 적용하려면 `--no-clean`(`mise run android:prebuild`). 재생성했으면 빌드 전 `android/local.properties`의 `sdk.dir=/opt/homebrew/share/android-commandlinetools`(brew) 재확인
- NDK 빌드 실패 `CXX1101) NDK ... did not have a source.properties file` — ndk 디렉토리가 비어 있는 것. `sdkmanager --install "ndk;27.1.12297006"`로 재설치
- Expo 57은 app.json `usesCleartextTraffic` 키 미지원(조용히 무시) — http RPC 허용은 `plugins/withCleartextHttp.js`가 manifest에 주입

## Android 출시 (fastlane)

- `mise run release:build [tag:<tag> | ref:<commit>]` — tag 시점 소스를 upload key로 서명해 AAB·APK 빌드. 산출물 `build/releases/<tag>/`(`app-release.aab`·`app-release.apk`·`output-metadata.json`)
- `mise run release:upload tag:<tag> [track:<track>] [release_status:draft] [validate_only:true]` — 산출 AAB를 Play 트랙(기본 internal)에 업로드. 초안 상태 앱의 프로덕션 트랙은 `release_status:draft`여야 한다. 이미 올린 빌드를 다른 트랙으로 옮길 때는 `promote_from:<track> version_code:<n>`. `mise run release:metadata [validate_only:true]` — 스토어 등록정보(텍스트·이미지·출시 노트)를 Play에 업로드, 빌드 없음. `mise run release:publish [tag:<tag>]` — build 뒤 upload. `tag:` 생략 시 `v<package.json version>`
- `android:release`·`android:bundle`은 로컬 산출물(debug 서명), `release:*`은 스토어 배포(upload 서명) — 역할이 다르다
- `ANDROID_HOME`을 먼저 export한다(brew: `/opt/homebrew/share/android-commandlinetools`). `JAVA_HOME`은 mise가 주입한다
- 서명은 `plugins/withAndroidReleaseSigning.js`가 주입한다 — `ARIADM_UPLOAD_*` 속성이 없으면 debug 서명으로 돌아간다. 자격 정보는 repo 밖 `~/.config/ariadm/credentials.json`에만 둔다
- 절차(키 생성·첫 업로드·스토어 메타데이터·release 흐름·문제 해결)는 `docs/okf/how-to/android-release.md`([Android 출시 가이드](../docs/okf/how-to/android-release.md)) 참고 — 여기 적지 않는다

## 컨벤션

- 주석·커밋 메시지 한국어, Conventional Commits (type은 영어, 설명은 한국어)
- Git 인덱스 잠금 오류가 나면 `git rev-parse --git-path index.lock`으로 경로를 확인한다. Git 작업이 끝났고 잠금 파일만 남아 있을 때 제거한다.
- secret은 repo에 커밋 금지. `.env.example`은 로컬 통합 테스트 변수 예시다. 앱의 RPC secret은 SecureStore에 저장한다.
- 통합 테스트 secret(`it-secret`)은 docker-compose 고정 테스트 값으로 유일한 예외
- 커밋 전 secret 스캔: `gitleaks git --staged --redact` (설정 `.gitleaks.toml`)
- Jest에서 react-native-mmkv(Nitro) 네이티브 부재 — `jest.setup.js`가 전역 인메모리 mock 제공(삭제 API는 v4 기준 `remove`, `delete` 아님). store를 import하는 테스트는 이 mock 위에서 동작

## 문서

- 사람용 문서는 `docs/okf/` (Diátaxis), AI 에이전트 산출물은 `docs/superpowers/`
