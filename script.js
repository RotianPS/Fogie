(function () {
  var ctx = null;
  function audio() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
    return ctx;
  }
  function blip(type, f1, f2, dur, vol) {
    var c = audio(); if (!c || c.state !== "running") return;
    var t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  var noise = null;
  function wind() {
    var c = audio(); if (!c || c.state !== "running") return;
    if (!noise) {
      noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      var d = noise.getChannelData(0), last = 0;
      for (var i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } // kahverengi gürültü: derin, yumuşak
    }
    var t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noise; s.loop = true;
    f.type = "lowpass"; f.Q.value = 0.8;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(520, t + 0.28);
    f.frequency.exponentialRampToValueAtTime(240, t + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    s.connect(f); f.connect(g); g.connect(c.destination);
    s.start(t); s.stop(t + 0.65);
  }
  var hover = wind;
  var click = function () { blip("triangle", 520, 260, 0.11, 0.06); };

  // Tarayıcılar ses motorunu ancak ilk dokunuş/tıklamadan sonra açar
  function unlock() { audio(); }
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });

  var links = document.querySelectorAll("a.link");
  for (var i = 0; i < links.length; i++) {
    links[i].addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") hover(); });
    links[i].addEventListener("pointerdown", click);
    links[i].addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") click(); });
  }
})();
