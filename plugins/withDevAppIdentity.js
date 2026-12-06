// dev(debug) 빌드와 prod(release·Play) 빌드를 한 기기에 함께 설치할 수 있게 한다 —
// debug buildType에 package 접미사와 이름을 붙인다. release와 Play package(com.zzizily.ariadm)는 그대로다
const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

// 주입 코드에는 versionCode, versionName " 토큰을 쓰지 말 것 —
// Expo withVersion이 두 패턴의 첫 매치 줄을 app.json 값으로 덮어쓴다 (devAppIdentityPlugin.test가 지킨다)
const DEV_APP_NAME = '[DEV]AriaDM';

const BUILD_TYPES_ANCHOR = '    buildTypes {\n';
const DEBUG_BUILD_TYPE_ANCHOR = '        debug {\n';
// 앞의 \n은 줄 시작 고정 — 더 깊은 들여쓰기의 } 줄이 부분 매치되지 않게
const DEBUG_BUILD_TYPE_END = '\n        }\n';
const DEBUG_IDENTITY = '            applicationIdSuffix ".dev"\n            versionNameSuffix "-dev"\n';

const applyDevAppIdentity = (contents) => {
  const buildTypesIndex = contents.indexOf(BUILD_TYPES_ANCHOR);
  const debugIndex = buildTypesIndex === -1 ? -1 : contents.indexOf(DEBUG_BUILD_TYPE_ANCHOR, buildTypesIndex);
  if (debugIndex === -1) {
    throw new Error('[withDevAppIdentity] build.gradle의 buildTypes에서 debug 블록을 찾지 못했습니다');
  }
  const start = debugIndex + DEBUG_BUILD_TYPE_ANCHOR.length;
  const endIndex = contents.indexOf(DEBUG_BUILD_TYPE_END, start);
  const end = endIndex === -1 ? contents.length : endIndex;
  const debugBlock = contents.slice(start, end);
  if (debugBlock.includes('applicationIdSuffix')) {
    return contents;
  }
  return contents.slice(0, start) + DEBUG_IDENTITY + debugBlock + contents.slice(end);
};

const debugStringsXml = () => `<resources>\n  <string name="app_name">${DEV_APP_NAME}</string>\n</resources>\n`;

const withDevAppIdentity = (config) => {
  config = withAppBuildGradle(config, (config) => {
    config.modResults.contents = applyDevAppIdentity(config.modResults.contents);
    return config;
  });
  // debug source set의 리소스가 main의 app_name을 덮는다 — 런처·최근 앱·알림에 [DEV]AriaDM으로 보인다
  return withDangerousMod(config, ['android', async (config) => {
    const dir = path.join(config.modRequest.platformProjectRoot, 'app', 'src', 'debug', 'res', 'values');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'strings.xml'), debugStringsXml());
    return config;
  }]);
};

module.exports = withDevAppIdentity;
module.exports.applyDevAppIdentity = applyDevAppIdentity;
module.exports.debugStringsXml = debugStringsXml;
