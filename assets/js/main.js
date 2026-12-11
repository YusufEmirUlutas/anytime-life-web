/* ==========================================================================
   Anytime Life: etkileşimler
   Kütüphane ve derleme adımı yok. Yay motoru Apple'ın "tepki / sönüm" modelini izler:
   k = (2π / tepki)², c = 4π · sönüm / tepki (kütle 1), yarı örtük Euler, 1/240 sn alt adım.
   Kaydırma dinleyicisi yok: IntersectionObserver ve CSS kaydırma animasyonları kullanılır.
   ========================================================================== */
(() => {
  'use strict';
  window.__AL = 1;

  const doc = document;
  const root = doc.documentElement;
  const $ = (s, c = doc) => c.querySelector(s);
  const $$ = (s, c = doc) => Array.from(c.querySelectorAll(s));
  const mq = q => window.matchMedia(q);
  const onMq = (m, fn) => (m.addEventListener ? m.addEventListener('change', fn) : m.addListener(fn));
  const EASE = 'cubic-bezier(.16,1,.3,1)';

  const mqReduce = mq('(prefers-reduced-motion: reduce)');
  let reduceMotion = mqReduce.matches;
  const behavior = () => (reduceMotion ? 'auto' : 'smooth');

  /* ---------- Yay motoru: tek rAF döngüsü, kare başına sahip başına tek çizim ---------- */
  const running = new Set();
  const dirty = new Set();
  const STEP = 1 / 240;
  let raf = 0;
  let lastT = 0;

  function kick() { if (!raf) raf = requestAnimationFrame(tick); }

  function tick(t) {
    raf = 0;
    const dt = lastT ? Math.min((t - lastT) / 1000, 0.05) : 1 / 60;
    lastT = t;
    for (const s of running) {
      for (let rem = dt; rem > 1e-7; rem -= STEP) s.step(rem < STEP ? rem : STEP);
      if (Math.abs(s.x - s.target) < s.eps && Math.abs(s.v) < s.eps * 20) {
        s.x = s.target; s.v = 0; running.delete(s);
      }
      dirty.add(s.owner);
    }
    dirty.forEach(o => o.render());
    dirty.clear();
    if (running.size) raf = requestAnimationFrame(tick);
    else lastT = 0;
  }

  class Spring {
    constructor(owner, value = 0, eps = 0.05) {
      this.owner = owner; this.x = value; this.target = value; this.v = 0; this.k = 0; this.c = 0; this.eps = eps;
    }
    /* Hedefi değiştirir; mevcut konum ve hız korunur, yani hareket her an kesilip yön değiştirebilir. */
    to(target, { response = 0.4, damping = 1, velocity } = {}) {
      if (reduceMotion) return this.snap(target);
      const w = (2 * Math.PI) / response;
      this.k = w * w;
      this.c = (4 * Math.PI * damping) / response;
      this.target = target;
      if (velocity !== undefined) this.v = velocity;
      running.add(this);
      kick();
    }
    snap(value) { this.set(value, 0); }
    /* Parmakla 1:1 takip: değeri doğrudan yazar, hızı (gerilme efekti için) saklar. */
    set(value, velocity = 0) {
      this.x = this.target = value; this.v = velocity;
      running.delete(this); dirty.add(this.owner); kick();
    }
    step(h) {
      this.v += (-this.k * (this.x - this.target) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    get moving() { return running.has(this); }
  }

  /* ---------- Lens: sekmeler arasında kayan cam kapsül ---------- */
  const lenses = [];
  const rectOf = el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];

  class Lens {
    constructor(host, el, items, onRender) {
      this.el = el; this.onRender = onRender; this.item = null; this.shown = false; this.locked = false;
      this.x = new Spring(this); this.y = new Spring(this); this.w = new Spring(this); this.h = new Spring(this);
      this.o = new Spring(this, 0, 0.002); this.s = new Spring(this, 1, 0.001);
      if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => this.relayout());
        ro.observe(host);
        items.forEach(i => ro.observe(i));
      }
      lenses.push(this);
    }
    moveTo(item, { response = 0.42, damping = 0.8, velocity } = {}) {
      this.item = item || null;
      if (!item || !item.offsetParent) return this.fade(false);
      const [x, y, w, h] = rectOf(item);
      if (!this.shown && this.o.x < 0.05) {
        /* görünmezken yerine koy, sonra "malzeme" gibi belir */
        this.x.snap(x); this.y.snap(y); this.w.snap(w); this.h.snap(h); this.s.snap(0.92);
      } else {
        const sp = { response, damping };
        this.x.to(x, { response, damping, velocity }); this.y.to(y, sp); this.w.to(w, sp); this.h.to(h, sp);
      }
      this.fade(true);
    }
    fade(on) {
      if (on === this.shown) return;
      this.shown = on;
      this.o.to(on ? 1 : 0, { response: 0.24 });
      this.s.to(on ? 1 : 0.92, on ? { response: 0.4, damping: 0.7 } : { response: 0.3 });
    }
    relayout() {
      const it = this.item;
      if (!it || this.locked) return;
      if (!it.offsetParent) return this.fade(false);
      if (!this.shown) return this.moveTo(it);
      const r = rectOf(it);
      [this.x, this.y, this.w, this.h].forEach((s, i) => (s.moving ? (s.target = r[i]) : s.snap(r[i])));
    }
    render() {
      /* hızlı hareket ederken kapsül hareket yönünde hafifçe uzar */
      const kx = Math.min(Math.abs(this.x.v) / 5000, 0.14);
      const ky = Math.min(Math.abs(this.y.v) / 5000, 0.14);
      const s = this.s.x;
      const w = this.w.x;
      const h = this.h.x;
      /* ekrandaki gerçek dikdörtgen (ölçek merkezden): koyu yazı katmanı bunu kırpma olarak kullanır */
      this.sx = s * (1 + kx - ky * 0.4);
      this.sy = s * (1 + ky - kx * 0.4);
      this.vw = w * this.sx; this.vh = h * this.sy;
      this.vx = this.x.x + (w - this.vw) / 2; this.vy = this.y.x + (h - this.vh) / 2;
      const st = this.el.style;
      st.width = w.toFixed(2) + 'px';
      st.height = h.toFixed(2) + 'px';
      st.transform = 'translate3d(' + this.x.x.toFixed(2) + 'px,' + this.y.x.toFixed(2) + 'px,0) scale(' +
        this.sx.toFixed(4) + ',' + this.sy.toFixed(4) + ')';
      st.opacity = Math.min(1, Math.max(0, this.o.x)).toFixed(3);
      if (this.onRender) this.onRender(this);
    }
  }

  /* ---------- Masaüstü navigasyon: lens fareyi izler, bırakınca aktif bölüme döner ---------- */
  const SPY = {
    top: ['', ''], 'biz-kimiz': ['biz-kimiz', ''], dunyalar: ['biz-kimiz', ''],
    hizmetlerimiz: ['hizmetlerimiz', 'hizmetlerimiz'], tesis: ['hizmetlerimiz', 'hizmetlerimiz'],
    paketlerimiz: ['paketlerimiz', 'paketlerimiz'], sss: ['paketlerimiz', 'paketlerimiz'],
    'uzman-ekibimiz': ['uzman-ekibimiz', 'uzman-ekibimiz'], yorumlar: ['uzman-ekibimiz', 'uzman-ekibimiz'],
    blog: ['blog', ''], iletisim: ['iletisim', 'iletisim'], 'alt-bilgi': ['iletisim', 'iletisim']
  };

  const navHost = $('#dnavLinks');
  const navLinks = navHost ? $$('a[data-nav]', navHost) : [];
  const navLens = navHost ? new Lens(navHost, $('.lens', navHost), navLinks) : null;
  let navKey = '';
  let navHover = false;

  function navRest() {
    if (navLens) navLens.moveTo(navKey ? navLinks.find(a => a.dataset.nav === navKey) : null);
  }
  if (navHost) {
    navLinks.forEach(a => a.addEventListener('pointerenter', () => navLens.moveTo(a)));
    navHost.addEventListener('pointerenter', () => { navHover = true; });
    navHost.addEventListener('pointerleave', () => { navHover = false; navRest(); });
    navHost.addEventListener('focusin', e => { if (e.target.matches('a[data-nav]')) navLens.moveTo(e.target); });
    navHost.addEventListener('focusout', e => { if (!navHost.contains(e.relatedTarget)) navRest(); });
  }

  /* ---------- Mobil üst sekmeler: beyaz kapsül kayar, altında kalan yazı koyulaşır ---------- */
  const tabbar = $('#tabbar');
  const tabs = tabbar ? $$('.tab', tabbar) : [];
  const ink = tabbar ? $('.mtabs__ink', tabbar) : null;
  let tabKey = '';
  let dragging = false;
  let trackW = 0;
  let trackH = 0;

  /* koyu yazı katmanını kapsülün o anki dikdörtgenine kırpar; böylece yazı tam kapsül kenarında renk değiştirir */
  function paintInk(lens) {
    if (!ink) return;
    const l = lens.vx;
    const t = lens.vy;
    const rx = (lens.h.x / 2) * lens.sx;
    const ry = (lens.h.x / 2) * lens.sy;
    const v = 'inset(' + t.toFixed(2) + 'px ' + (trackW - l - lens.vw).toFixed(2) + 'px ' + (trackH - t - lens.vh).toFixed(2) + 'px ' +
      l.toFixed(2) + 'px round ' + rx.toFixed(2) + 'px / ' + ry.toFixed(2) + 'px)';
    ink.style.webkitClipPath = v;
    ink.style.clipPath = v;
    ink.style.opacity = lens.el.style.opacity;
  }
  const tabLens = tabbar ? new Lens(tabbar, $('.lens', tabbar), tabs, paintInk) : null;
  if (tabbar) {
    const measure = () => { trackW = tabbar.clientWidth; trackH = tabbar.clientHeight; tabLens.render(); };
    measure();
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(tabbar);
  }

  function markTab(t) {
    tabs.forEach(x => {
      const on = x === t;
      x.classList.toggle('is-active', on);
      if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current');
    });
  }
  /* key boşsa (ör. açılış, Biz Kimiz, Blog) hiçbir sekme seçili değildir ve kapsül söner */
  function setTab(key) {
    const t = key ? tabs.find(x => x.dataset.tab === key) : null;
    if (key && !t) return;
    if (key !== tabKey) { tabKey = key; markTab(t); }
    if (!dragging) tabLens.moveTo(t);
  }

  /* ---------- Kaydırma takibi (IntersectionObserver, kaydırma dinleyicisi yok) ---------- */
  let spyId = 'top';
  let held = false;
  let holdT = 0;

  function applySpy(id) {
    const m = SPY[id];
    if (!m) return;
    if (m[0] !== navKey) {
      navKey = m[0];
      navLinks.forEach(a => {
        if (a.dataset.nav === navKey) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    }
    if (!navHover) navRest();
    if (tabLens) setTab(m[1]);
  }
  /* bağlantıyla kaydırırken ara bölümler lensi oynatmasın; kaydırma bitince serbest */
  function releaseSpy() { if (!held) return; held = false; clearTimeout(holdT); applySpy(spyId); }
  function holdSpy() { held = true; clearTimeout(holdT); holdT = setTimeout(releaseSpy, 1600); }
  window.addEventListener('scrollend', releaseSpy);

  const spyIO = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) spyId = en.target.id; });
    if (!held) applySpy(spyId);
  }, { rootMargin: '-40% 0px -59% 0px' });
  Object.keys(SPY).forEach(id => { const el = doc.getElementById(id); if (el) spyIO.observe(el); });
  applySpy('top');

  /* ---------- Sayfa içi bağlantılar ---------- */
  function goTo(target) {
    const id = target.id;
    if (SPY[id]) { spyId = id; applySpy(id); holdSpy(); }
    if (id === 'top') window.scrollTo({ top: 0, behavior: behavior() });
    else target.scrollIntoView({ behavior: behavior(), block: 'start' });
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    try { history.replaceState(null, '', id === 'top' ? location.pathname + location.search : '#' + id); } catch (_) { /* file:// gibi ortamlarda yok sayılır */ }
  }

  doc.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('skip')) return;
    const hash = a.getAttribute('href');
    if (hash === '#') { e.preventDefault(); return; }
    const target = doc.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    if (a.dataset.filterLink) setFilter(a.dataset.filterLink, false);
    goTo(target);
  });

  /* ---------- Tab bar: sürükleyerek sekme seçme ---------- */
  if (tabbar) {
    let drag = null;
    let justDragged = 0;
    const rubber = (o, dim) => (o * dim * 0.55) / (dim + 0.55 * o);
    const project = v => ((v / 1000) * 0.99) / (1 - 0.99);
    const velocityOf = s => {
      if (s.length < 2) return 0;
      const dt = (s[s.length - 1][1] - s[0][1]) / 1000;
      return dt > 0 ? (s[s.length - 1][0] - s[0][0]) / dt : 0;
    };
    const nearest = x => {
      let best = tabs[0];
      let bd = Infinity;
      tabs.forEach(t => { const d = Math.abs(t.offsetLeft - x); if (d < bd) { bd = d; best = t; } });
      return best;
    };

    tabbar.addEventListener('pointerdown', e => {
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const r = tabbar.getBoundingClientRect();
      drag = { id: e.pointerId, x0: e.clientX, left: r.left + tabbar.clientLeft, on: false, samples: [] };
    });

    tabbar.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const px = e.clientX - drag.left;
      if (!drag.on) {
        if (Math.abs(e.clientX - drag.x0) < 8) return;
        drag.on = true; dragging = true;
        try { tabbar.setPointerCapture(e.pointerId); } catch (_) { /* yok sayılır */ }
        tabbar.classList.add('is-dragging');
        tabLens.locked = true;
        drag.min = tabs[0].offsetLeft;
        drag.max = tabs[tabs.length - 1].offsetLeft;
        drag.dim = tabs[0].offsetWidth;
        const p0 = drag.x0 - drag.left;
        /* hiçbir sekme seçili değilken sürükleme başlarsa kapsül parmağın altındaki sekmede belirir */
        if (!tabLens.shown) tabLens.moveTo(tabs.find(t => p0 >= t.offsetLeft && p0 < t.offsetLeft + t.offsetWidth) || nearest(p0));
        const lx = tabLens.x.x;
        const lw = tabLens.w.x;
        const onLens = p0 >= lx && p0 <= lx + lw;
        drag.grab = onLens ? p0 - lx : lw / 2;  /* tutulan noktayı koru */
        drag.catching = !onLens;                 /* lensin dışından başlarsa önce parmağa yetişir */
        tabLens.s.to(1.12, { response: 0.3, damping: 0.62 });
      }
      drag.samples.push([px, e.timeStamp]);
      if (drag.samples.length > 6) drag.samples.shift();
      let tx = px - drag.grab;
      if (tx < drag.min) tx = drag.min - rubber(drag.min - tx, drag.dim);
      else if (tx > drag.max) tx = drag.max + rubber(tx - drag.max, drag.dim);
      if (drag.catching) {
        tabLens.x.to(tx, { response: 0.16, damping: 1 });
        if (Math.abs(tabLens.x.x - tx) < 2) drag.catching = false;
      } else {
        tabLens.x.set(tx, velocityOf(drag.samples));
      }
      markTab(nearest(tx));
    });

    const end = (e, cancelled) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.on) return; /* kısa dokunuş: normal tıklama gibi işler */
      dragging = false;
      tabbar.classList.remove('is-dragging');
      tabLens.locked = false;
      justDragged = performance.now();
      tabLens.s.to(1, { response: 0.4, damping: 0.74 });
      if (cancelled) {
        const cur = tabKey ? tabs.find(t => t.dataset.tab === tabKey) : null;
        markTab(cur);
        tabLens.moveTo(cur, { response: 0.4, damping: 0.74 });
        return;
      }
      /* bırakıştaki hızla gidilecek yeri tahmin et, en yakın sekmeye o hızla otur */
      const v = velocityOf(d.samples.filter(s => e.timeStamp - s[1] < 100));
      const goal = nearest(tabLens.x.x + project(v));
      const target = doc.getElementById(goal.dataset.tab);
      if (target) goTo(target);
      tabLens.moveTo(goal, { response: 0.4, damping: 0.74, velocity: v });
    };
    tabbar.addEventListener('pointerup', e => end(e, false));
    tabbar.addEventListener('pointercancel', e => end(e, true));
    tabbar.addEventListener('dragstart', e => e.preventDefault());
    /* sürüklemenin ardından gelen tıklamayı yut */
    tabbar.addEventListener('click', e => {
      if (performance.now() - justDragged < 400) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }

  /* ---------- Hizmetler: filtre, görünüm geçişi, ray okları ---------- */
  const svcFilter = $('#svcFilter');
  const rail = $('#svcRail');
  const filterBtns = svcFilter ? $$('button[data-filter]', svcFilter) : [];
  const segLens = svcFilter ? new Lens(svcFilter, $('.lens', svcFilter), filterBtns) : null;
  const prevBtn = $('[data-rail="-1"]');
  const nextBtn = $('[data-rail="1"]');
  let curFilter = 'all';
  let railIO = null;

  function setDisabled(b, off) { if (b) b.setAttribute('aria-disabled', off ? 'true' : 'false'); }

  function watchRailEnds() {
    if (!rail || !('IntersectionObserver' in window)) return;
    if (railIO) railIO.disconnect();
    const vis = $$('.svc:not([hidden])', rail);
    if (!vis.length) return;
    const first = vis[0];
    const last = vis[vis.length - 1];
    railIO = new IntersectionObserver(entries => {
      entries.forEach(en => {
        const full = en.intersectionRatio >= 0.95;
        if (en.target === first) setDisabled(prevBtn, full);
        if (en.target === last) setDisabled(nextBtn, full);
      });
    }, { root: rail, threshold: [0, 0.5, 0.95, 1] });
    railIO.observe(first);
    if (last !== first) railIO.observe(last);
  }

  function setFilter(f, animate = true) {
    if (!rail) return;
    filterBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === f)));
    if (segLens) segLens.moveTo(filterBtns.find(b => b.dataset.filter === f));
    if (f === curFilter) return;
    curFilter = f;
    const apply = () => {
      $$('.svc', rail).forEach(c => { c.hidden = !(f === 'all' || c.dataset.cat === f); });
      rail.scrollLeft = 0;
    };
    if (animate && doc.startViewTransition && !reduceMotion) {
      rail.classList.add('is-vt');
      const vt = doc.startViewTransition(apply);
      vt.finished.finally(() => { rail.classList.remove('is-vt'); watchRailEnds(); });
    } else {
      apply();
      watchRailEnds();
    }
  }

  if (svcFilter) {
    svcFilter.addEventListener('click', e => {
      const b = e.target.closest('button[data-filter]');
      if (b) setFilter(b.dataset.filter);
    });
    segLens.moveTo(filterBtns.find(b => b.getAttribute('aria-pressed') === 'true') || filterBtns[0]);
  }
  [prevBtn, nextBtn].forEach(b => b && b.addEventListener('click', () => {
    if (b.getAttribute('aria-disabled') === 'true') return;
    rail.scrollBy({ left: Number(b.dataset.rail) * Math.max(rail.clientWidth * 0.75, 280), behavior: behavior() });
  }));
  watchRailEnds();

  /* ---------- Paketler: yalnızca mevcut sitedeki bilgiler (fiyat sitede yok) ---------- */
  const IMG = (n, a, b, w, h, alt, bw) => ({
    src: 'assets/img/' + n + '-' + b + '.webp',
    srcset: 'assets/img/' + n + '-' + a + '.webp ' + a + 'w, assets/img/' + n + '-' + b + '.webp ' + (bw || b) + 'w',
    w, h, alt
  });
  const PK = {
    fitness: {
      cat: 'fitness', title: 'Fitness Üyelik',
      desc: 'Son teknoloji ekipmanlar, grup dersleri ve uzman desteğiyle tam erişimli üyelik.',
      img: IMG('pkg-fitness', 600, 900, 900, 1188, 'Dambıl sırası boyunca çalışan sporcu'),
      groups: [['Süre', ['1 Ay', '3 Ay', '6 Ay', '12 Ay'], 1]],
      incl: ['Diyetisyen ile vücut analizi', 'Fizyoterapist ile postür analizi', 'Grup dersleri: Mat Pilates, Spinning, Zumba, Bootcamp, Crunch'],
      notes: ['12 aylık aile ve partner üyeliklerinde indirim uygulanır.', '11:00 - 17:00 arası geçerli sınırlı üyelik seçeneği mevcuttur.', 'Üyelik dondurma ve devir hakkı bulunmamaktadır.']
    },
    pt: {
      cat: 'fitness', title: 'Fitness Özel Ders',
      desc: 'Kişisel antrenörünle sana özel program, beslenme rehberliği ve motivasyon.',
      img: IMG('svc-fitness', 440, 720, 720, 900, 'Kişisel antrenör eşliğinde dambılla lunge yapan üye'),
      groups: [['Ders sayısı', ['10 Ders', '20 Ders', '30 Ders', '40 Ders'], 0], ['Katılım', ['Birebir', '2 kişilik grup'], 0]],
      incl: ['Hedefine göre hazırlanan antrenman programı', 'Beslenme rehberliği', 'Her derste kişisel antrenör desteği'],
      notes: ['Özel ders için üyelik şartı yoktur.', 'Üyelikle birlikte alındığında indirim uygulanır.']
    },
    pilates: {
      cat: 'wellness', title: 'Pilates',
      desc: 'Reformer aletinde, eğitmen eşliğinde güç, esneklik ve postür çalışması.',
      img: IMG('svc-pilates', 440, 720, 720, 900, 'Reformer aletinde eğitmen eşliğinde pilates dersi'),
      groups: [['Ders sayısı', ['8 Ders', '16 Ders', '24 Ders'], 0], ['Grup', ['Açık grup', 'Kapalı grup'], 0]],
      incl: ['Reformer aletinde eğitmen eşliğinde dersler', '2-5 kişilik küçük gruplar', 'Güç, esneklik ve postür odaklı çalışma'],
      notes: ['Birebir reformer dersleri için bizi ara.']
    },
    yoga: {
      cat: 'wellness', title: 'Yoga & Hamak Yogası',
      desc: 'Klasik yoga ve hamak yogası dersleriyle esneklik, denge ve zihinsel rahatlama.',
      img: IMG('svc-yoga', 440, 720, 720, 900, 'Hamak yogası dersinde ters duruş yapan katılımcılar'),
      groups: [['Ders', ['Yoga', 'Hamak Yogası'], 0], ['Ders sayısı', ['10 Ders', '20 Ders'], 0]],
      incl: ['Esneklik ve denge çalışması', 'Zihinsel rahatlama', 'Uzman eğitmen eşliğinde dersler'],
      notes: []
    },
    kickbox: {
      cat: 'fitness', title: 'Kick Boks',
      desc: 'Birebir veya grup derslerinde fiziksel ve zihinsel gücünü birlikte geliştir.',
      img: IMG('svc-kickbox', 440, 720, 720, 900, 'LED çerçeveli boks ringinde pad çalışması'),
      groups: [['Ders sayısı', ['8 Ders', '16 Ders', '24 Ders'], 0], ['Ders tipi', ['Birebir', 'Grup'], 0]],
      incl: ['Boks ringinde antrenman', 'Kondisyon ve teknik çalışması', 'Uzman antrenör eşliğinde dersler'],
      notes: ['Grup dersleri en az 4 kişiyle açılır.']
    },
    athletic: {
      cat: 'fitness', title: 'Atletik Performans',
      desc: 'Sporculara özel programlar ve belirli periyotlarla GPS cihazıyla performans ölçümü.',
      img: IMG('svc-athletic', 440, 720, 720, 899, 'Çim pistte çeviklik merdiveni antrenmanı'),
      groups: [['Ders sayısı', ['10 Ders', '20 Ders'], 0], ['Grup', ['2 kişi', '3 kişi ve üzeri'], 0]],
      incl: ['Sporcuya özel antrenman programı', 'GPS cihazıyla periyodik performans ölçümü', 'Hız ve çeviklik çalışmaları'],
      notes: []
    },
    physio: {
      cat: 'wellness', title: 'Fizyoterapi',
      desc: 'Ön görüşme ve postür analiziyle başlayan, şikâyetine özel bir tedavi süreci.',
      img: IMG('svc-physio', 440, 720, 640, 799, 'Fizyoterapist ile ön görüşme', 640),
      groups: [['Seans', ['1 Seans', '5 Seans', '10 Seans'], 0]],
      incl: ['Ücretsiz ön görüşme', 'Postür analizi', 'Şikâyetine özel tedavi protokolü'],
      notes: []
    },
    scoliosis: {
      cat: 'wellness', title: 'Skolyoz Terapisi',
      desc: 'Schroth, Lyon ve üç boyutlu omurga tedavisi yöntemleriyle kişiye özel program.',
      img: IMG('svc-scoliosis', 440, 720, 720, 900, 'Duvar barında Schroth terapisi uygulaması'),
      groups: [['Seans', ['1 Seans', '10 Seans', '20 Seans'], 0]],
      incl: ['Ücretsiz ön görüşme', 'Schroth, Lyon ve 3D yöntemleri', 'Manuel terapi uygulamaları'],
      notes: []
    },
    diet: {
      cat: 'wellness', title: 'Beslenme Danışmanlığı',
      desc: 'Diyetisyenimizle yüz yüze ya da online görüşmelerle sana uygun beslenme programı.',
      img: IMG('svc-diet', 440, 720, 720, 900, 'Anytime Life vitamin barı ve oturma alanı'),
      groups: [['Program', ['Tek seans', '1 Ay (4 seans)', '2 Ay (8 seans)', '3 Ay (12 seans)'], 1], ['Görüşme', ['Yüz yüze', 'Online'], 0]],
      incl: ['Ücretsiz ön görüşme', 'Vücut analizi', 'Sana özel beslenme programı'],
      notes: []
    }
  };

  function h(tag, attrs, ...kids) {
    const n = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(k => {
        const v = attrs[k];
        if (v === false || v == null) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else n.setAttribute(k, v === true ? '' : v);
      });
    }
    kids.flat().forEach(c => { if (c != null) n.append(c); });
    return n;
  }

  const pk = $('.pk');
  const pkNav = $('#pkNav');
  if (pk && pkNav) {
    const pkTabs = $$('.pk__tab', pkNav);
    const pkLens = new Lens(pkNav, $('.lens', pkNav), pkTabs);
    const el = {
      panel: $('#pkPanel'), img: $('#pkImg'), tag: $('#pkTag'), title: $('#pkTitle'), desc: $('#pkDesc'),
      groups: $('#pkGroups'), incl: $('#pkIncl'), notes: $('#pkNotes'), sum: $('#pkSum')
    };
    const picks = {};
    let cur = (pkTabs.find(b => b.getAttribute('aria-selected') === 'true') || pkTabs[0]).dataset.pk;
    let token = 0;

    const summary = () => {
      const chosen = $$('fieldset', el.groups).map(fs => { const c = $('input:checked', fs); return c ? c.value : ''; }).filter(Boolean);
      el.sum.textContent = 'Seçimin: ' + [PK[cur].title].concat(chosen).join(', ');
    };

    const swapImage = d => {
      const t = ++token;
      const pre = new Image();
      pre.sizes = el.img.getAttribute('sizes') || '';
      pre.srcset = d.img.srcset;
      pre.src = d.img.src;
      const apply = () => {
        if (t !== token) return; /* hızlı geçişlerde yalnızca son seçim uygulanır */
        el.img.loading = 'eager';
        el.img.srcset = d.img.srcset;
        el.img.src = d.img.src;
        el.img.width = d.img.w;
        el.img.height = d.img.h;
        el.img.alt = d.img.alt;
        if (!reduceMotion && el.img.animate) {
          el.img.animate([{ opacity: 0.001, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: 650, easing: EASE });
        }
      };
      (pre.decode ? pre.decode() : Promise.resolve()).then(apply, apply);
    };

    const render = key => {
      const d = PK[key];
      const sel = picks[key] || d.groups.map(g => g[2]);
      pk.dataset.cat = d.cat;
      el.panel.setAttribute('aria-labelledby', 'pkt-' + key);
      el.tag.className = 'tag ' + (d.cat === 'fitness' ? 'tag--or' : 'tag--te');
      el.tag.textContent = d.cat === 'fitness' ? 'FITNESS' : 'WELLNESS';
      el.title.textContent = d.title;
      el.desc.textContent = d.desc;
      el.groups.replaceChildren(...d.groups.map(([legend, opts], gi) =>
        h('fieldset', { class: 'pk__opts' },
          h('legend', { text: legend }),
          h('div', { class: 'chips' }, opts.map((o, oi) =>
            h('label', { class: 'chip' },
              h('input', { type: 'radio', name: 'pk-o' + gi, value: o, checked: oi === sel[gi] }),
              h('span', { text: o })))))));
      el.incl.replaceChildren(...d.incl.map(t => h('li', null, h('i', { class: 'ph ph-check', 'aria-hidden': 'true' }), t)));
      el.notes.replaceChildren(...d.notes.map(t => h('li', { text: t })));
      summary();
      swapImage(d);
      if (!reduceMotion && el.title.animate) {
        [el.tag, el.title, el.desc, el.groups, el.incl, el.notes].forEach((n, i) => {
          n.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
            { duration: 480, delay: i * 35, easing: EASE, fill: 'backwards' });
        });
      }
    };

    const select = (btn, focus) => {
      pkTabs.forEach(b => {
        const on = b === btn;
        b.setAttribute('aria-selected', String(on));
        if (on) b.removeAttribute('tabindex'); else b.tabIndex = -1;
      });
      pkLens.moveTo(btn);
      if (focus) btn.focus({ preventScroll: true });
      if (pkNav.scrollWidth > pkNav.clientWidth + 1) {
        pkNav.scrollTo({ left: btn.offsetLeft - (pkNav.clientWidth - btn.offsetWidth) / 2, behavior: behavior() });
      }
      if (btn.dataset.pk === cur) return;
      cur = btn.dataset.pk;
      render(cur);
    };

    pkNav.addEventListener('click', e => { const b = e.target.closest('.pk__tab'); if (b) select(b, false); });
    pkNav.addEventListener('keydown', e => {
      const i = pkTabs.indexOf(doc.activeElement);
      if (i < 0) return;
      const n = pkTabs.length;
      const j = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      select(pkTabs[(j + n) % n], true);
    });
    el.groups.addEventListener('change', () => {
      picks[cur] = $$('fieldset', el.groups).map(fs => $$('input', fs).findIndex(x => x.checked));
      summary();
    });

    const mqPk = mq('(max-width: 999px)');
    const orient = () => pkNav.setAttribute('aria-orientation', mqPk.matches ? 'horizontal' : 'vertical');
    orient();
    onMq(mqPk, orient);
    pkLens.moveTo(pkTabs.find(b => b.dataset.pk === cur));
    summary();
  }

  /* ---------- Yorumlar ---------- */
  const rvTabs = $('#rvTabs');
  if (rvTabs) {
    const btns = $$('[role="tab"]', rvTabs);
    const rvLens = new Lens(rvTabs, $('.lens', rvTabs), btns);
    $$('.rv__quote').forEach(q => { q.hidden = false; }); /* görünürlüğü CSS yönetir; yükseklik sabit kalır */
    const show = (btn, focus) => {
      btns.forEach(b => {
        const on = b === btn;
        b.setAttribute('aria-selected', String(on));
        if (on) b.removeAttribute('tabindex'); else b.tabIndex = -1;
        const q = doc.getElementById(b.getAttribute('aria-controls'));
        if (q) q.classList.toggle('is-active', on);
      });
      rvLens.moveTo(btn);
      if (focus) btn.focus({ preventScroll: true });
      if (rvTabs.scrollWidth > rvTabs.clientWidth + 1) {
        rvTabs.scrollTo({ left: btn.offsetLeft - (rvTabs.clientWidth - btn.offsetWidth) / 2, behavior: behavior() });
      }
    };
    rvTabs.addEventListener('click', e => { const b = e.target.closest('[role="tab"]'); if (b) show(b, false); });
    rvTabs.addEventListener('keydown', e => {
      const i = btns.indexOf(doc.activeElement);
      if (i < 0) return;
      const n = btns.length;
      const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault();
      show(btns[(j + n) % n], true);
    });
    show(btns.find(b => b.getAttribute('aria-selected') === 'true') || btns[0], false);
  }

  /* ---------- Tema: koyu (varsayılan) ve aydınlık ----------
     Seçim localStorage'da (al-theme) saklanır ve ilk boyamadan önce <head> içindeki betikle uygulanır.
     Değişimde yeni tema basılan düğmeden büyüyen bir daireyle açılır (görünüm geçişi); hareket azaltılmışsa
     kısa bir solma, görünüm geçişi olmayan tarayıcıda doğrudan değişim olur. */
  const themeBtns = $$('[data-theme-toggle]');
  const THEME_BG = { dark: '#0A0B0E', light: '#F2F3F5' };
  const metaTheme = $('meta[name="theme-color"]');
  const metaScheme = $('meta[name="color-scheme"]');
  const themeNow = () => (root.dataset.theme === 'light' ? 'light' : 'dark');

  function syncTheme() {
    const t = themeNow();
    const label = t === 'light' ? 'Koyu temaya geç' : 'Aydınlık temaya geç';
    themeBtns.forEach(b => b.setAttribute('aria-label', label));
    if (metaTheme) metaTheme.setAttribute('content', THEME_BG[t]);
    if (metaScheme) metaScheme.setAttribute('content', t);
  }
  function setTheme(t, save) {
    /* renk geçişleri kapalıyken uygula: her öğe aynı anda yeni renge geçer */
    root.classList.add('theme-switching');
    root.dataset.theme = t;
    if (save) { try { localStorage.setItem('al-theme', t); } catch (e) { /* depolama kapalı: seçim bu sayfada geçerli */ } }
    syncTheme();
    void getComputedStyle(root).color;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }
  function toggleTheme(e) {
    const next = themeNow() === 'light' ? 'dark' : 'light';
    if (!doc.startViewTransition) { setTheme(next, true); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => setTheme(next, true));
    vt.ready.then(() => {
      root.animate(
        reduceMotion ? { opacity: [0, 1] } : { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + end + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: reduceMotion ? 220 : 650, easing: reduceMotion ? 'ease' : EASE, pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(() => {});
  }
  themeBtns.forEach(b => b.addEventListener('click', toggleTheme));
  syncTheme();
  /* başka bir sekmede değişirse bu sekme de uyar */
  window.addEventListener('storage', e => {
    if (e.key === 'al-theme' && e.newValue) setTheme(e.newValue === 'light' ? 'light' : 'dark', false);
  });

  /* ---------- Mobil menü (native dialog) ---------- */
  const menu = $('#menu');
  const menuOpen = $('#menuOpen');
  const menuClose = $('#menuClose');

  function openMenu() {
    if (!menu || menu.open) return;
    menu.showModal();
    root.classList.add('has-modal');
    if (menuOpen) menuOpen.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => requestAnimationFrame(() => menu.classList.add('is-open')));
  }
  function closeMenu(after) {
    if (!menu || !menu.open) { if (after) after(); return; }
    menu.classList.remove('is-open');
    if (menuOpen) menuOpen.setAttribute('aria-expanded', 'false');
    const finish = () => {
      if (menu.open) menu.close();
      root.classList.remove('has-modal');
      if (after) after();
    };
    if (reduceMotion) finish(); else setTimeout(finish, 280);
  }
  if (menu) {
    if (menuOpen) menuOpen.addEventListener('click', openMenu);
    if (menuClose) menuClose.addEventListener('click', () => closeMenu());
    menu.addEventListener('cancel', e => { e.preventDefault(); closeMenu(); });
    menu.addEventListener('close', () => {
      menu.classList.remove('is-open');
      root.classList.remove('has-modal');
      if (menuOpen) menuOpen.setAttribute('aria-expanded', 'false');
    });
    menu.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || a.getAttribute('href').length < 2) return;
      const target = doc.getElementById(a.getAttribute('href').slice(1));
      if (!target) return;
      e.preventDefault();
      closeMenu(() => goTo(target));
    });
    onMq(mq('(min-width: 1024px)'), e => { if (e.matches) closeMenu(); });
  }

  /* ---------- Hero videosu ve hareketi durdurma ---------- */
  const heroVid = $('.hero__video');
  const pauseBtn = $('#heroPause');
  const film = $('#film');
  const filmVid = film ? $('video', film) : null;
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  const useVideo = !!heroVid && !reduceMotion && !saveData;
  let userPaused = false;
  let heroVisible = true;
  let heroSrcSet = false; /* video kaynağı sayfa yüklenince atanır */

  const playHero = () => {
    if (!useVideo || !heroSrcSet || userPaused || !heroVisible || (film && film.open)) return;
    const p = heroVid.play();
    if (p && p.catch) p.catch(() => { /* otomatik oynatma engellenirse poster kalır */ });
  };

  if (heroVid) {
    if (useVideo) {
      heroVid.muted = true;
      heroVid.addEventListener('playing', () => heroVid.classList.add('is-ready'), { once: true });
      /* Video ilk yüklemeyle yarışmasın: sayfa tamamen yüklenince iner, o ana kadar poster görünür */
      const loadHero = () => {
        heroVid.src = mq('(max-aspect-ratio: 4/5)').matches ? 'assets/video/hero-mobile.mp4' : 'assets/video/hero-desktop.mp4';
        heroSrcSet = true;
        playHero();
      };
      if (document.readyState === 'complete') loadHero();
      else window.addEventListener('load', loadHero, { once: true });
      new IntersectionObserver(([en]) => {
        heroVisible = en.isIntersecting;
        if (heroVisible) playHero(); else heroVid.pause();
      }, { threshold: 0.05 }).observe($('#top') || heroVid);
    }
  }
  if (pauseBtn) {
    if (reduceMotion) pauseBtn.hidden = true; /* hareket zaten kapalı */
    pauseBtn.addEventListener('click', () => {
      userPaused = !userPaused;
      root.classList.toggle('motion-paused', userPaused);
      pauseBtn.setAttribute('aria-pressed', String(userPaused));
      pauseBtn.setAttribute('aria-label', userPaused ? 'Hareketli içeriği oynat' : 'Hareketli içeriği durdur');
      const i = $('i', pauseBtn);
      if (i) i.className = 'ph ' + (userPaused ? 'ph-play' : 'ph-pause');
      if (userPaused) { if (heroVid) heroVid.pause(); } else playHero();
    });
  }
  onMq(mqReduce, e => {
    reduceMotion = e.matches;
    if (reduceMotion && heroVid) heroVid.pause();
  });

  /* ---------- Tanıtım filmi ---------- */
  if (film && filmVid) {
    const closeFilm = () => { if (film.open) film.close(); };
    $$('[data-film]').forEach(b => b.addEventListener('click', () => {
      if (!filmVid.getAttribute('src')) filmVid.src = 'assets/video/film.mp4'; /* yalnızca açılınca yüklenir */
      film.showModal();
      root.classList.add('has-modal');
      if (heroVid) heroVid.pause();
      const p = filmVid.play();
      if (p && p.catch) p.catch(() => {});
    }));
    const closeBtn = $('.film__close', film);
    if (closeBtn) closeBtn.addEventListener('click', closeFilm);
    film.addEventListener('click', e => { if (e.target === film) closeFilm(); });
    film.addEventListener('close', () => {
      filmVid.pause();
      root.classList.remove('has-modal');
      playHero();
    });
  }

  /* ---------- Açık / kapalı durumu (İstanbul saatine göre) ---------- */
  const HOURS = { 0: [9, 21], 1: [7, 23], 2: [7, 23], 3: [7, 23], 4: [7, 23], 5: [7, 23], 6: [9, 22] };
  const CLOSE_SUFFIX = { 21: "'e", 22: "'ye", 23: "'e" };
  const OPEN_SUFFIX = { 7: "'de", 9: "'da" };
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const hh = n => (n < 10 ? '0' : '') + n + ':00';
  let fmt = null;
  try {
    fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch (_) { fmt = null; }

  const statusEl = $('#openStatus');
  const statusText = statusEl ? $('.status__text', statusEl) : null;
  const dayRows = $$('.hours [data-days]');

  function updateStatus() {
    if (!fmt) return;
    const parts = {};
    fmt.formatToParts(new Date()).forEach(p => { parts[p.type] = p.value; });
    const day = WEEKDAYS.indexOf(parts.weekday);
    if (day < 0) return;
    const mins = (Number(parts.hour) % 24) * 60 + Number(parts.minute);
    const [open, close] = HOURS[day];
    let text;
    let isOpen = false;
    if (mins >= open * 60 && mins < close * 60) {
      isOpen = true;
      text = 'Şu an açık, ' + hh(close) + CLOSE_SUFFIX[close] + ' kadar';
    } else if (mins < open * 60) {
      text = 'Şu an kapalı, bugün ' + hh(open) + OPEN_SUFFIX[open] + ' açılıyoruz';
    } else {
      const next = HOURS[(day + 1) % 7][0];
      text = 'Şu an kapalı, yarın ' + hh(next) + OPEN_SUFFIX[next] + ' açılıyoruz';
    }
    if (statusEl && statusText) {
      statusEl.classList.toggle('is-open', isOpen);
      statusText.textContent = text;
    }
    dayRows.forEach(row => {
      const today = row.dataset.days.split(',').map(Number).includes(day);
      row.classList.toggle('is-today', today);
      const dt = $('dt', row);
      const badge = dt && $('.today', dt);
      if (today && dt && !badge) dt.append(h('span', { class: 'today', text: 'Bugün' }));
      if (!today && badge) badge.remove();
    });
  }
  updateStatus();
  setInterval(updateStatus, 60000);
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) updateStatus(); });

  /* ---------- İletişim formu ---------- */
  const form = $('#contactForm');
  if (form) {
    const rules = [
      { el: $('#f-name'), err: 'f-name-err', ok: el => el.value.trim().split(/\s+/).filter(Boolean).length >= 2 },
      { el: $('#f-phone'), err: 'f-phone-err', ok: el => { const n = el.value.replace(/\D/g, '').length; return n >= 10 && n <= 13; } },
      { el: $('#f-kvkk'), err: 'f-kvkk-err', ok: el => el.checked }
    ].filter(r => r.el);

    const check = r => {
      const ok = r.ok(r.el);
      const field = r.el.closest('.field');
      if (field) field.classList.toggle('is-invalid', !ok);
      if (ok) { r.el.removeAttribute('aria-invalid'); r.el.removeAttribute('aria-describedby'); }
      else { r.el.setAttribute('aria-invalid', 'true'); r.el.setAttribute('aria-describedby', r.err); }
      return ok;
    };

    rules.forEach(r => {
      /* yazarken uyarmaz; alandan çıkınca ya da ilk gönderimden sonra canlı doğrular */
      r.el.addEventListener('blur', () => {
        if (r.el.type !== 'checkbox' && r.el.value.trim()) { r.touched = true; check(r); }
      });
      r.el.addEventListener(r.el.type === 'checkbox' ? 'change' : 'input', () => { if (r.touched) check(r); });
    });

    form.addEventListener('submit', e => {
      e.preventDefault();
      let first = null;
      rules.forEach(r => { r.touched = true; if (!check(r) && !first) first = r.el; });
      if (first) { first.focus(); return; }
      /* Not: gerçek gönderim için bir sunucu uç noktası (form servisi ya da e-posta API'si) bağlanmalı. */
      form.classList.add('is-sent');
      const ok = $('#formOk');
      if (ok) ok.focus();
    });
  }

  /* ---------- Kaydırınca beliren içerik ---------- */
  if ('IntersectionObserver' in window) {
    const revealIO = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('is-in'); revealIO.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    $$('.reveal').forEach(el => revealIO.observe(el));

    /* sayfa kaydırılınca üst kapsül koyulaşır ve üst kenar efekti görünür */
    const sentinel = $('.top-sentinel');
    if (sentinel) {
      new IntersectionObserver(([en]) => root.classList.toggle('is-scrolled', !en.isIntersecting)).observe(sentinel);
    }
  } else {
    root.classList.add('no-reveal');
  }

  /* ---------- SSS: aynı anda tek cevap açık (eski tarayıcılar için) ---------- */
  if (!('name' in HTMLDetailsElement.prototype)) {
    const qas = $$('details.qa');
    qas.forEach(d => d.addEventListener('toggle', () => {
      if (d.open) qas.forEach(o => { if (o !== d) o.open = false; });
    }));
  }

  /* yazı tipi yüklenince sekme genişlikleri değişir; lensleri yeniden hizala */
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(() => lenses.forEach(l => l.relayout()));
})();
