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

// Keep older releases on disk, but only advertise and checksum the active pair.
function checkInstallers(links, metadata) {
  const apps = metadata.filter(item => item?.['@type'] === 'SoftwareApplication' && item.name === 'Andrum');
  const version = apps[0]?.softwareVersion;
  if (apps.length !== 1 || !/^\d+\.\d+\.\d+$/.test(version)) {
    errors.push('Andrum needs one SoftwareApplication JSON-LD version');
    return;
  }
  check(JSON.parse(read('andrum/latest.json')).version === version, 'Andrum update feed must match the installers');
  const names = ['macOS.dmg', 'Windows-Setup.exe'].map(suffix => 'Andrum-' + version + '-' + suffix);
  const root = origin + '/andrum/download/';
  const linked = new Set(links.filter(url => /\.(dmg|exe)$/i.test(url.pathname)).map(url => url.origin + url.pathname));
  check(linked.size === names.length && names.every(name => linked.has(root + name)),
    'Andrum installer URLs must match version ' + version);
  check(links.some(url => url.origin + url.pathname === root + 'SHA256.txt'), 'Andrum needs its checksum link');
  const lines = read('andrum/download/SHA256.txt').trim().split(/\r?\n/);
  const hashes = new Map(lines.map(line => {
    const [hash, name] = line.split(/\s+/);
    return [name, hash];
  }));
  check(lines.length === names.length && names.every(name => hashes.has(name)),
    'Andrum checksum inventory must match both installers for ' + version);
  for (const name of names) {
    const file = 'andrum/download/' + name;
    check(files.has(file) && hashes.get(name) === digest(file), 'Missing installer or checksum mismatch for ' + name);
  }
}

// Walk the MPEG-1 Layer III frames so missing tails and HTML saved as MP3s fail offline.
function mp3Timeline(file) {
  const bytes = readFileSync(file);
  let offset = 0, rate = 0, frames = 0;
  if (bytes.toString('ascii', 0, 3) === 'ID3') {
    // ID3v2 sizes use the low seven bits of each byte.
    offset = 10 + bytes.subarray(6, 10).reduce((size, value) => size * 128 + (value & 127), 0);
  }
  const bitrates = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
  while (offset + 4 <= bytes.length) {
    const header = bytes[offset + 2];
    const kbps = bitrates[header >> 4];
    const hz = [44100, 48000, 32000][(header >> 2) & 3];
    if (bytes[offset] !== 255 || (bytes[offset + 1] & 254) !== 250 ||
        !kbps || !hz || (rate && hz !== rate)) return null;
    rate = hz;
    offset += Math.floor(144000 * kbps / hz) + ((header >> 1) & 1);
    frames++;
  }
  return frames && offset === bytes.length ? { rate, frames } : null;
}

function checkSessions(slugs) {
  const file = 'andrum/assets/data/sessions.js';
  const assignment = read(file).trim().match(/^window\.ANDRUM_SESSIONS\s*=\s*(\{[\s\S]*\})\s*;?$/);
  if (!assignment || !targets.has(file)) {
    errors.push('Andrum must load sessions.js with a window.ANDRUM_SESSIONS assignment');
    return;
  }
  const sessions = JSON.parse(assignment[1]); // Treat the embedded data as JSON. Never evaluate it.
  const keys = Object.keys(sessions);
  check(keys.length > 0 && slugs.length === keys.length && keys.every(key => slugs.includes(key)),
    'Andrum demo buttons and session IDs must match one to one');
  for (const slug of keys) {
    if (!/^[\w-]+$/.test(slug)) {
      errors.push('Invalid Andrum demo ID');
      continue;
    }
    const { rows, bands, data, lead, loop, rate, clarity, musicDrop, settings, wave, duckDb } = sessions[slug];
    check(bands === 61 && Math.abs(rows - loop * rate) < 0.01 && Array.isArray(wave) &&
      wave.length > 0 && wave.every(x => Number.isInteger(x) && x >= 0 && x <= 255),
      'Invalid Andrum display data for ' + slug);
    check([clarity?.without, clarity?.ducked, clarity?.andrum].every(x => Number.isFinite(x) && x >= 0 && x <= 100) &&
      Math.round(clarity.ducked) === Math.round(clarity.andrum) &&
      Number.isFinite(musicDrop?.andrum) && Math.abs(musicDrop?.ducked - duckDb) < 0.001 &&
      settings?.output === 0, 'Andrum comparison and gain labels must match the renders for ' + slug);
    const decoded = Buffer.from(typeof data === 'string' ? data : '', 'base64');
    check(Number.isSafeInteger(rows) && rows > 0 && Number.isSafeInteger(bands) && bands > 0 &&
      decoded.length === 3 * rows * bands && decoded.toString('base64') === data,
      'Andrum ' + slug + ' needs three complete base64 spectrum planes');
    const mixes = new Set();
    let first;
    for (const way of ['untouched', 'turned-down', 'andrum']) {
      const path = 'andrum/assets/audio/' + slug + '/listen-' + way + '.mp3';
      if (!files.has(path) || !statSync(path).isFile()) {
        errors.push('Missing Andrum recording ' + path);
        continue;
      }
      const timeline = mp3Timeline(path);
      first ??= timeline;
      check(timeline && timeline.rate === first.rate && timeline.frames === first.frames &&
        Number.isFinite(lead) && lead >= 0 && Number.isFinite(loop) && loop > 0 &&
        timeline.frames * 1152 >= (lead + loop) * timeline.rate,
        path + ' must contain complete MP3 frames on the same timeline as the other mixes');
      mixes.add(digest(path));
    }
    check(mixes.size === 3, 'Andrum ' + slug + ' needs three distinct mixes');
  }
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
  const links = [], stills = [], canonicals = [], demos = [], metadata = [];
  const markup = page.replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi, (_, tag, body) => {
    if (/application\/ld\+json/i.test(tag)) metadata.push(JSON.parse(body));
    else if (/application\/json/i.test(tag)) JSON.parse(body);
    else if (body.trim()) new Script(body, { filename: file });
    return tag;
  });
  for (const [, tag, attrs] of markup.matchAll(/<([\w-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g)) {
    const a = Object.fromEntries([...attrs.matchAll(/\s([\w-]+)\s*=\s*(["'])(.*?)\2/gs)]
      .map(([, key, , value]) => [key, value]));
    if (tag === 'button' && 'data-demo' in a) demos.push(a['data-demo']);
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
  if (route === 'andrum') {
    checkInstallers(links, metadata);
    checkSessions(demos);
  }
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
  console.log('Verified', routes.length, 'routes,', targets.size, 'local targets,', imageCount, 'gallery images, four 60 fps films, software links, scripts, feeds, Andrum installers and listening tests.');
}
