const fs = require('fs');
const path = require('path');

const METADATA = path.join(__dirname, '..', 'fastlane', 'metadata', 'android');
const LOCALES = ['en-US', 'ko-KR', 'zh-CN', 'ja-JP'];
// Play 스토어 등록정보 글자 수 제한
const LIMIT = { title: 30, short_description: 80, full_description: 4000 };

const read = (locale, name) => fs.readFileSync(path.join(METADATA, locale, `${name}.txt`), 'utf8');
const length = (text) => Array.from(text.trim()).length;

describe('fastlane 스토어 메타데이터', () => {
  test.each(LOCALES)('%s: 세 텍스트 파일이 있고 Play 글자 수 제한 안에 든다', (locale) => {
    Object.keys(LIMIT).forEach((name) => {
      const text = read(locale, name);
      expect(text.trim().length).toBeGreaterThan(0);
      expect(length(text)).toBeLessThanOrEqual(LIMIT[name]);
    });
  });

  test('앱 이름은 모든 언어에서 AriaDM으로 시작한다', () => {
    LOCALES.forEach((locale) => expect(read(locale, 'title').trim().startsWith('AriaDM')).toBe(true));
  });
});
