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

  test.each(LOCALES)('%s: 출시 노트가 있고 500자 이내다', (locale) => {
    const notes = read(locale, 'changelogs/default');
    expect(notes.trim().length).toBeGreaterThan(0);
    expect(length(notes)).toBeLessThanOrEqual(500);
  });
});

// PNG 헤더(IHDR)에서 폭·높이·색상 유형(2=RGB, 6=RGBA)과 파일 크기를 읽는다
const pngInfo = (file) => {
  const buf = fs.readFileSync(file);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25], size: buf.length };
};

describe('fastlane 스토어 이미지', () => {
  const image = (locale, name) => path.join(METADATA, locale, 'images', name);

  test('앱 아이콘은 512x512, 알파 채널(RGBA)이 있고 1MB 이하다', () => {
    const icon = pngInfo(image('en-US', 'icon.png'));
    expect([icon.width, icon.height]).toEqual([512, 512]);
    expect(icon.colorType).toBe(6);
    expect(icon.size).toBeLessThanOrEqual(1024 * 1024);
  });

  test('그래픽 이미지는 1024x500, 알파 없음(RGB)이다', () => {
    const graphic = pngInfo(image('en-US', 'featureGraphic.png'));
    expect([graphic.width, graphic.height]).toEqual([1024, 500]);
    expect(graphic.colorType).toBe(2);
  });

  test.each(LOCALES)('%s: 휴대전화 스크린샷이 2장 이상이고 각 변 320~3840px, 긴 변이 짧은 변의 2배 이하, 알파 없음', (locale) => {
    const dir = path.join(METADATA, locale, 'images', 'phoneScreenshots');
    const files = fs.readdirSync(dir).filter((name) => name.endsWith('.png'));
    expect(files.length).toBeGreaterThanOrEqual(2);
    files.forEach((name) => {
      const shot = pngInfo(path.join(dir, name));
      const [short, long] = [shot.width, shot.height].sort((a, b) => a - b);
      expect(short).toBeGreaterThanOrEqual(320);
      expect(long).toBeLessThanOrEqual(3840);
      expect(long).toBeLessThanOrEqual(short * 2);
      expect(shot.colorType).toBe(2);
    });
  });
});
