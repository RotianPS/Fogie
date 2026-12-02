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

  var links = document.querySelectorAll("a.link, .tab, .copy");
  for (var i = 0; i < links.length; i++) {
    links[i].addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && (e.currentTarget.classList.contains("link") || e.currentTarget.classList.contains("copy"))) hover(); });
    links[i].addEventListener("click", click);
  }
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
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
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

// Kopyala butonları: kullanıcı adını / arkadaş kodunu panoya alır
(function () {
  var live = document.getElementById("live");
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
  var buttons = document.querySelectorAll(".copy");
  for (var i = 0; i < buttons.length; i++) {
    (function (btn) {
      var timer = null;
      btn.addEventListener("click", function () {
        copyText(btn.getAttribute("data-copy")).then(function () {
          btn.classList.add("copied");
          showToast(btn.getAttribute("data-kind") || "text");
          btn.setAttribute("aria-label", "Copied");
          if (live) live.textContent = btn.getAttribute("data-kind") + " copied: " + btn.getAttribute("data-copy");
          clearTimeout(timer);
          timer = setTimeout(function () {
            btn.classList.remove("copied");
            btn.setAttribute("aria-label", "Copy " + btn.getAttribute("data-kind"));
          }, 1600);
        }).catch(function () {});
      });
    })(buttons[i]);
  }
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
      if (el.offsetHeight > h) lo = mid; else hi = mid;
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
