// Offline checks on the files GitHub Pages serves. Never execute site scripts.
import { createHash } from 'node:crypto';
import { globSync, readFileSync, statSync } from 'node:fs';
import { Script } from 'node:vm';

const host = 'davidhjalmarlindberg.com';
const origin = 'https://' + host;
const projects = ['nakaya', 'testament', 'avicii', 'dinos', 'norrsken', 'aware', 'talks', 'sacred-sauna', 'dj'];
const galleries = { nakaya: 57, testament: 36 };
const aliases = { plugins: 'software', pilka: 'software', 'the-last-testament': 'testament' };
const routes = ['', ...projects, 'software', 'privacy', 'andrum', ...Object.keys(aliases), '404.html'];
const read = file => readFileSync(file, 'utf8');
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const retired = /pilkoo|pilka/i;
const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };

check(read('CNAME').trim() === host, 'CNAME differs from the canonical domain');
const sitemap = read('sitemap.xml');
check(!retired.test(sitemap), 'Retired product in sitemap.xml');
for (const feed of globSync('*/latest.json')) {
  check(JSON.parse(read(feed)).version, feed + ' is missing a version');
}

// Verify the published installers without running them.
for (const line of read('andrum/download/SHA256.txt').trim().split(/\r?\n/)) {
  const [hash, name] = line.split(/\s+/);
  check(hash === digest('andrum/download/' + name), 'Andrum checksum mismatch for ' + name);
}

// Use exact casing even on case-insensitive developer volumes.
const files = new Set(globSync('**/*', { exclude: ['node_modules/**'] }));
const targets = new Set();
function reference(from, value) {
  const url = new URL(value.replaceAll('&amp;', '&'), origin + '/' + from);
  if (url.hostname !== host) return url;
  let file = decodeURIComponent(url.pathname.slice(1));
  if (!file || file.endsWith('/')) file += 'index.html';
  else if (files.has(file + '/index.html')) file += '/index.html';
  if (!files.has(file) || !statSync(file).isFile() || !statSync(file).size) {
    errors.push(from + ' has a missing or empty target ' + file);
  } else {
    targets.add(file);
    if (url.hash && file.endsWith('.html')) {
      const id = decodeURIComponent(url.hash.slice(1));
      const ids = [...read(file).matchAll(/\sid=["']([^"']+)["']/gi)].map(m => m[1]);
      check(ids.includes(id), from + ' links to missing #' + id + ' in ' + file);
    }
  }
  return url;
}

function checkGallery(name, links, page) {
  const total = galleries[name];
  const expected = new Set(Array.from({ length: total }, (_, i) =>
    'img/' + name + '/' + String(i + 1).padStart(2, '0') + '.webp'));
  const actual = links.map(url => url.origin === origin && url.pathname.slice(1));
  const ordered = [...expected];
  if (name === 'nakaya') ordered.unshift(ordered.pop());
  check(links.length === total && ordered.every((path, i) => actual[i] === path),
    name + ' needs ' + total + ' distinct full-size gallery links in order');
  const hashes = new Set([...expected].filter(file => files.has(file)).map(digest));
  check(hashes.size === total, name + ' has duplicate or missing full-size WebPs');

  check(page.includes('Browse ' + total + ' images'),
    name + ' gallery controls need the current image count');
  check(!/chapter-(head|picker|dock)|browse-chapters|<figcaption\b|<img\b[^>]*\stitle=/i.test(page),
    name + ' gallery should display images without titles or chapter controls');
}

function checkOpening(page) {
  const video = page.match(/<video id="opening"[^>]*>[\s\S]*?<\/video>/)?.[0] || '';
  check(video.includes('muted playsinline loop preload="none" poster="/img/nakaya/motion.webp"'),
    'Check the silent loop, poster and data saver setting');
  const sources = [...video.matchAll(/<source src="\/img\/nakaya\/([^"]+)"([^>]*)>/g)];
  const expected = ['motion-portrait-av1', 'motion-portrait', 'motion-av1', 'motion'];
  check(sources.length === expected.length, 'Expected two codecs for each opening film size');
  expected.forEach((name, i) => {
    const [, src, attrs = ''] = sources[i] || [];
    const av1 = name.endsWith('-av1');
    const portrait = name.includes('portrait');
    check(src === name + '.mp4' && attrs.includes('media="(max-aspect-ratio: 4/5)"') === portrait &&
      attrs.includes('codecs="av01.') === av1, 'Check source order and codecs for ' + name);
    const file = 'img/nakaya/' + name + '.mp4';
    const mp4 = readFileSync(file);
    // These single-track fast-start exports use a version 0 media header.
    const header = mp4.indexOf('mdhd'), samples = mp4.indexOf('stsz');
    const data = mp4.indexOf('mdat'), index = mp4.indexOf('moov');
    check(index > 0 && index < header && header < samples && samples < data &&
      mp4.includes(av1 ? 'av01' : 'avc1') && !mp4.subarray(0, data).includes('soun') &&
      mp4[header + 4] === 0 && mp4.readUInt32BE(samples + 12) === 890 &&
      mp4.readUInt32BE(header + 20) * 60 === mp4.readUInt32BE(header + 16) * 890,
      file + ' needs 890 silent frames at 60 fps with the index before the media');
  });
}

for (const route of routes) {
  const file = route === '404.html' ? route : (route && route + '/') + 'index.html';
  const page = read(file).replace(/<!--[\s\S]*?-->/g, '');
  const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  check(new Set(ids).size === ids.length, file + ' contains duplicate IDs');
  check((page.match(/<body\b/gi) || []).length === 1, file + ' needs exactly one body');
  // Legal copy can mention historical services. Store and tracking scripts are separate.
  const portfolio = route === 'privacy' ? page.replace(/<main\b[^>]*>[\s\S]*?<\/main>/i, '') : page;
  if (route !== 'andrum') check(!retired.test(portfolio), file + ' still promotes a retired product');

  // Inspect the static, quoted HTML attributes used in this repository.
  const links = [], stills = [], canonicals = [];
  const markup = page.replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi, (_, tag, body) => {
    if (/application\/(?:ld\+)?json/i.test(tag)) JSON.parse(body);
    else if (body.trim()) new Script(body, { filename: file });
    return tag;
  });
  for (const [, tag, attrs] of markup.matchAll(/<([\w-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g)) {
    const a = Object.fromEntries([...attrs.matchAll(/\s([\w-]+)\s*=\s*(["'])(.*?)\2/gs)]
      .map(([, key, , value]) => [key, value]));
    if (a.href !== undefined) {
      const url = reference(file, a.href);
      if (tag === 'link' && a.rel === 'canonical') canonicals.push(a.href);
      if (tag === 'a') {
        links.push(url);
        if (a.class?.split(/\s+/).includes('gallery-item')) {
          stills.push(url);
          if (galleries[route]) {
            check(a['data-thumb'] === url.pathname.replace('.webp','-thumb.webp'),
              file + ' has a missing or mismatched preview for ' + url.pathname);
          }
        }
      }
    }
    for (const key of ['src', 'data-src', 'data-thumb', 'poster']) if (a[key] !== undefined) reference(file, a[key]);
    if (tag === 'img' && !aliases[route] && route !== 'andrum') {
      check('alt' in a, file + ' has an image without an alt attribute');
    }
    for (const list of [a.srcset, a['data-srcset'], a.imagesrcset]) {
      if (list) for (const part of list.split(',')) reference(file, part.trim().split(/\s+/)[0]);
    }
    if (a.property === 'og:image' || a.name === 'twitter:image') reference(file, a.content);
  }
  if (route !== '404.html') {
    const slug = aliases[route] || route;
    const canonical = origin + '/' + (slug && slug + '/');
    check(canonicals.length === 1 && canonicals[0] === canonical, file + ' needs canonical ' + canonical);
    check(sitemap.includes('<loc>' + canonical + '</loc>'), canonical + ' missing from sitemap.xml');
  }
  if (galleries[route]) checkGallery(route, stills, page);
  if (route === 'sacred-sauna') {
    check(page.includes('<h1 id="title">Sauna Ceremony</h1>') &&
      new Set(stills.map(url => url.pathname)).size === 4, 'Check Sauna Ceremony title and photos');
  }
  if (!route || route === 'software') {
    const blick = links.filter(url => url.hostname === 'blickcolor.com');
    check(!page.includes('Blick Color') && page.includes('Color grading app') &&
      blick.some(url => url.href === 'https://blickcolor.com/') && blick.every(url => !url.search),
      file + ' needs the short Blick name and clean links');
  }
  if (!route) {
    const photo = page.match(/class="project card-nakaya"[\s\S]*?<img ([^>]+)>/)?.[1] || '';
    check(photo.includes('src="/img/nakaya/10.webp"') && photo.includes('/img/nakaya/10-sm.webp 1120w') &&
      photo.includes('/img/nakaya/10.webp 2480w'), 'Check both Nakãya project cover sizes');
    const captions = [...page.matchAll(/class="caption"><h3>([^<]+)<\/h3><span>([^<]+)<\/span>/g)];
    const types = Object.fromEntries(captions.map(([, title, type]) => [title, type]));
    check(Object.keys(types).length === projects.length + 3 && types['Nakãya'] === 'World building' &&
      types['The Human Testament'] === 'Film' && types.DINOS === 'Immersive Art Exhibition' &&
      !/Selected work|data-filter|List view|Grid view/i.test(page), 'Check project titles and work types');
    check(page.includes('<p class="role">Creative Director | Filmmaker</p>'), 'Check the home page credit');
    checkOpening(page);
    for (const slug of [...projects, 'software']) {
      check(links.some(url => url.origin === origin && url.pathname === '/' + slug + '/'),
        'Home page needs a link to /' + slug + '/');
    }
  }
  if (route === 'software') {
    const actions = [...page.matchAll(/<a class="product-link"[^>]*>Explore ([^<]+)<\/a>/g)];
    check(actions.map(([, name]) => name).join() === 'Andrum,Blick,Sortopus',
      'Each app needs a dedicated Explore link');
    const button = read('style.css').match(/^\.product-link\s*\{([^}]+)\}/m)?.[1] || '';
    check(/padding:\s*\d+px\s+(?:[2-9]\d)px/.test(button) && /min-height:\s*48px/.test(button),
      'Check product button padding and minimum height');
    for (const product of [origin + '/andrum/', 'https://blickcolor.com/', 'https://sortopus.com/']) {
      check(links.some(url => url.origin + url.pathname === product), file + ' needs a link to ' + product);
    }
  }
}

for (const file of ['blick/index.html', 'blick/buy/index.html', 'blick/download/index.html', 'blick/thanks/index.html']) {
  check(!/Blick Color/i.test(read(file)), file + ' needs the short Blick name');
}

for (const file of targets) {
  if (!file.endsWith('.css')) continue;
  const css = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, , url] of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) {
    if (!url.startsWith('#')) reference(file, url);
  }
}
if (errors.length) {
  for (const error of new Set(errors)) console.error(error);
  process.exitCode = 1;
} else {
  const imageCount = Object.values(galleries).reduce((sum, count) => sum + count, 0);
  console.log('Verified', routes.length, 'routes,', targets.size, 'local targets,', imageCount, 'gallery images, four 60 fps films, software links, scripts, feeds and Andrum checksums.');
}
