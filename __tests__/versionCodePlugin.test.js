const withVersionCode = require('../plugins/withVersionCode');
const { AndroidConfig } = require('expo/config-plugins');
const { applyBuildTimeVersionCode } = withVersionCode;
const ExpoVersion = AndroidConfig.Version;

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

test('Expo prebuild(setVersionCode/setVersionName)가 행을 app.json 값으로 되돌린 뒤에도 계산식으로 복원된다', () => {
  const once = applyBuildTimeVersionCode(TEMPLATE);
  let reverted = ExpoVersion.setVersionCode({ android: { versionCode: 1 } }, once);
  reverted = ExpoVersion.setVersionName({ version: '0.3.1' }, reverted);
  expect(applyBuildTimeVersionCode(reverted)).toBe(once);
});

test('anchor를 못 찾으면 오류낸다', () => {
  expect(() => applyBuildTimeVersionCode(TEMPLATE.replace('        versionCode 1\n', ''))).toThrow(/versionCode/);
  expect(() => applyBuildTimeVersionCode(TEMPLATE.replace('\nandroid {', '\nandroidites {'))).toThrow(/android/);
});
