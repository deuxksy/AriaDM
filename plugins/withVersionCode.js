// versionCode는 스토어 업로드마다 증가해야 한다 — 빌드 시각(KST) 기준 YYMMDDhh + 10분 구간(0-5)으로 자동 부여
// Play 한도(2,100,000,000) 때문에 분은 한 자리(분/10)로 줄였고, debug 빌드에도 같은 번호를 줘 dev(1) ↔ release 교차 설치 시 downgrade 실패를 막는다
const { withAppBuildGradle } = require('expo/config-plugins');

const HELPER_NAME = 'buildTimeVersionCode';

// prebuild마다 Expo가 파일의 첫 `versionCode.*`·`versionName ".*"` 줄을 app.json 값으로 되돌린다 — 이 블록에 그 토큰을 쓰면 안 된다
const HELPER = [
  '// 빌드 시각(KST) 기반 버전 코드 — plugins/withVersionCode.js 가 주입한다 (수동 수정 금지)',
  `def ${HELPER_NAME} = {`,
  "    def kst = Calendar.getInstance(TimeZone.getTimeZone('Asia/Seoul'))",
  "    String.format(Locale.ROOT, '%ty%tm%td%tH', kst, kst, kst, kst).toInteger() * 10 + kst.get(Calendar.MINUTE).intdiv(10)",
  '}()',
].join('\n');

const applyBuildTimeVersionCode = (contents) => {
  let out = contents;
  if (!/^android \{$/m.test(out)) {
    throw new Error('[withVersionCode] android/app/build.gradle에서 `android {` 블록을 찾지 못했습니다 — Expo 템플릿이 바뀌었는지 확인하세요');
  }
  if (!out.includes(`def ${HELPER_NAME} =`)) {
    out = out.replace(/^android \{$/m, `${HELPER}\n\n$&`);
  }
  const versionCodeLine = /^([ \t]*)versionCode[ \t]+(?:\d+|buildTimeVersionCode)[ \t]*$/m;
  if (!versionCodeLine.test(out)) {
    throw new Error('[withVersionCode] android/app/build.gradle의 defaultConfig에서 versionCode 행을 찾지 못했습니다 — Expo 템플릿이 바뀌었는지 확인하세요');
  }
  return out.replace(versionCodeLine, `$1versionCode ${HELPER_NAME}`);
};

const withVersionCode = (config) => {
  return withAppBuildGradle(config, (config) => {
    config.modResults.contents = applyBuildTimeVersionCode(config.modResults.contents);
    return config;
  });
};

module.exports = withVersionCode;
module.exports.applyBuildTimeVersionCode = applyBuildTimeVersionCode;
