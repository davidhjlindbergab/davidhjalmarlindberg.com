/* The fisher is drawn by the graphics card, pixel by pixel. On a computer that has none to speak of (a virtual machine,
   a remote desktop, a driver that is switched off) the browser would draw him in software, seconds a frame, and
   everything else would wait for it. So he is only started where there is a real graphics card; elsewhere his still
   picture is shown (the class nogl, the same one his own script sets when he cannot be drawn at all). */
(function () {
  'use strict';
  var ok = false;
  try {
    var c = document.createElement('canvas'), gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (gl) {
      var ext = gl.getExtension('WEBGL_debug_renderer_info'), name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      ok = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
      var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    }
  } catch (e) { ok = false; }
  if (!ok) { document.documentElement.classList.add('nogl'); return; }
  var me = document.currentScript, s = document.createElement('script');
  s.src = (me && me.getAttribute('data-fisher')) || 'js/fisher.js'; s.async = false;
  (document.body || document.documentElement).appendChild(s);
})();
