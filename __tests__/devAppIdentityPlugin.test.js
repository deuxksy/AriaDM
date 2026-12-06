const { applyDevAppIdentity, debugStringsXml } = require('../plugins/withDevAppIdentity');

// Expo 57 template android/app/build.gradle 의 buildTypes 부분만 남긴 축약본
const TEMPLATE = [
  'android {',
  '    buildTypes {',
  '        debug {',
  '            signingConfig signingConfigs.debug',
  '        }',
  '        release {',
  '            signingConfig signingConfigs.debug',
  '            minifyEnabled enableMinifyInReleaseBuilds',
  '        }',
  '    }',
  '}',
  '',
].join('\n');
const debugBlockOf = (c) => c.split('    buildTypes {')[1].split('        release {')[0];
const releaseBlockOf = (c) => c.split('    buildTypes {')[1].split('        release {')[1];

test('debug buildType에 package 접미사와 versionName 접미사를 넣는다', () => {
  const block = debugBlockOf(applyDevAppIdentity(TEMPLATE));
  expect(block).toContain('applicationIdSuffix ".dev"');
  expect(block).toContain('versionNameSuffix "-dev"');
});

test('release buildType과 debug 서명 설정은 그대로 둔다', () => {
  const out = applyDevAppIdentity(TEMPLATE);
  expect(releaseBlockOf(out)).toBe(releaseBlockOf(TEMPLATE));
  expect(debugBlockOf(out)).toContain('signingConfig signingConfigs.debug');
});

test('두 번 적용해도 결과가 같다', () => {
  const once = applyDevAppIdentity(TEMPLATE);
  expect(applyDevAppIdentity(once)).toBe(once);
});

test('주입 코드에는 Expo가 되돌리는 토큰이 없다', () => {
  const templateLines = TEMPLATE.split('\n');
  const added = applyDevAppIdentity(TEMPLATE).split('\n').filter((line) => !templateLines.includes(line));
  expect(added.join('\n')).not.toContain('versionCode');
  expect(added.join('\n')).not.toContain('versionName "');
});

test('debug 블록을 못 찾으면 오류낸다', () => {
  expect(() => applyDevAppIdentity(TEMPLATE.replace('        debug {\n', '        trial {\n'))).toThrow(/debug/);
  expect(() => applyDevAppIdentity(TEMPLATE.replace('    buildTypes {\n', ''))).toThrow(/debug/);
});

test('debug 앱 이름은 [DEV]AriaDM이고 main의 app_name을 덮는 resources 파일이다', () => {
  const xml = debugStringsXml();
  expect(xml).toContain('<string name="app_name">[DEV]AriaDM</string>');
  expect(xml.trim().startsWith('<resources>')).toBe(true);
  expect(xml.trim().endsWith('</resources>')).toBe(true);
});
