const fs = require('fs');
const path = require('path');

const WEBSITE = path.join(__dirname, '..', 'website');
const read = (rel) => fs.readFileSync(path.join(WEBSITE, rel), 'utf8');

// href·src를 website/ 아래 실제 파일로 풀어 존재하지 않는 것만 돌려준다 (외부 URL·mailto·#앵커 제외)
const missingLocalRefs = (html, from) =>
  [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((url) => !/^(https?:|mailto:|#)/.test(url))
    .filter((url) => {
      const clean = url.split(/[?#]/)[0];
      const target = clean.startsWith('/')
        ? path.join(WEBSITE, clean)
        : path.resolve(path.dirname(path.join(WEBSITE, from)), clean);
      const file = clean.endsWith('/') ? path.join(target, 'index.html') : target;
      return !fs.existsSync(file);
    });

// <main> 영역을 돌려준다 — 영역이 없을 때 빈 문자열로 검증이 조용히 통과하는 일을 막는다
const mainOf = (html) => {
  const start = html.indexOf('<main');
  const end = html.indexOf('</main>');
  if (start === -1 || end === -1) throw new Error('<main> 영역을 찾을 수 없습니다');
  return html.slice(start, end);
};

describe('website/privacy 페이지', () => {
  const html = read('privacy/index.html');

  test('로컬 리소스와 내부 링크가 가리키는 파일이 있다', () => {
    expect(missingLocalRefs(html, 'privacy/index.html')).toEqual([]);
  });

  test('언어 토글이 동작하려면 #lang-toggle이 있어야 한다', () => {
    expect(html).toMatch(/<button[^>]*id="lang-toggle"/);
  });

  test('본문 문단·항목·제목은 비어 있지 않은 data-ko를 갖고 하위 태그가 없다', () => {
    const main = mainOf(html);
    const tags = [...main.matchAll(/<(p|li|h1|h2)\b([^>]*)>/g)];
    const textOnly = [...main.matchAll(/<(p|li|h1|h2)\b([^>]*)>([^<]+)<\/\1>/g)];
    expect(tags).toHaveLength(textOnly.length);
    tags.forEach(([, , attrs]) => expect(attrs).toMatch(/\bdata-ko="[^"]+"/));
  });

  test('본문 영역이 없으면 검증이 조용히 통과하지 않는다', () => {
    expect(() => mainOf('<body><p data-ko="x">text</p></body>')).toThrow('<main');
  });

  test('운영자와 문의 이메일이 있다', () => {
    expect(html).toContain('ZetLabs');
    expect(html).toContain('href="mailto:support@zetlabs.net"');
  });
});

describe('website/index 홈페이지', () => {
  const html = read('index.html');

  test('footer에 privacy 페이지 링크가 있다', () => {
    const footer = html.slice(html.indexOf('<footer>'), html.indexOf('</footer>'));
    expect(footer).toContain('<a href="/privacy/" data-ko="개인정보처리방침">Privacy Policy</a>');
    expect(missingLocalRefs(footer, 'index.html')).toEqual([]);
  });

  test('Download 섹션 Android card가 Google Play 등록 페이지로 연결한다', () => {
    const start = html.indexOf('<h3>Android</h3>');
    const card = html.slice(start, html.indexOf('</article>', start));
    const hrefs = [...card.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toContain('https://play.google.com/store/apps/details?id=com.zzizily.ariadm');
  });

  test('Android card의 badge 이미지 파일이 있다', () => {
    const start = html.indexOf('<h3>Android</h3>');
    const card = html.slice(start, html.indexOf('</article>', start));
    expect(missingLocalRefs(card, 'index.html')).toEqual([]);
  });
});
