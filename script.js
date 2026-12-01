(function () {
  var ctx = null;
  function audio() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
    return ctx;
  }
  var noise = null;
  function noiseBuf(c) {
    if (!noise) {
      var n = c.sampleRate, m = Math.floor(n * 0.1), raw = new Float32Array(n + m), last = 0, i;
      for (i = 0; i < raw.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = last * 3.5; } // kahverengi gürültü: derin, yumuşak
      for (i = 0; i < m; i++) { raw[i] = raw[i] * (i / m) + raw[n + i] * (1 - i / m); } // başı ve sonu birleştir: döngüde çıtlama olmaz
      noise = c.createBuffer(1, n, c.sampleRate);
      noise.getChannelData(0).set(raw.subarray(0, n));
    }
    return noise;
  }
  // Alçak geçiren filtreden geçen yumuşak "üfleme": f = [başlangıç, tepe, bitiş] Hz
  function puff(c, f, attack, dur, vol) {
    var t = c.currentTime, s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true;
    lp.type = "lowpass"; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(f[0], t);
    lp.frequency.exponentialRampToValueAtTime(f[1], t + attack);
    lp.frequency.exponentialRampToValueAtTime(f[2], t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(lp); lp.connect(g); g.connect(c.destination);
    s.start(t); s.stop(t + dur + 0.05);
  }
  // Yumuşak, yavaş başlayan alçak gövde sesi (tıklamanın "basıldı" hissi)
  function body(c, f1, f2, attack, dur, vol) {
    var t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  // Hover sesi tek bir paylaşılan "ses kaynağı"ndan çalar: art arda hover'larda
  // yeni ses eklenmez (üst üste binip gürültüye dönmez), aynı ses yumuşakça yeniden tetiklenir.
  var voice = null, lastHover = 0;
  function windVoice(c) {
    if (voice) return voice;
    var s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true;
    lp.type = "lowpass"; lp.Q.value = 0.8; lp.frequency.value = 220;
    g.gain.value = 0;
    s.connect(lp); lp.connect(g); g.connect(c.destination);
    s.start();
    voice = { lp: lp, g: g };
    return voice;
  }
  function hold(p, t) { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); }
  function hover() {
    var c = audio(); if (!c || c.state !== "running") return;
    var t = c.currentTime;
    if (t - lastHover < 0.12) return; // çok sık tetiklemeyi sınırla
    lastHover = t;
    var v = windVoice(c);
    hold(v.g.gain, t); hold(v.lp.frequency, t);
    v.g.gain.setTargetAtTime(0.1, t, 0.08);
    v.g.gain.setTargetAtTime(0, t + 0.22, 0.12);
    v.lp.frequency.setTargetAtTime(520, t, 0.1);
    v.lp.frequency.setTargetAtTime(240, t + 0.22, 0.15);
  }
  // Ses yalnızca gerçek bir tıklamada çalar (kaydırma tıklama sayılmaz)
  function click() {
    var c = audio(); if (!c) return;
    var go = function () {
      puff(c, [520, 420, 150], 0.03, 0.3, 0.32); // rüzgar gibi yumuşak üfleme, hızlı başlar
      body(c, 130, 70, 0.025, 0.24, 0.1);         // altında hafif alçak basış
    };
    if (c.state === "running") go(); else c.resume().then(go).catch(function () {});
  }

  // Tarayıcılar ses motorunu ancak ilk dokunuş/tıklamadan sonra açar
  function unlock() { audio(); }
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });

  var links = document.querySelectorAll("a.link");
  for (var i = 0; i < links.length; i++) {
    links[i].addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") hover(); });
    links[i].addEventListener("click", click);
  }
})();

// zzz: her "z" her döngüde birkaç derece rastgele eğik gelir
(function () {
  var zs = document.querySelectorAll(".zzz span");
  function tilt(el) { el.style.setProperty("--rot", (Math.random() * 40 - 20).toFixed(0) + "deg"); }
  for (var i = 0; i < zs.length; i++) {
    tilt(zs[i]);
    zs[i].addEventListener("animationiteration", function (e) { tilt(e.currentTarget); });
  }
})();
