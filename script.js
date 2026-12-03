(function () {
  var ctx = null;
  function audio() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
    return ctx;
  }
  // Her ses hafif farklı perdede çıksın diye rastgele çarpan: [min, max] aralığında,
  // bir öncekine çok yakın olmayan bir değer seçer.
  var lastRand = {};
  function rnd(key, min, max) {
    var v, tries = 0, prev = lastRand[key];
    do { v = min + Math.random() * (max - min); tries++; }
    while (prev !== undefined && Math.abs(v - prev) < (max - min) * 0.25 && tries < 8);
    lastRand[key] = v;
    return v;
  }

  // Ortak çıkış: tüm sesler bir limiter'dan geçer (aşırı yüksek tepe = patlama olmaz)
  var out = null, keep = null;
  function master(c) {
    if (out) return out;
    var lim = c.createDynamicsCompressor();
    lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 12;
    lim.attack.value = 0.003; lim.release.value = 0.12;
    lim.connect(c.destination);
    out = lim;
    return out;
  }
  // Uzun bekleyişten sonra bazı ses kartları/Bluetooth cihazlar kapanır, ilk ses "pop" yapar.
  // Duyulmayacak kadar kısık, sürekli bir sinyal cihazı uyanık tutar.
  function keepAlive(c) {
    if (keep) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = "sine"; o.frequency.value = 40; g.gain.value = 0.0006;
    o.connect(g); g.connect(c.destination); o.start();
    keep = o;
  }

  var noise = null;
  function noiseBuf(c) {
    if (!noise) {
      var n = c.sampleRate * 2, m = Math.floor(c.sampleRate * 0.1), raw = new Float32Array(n + m), last = 0, i, sum = 0, peak = 0;
      for (i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last; } // kahverengi gürültü: derin, yumuşak
      for (i = 0; i < m; i++) { raw[i] = raw[i] * (i / m) + raw[n + i] * (1 - i / m); } // başı ve sonu birleştir: döngüde çıtlama olmaz
      for (i = 0; i < n; i++) sum += raw[i];
      var mean = sum / n; // DC kaymasını sıfırla: kapı açılırken "tok" diye vuran basamak olmasın
      for (i = 0; i < n; i++) { raw[i] -= mean; if (Math.abs(raw[i]) > peak) peak = Math.abs(raw[i]); }
      noise = c.createBuffer(1, n, c.sampleRate);
      var d = noise.getChannelData(0);
      for (i = 0; i < n; i++) d[i] = raw[i] / peak * 0.9; // tepe değeri 0.9'a normalle
    }
    return noise;
  }
  // Alçak geçiren filtreden geçen yumuşak "üfleme": f = [başlangıç, tepe, bitiş] Hz
  // Her çağrıda rastgele tampon konumu ve çalma hızı kullanır, hep aynı ses çıkmaz.
  function puff(c, f, attack, dur, vol, rate) {
    var t = c.currentTime, s = c.createBufferSource(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true; s.playbackRate.value = rate || 1;
    lp.type = "lowpass"; lp.Q.value = 0.8;
    hp.type = "highpass"; hp.frequency.value = 40;
    lp.frequency.setValueAtTime(f[0], t);
    lp.frequency.exponentialRampToValueAtTime(f[1], t + attack);
    lp.frequency.exponentialRampToValueAtTime(f[2], t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    s.connect(lp); lp.connect(hp); hp.connect(g); g.connect(master(c));
    s.start(t, Math.random() * (noise.duration - 0.5));
    s.stop(t + dur + 0.05);
    return { g: g, s: s };
  }
  // Yumuşak, yavaş başlayan alçak gövde sesi (tıklamanın "basıldı" hissi)
  function body(c, f1, f2, attack, dur, vol) {
    var t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.02);
    o.connect(g); g.connect(master(c));
    o.start(t); o.stop(t + dur + 0.03);
  }

  // Hover: her seferinde yeni, kısa ömürlü bir ses. Öncekini hızla kısıp bitiriz;
  // böylece art arda hover'lar üst üste binmez. Uzun bekleyişten sonraki ilk hover
  // daha yavaş açılır (ani başlangıç = patlama).
  var current = null, lastHover = 0;
  function hover() {
    var c = audio(); if (!c || c.state !== "running") return;
    var t = c.currentTime;
    if (t - lastHover < 0.12) return; // çok sık tetiklemeyi sınırla
    var idle = t - lastHover > 1.5;
    lastHover = t;
    keepAlive(c);
    if (current) { // öncekini yumuşakça sustur
      try {
        var cg = current.g.gain;
        if (cg.cancelAndHoldAtTime) cg.cancelAndHoldAtTime(t); else cg.cancelScheduledValues(t);
        cg.setTargetAtTime(0, t, 0.015);
        current.s.stop(t + 0.12);
      } catch (e) {}
    }
    var k = rnd("hover", 0.75, 1.35);
    current = puff(c, [200 * k, 520 * k, 240 * k], idle ? 0.09 : 0.06, 0.34, 0.1, rnd("hoverRate", 0.85, 1.2));
  }
  // Ses yalnızca gerçek bir tıklamada çalar (kaydırma tıklama sayılmaz)
  function click() {
    var c = audio(); if (!c) return;
    var go = function () {
      keepAlive(c);
      var k = rnd("click", 0.7, 1.4);
      puff(c, [520 * k, 420 * k, 150 * k], 0.03, 0.3, 0.3, rnd("clickRate", 0.85, 1.2)); // rüzgar gibi yumuşak üfleme
      body(c, 130 * k, 70 * k, 0.025, 0.24, 0.1);                                        // altında hafif alçak basış
    };
    if (c.state === "running") go(); else c.resume().then(go).catch(function () {});
  }

  // Tarayıcılar ses motorunu ancak ilk dokunuş/tıklamadan sonra açar
  function unlock() { audio(); }
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });

  // Sesler: logolara (.tile) ve menü seçeneklerine (.item) hover, hepsine tıklama. Menü sonradan açıldığı için
  // dinleyiciler belge düzeyinde (event delegation) çalışır.
  document.addEventListener("pointerover", function (e) {
    if (e.pointerType !== "mouse") return;
    var t = e.target.closest && e.target.closest(".tile, .item");
    if (t && !t.contains(e.relatedTarget)) hover();
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".tile, .tab, .item")) click();
  });
})();

// Sekmeler: tıkla ya da ok tuşlarıyla geç
(function () {
  var tabs = [].slice.call(document.querySelectorAll(".tab"));
  var bar = document.querySelector(".tabs");
  // Koyu gri seçili alanı seçili sekmenin üstüne taşır (CSS geçişi kaydırma animasyonunu yapar)
  function slide() {
    var cur = tabs.filter(function (t) { return t.getAttribute("aria-selected") === "true"; })[0];
    if (!cur || !bar) return;
    bar.style.setProperty("--x", cur.offsetLeft + "px");
    bar.style.setProperty("--w", cur.offsetWidth + "px");
  }
  function select(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      var panel = document.getElementById(t.getAttribute("aria-controls"));
      panel.hidden = !on;
      panel.classList.remove("enter");
      if (on) { void panel.offsetWidth; panel.classList.add("enter"); } // geçiş animasyonunu yeniden başlat
    });
    slide();
    if (focus) tab.focus();
  }
  slide();
  requestAnimationFrame(function () { requestAnimationFrame(function () { if (bar) bar.classList.add("ready"); }); }); // ilk konumlama animasyonsuz
  window.addEventListener("resize", slide);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(slide);
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { select(t); });
    t.addEventListener("keydown", function (e) {
      var n = null;
      if (e.key === "ArrowRight") n = tabs[(i + 1) % tabs.length];
      else if (e.key === "ArrowLeft") n = tabs[(i - 1 + tabs.length) % tabs.length];
      if (n) { e.preventDefault(); select(n, true); }
    });
  });
})();

// Logo menüsü: logoya tıklayınca altında "Open link" ve "Copy ..." seçenekleri açılır
(function () {
  var main = document.querySelector("main"), menu = document.getElementById("menu");
  if (!main || !menu) return;
  var live = document.getElementById("live");
  var mTitle = document.getElementById("menu-title"), mChip = document.getElementById("menu-chip");
  var mOpen = document.getElementById("m-open"), mCopy = document.getElementById("m-copy");
  var caret = document.getElementById("menu-caret");
  var mLabel = document.getElementById("m-copy-label"), mVal = document.getElementById("m-copy-val");
  var cur = null;

  // Bildirim: "Username copied to clipboard!"
  var toast = document.getElementById("toast"), toastTimer = null;
  function showToast(kind) {
    if (!toast) return;
    toast.textContent = kind.charAt(0).toUpperCase() + kind.slice(1) + " copied to clipboard!";
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 1800);
  }
  function legacy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy") ? resolve() : reject(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacy(text); });
    }
    return legacy(text);
  }

  function openMenu(tile, viaKey) {
    if (cur === tile) { closeMenu(true); return; }
    var moving = !!cur; // zaten açıkken başka logoya geçiliyor: panel kayarak yer değiştirir
    if (cur) cur.setAttribute("aria-expanded", "false");
    cur = tile; tile.setAttribute("aria-expanded", "true");
    menu.classList.toggle("glide", moving);
    mTitle.textContent = tile.dataset.name;
    mChip.innerHTML = tile.querySelector(".ico").innerHTML;
    mOpen.href = tile.dataset.href;
    mLabel.textContent = "Copy " + tile.dataset.kind;
    mVal.textContent = tile.dataset.copy;
    menu.setAttribute("aria-hidden", "false");
    // Konum: logonun altı, yer yoksa üstü; yatayda main içinde kalır
    var m = main.getBoundingClientRect(), r = tile.getBoundingClientRect();
    var w = menu.offsetWidth, h = menu.offsetHeight;
    var gap = 14; // üçgene yer bırakır
    var cx = r.left + r.width / 2 - m.left;
    var left = Math.max(0, Math.min(cx - w / 2, m.width - w));
    var below = r.bottom + gap + h <= window.innerHeight || r.top - gap - h < 0;
    menu.style.left = left + "px";
    menu.style.top = (below ? r.bottom - m.top + gap : r.top - m.top - h - gap) + "px";
    var ax = Math.max(22, Math.min(cx - left, w - 22)); // üçgen panelin yuvarlak köşelerine girmesin
    caret.style.setProperty("--ax", ax + "px");
    menu.style.setProperty("--ox", ax + "px");
    menu.style.setProperty("--oy", below ? "0" : "100%");
    menu.classList.toggle("up", !below);
    if (moving) { menu.classList.remove("swap"); void menu.offsetWidth; menu.classList.add("swap"); }
    menu.classList.add("open");
    if (viaKey) mOpen.focus();
  }
  function closeMenu(refocus) {
    if (!cur) return;
    var t = cur; cur = null;
    t.setAttribute("aria-expanded", "false");
    menu.classList.remove("open", "glide", "swap"); menu.setAttribute("aria-hidden", "true");
    if (refocus) t.focus();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest(".tile");
    if (t) { openMenu(t, e.detail === 0); return; } // e.detail === 0: klavye (Enter/Space)
    if (!menu.contains(e.target)) closeMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (!cur) return;
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      var items = [mOpen, mCopy], i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    } else if (e.key === "Tab" || (e.target.closest && e.target.closest(".tab"))) closeMenu(false);
  });
  window.addEventListener("scroll", function () { closeMenu(false); }, { passive: true });
  window.addEventListener("resize", function () { closeMenu(false); });
  mOpen.addEventListener("click", function () { closeMenu(false); });

  mCopy.addEventListener("click", function () {
    var t = cur; if (!t) return;
    var text = t.dataset.copy, kind = t.dataset.kind || "text";
    copyText(text).then(function () {
      showToast(kind);
      if (live) live.textContent = kind + " copied: " + text;
    }).catch(function () {});
    closeMenu(true);
  });
})();

// Düşünce balonu: cümleler dusunceler.md dosyasından okunur, sayfa her açıldığında biri rastgele seçilir.
// Cümle eklemek/silmek için sadece dusunceler.md dosyasını düzenle, bu dosyaya dokunmana gerek yok.
(function () {
  var box = document.querySelector(".thought");
  var el = document.querySelector(".bubble em");
  if (!box || !el) return;

  function parse(text) {
    return text.replace(/^\uFEFF/, "").split(/\r?\n/)
      .map(function (l) { return l.trim().replace(/^[-*]\s+/, ""); })
      .filter(function (l) { return l && l.charAt(0) !== "#"; });
  }

  // Metin alt satıra taşınca balon sağda boşluk bırakmasın: satır sayısı değişmeyen en dar genişliğe daralt.
  // Ölçüm kesirli piksel (getComputedStyle) ile yapılır: offsetWidth tam sayıya yuvarlandığı için
  // genişlik gerçek değerden 0.x px dar kalıp metni gereksiz yere alt satıra atıyordu.
  function cw() { return parseFloat(getComputedStyle(el).width) || 0; }
  function fit() {
    el.style.width = "";
    var full = cw(), h = el.offsetHeight;
    if (!full) return;
    var lo = 0, hi = full;
    for (var i = 0; i < 16; i++) {
      var mid = (lo + hi) / 2;
      el.style.width = mid + "px";
      // Tek kelimelik cümlede satır bölünemez (yükseklik değişmez): taşma da "çok dar" sayılır, yoksa genişlik 0'a iner
      if (el.offsetHeight > h || el.scrollWidth > mid + 0.5) lo = mid; else hi = mid;
    }
    el.style.width = (hi + 0.5) + "px"; // yarım piksellik pay: yuvarlama yüzünden taşma olmasın
    if (el.offsetHeight > h) el.style.width = full + "px"; // yine de sığmazsa daraltma
  }

  fetch("dusunceler.md", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(function (text) {
      var list = parse(text);
      if (!list.length) return;
      el.textContent = list[Math.floor(Math.random() * list.length)];
      box.hidden = false;
      fit();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
      window.addEventListener("resize", fit);
      window.addEventListener("load", fit);
    })
    .catch(function () {}); // dosya okunamazsa balon gizli kalır
})();
