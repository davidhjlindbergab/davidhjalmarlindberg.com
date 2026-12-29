(() => {
  'use strict';
  const one = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const pad = number => String(number).padStart(2, '0');
  const header = one('.masthead');
  const toggle = one('.mobile-toggle');
  const nav = one('#navigation');

  function menu(open) {
    toggle.textContent = open ? 'Close' : 'Menu';
    toggle.setAttribute('aria-expanded', open);
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) one('a', nav).focus({preventScroll:true});
  }
  toggle.hidden = false;
  matchMedia('(max-width:760px)').addEventListener('change', () => menu(false));
  toggle.addEventListener('click', () => menu(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', e => {
    if (!toggle.contains(e.target) && toggle.getAttribute('aria-expanded') === 'true') menu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      menu(false);
      toggle.focus();
    }
  });
  header.addEventListener('focusout', e => {
    if (e.relatedTarget && !header.contains(e.relatedTarget)) menu(false);
  });

  function swipe(node, move) {
    let point;
    node.addEventListener('touchstart', e => {
      point = e.touches.length === 1 ? e.touches[0] : null;
    }, {passive:true});
    node.addEventListener('touchend', e => {
      if (!point) return;
      const dx = point.clientX - e.changedTouches[0].clientX;
      const dy = point.clientY - e.changedTouches[0].clientY;
      if (Math.abs(dx) > Math.max(40, Math.abs(dy)*1.5)) move(Math.sign(dx));
      point = null;
    });
  }

  function startFilm(video) {
    const play = one('.playback');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const portrait = matchMedia(one('source[media]', video).media);
    let requested = !reduced.matches && !navigator.connection?.saveData;
    let visible = false;
    function reflect() {
      play.setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video');
    }
    function sync() {
      if (visible && requested && !document.hidden) {
        video.muted = true;
        video.play().catch(reflect);
      } else video.pause();
    }
    play.hidden = false;
    play.addEventListener('click', () => { requested = video.paused; sync(); });
    reduced.addEventListener('change', () => {
      requested = !reduced.matches && !navigator.connection?.saveData;
      sync();
    });
    // Browsers select the source once, even if a phone rotates while the film plays.
    portrait.addEventListener('change', () => {
      const time = video.currentTime;
      video.load();
      if (time) video.currentTime = time;
      sync();
    });
    document.addEventListener('visibilitychange',sync);
    video.addEventListener('loadeddata', () => video.classList.add('ready'));
    video.addEventListener('emptied', () => video.classList.remove('ready'));
    video.addEventListener('play',reflect);
    video.addEventListener('pause',reflect);
    video.addEventListener('error', () => {
      play.hidden = true;
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .05;
      sync();
    }, {threshold: .05}).observe(video);
  }
  if (one('#opening')) startFilm(one('#opening'));

  function startCatalogue(catalogue) {
    const projects = all('.project', catalogue);
    const filters = one('.filters');
    const buttons = all('button', filters);
    const layout = one('.switch');
    const narrow = matchMedia('(max-width: 700px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    // Reading order stays the same on every screen. Each group gives one row's
    // resting proportions. A single cell is a full-width feature on phones.
    const desktop = {
      all: [[61,39], [35,65], [31,43,26], [65,35], [33,42,25]],
      film: [[61,39], [39,61]], design: [[59,41]],
      live: [[42,35,23]], software: [[33,42,25]]
    };
    const mobile = {
      all: [[100], [53,47], [100], [41,59], [39,61], [43,57], [60,40]],
      film: [[100], [53,47], [100]], design: [[56,44]],
      live: [[100], [60,40]], software: [[100], [60,40]]
    };
    let group = buttons.find(b => b.dataset.filter === history.state?.workFilter)?.dataset.filter || 'all';
    let list = history.state?.workList === true;
    let bands = [];
    let hover = null;
    let focus = null;
    let tick = 0;
    let last = 0;
    let dirty = false;

    function update() {
      if (list || reduced.matches) return;
      dirty = true;
      if (!tick) tick = requestAnimationFrame(move);
    }

    // Use the row centres, not the changing image bounds, to calculate the
    // scroll response. Read all positions before writing any new widths.
    function targets() {
      const height = innerHeight;
      for (const {row, cells} of bands) {
        const {top, bottom} = row.getBoundingClientRect();
        const phase = Math.max(-1, Math.min(1, (top + bottom) / height - 1));
        const active = cells.some(c => c.item === (focus || hover));
        const flex = cells.length === 2 ? (narrow.matches ? 5 : 8) : 4;
        const shift = Math.sin(phase * Math.PI / 2) * flex * (cells[0].base > 50 ? -1 : 1);
        cells.forEach((cell, i) => {
          const weight = cell.base + (i === 0 ? shift : -shift / (cells.length - 1));
          cell.target = active ? weight * .79 + (cell.item === (focus || hover) ? 21 : 0) : weight;
        });
      }
    }

    function move(now) {
      if (dirty) targets();
      dirty = false;
      const elapsed = last ? Math.min((now - last) / 1000, .05) : 1 / 60;
      // Small integration steps keep the same spring on 60 Hz and 120 Hz screens.
      const steps = Math.max(1, Math.ceil(elapsed * 120));
      const dt = elapsed / steps;
      let moving = false;
      for (const {cells} of bands) {
        for (const cell of cells) {
          if (cell.value === cell.target && !cell.speed) continue;
          for (let n = 0; n < steps; n++) {
            cell.speed += ((cell.target - cell.value) * 270 - 24 * cell.speed) * dt;
            cell.value += cell.speed * dt;
          }
          if (Math.abs(cell.target - cell.value) < .005 && Math.abs(cell.speed) < .08) {
            cell.value = cell.target;
            cell.speed = 0;
          } else moving = true;
          cell.item.style.setProperty('--share', cell.value.toFixed(3));
        }
      }
      last = moving ? now : 0;
      tick = moving ? requestAnimationFrame(move) : 0;
    }

    function arrange(animate = false) {
      cancelAnimationFrame(tick);
      tick = last = 0;
      hover = focus = null;
      bands = [];
      const selected = projects.filter(p => group === 'all' || p.dataset.group === group);
      const arrangement = (narrow.matches ? mobile : desktop)[group];
      // If the editor adds a project, keep it accessible until the layout is adjusted.
      const pattern = arrangement?.flat().length === selected.length ? arrangement
        : Array.from({length: Math.ceil(selected.length / 2)}, (_, i) =>
            i * 2 + 1 < selected.length ? [50,50] : [100]);
      const previousFocus = document.activeElement;
      const fragment = document.createDocumentFragment();
      let index = 0;
      for (const shares of pattern) {
        const row = document.createElement('div');
        row.className = shares.length === 3 ? 'band triple' : 'band';
        const cells = shares.map(base => {
          const item = selected[index++];
          item.style.setProperty('--share',base);
          row.append(item);
          return {item, base, value:base, target:base, speed:0};
        });
        if (cells.length > 1) bands.push({row, cells});
        fragment.append(row);
      }
      catalogue.classList.toggle('rows',list);
      catalogue.replaceChildren(fragment);
      if (selected.includes(previousFocus)) previousFocus.focus({preventScroll:true});
      layout.textContent = list ? 'Grid view' : 'List view';
      buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.filter === group));
      if (animate) {
        one('#matches').textContent = selected.length + ' projects shown';
        history.replaceState({...history.state, workFilter:group, workList:list},'');
        if (!reduced.matches) selected.forEach((item, i) => {
          item.animate([{opacity:.25, transform:'translateY(14px)'}, {opacity:1, transform:'none'}],
            {duration:420, delay:Math.min(i,5)*32, easing:'cubic-bezier(.22,.7,.21,1)', fill:'backwards'});
        });
      }
      update();
    }

    layout.hidden = filters.hidden = false;
    layout.addEventListener('click', () => { list = !list; arrange(true); });
    buttons.forEach(button => button.addEventListener('click', () => {
      if (group === button.dataset.filter) return;
      group = button.dataset.filter;
      arrange(true);
    }));
    catalogue.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse') return;
      const item = event.target.closest('.project');
      if (item && item !== hover) { hover = item; update(); }
    });
    catalogue.addEventListener('pointerleave', () => { hover = null; update(); });
    catalogue.addEventListener('focusin', event => {
      focus = event.target.closest('.project:focus-visible');
      update();
    });
    catalogue.addEventListener('focusout', () => { focus = null; update(); });
    addEventListener('scroll', () => { hover = null; update(); }, {passive:true});
    addEventListener('resize', update);
    narrow.addEventListener('change', () => arrange());
    reduced.addEventListener('change', () => arrange());
    arrange();
  }
  if (one('.catalogue')) startCatalogue(one('.catalogue'));

  const copy = one('button.copy');
  if (copy && navigator.clipboard?.writeText) {
    copy.hidden = false;
    const label = one('span:last-child', copy);
    let timer;
    copy.addEventListener('click', async () => {
      const address = one('.email');
      try {
        await navigator.clipboard.writeText(address.textContent.trim());
        label.textContent = 'Copied';
        one('.icon', copy).classList.add('check');
      } catch {
        window.getSelection().selectAllChildren(address);
        label.textContent = 'Address selected';
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        label.textContent = 'Copy address';
        one('.icon', copy).classList.remove('check');
      }, 2400);
    });
  }

  const selector = one('.tool-switch');
  if (selector) {
    const links = all('a', selector);
    function selectTool() {
      const current = links.find(link => link.hash === location.hash) || links[0];
      links.forEach(link => {
        if (link === current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
        one(link.hash).hidden = link !== current;
      });
    }
    links.forEach(link => link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      selectTool();
    }));
    addEventListener('hashchange', selectTool);
    addEventListener('popstate', selectTool);
    selectTool();
  }

  const compare = one('.compare');
  if (compare) {
    const range = one('input', compare);
    function refresh() {
      compare.style.setProperty('--position', range.value + '%');
      range.setAttribute('aria-valuetext', range.value + '% original, ' + (100 - range.value) + '% graded');
    }
    one('.divider', compare).hidden = range.hidden = false;
    range.addEventListener('input', refresh);
    refresh();
  }

  function startViewer(dialog) {
    const items = all('.gallery-item');
    // Keep published links stable when a new cover moves to the front of a gallery.
    const frameIDs = items.map((item, index) => item.dataset.thumb
      ? item.href.split('/').pop().split('.')[0] : pad(index + 1));
    const stage = one('.viewer-stage', dialog);
    const count = one('.count', dialog);
    const title = one('h1').textContent;
    const tray = one('.tray', dialog);
    let current = -1;
    let request = 0;
    one('.viewer-head p', dialog).textContent = title;

    // Use a versioned URL so a cached 160px tray preview never fills the larger grid.
    const previewURL = item => item.dataset.thumb + '?w=416';
    // Keep the contact sheet visual. Frame numbers are only announced to assistive technology.
    const overview = one('.frame-grid');
    if (overview?.showModal) {
      const open = one('.browse-frames');
      const grid = one('.sheets', overview);
      open.hidden = false;
      open.addEventListener('click', () => {
        if (!grid.childElementCount) {
          items.forEach((item, index) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('aria-label', 'Open image ' + (index + 1));
            const preview = new Image();
            preview.alt = one('img',item).alt;
            preview.loading = 'lazy';
            preview.src = previewURL(item);
            button.append(preview);
            button.addEventListener('click', () => show(index));
            grid.append(button);
          });
        }
        overview.showModal();
      });
      one('.dismiss', overview).addEventListener('click', () => overview.close());
    }

    // Load the small previews only after the visitor opens the viewer.
    function highlight(index) {
      if (!tray) return;
      if (!tray.children.length) {
        items.forEach((item, i) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.setAttribute('aria-label', 'View image ' + (i + 1));
          button.addEventListener('click', () => show(i));
          const preview = new Image();
          preview.alt = '';
          preview.loading = 'lazy';
          preview.src = previewURL(item);
          button.append(preview);
          tray.append(button);
        });
      }
      const active = tray.children[index];
      const ownsFocus = tray.contains(document.activeElement);
      for (const button of tray.children) {
        button.tabIndex = button === active ? 0 : -1;
        button.setAttribute('aria-pressed', button === active);
      }
      if (ownsFocus) active.focus({preventScroll:true});
      tray.scrollTo({
        left: active.offsetLeft - (tray.clientWidth - active.clientWidth) / 2,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      });
    }

    // Keep an open sequence to one history entry so Back closes it.
    function present(index) {
      if (!dialog.open) dialog.showModal();
      if (current === index) return;
      current = index;
      const item = items[index];
      const id = ++request;
      const img = new Image();
      img.alt = one('img', item).alt;
      img.onload = () => {
        if (id !== request) return;
        stage.replaceChildren(img);
        stage.removeAttribute('aria-busy');
      };
      img.onerror = () => {
        if (id !== request) return;
        const message = document.createElement('p');
        message.className = 'error';
        message.textContent = 'This image couldn’t load. Try another frame.';
        stage.replaceChildren(message);
        stage.removeAttribute('aria-busy');
      };
      stage.setAttribute('aria-busy', 'true');
      count.textContent = pad(index + 1) + ' / ' + pad(items.length);
      img.src = item.href;
      highlight(index);
    }

    function show(index) {
      index = (index + items.length) % items.length;
      const hash = '#frame-' + frameIDs[index];
      if (dialog.open) history.replaceState(history.state, '', hash);
      else history.pushState({portfolioViewer: true}, '', hash);
      present(index);
    }

    function dismiss() {
      if (dialog.open) dialog.close();
      request++;
      current = -1;
      stage.replaceChildren();
    }

    function close() {
      if (history.state?.portfolioViewer) history.back();
      else {
        history.replaceState(history.state, '', location.pathname + location.search);
        dismiss();
      }
    }

    function sync() {
      const match = /^#frame-(\d+)$/.exec(location.hash);
      const index = match ? frameIDs.indexOf(pad(Number(match[1]))) : -1;
      if (items[index]) present(index);
      else if (dialog.open) dismiss();
    }
    const step = n => show(current + n);
    items.forEach((item, index) => {
      item.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        show(index);
      });
    });
    one('.prev', dialog).addEventListener('click', () => step(-1));
    one('.next', dialog).addEventListener('click', () => step(1));
    one('.dismiss', dialog).addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('keydown', event => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    });
    swipe(stage, step);
    addEventListener('popstate', sync);
    addEventListener('hashchange', sync);
    sync();
  }
  if (one('.viewer')?.showModal) startViewer(one('.viewer'));
})();
