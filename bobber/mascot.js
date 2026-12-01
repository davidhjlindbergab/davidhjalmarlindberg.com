/* Bobber's fisherman. One drawing, built as SVG text, so the page, the icon and the pictures all use the same one.
   bobberMascot({ id, vb, rod, bobber, hand, lid, look, eyeScale, grain, lit, decor }) returns the markup of an <svg>.
     id        a prefix for the drawing's own ids: give each drawing on a page its own
     vb        the view box. The whole figure with his lantern is '-77 30 540 480'; the figure alone, standing on the
               bottom edge, is '92 96 340 382' (bobberMascot.alone)
     rod, bobber   the rod arching over his hat and the float hanging from it like a lantern
     hand      'left', 'right' or null: the hand that holds a rod (the page draws its own rod from bobberMascot.hand)
     lid       0 (wide awake) to 1 (shut); the page moves the lids itself with the variable --lid
     look      where he looks, each from -1 to 1
     lit       how strongly the float's warm light falls on him, 0 to 1
     decor     true when the drawing is decoration and should be hidden from screen readers
   His colours are the app's: blue, violet, pink and coral, which meet only in the float and in the light it throws. */
(function (root) {
  'use strict';
  const C = { blue: '#2f6bff', violet: '#7a3dff', pink: '#e0409f', coral: '#ff8a47', night: '#050a1c' };
  function mascot(o) {
    o = Object.assign({ id: 'bm', rod: true, bobber: true, lid: 0, band: false, grain: true, bg: null, look: [-0.35, 0.1], glow: true, tilt: -4, feet: true, hand: undefined, w: null, h: null, vb: '-77 30 540 480', lit: 1, eyeScale: 1, decor: false }, o || {});
    const p = o.id, u = n => 'url(#' + p + n + ')';
    const hand = o.hand === undefined ? (o.rod ? 'right' : null) : o.hand;
    const robe = 'M218 300 C186 322 152 388 152 438 Q152 456 172 458 C222 466 302 466 352 458 Q372 456 372 438 C372 388 338 322 306 300 Z';
    const cone = 'M120 248 Q184 182 258 132 Q268 122 279 133 Q346 183 404 248 A142 27 0 0 0 120 248 Z';
    const ex = o.look[0] * 9, ey = o.look[1] * 6;
    const es = o.eyeScale, lidH = Math.max(0, Math.min(1, o.lid)) * 18 * es;
    const label = o.decor ? ' aria-hidden="true"' : ' role="img" aria-label="' + (o.bobber ? "Bobber's fisherman: a small figure under a wide blue hat with two bright eyes, holding a rod with a glowing float" : "Bobber's fisherman: a small figure under a wide blue hat with two bright eyes") + '"';
    const size = (o.w ? ' width="' + o.w + '"' : '') + (o.h ? ' height="' + o.h + '"' : '') + (o.attrs ? ' ' + o.attrs : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${o.vb}"${size} class="bm"${label}>
<defs>
<linearGradient id="${p}hat" x1=".88" y1=".12" x2=".12" y2="1"><stop offset="0" stop-color="#77e4ff"/><stop offset=".2" stop-color="#3fa2ff"/><stop offset=".55" stop-color="#2a4cf2"/><stop offset="1" stop-color="#24178f"/></linearGradient>
<linearGradient id="${p}tip" x1=".15" y1="1" x2=".85" y2="0"><stop offset="0" stop-color="${C.pink}"/><stop offset=".55" stop-color="#ff6f58"/><stop offset="1" stop-color="#ffb870"/></linearGradient>
<linearGradient id="${p}rim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffc083"/><stop offset=".2" stop-color="#ff6f61"/><stop offset=".42" stop-color="${C.pink}"/><stop offset=".62" stop-color="${C.violet}"/><stop offset=".82" stop-color="#2f7bff"/><stop offset="1" stop-color="#63e6ff"/></linearGradient>
<radialGradient id="${p}uw" cx=".14" cy=".55" r=".62"><stop offset="0" stop-color="#ffa064" stop-opacity=".98"/><stop offset=".4" stop-color="${C.pink}" stop-opacity=".62"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}uc" cx=".96" cy=".5" r=".4"><stop offset="0" stop-color="#5fe3ff" stop-opacity=".8"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}head" cx=".62" cy=".4" r=".75"><stop offset="0" stop-color="#141d5c"/><stop offset=".7" stop-color="#090e30"/><stop offset="1" stop-color="#050820"/></radialGradient>
<linearGradient id="${p}robe" x1=".85" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="#4189ff"/><stop offset=".35" stop-color="#2a48ee"/><stop offset=".72" stop-color="#2a1fa6"/><stop offset="1" stop-color="#3d1774"/></linearGradient>
<linearGradient id="${p}rw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.coral}" stop-opacity=".95"/><stop offset=".5" stop-color="${C.pink}" stop-opacity=".5"/><stop offset="1" stop-color="${C.pink}" stop-opacity="0"/></linearGradient>
<linearGradient id="${p}rc" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#7fe9ff" stop-opacity=".95"/><stop offset=".6" stop-color="#3fa0ff" stop-opacity=".35"/><stop offset="1" stop-color="#3fa0ff" stop-opacity="0"/></linearGradient>
<linearGradient id="${p}rod" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#4f6dff"/><stop offset=".6" stop-color="#a98bff"/><stop offset="1" stop-color="#ffd9b3"/></linearGradient>
<linearGradient id="${p}float" x1=".35" y1="0" x2=".65" y2="1"><stop offset="0" stop-color="#ffa55c"/><stop offset=".3" stop-color="#ff5f6d"/><stop offset=".5" stop-color="${C.pink}"/><stop offset=".72" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.blue}"/></linearGradient>
<radialGradient id="${p}glow"><stop offset="0" stop-color="#ff9a5a" stop-opacity=".8"/><stop offset=".35" stop-color="${C.pink}" stop-opacity=".36"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}shade" cx=".32" cy=".28" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#0a0f3a" stop-opacity=".38"/></radialGradient>
<radialGradient id="${p}handL" cx=".3" cy=".35" r=".8"><stop offset="0" stop-color="#ffc39a"/><stop offset=".45" stop-color="#6a63ff"/><stop offset="1" stop-color="#2327a6"/></radialGradient>
<radialGradient id="${p}hand" cx=".7" cy=".3" r=".8"><stop offset="0" stop-color="#8fe2ff"/><stop offset=".5" stop-color="#3566ff"/><stop offset="1" stop-color="#1b2aa8"/></radialGradient>
<filter id="${p}b3" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3"/></filter>
<filter id="${p}b6" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="${p}b12" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
${o.grain ? `<filter id="${p}grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .9 0 0 0 -.38"/></filter>` : ''}
<clipPath id="${p}cRobe"><path d="${robe}"/></clipPath>
<clipPath id="${p}cHat"><path d="${cone}"/></clipPath>
<clipPath id="${p}cUnder"><ellipse cx="262" cy="248" rx="142" ry="27"/></clipPath>
<clipPath id="${p}cHead"><circle cx="256" cy="280" r="52"/></clipPath>
<clipPath id="${p}cEyeL"><ellipse cx="${228 + ex}" cy="${291 + ey}" rx="${7.2 * es}" ry="${9.4 * es}"/></clipPath>
<clipPath id="${p}cEyeR"><ellipse cx="${264 + ex}" cy="${291 + ey}" rx="${7.2 * es}" ry="${9.4 * es}"/></clipPath>
</defs>
${o.bg ? `<rect width="520" height="560" fill="${o.bg}"/>` : ''}
${o.bobber && o.glow ? `<circle class="bm-air" cx="96" cy="318" r="130" fill="${u('glow')}" opacity="${0.55 * o.lit}"/>` : ''}
<g class="bm-body">
${o.feet ? `<ellipse cx="224" cy="465" rx="30" ry="13" fill="#141c66"/><ellipse cx="302" cy="465" rx="30" ry="13" fill="#182478"/><path d="M196 462 A30 13 0 0 1 240 454" fill="none" stroke="#ff9a6a" stroke-width="1.8" opacity="${0.6 * o.lit}" stroke-linecap="round"/><path d="M288 454 A30 13 0 0 1 331 462" fill="none" stroke="#7fe6ff" stroke-width="1.8" opacity=".65" stroke-linecap="round"/>` : ''}
<path d="${robe}" fill="${u('robe')}"/>
<g clip-path="${u('cRobe')}">
<rect x="140" y="290" width="74" height="190" fill="${u('rw')}" filter="${u('b12')}" opacity="${0.9 * o.lit}"/>
<rect x="326" y="290" width="56" height="190" fill="${u('rc')}" filter="${u('b12')}" opacity=".8"/>
<path d="M218 300 C186 322 152 388 152 438" fill="none" stroke="#ffb07a" stroke-width="3.4" opacity="${0.95 * o.lit}"/>
<path d="M372 438 C372 388 338 322 306 300" fill="none" stroke="#a4f1ff" stroke-width="2.8" opacity=".9"/>
<ellipse cx="262" cy="304" rx="74" ry="36" fill="#070b28" opacity=".72" filter="${u('b12')}"/>
<path d="M262 336 C258 372 262 420 268 466" fill="none" stroke="#1a1470" stroke-width="2" opacity=".4"/>
${hand === 'right' ? `<circle cx="358" cy="401" r="17" fill="#0b0a3a" opacity=".6" filter="${u('b6')}"/>` : ''}${hand === 'left' ? `<circle cx="167" cy="401" r="17" fill="#0b0a3a" opacity=".6" filter="${u('b6')}"/>` : ''}
${o.grain ? `<rect x="140" y="290" width="244" height="180" filter="${u('grain')}" opacity=".12"/>` : ''}
</g>
</g>
${o.rod ? `<path class="bm-rod" d="M364 432 C396 272 346 100 240 70 C162 48 104 96 96 178" fill="none" stroke="${u('rod')}" stroke-width="3.4" stroke-linecap="round"/>` : ''}
<g class="bm-hat" transform="rotate(${o.tilt} 258 262)">
<ellipse cx="262" cy="248" rx="142" ry="27" fill="#0a0f3c"/>
<g clip-path="${u('cUnder')}"><rect x="110" y="215" width="304" height="70" fill="${u('uw')}" opacity="${o.lit}"/><rect x="110" y="215" width="304" height="70" fill="${u('uc')}"/></g>
<path d="M120 248 A142 27 0 0 0 404 248" fill="none" stroke="${u('rim')}" stroke-width="7" filter="${u('b6')}" opacity=".9"/>
<path d="M120 248 A142 27 0 0 0 404 248" fill="none" stroke="${u('rim')}" stroke-width="2.6" stroke-linecap="round"/>
<path d="M146 249 A116 19 0 0 0 378 249" fill="none" stroke="${u('rim')}" stroke-width="1.2" opacity=".32"/>
</g>
<g class="bm-head">
<circle cx="256" cy="280" r="52" fill="${u('head')}"/>
<g clip-path="${u('cHead')}">
<circle cx="256" cy="280" r="51" fill="none" stroke="#ff8f5e" stroke-width="5" opacity="${0.55 * o.lit}" filter="${u('b3')}" stroke-dasharray="74 400" stroke-dashoffset="-122"/>
<circle cx="256" cy="280" r="51" fill="none" stroke="#7fe9ff" stroke-width="4" opacity=".45" filter="${u('b3')}" stroke-dasharray="54 400" stroke-dashoffset="18"/>
</g>
<g class="bm-eyes">
<ellipse cx="${228 + ex}" cy="${291 + ey}" rx="${13 * es}" ry="${15 * es}" fill="#6fe6ff" opacity=".5" filter="${u('b6')}"/>
<ellipse cx="${264 + ex}" cy="${291 + ey}" rx="${13 * es}" ry="${15 * es}" fill="#6fe6ff" opacity=".5" filter="${u('b6')}"/>
<g clip-path="${u('cEyeL')}"><rect class="bm-eye" x="${228 + ex - 10 * es}" y="${291 + ey - 10 * es + lidH}" width="${20 * es}" height="${20 * es}" fill="#f2ffff"/></g>
<g clip-path="${u('cEyeR')}"><rect class="bm-eye" x="${264 + ex - 10 * es}" y="${291 + ey - 10 * es + lidH}" width="${20 * es}" height="${20 * es}" fill="#f2ffff"/></g>
</g>
</g>
<g class="bm-hat" transform="rotate(${o.tilt} 258 262)">
<path d="${cone}" fill="${u('hat')}"/>
<g clip-path="${u('cHat')}">
<path d="M120 248 Q184 182 258 132" fill="none" stroke="#150f66" stroke-width="60" opacity=".34" filter="${u('b12')}"/>
<ellipse cx="150" cy="246" rx="62" ry="22" fill="#ff7f66" opacity="${0.4 * o.lit}" filter="${u('b12')}"/>
<path d="M300 150 Q356 196 400 244" fill="none" stroke="#c4f6ff" stroke-width="10" opacity=".5" filter="${u('b6')}"/>
<rect x="200" y="110" width="140" height="52" fill="${u('tip')}"/>
${o.band ? `<rect x="200" y="162" width="140" height="4" fill="#eef6ff" opacity=".92"/>` : ''}
${o.grain ? `<rect x="110" y="110" width="304" height="140" filter="${u('grain')}" opacity=".16"/>` : ''}
</g>
</g>
${hand === 'right' ? `<circle class="bm-hand" cx="366" cy="398" r="12" fill="${u('hand')}"/>` : ''}${hand === 'left' ? `<circle class="bm-hand" cx="158" cy="398" r="12" fill="${u('handL')}"/>` : ''}
${o.bobber ? `<g class="bm-float">
<path class="bm-line" d="M96 178 L96 284" stroke="#d5deff" stroke-width="1.4" opacity=".75"/>
<circle cx="96" cy="287" r="4.6" fill="none" stroke="#eef2ff" stroke-width="1.6"/>
<rect x="92.4" y="290.5" width="7.2" height="10" rx="2.4" fill="#fff3e4"/>
<rect x="93" y="347" width="6" height="9" rx="2.4" fill="#2a4cf2"/>
<circle cx="96" cy="324" r="40" fill="${u('float')}" filter="${u('b12')}" opacity="${0.72 * o.lit}"/>
<circle cx="96" cy="324" r="26" fill="${u('float')}"/>
<path d="M70.2 322 A26 6.5 0 0 0 121.8 322" fill="none" stroke="#fff6ee" stroke-width="2" opacity=".8"/>
<circle cx="96" cy="324" r="26" fill="${u('shade')}"/>
</g>` : ''}
</svg>`;
  }
  mascot.colors = C;
  mascot.hand = { left: [158, 398], right: [366, 398] };
  mascot.eyes = [246, 291];
  mascot.alone = '92 96 340 382';
  if (typeof module !== 'undefined' && module.exports) module.exports = mascot; else root.bobberMascot = mascot;
})(typeof window !== 'undefined' ? window : globalThis);
