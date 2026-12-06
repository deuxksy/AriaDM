// 스토어 배포용 upload key 서명을 prebuild 뒤에도 유지 — android/는 prebuild마다 재생성되어 손수 고친 서명 설정이 사라진다
// ARIADM_UPLOAD_* gradle 속성이 없는 dev 환경은 debug 서명으로 돌아가서 빌드가 깨지지 않는다
const { withAppBuildGradle } = require('expo/config-plugins');

// 주입 코드에는 versionCode, versionName " 토큰을 쓰지 말 것 —
// Expo withVersion이 두 패턴의 첫 매치 줄을 app.json 값으로 덮어쓴다 (releaseSigningPlugin.test가 지킨다)
const RELEASE_SIGNING_CONFIG = `        release {
            if (project.hasProperty('ARIADM_UPLOAD_STORE_FILE')) {
                storeFile file(ARIADM_UPLOAD_STORE_FILE)
                storePassword ARIADM_UPLOAD_STORE_PASSWORD
                keyAlias ARIADM_UPLOAD_KEY_ALIAS
                keyPassword ARIADM_UPLOAD_KEY_PASSWORD
            }
        }
`;

const RELEASE_BUILD_TYPE_SIGNING = `            if (project.hasProperty('ARIADM_UPLOAD_STORE_FILE')) {
                signingConfig signingConfigs.release
            } else {
                signingConfig signingConfigs.debug
            }
`;

const SIGNING_CONFIGS_ANCHOR = '    signingConfigs {\n';
const BUILD_TYPES_ANCHOR = '    buildTypes {\n';
const RELEASE_BUILD_TYPE_ANCHOR = '        release {\n';
// 앞의 \n은 줄 시작 고정 — 더 깊은 들여쓰기의 } 줄이 부분 매치되지 않게
const RELEASE_BUILD_TYPE_END = '\n        }\n';
const DEBUG_SIGNING_LINE = '            signingConfig signingConfigs.debug\n';

const injectReleaseSigningConfig = (contents) => {
  if (contents.includes('storeFile file(ARIADM_UPLOAD_STORE_FILE)')) {
    return contents;
  }
  const index = contents.indexOf(SIGNING_CONFIGS_ANCHOR);
  if (index === -1) {
    throw new Error('[withAndroidReleaseSigning] build.gradle에서 signingConfigs 블록을 찾지 못했습니다');
  }
  const at = index + SIGNING_CONFIGS_ANCHOR.length;
  return contents.slice(0, at) + RELEASE_SIGNING_CONFIG + contents.slice(at);
};

const injectReleaseBuildTypeBranch = (contents) => {
  // buildTypes 이후만 찾는다 — injectReleaseSigningConfig가 넣는 release 블록과 이름이 같다
  const buildTypesIndex = contents.indexOf(BUILD_TYPES_ANCHOR);
  const releaseIndex = buildTypesIndex === -1 ? -1 : contents.indexOf(RELEASE_BUILD_TYPE_ANCHOR, buildTypesIndex);
  if (releaseIndex === -1) {
    throw new Error('[withAndroidReleaseSigning] build.gradle의 buildTypes에서 release 블록을 찾지 못했습니다');
  }
  const start = releaseIndex + RELEASE_BUILD_TYPE_ANCHOR.length;
  const endIndex = contents.indexOf(RELEASE_BUILD_TYPE_END, start);
  const end = endIndex === -1 ? contents.length : endIndex;
  const releaseBlock = contents.slice(start, end);
  if (releaseBlock.includes('signingConfig signingConfigs.release')) {
    return contents;
  }
  if (!releaseBlock.includes(DEBUG_SIGNING_LINE)) {
    throw new Error('[withAndroidReleaseSigning] buildTypes의 release 블록에서 signingConfig signingConfigs.debug 줄을 찾지 못했습니다');
  }
  return (
    contents.slice(0, start) + releaseBlock.replace(DEBUG_SIGNING_LINE, RELEASE_BUILD_TYPE_SIGNING) + contents.slice(end)
  );
};

const applyReleaseSigning = (contents) => injectReleaseBuildTypeBranch(injectReleaseSigningConfig(contents));

const withAndroidReleaseSigning = (config) => {
  // SDK 57은 modResults가 { path, contents, language } 객체 — 문자열로 통째로 바꾸면 prebuild가 실패한다
  return withAppBuildGradle(config, (config) => {
    config.modResults.contents = applyReleaseSigning(config.modResults.contents);
    return config;
  });
};

module.exports = withAndroidReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
