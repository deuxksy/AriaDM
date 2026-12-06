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

test('release 블록에 debug 서명 줄이 없으면 오류낸다', () => {
  const noDebugSigningLine = TEMPLATE.replace(
    '            signingConfig signingConfigs.debug\n            minifyEnabled',
    '            minifyEnabled',
  );
  expect(() => applyReleaseSigning(noDebugSigningLine)).toThrow(/signingConfig signingConfigs\.debug/);
});
