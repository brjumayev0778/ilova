/* Fasl manzarasi: bosh sahifa tepasidagi jonli yo'lak. Tashqi kutubxona, rasm yoki tarmoq so'rovi yo'q, hech qayerga hech narsa yozmaydi.
   Fasl va soat qurilmaning o'z vaqtidan olinadi. Xato bo'lsa, faqat yo'lak yo'qoladi, ilova ishlayveradi.
   Oldindan ko'rish: ?mavsum=qish|yangi-yil|bahor|yoz|kuz&soat=21 (yoki soat=17.5)
   Tuzilishi: osmon, tepalik va daraxtlar bir marta chizib qo'yiladi (daqiqada bir yangilanadi); har kadrda faqat zarralar chiziladi. */
(function () {
  "use strict";
  var H = 96, TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max;
  var cv, g, back, front, W = 0, DPR = 1, raf = 0, prev = 0, painted = -1, seen = false, host = null, watch, sizer, bits = [], clouds = [], stars = [], lamps = [], now = null, sprites = {};
  var calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var query = new URLSearchParams(location.search);
  var stats = { n: 0, sum: 0, max: 0 };

  /* ---------- vaqt va fasl ---------- */
  var RISE = [7.78, 7.33, 6.63, 5.8, 5.13, 4.87, 5.07, 5.53, 6.03, 6.53, 7.1, 7.6], SET = [17.25, 17.87, 18.4, 18.93, 19.47, 19.93, 19.93, 19.4, 18.6, 17.77, 17.1, 16.93];   /* Toshkent, oy o'rtasi */
  var SAMPLE = { qish: [1, 5], "yangi-yil": [11, 24], bahor: [3, 10], yoz: [6, 10], kuz: [9, 15] };
  function moment() {
    var d = new Date(), m = d.getMonth(), day = d.getDate(), t = d.getHours() + d.getMinutes() / 60, s = SAMPLE[query.get("mavsum")], q = parseFloat(query.get("soat"));
    if (s) { m = s[0]; day = s[1]; }
    if (q >= 0 && q < 24) t = q;
    return { t: t, rise: RISE[m], set: SET[m], season: m === 11 || m < 2 ? "qish" : m < 5 ? "bahor" : m < 8 ? "yoz" : "kuz", feast: (m === 11 && day >= 15) || (m === 0 && day <= 15) };
  }

  /* ---------- rang ---------- */
  function mix(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }
  function css(c, a) { return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a == null ? 1 : a) + ")"; }
  function hex(s) { var n = parseInt(s, 16); return [n >> 16, n >> 8 & 255, n & 255]; }
  /* tepa, o'rta, ufq rangi; yerga tushadigan soya rangi va kuchi */
  function pal(a, b, c, shade, k) { return [hex(a), hex(b), hex(c), hex(shade).concat(k)]; }
  var NIGHT = pal("0a1433", "16264f", "2c4272", "0b1738", 0.52), EARLY = pal("26315f", "655b8e", "d98f8c", "2a2a5c", 0.42), GLOW = pal("5b87bd", "f3b98e", "ffd9a0", "c96f4a", 0.16),
    DUSK = pal("2b2c5e", "8b5585", "f08a5d", "3a2350", 0.4), GOLD = pal("6d8fc4", "f7b27c", "ffd58c", "d0713c", 0.2);
  var DAY = { qish: pal("6fa3d4", "a9cbe8", "e3eff8", "8fb4dc", 0.05), bahor: pal("4d9fe0", "93cbf0", "dff2f4", "ffffff", 0), yoz: pal("2f8fe0", "7cc1ef", "d8eef2", "ffffff", 0), kuz: pal("6c9fce", "b4cfe0", "f6e6cb", "e0a050", 0.06) };
  function light(m) {
    var day = DAY[m.season], keys = [[m.rise - 1.5, NIGHT], [m.rise - 0.5, EARLY], [m.rise + 0.35, GLOW], [m.rise + 1.8, day], [m.set - 1.8, day], [m.set - 0.35, GOLD], [m.set + 0.45, DUSK], [m.set + 1.5, NIGHT]];
    if (m.t <= keys[0][0] || m.t >= keys[7][0]) return NIGHT;
    for (var i = 1; i < 8; i++) if (m.t <= keys[i][0]) { var k = (m.t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]); k = k * k * (3 - 2 * k); return NIGHT.map(function (_, j) { return mix(keys[i - 1][1][j], keys[i][1][j], k); }); }
    return NIGHT;
  }
  function dark(m) { return max(0, min(1, m.t < 12 ? (m.rise - 0.1 - m.t) / 1.1 : (m.t - m.set - 0.1) / 1.1)); }      /* 0 kunduz, 1 tun */

  /* har safar bir xil manzara chiqishi uchun takrorlanadigan "tasodif" */
  function dice(seed) { return function () { seed = seed + 0x6d2b79f5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function sheet(w, h, paint) { var c = document.createElement("canvas"), x = c.getContext("2d"); c.width = Math.ceil(w * DPR); c.height = Math.ceil(h * DPR); x.scale(DPR, DPR); x.lineCap = x.lineJoin = "round"; paint(x); return c; }
  function disc(x, px, py, r, fill) { x.fillStyle = fill; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill(); }
  function fall(x, y1, y2, list) { var l = x.createLinearGradient(0, y1, 0, y2); list.forEach(function (c, i) { l.addColorStop(i / (list.length - 1), c); }); return l; }

  /* ---------- yer ---------- */
  var LAND = {
    qish: { far: ["#9fb6cf", "#c3d3e3"], cap: 1, mid: ["#dde8f2", "#c0d2e3"], near: ["#ffffff", "#dbe7f2"] },
    bahor: { far: ["#7f9dba", "#a5bfcd"], cap: 0.6, mid: ["#93c572", "#6fae5c"], near: ["#6dbb51", "#479a41"] },
    yoz: { far: ["#7593ad", "#9fb7bf"], cap: 0.22, mid: ["#a3b85a", "#7c9e48"], near: ["#7fb444", "#558f36"] },
    kuz: { far: ["#8396ad", "#b0b6ba"], cap: 0.36, mid: ["#d3a552", "#b58440"], near: ["#c29a4b", "#99733a"] }
  };
  function midY(x) { return 67 - 7 * sin(x / 71 + 0.6) - 3 * sin(x / 29 + 2); }
  function nearY(x) { return 83 - 4.5 * sin(x / 96 + 2.1) - 1.6 * sin(x / 37); }
  function ground(x, f, fill) { x.fillStyle = fill; x.beginPath(); x.moveTo(0, H); for (var i = 0; i <= W + 4; i += 4) x.lineTo(i, f(i)); x.lineTo(W + 4, H); x.fill(); }

  function mountains(x, L) {
    var r = dice(11), px = -30, tops = [];
    while (px < W + 60) { tops.push([px, 27 + r() * 19, 34 + r() * 22]); px += 34 + r() * 30; }
    tops.forEach(function (p) {
      var w = p[2] * 1.25, y = p[1], base = 80, mx = p[0];
      x.fillStyle = fall(x, y, base, L.far); x.beginPath(); x.moveTo(mx - w, base); x.lineTo(mx - w * 0.42, y + 20); x.lineTo(mx - w * 0.28, y + 17); x.lineTo(mx, y); x.lineTo(mx + w * 0.2, y + 11); x.lineTo(mx + w * 0.34, y + 14); x.lineTo(mx + w, base); x.fill();
      x.fillStyle = "rgba(40,66,104,.13)"; x.beginPath(); x.moveTo(mx, y); x.lineTo(mx + w * 0.2, y + 11); x.lineTo(mx + w * 0.34, y + 14); x.lineTo(mx + w, base); x.lineTo(mx + w * 0.12, base); x.lineTo(mx + w * 0.07, y + 22); x.lineTo(mx - 2, y + 12); x.fill();
      var c = 5 + 17 * L.cap;                                                                    /* qorli cho'qqi */
      x.save(); x.beginPath(); x.moveTo(mx - w * 0.28, y + 17); x.lineTo(mx, y); x.lineTo(mx + w * 0.2, y + 11); x.lineTo(mx + w * 0.34, y + 14); x.lineTo(mx + w * 0.34, y + 40); x.lineTo(mx - w * 0.42, y + 40); x.lineTo(mx - w * 0.42, y + 20); x.clip();
      x.fillStyle = "rgba(255,255,255,.93)"; x.beginPath(); x.moveTo(mx - w, y - 4); x.lineTo(mx + w, y - 4); x.lineTo(mx + w, y + c * 0.8);
      for (var i = 6; i >= -6; i--) x.lineTo(mx + i * w / 12, y + c * (i % 2 ? 1.12 : 0.62)); x.fill(); x.restore();
    });
    x.fillStyle = fall(x, 48, 80, ["rgba(255,255,255,0)", "rgba(255,255,255,.34)"]); x.fillRect(0, 48, W, 34);          /* uzoqdagi tuman */
  }

  /* ---------- daraxtlar ---------- */
  function fir(x, px, py, s, snow, col) {
    x.fillStyle = "#6b4a33"; x.fillRect(px - s * 0.045, py - s * 0.12, s * 0.09, s * 0.14);
    for (var i = 0; i < 4; i++) {
      var y = py - s * (0.1 + i * 0.205), w = s * (0.34 - i * 0.066), h = s * 0.36;
      x.fillStyle = fall(x, y - h, y, [col[0], col[1]]); x.beginPath(); x.moveTo(px, y - h); x.quadraticCurveTo(px + w * 0.35, y - h * 0.3, px + w, y);
      for (var k = 3; k >= -3; k--) x.quadraticCurveTo(px + (k + 0.5) * w / 3.5, y + s * 0.045, px + k * w / 3.5, y - s * 0.012); x.quadraticCurveTo(px - w * 0.35, y - h * 0.3, px, y - h); x.fill();
      if (snow) { x.fillStyle = "rgba(255,255,255,.95)"; x.beginPath(); x.moveTo(px, y - h); x.quadraticCurveTo(px - w * 0.3, y - h * 0.35, px - w * 0.95, y - s * 0.005); x.quadraticCurveTo(px - w * 0.5, y - h * 0.24, px - w * 0.2, y - h * 0.3); x.quadraticCurveTo(px + w * 0.1, y - h * 0.4, px + w * 0.32, y - h * 0.36); x.quadraticCurveTo(px + w * 0.12, y - h * 0.7, px, y - h); x.fill(); }
    }
  }
  function poplar(x, px, py, s, a, b) { x.fillStyle = "#6f5440"; x.fillRect(px - 0.5, py - s * 0.2, 1, s * 0.2); var l = x.createLinearGradient(px - s * 0.14, 0, px + s * 0.14, 0); l.addColorStop(0, a); l.addColorStop(1, b); x.fillStyle = l; x.beginPath(); x.moveTo(px, py - s); x.bezierCurveTo(px + s * 0.2, py - s * 0.55, px + s * 0.17, py - s * 0.12, px, py - s * 0.12); x.bezierCurveTo(px - s * 0.17, py - s * 0.12, px - s * 0.2, py - s * 0.55, px, py - s); x.fill(); }
  var CROWN = { bahor: ["#e58fb0", "#f4b3cb", "#fbd3e0", "#fff1f6"], yoz: ["#2f7a35", "#3f9440", "#59ad4b", "#83c75f"], kuz: ["#b4511f", "#d9752a", "#ee9a34", "#fac353"] };
  function tree(x, px, py, s, season, seed) {
    var r = dice(seed), tips = [], bark = season === "qish" ? "#5d4a41" : "#694936";
    (function limb(bx, by, a, len, w, n) {
      var ex = bx + cos(a) * len, ey = by + sin(a) * len, mx = (bx + ex) / 2 + (r() - 0.5) * len * 0.22, my = (by + ey) / 2;
      x.strokeStyle = bark; x.lineWidth = w; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(mx, my, ex, ey); x.stroke();
      if (season === "qish" && w < 3.2) { x.strokeStyle = "rgba(255,255,255,.95)"; x.lineWidth = max(0.5, w * 0.5); x.beginPath(); x.moveTo(bx, by - w * 0.45); x.quadraticCurveTo(mx, my - w * 0.45, ex, ey - w * 0.45); x.stroke(); }
      if (n < 3) tips.push([ex, ey]);
      if (!n) return;
      limb(ex, ey, a - 0.3 - r() * 0.3, len * (0.7 + r() * 0.12), w * 0.64, n - 1); limb(ex, ey, a + 0.3 + r() * 0.3, len * (0.7 + r() * 0.12), w * 0.64, n - 1);
      if (r() > 0.55) limb(ex, ey, a + (r() - 0.5) * 0.3, len * 0.72, w * 0.55, n - 1);
    })(px, py, -Math.PI / 2, s * 0.27, s * 0.085, 4);
    var tones = CROWN[season]; if (!tones) return;
    var cy = py - s * 0.68, spots = [];
    tips.forEach(function (p) { for (var i = 0; i < 3; i++) spots.push([p[0] + (r() - 0.5) * s * 0.17, p[1] + (r() - 0.5) * s * 0.15]); });
    tones.forEach(function (c, i) {                                    /* pastdan tepaga: soyadan yorug'ga */
      x.fillStyle = c; var part = i / 3;
      spots.forEach(function (p) { if (r() > 0.92 - part * 0.32) return; if (i && (p[1] - cy) / s > 0.32 - part * 0.42 + r() * 0.12) return; var q = s * (0.062 - part * 0.03) * (0.7 + r() * 0.6); x.beginPath(); x.arc(p[0] - part * s * 0.03, p[1] - part * s * 0.035, q, 0, TAU); x.fill(); });
    });
  }

  /* ---------- uycha va qorbobo ---------- */
  function house(x, px, py, snow) {
    x.fillStyle = "#a9573f"; x.fillRect(px + 17, py - 27, 4.5, 10);
    x.fillStyle = fall(x, py - 16, py, ["#f6e7cf", "#e4cda9"]); x.fillRect(px, py - 15, 27, 16);
    x.fillStyle = "rgba(120,80,50,.16)"; x.fillRect(px + 19, py - 15, 8, 16);
    x.fillStyle = "#b9583c"; x.beginPath(); x.moveTo(px - 3.5, py - 14); x.lineTo(px + 5.5, py - 25.5); x.lineTo(px + 21.5, py - 25.5); x.lineTo(px + 30.5, py - 14); x.fill();
    if (snow) { x.fillStyle = "#fff"; x.beginPath(); x.moveTo(px - 4.5, py - 14.4); x.quadraticCurveTo(px + 1, py - 21, px + 5, py - 27); x.quadraticCurveTo(px + 13, py - 28.8, px + 22, py - 27); x.quadraticCurveTo(px + 26, py - 21, px + 31.5, py - 14.4); for (var i = 6; i >= 0; i--) x.quadraticCurveTo(px - 4.5 + (i + 0.5) * 36 / 7, py - 14.4 + (i % 2 ? 2.8 : 1.6), px - 4.5 + i * 36 / 7, py - 15.2); x.fill(); x.fillRect(px + 16.2, py - 28.6, 6, 2.4); }
    x.fillStyle = "#7a4b32"; x.fillRect(px + 11, py - 9, 5.4, 10); disc(x, px + 15.2, py - 4, 0.5, "#f3d18a");
    [[3.2], [19.4]].forEach(function (p) { x.fillStyle = "#6c4630"; x.fillRect(px + p[0] - 0.8, py - 11.3, 6, 6.6); x.fillStyle = "#9fc3d9"; x.fillRect(px + p[0], py - 10.5, 4.4, 5); x.fillStyle = "#6c4630"; x.fillRect(px + p[0] + 1.9, py - 10.5, 0.6, 5); });
  }
  function snowman(x, px, py) {
    function ball(y, r) { var l = x.createRadialGradient(px - r * 0.35, y - r * 0.4, r * 0.1, px, y, r); l.addColorStop(0, "#fff"); l.addColorStop(0.65, "#f3f8fd"); l.addColorStop(1, "#bfd2e6"); disc(x, px, y, r, l); }
    x.fillStyle = "rgba(70,105,150,.22)"; x.beginPath(); x.ellipse(px + 3, py + 0.6, 12, 2.2, 0, 0, TAU); x.fill();
    x.strokeStyle = "#6a4a36"; x.lineWidth = 1.1; [[-1, -7], [1, -9]].forEach(function (s) { x.beginPath(); x.moveTo(px + s[0] * 5, py - 16); x.lineTo(px + s[0] * 13, py - 15 + s[1]); x.moveTo(px + s[0] * 10.6, py - 15.4 + s[1] * 0.7); x.lineTo(px + s[0] * 13.4, py - 17.6 + s[1] * 0.45); x.stroke(); });
    ball(py - 7.4, 8.4); ball(py - 18.2, 6.3); ball(py - 27, 4.8);
    [-20.4, -17.4, -14.4].forEach(function (y) { disc(x, px + 0.4, py + y, 0.75, "#34302f"); });
    x.fillStyle = "#d23f3a"; x.beginPath(); x.moveTo(px - 4.8, py - 24.4); x.quadraticCurveTo(px, py - 21.6, px + 4.8, py - 24.4); x.lineTo(px + 4.6, py - 22.2); x.quadraticCurveTo(px, py - 19.4, px - 4.6, py - 22.2); x.fill();
    x.save(); x.translate(px + 3, py - 22); x.rotate(-0.22); x.fillStyle = "#c23531"; x.fillRect(-1.3, 0, 2.7, 7.4); x.fillStyle = "#fff"; x.fillRect(-1.3, 4.6, 2.7, 1); x.restore();
    disc(x, px - 1.6, py - 28, 0.7, "#2b2828"); disc(x, px + 1.8, py - 28, 0.7, "#2b2828");
    x.fillStyle = "#f08a2c"; x.beginPath(); x.moveTo(px + 0.1, py - 27.1); x.lineTo(px + 6, py - 25.9); x.lineTo(px + 0.2, py - 25.5); x.fill();
    x.fillStyle = "#2f3440"; x.beginPath(); x.ellipse(px, py - 30.8, 6, 1.25, 0, 0, TAU); x.fill(); x.fillRect(px - 3.7, py - 37.4, 7.4, 6.6); x.fillStyle = "#d23f3a"; x.fillRect(px - 3.7, py - 33.2, 7.4, 1.6);
  }

  /* ---------- gul, o't, barg ---------- */
  function tufts(x, r, n, cols) { for (var i = 0; i < n; i++) { var px = r() * W, py = nearY(px) + 1 + r() * (H - nearY(px)), s = 2.4 + r() * 2.8; x.strokeStyle = cols[i % cols.length]; x.lineWidth = 0.7; for (var k = -1; k < 2; k++) { x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + k * 0.5, py - s * 0.6, px + k * 1.7, py - s); x.stroke(); } } }
  function tulip(x, px, py, s, c) { x.strokeStyle = "#3b8a3d"; x.lineWidth = 0.9; x.beginPath(); x.moveTo(px, py); x.lineTo(px, py - s); x.stroke(); x.beginPath(); x.moveTo(px, py - 0.5); x.quadraticCurveTo(px + 2.6, py - s * 0.4, px + 2.2, py - s * 0.75); x.stroke(); x.fillStyle = c; x.beginPath(); x.moveTo(px - 1.9, py - s - 3.4); x.lineTo(px - 0.9, py - s - 2.1); x.lineTo(px, py - s - 3.8); x.lineTo(px + 0.9, py - s - 2.1); x.lineTo(px + 1.9, py - s - 3.4); x.quadraticCurveTo(px + 2.3, py - s + 0.5, px, py - s + 0.6); x.quadraticCurveTo(px - 2.3, py - s + 0.5, px - 1.9, py - s - 3.4); x.fill(); }
  function poppy(x, px, py, s, c, eye) { x.strokeStyle = "#4c8a35"; x.lineWidth = 0.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 0.4, py - s); x.stroke(); for (var i = 0; i < 5; i++) disc(x, px + 0.4 + cos(i * TAU / 5) * 1.25, py - s + sin(i * TAU / 5) * 1.05, 1.1, c); disc(x, px + 0.4, py - s, 0.75, eye); }

  function landscape(x, m, tint, night) {
    var s = m.season, L = LAND[s], r = dice(5), i, px;
    mountains(x, L); ground(x, midY, fall(x, 56, 88, L.mid));
    var pop = { qish: ["#8b98a8", "#74808f"], bahor: ["#7fbf62", "#4f9a48"], yoz: ["#5d9c45", "#3b7a37"], kuz: ["#e9b440", "#c98328"] }[s];
    for (i = 0; i < W / 24; i++) { px = 8 + i * 24 + r() * 12; if (px > W * 0.03 && px < W * 0.03 + 48) continue; (r() > 0.36 ? function () { poplar(x, px, midY(px) + 2, 11 + r() * 7, pop[0], pop[1]); } : function () { fir(x, px, midY(px) + 2, 11 + r() * 4, s === "qish", ["#3f7a5c", "#2c5f49"]); })(); }
    ground(x, nearY, fall(x, 76, H, L.near));
    if (s === "qish") { x.fillStyle = "rgba(120,155,195,.2)"; for (i = 0; i < W / 60; i++) { px = r() * W; x.beginPath(); x.ellipse(px, nearY(px) + 7 + r() * 5, 14 + r() * 16, 1.2, 0, 0, TAU); x.fill(); } }
    var hx = W * 0.055, big = W * 0.87; house(x, hx, nearY(hx + 13) + 2, s === "qish");
    fir(x, hx + 41, nearY(hx + 41) + 3, 34, s === "qish", ["#3d8460", "#235a43"]);
    tree(x, big, nearY(big) + 4, 66, s, 21); if (W > 460) tree(x, W * 0.7, nearY(W * 0.7) + 2, 46, s, 8);
    if (s === "qish") { px = W * 0.4; snowman(x, px, nearY(px) + 5); if (m.feast) { px = W * 0.6; fir(x, px, nearY(px) + 4, 52, true, ["#35875c", "#1c553b"]); } }
    if (s === "bahor") { tufts(x, r, W / 5, ["#3f9140", "#8fd06a"]); for (i = 0; i < W / 17; i++) { px = hx + 50 + r() * (W - hx - 60); tulip(x, px, nearY(px) + 6 + r() * 6, 4 + r() * 2.6, ["#e23b3b", "#f0573f", "#f7c23c", "#ea4f7b"][i % 4]); } }
    if (s === "yoz") { tufts(x, r, W / 4, ["#4a8a33", "#a9cf58"]); for (i = 0; i < W / 13; i++) { px = hx + 48 + r() * (W - hx - 56); if (i % 3) poppy(x, px, nearY(px) + 5 + r() * 7, 3.6 + r() * 2.4, "#fff", "#f4b92f"); else poppy(x, px, nearY(px) + 5 + r() * 7, 4 + r() * 2.4, "#e5402f", "#3a2020"); } }
    if (s === "kuz") { tufts(x, r, W / 7, ["#a07c34", "#d8b45c"]); for (i = 0; i < W / 4; i++) { var near = r() < 0.5; px = near ? big + (r() - 0.5) * 70 : r() * W; x.fillStyle = ["#e0752b", "#f0a63a", "#c4482a", "#f5c755"][i % 4]; x.beginPath(); x.ellipse(px, nearY(px) + 3 + r() * 9, 1.8, 0.9, r() * 3, 0, TAU); x.fill(); } }
    if (tint[3] > 0.01) { x.globalCompositeOperation = "source-atop"; x.fillStyle = css(tint, tint[3]); x.fillRect(0, 0, W, H); x.globalCompositeOperation = "source-over"; }
    if (night > 0.02) {                                              /* derazadagi chiroq */
      var wy = nearY(hx + 13) + 2, l; x.globalAlpha = night;
      [5.4, 21.6].forEach(function (d) { l = x.createRadialGradient(hx + d, wy - 8, 0, hx + d, wy - 8, 15); l.addColorStop(0, "rgba(255,205,110,.55)"); l.addColorStop(1, "rgba(255,190,90,0)"); disc(x, hx + d, wy - 8, 15, l); x.fillStyle = "#ffdd8a"; x.fillRect(hx + d - 2.2, wy - 10.5, 1.9, 5); x.fillRect(hx + d + 0.3, wy - 10.5, 1.9, 5); }); x.globalAlpha = 1;
    }
  }

  /* ---------- osmon ---------- */
  function sky(x, m, p, night) {
    x.fillStyle = fall(x, 0, 78, [css(p[0]), css(p[1]), css(p[2])]); x.fillRect(0, 0, W, H);
    var k = (m.t - m.rise) / (m.set - m.rise), l, px, py;
    if (k > -0.05 && k < 1.05) {
      px = W * (0.1 + 0.8 * k); py = 66 - sin(max(0, min(1, k)) * Math.PI) * 45; var low = 1 - min(1, sin(max(0, min(1, k)) * Math.PI) * 1.8), core = mix([255, 246, 205], [255, 190, 110], low);
      l = x.createRadialGradient(px, py, 0, px, py, 62); l.addColorStop(0, css(core, 0.75)); l.addColorStop(0.25, css(core, 0.3)); l.addColorStop(1, css(core, 0)); x.fillStyle = l; x.fillRect(0, 0, W, H); disc(x, px, py, 9.5, css(mix(core, [255, 255, 255], 0.35)));
    }
    if (night > 0.05) {
      var len = 24 - (m.set - m.rise); k = ((m.t - m.set + 24) % 24) / len; px = W * (0.12 + 0.76 * k); py = 60 - sin(k * Math.PI) * 38; x.globalAlpha = night;
      l = x.createRadialGradient(px, py, 5, px, py, 34); l.addColorStop(0, "rgba(220,230,255,.4)"); l.addColorStop(1, "rgba(200,215,255,0)"); disc(x, px, py, 34, l); disc(x, px, py, 8.5, "#f4f1df");
      [[-2.8, -2, 1.9], [2.6, 1.6, 2.3], [-1.5, 3.8, 1.2], [3, -3.8, 1]].forEach(function (c) { disc(x, px + c[0], py + c[1], c[2], "rgba(190,188,176,.55)"); }); x.globalAlpha = 1; now.moon = [px, py];
    }
  }
  function cloudSprite(seed, tone) { return sheet(90, 34, function (x) { var r = dice(seed), i, a = []; for (i = 0; i < 11; i++) { var u = i / 10; a.push([14 + u * 62, 23 - sin(u * Math.PI) * (6 + r() * 5), 5 + sin(u * Math.PI) * (5 + r() * 3)]); } a.forEach(function (c) { disc(x, c[0], c[1] + 2, c[2], css(tone[1], 0.9)); }); a.forEach(function (c) { disc(x, c[0] - 0.8, c[1], c[2] * 0.92, css(tone[0], 0.95)); }); x.globalCompositeOperation = "destination-out"; x.fillStyle = fall(x, 22, 33, ["rgba(0,0,0,0)", "rgba(0,0,0,1)"]); x.fillRect(0, 22, 90, 12); }); }

  /* ---------- zarralar ---------- */
  function flake(x) { x.translate(10, 10); [["rgba(150,195,230,.4)", 1.9], ["#fff", 1]].forEach(function (p) { x.strokeStyle = p[0]; x.lineWidth = p[1]; for (var i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -8.4); x.moveTo(-2.4, -7.2); x.lineTo(0, -5); x.lineTo(2.4, -7.2); x.moveTo(-1.8, -4.4); x.lineTo(0, -2.7); x.lineTo(1.8, -4.4); x.stroke(); x.rotate(TAU / 6); } }); }
  function soft(rgb, solid) { return function (x) { var l = x.createRadialGradient(10, 10, 0, 10, 10, 9.5); l.addColorStop(0, css(rgb, 1)); l.addColorStop(solid, css(rgb, 0.85)); l.addColorStop(1, css(rgb, 0)); disc(x, 10, 10, 9.5, l); }; }
  function petal(a, b) { return function (x) { x.fillStyle = fall(x, 2, 18, [a, b]); x.beginPath(); x.moveTo(10, 18.5); x.bezierCurveTo(1, 13, 2, 3, 8, 1.6); x.lineTo(10, 4); x.lineTo(12, 1.6); x.bezierCurveTo(18, 3, 19, 13, 10, 18.5); x.fill(); }; }
  function leaf(a, b) { return function (x) { x.fillStyle = fall(x, 2, 18, [a, b]); x.beginPath(); x.moveTo(10, 1); x.bezierCurveTo(18, 5, 17, 13, 10, 16); x.bezierCurveTo(3, 13, 2, 5, 10, 1); x.fill(); x.strokeStyle = "rgba(100,45,15,.65)"; x.lineWidth = 0.9; x.beginPath(); x.moveTo(10, 19.5); x.lineTo(10, 4); x.moveTo(10, 11); x.lineTo(13.5, 8); x.moveTo(10, 11); x.lineTo(6.5, 8); x.stroke(); }; }
  function seed(x) { x.strokeStyle = "rgba(255,255,255,.95)"; x.lineWidth = 0.7; for (var i = -3; i < 4; i++) { x.beginPath(); x.moveTo(10, 10); x.lineTo(10 + sin(i * 0.36) * 8, 10 - cos(i * 0.36) * 8); x.stroke(); } x.beginPath(); x.moveTo(10, 10); x.lineTo(10, 17); x.stroke(); disc(x, 10, 17.4, 1, "#a98455"); }
  var DRAW = { ball: soft([255, 255, 255], 0.5), flake: flake, p0: petal("#fff3f7", "#f7a9c4"), p1: petal("#ffd6e4", "#ef86ab"), l0: leaf("#ffc84d", "#e0801e"), l1: leaf("#f58d3e", "#c03d1c"), l2: leaf("#f0d766", "#b98f28"), seed: seed, fly: soft([225, 255, 120], 0.16) };
  function sprite(k) { return sprites[k] || (sprites[k] = sheet(20, 20, DRAW[k])); }
  function any(a, b) { return a + Math.random() * (b - a); }
  function make(fresh) {
    var z = Math.random(), b = { x: any(0, W), y: fresh ? any(0, H) : -12, a: any(0, TAU), q: any(0.5, 1.3), p: any(0, TAU), spin: any(-1, 1), flip: 0 };
    if (now.season === "qish") { if (z > 0.82) { b.k = "flake"; b.s = any(7, 11); b.vy = any(15, 21); b.o = 0.95; } else { b.k = "ball"; b.s = 1.8 + z * 4; b.vy = 7 + z * 14; b.o = 0.55 + z * 0.5; b.spin = 0; } b.sw = 4 + b.s; }
    else if (now.season === "bahor") { b.k = z > 0.5 ? "p0" : "p1"; b.s = any(4, 7.5); b.vy = any(8, 15); b.vx = -any(5, 12); b.sw = 9; b.flip = 1; b.o = 0.95; if (!fresh && z > 0.35) { b.x = W * 0.87 + any(-26, 40); b.y = any(22, 48); b.born = 0; } }
    else if (now.season === "kuz") { b.k = "l" + (z * 3 | 0); b.s = any(5.5, 9.5); b.vy = any(10, 18); b.vx = -any(5, 13); b.sw = 13; b.flip = 1; b.o = 1; if (!fresh && Math.random() > 0.35) { b.x = W * 0.87 + any(-26, 40); b.y = any(24, 48); b.born = 0; } }
    else if (now.night > 0.5) { b.k = "fly"; b.s = any(6, 9); b.vy = 0; b.y = any(54, 90); b.sw = 9; b.o = 1; b.glow = 1; b.spin = 0; }
    else { b.k = "seed"; b.s = any(7, 11); b.vy = -any(1, 4); b.vx = any(4, 9); b.sw = 5; b.o = 0.95; b.lean = 1; b.y = fresh ? any(10, 80) : any(50, 84); if (!fresh) b.x = -10; }
    return b;
  }
  function count() { var s = now.season; return Math.round(s === "qish" ? min(80, W / 6) : s === "yoz" ? min(16, W / 34) : min(20, W / 26)); }

  /* ---------- qurish va kadr ---------- */
  function build() {
    var m = moment(), p = light(m), old = now, night = dark(m); now = m; m.night = night;
    back = sheet(W, H, function (x) { sky(x, m, p, night); }); front = sheet(W, H, function (x) { landscape(x, m, p[3], night); });
    var tone = [mix(mix([255, 255, 255], p[2], 0.22), [58, 74, 116], night * 0.86), mix(mix([206, 220, 234], p[1], 0.4), [38, 52, 92], night * 0.86)], r = dice(3), i, n = Math.ceil(W / 190) + 1;
    for (i = 0; i < n; i++) { var c = clouds[i] || { x: (i + 0.2 + r() * 0.5) * W / n, y: 1 + r() * 17, v: 1.2 + r() * 1.6, s: 0.62 + r() * 0.5 }; c.img = cloudSprite(40 + i, tone); clouds[i] = c; } clouds.length = n;
    r = dice(77); stars = []; if (night > 0.05) for (i = 0; i < W / 7; i++) stars.push([r() * W, r() * 52, 0.35 + r() * 0.75, r() * TAU, 0.6 + r() * 1.6]);
    lamps = []; if (m.season === "qish" && m.feast) { var tx = W * 0.6, ty = nearY(tx) + 4, col = ["255,214,90", "255,92,92", "110,200,255", "140,240,140", "255,150,230"]; for (i = 0; i < 17; i++) { var v = i / 16, w = 15 * (1 - v) * 0.92; lamps.push([tx + sin(i * 2.3) * w, ty - 8 - v * 39, col[i % 5], i * 1.7]); } }
    if (!old || old.season !== m.season || (old.night > 0.5) !== (night > 0.5)) bits = [];
    n = count(); while (bits.length < n) bits.push(make(true)); bits.length = n;
    painted = Date.now();
  }
  function star5(x, px, py, r) { x.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; x.lineTo(px + cos(a) * q, py + sin(a) * q); } x.fill(); }
  function draw(dt, ms) {
    var t = ms / 1000, i; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(back, 0, 0); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (stars.length) { g.fillStyle = "#fff"; stars.forEach(function (s) { if (now.moon && Math.abs(s[0] - now.moon[0]) < 11 && Math.abs(s[1] - now.moon[1]) < 11) return; g.globalAlpha = now.night * (0.45 + 0.5 * sin(t * s[4] + s[3])) + 0.05; g.fillRect(s[0] - s[2], s[1] - s[2], s[2] * 2, s[2] * 2); }); }
    clouds.forEach(function (c) { c.x += c.v * dt; if (c.x > W + 10) c.x = -92 * c.s; g.globalAlpha = 0.9 - now.night * 0.35; g.drawImage(c.img, c.x, c.y, 90 * c.s, 34 * c.s); });
    g.globalAlpha = 1; g.drawImage(front, 0, 0, W, H);
    if (now.season === "qish" || now.season === "kuz") {                     /* mo'ridan tutun */
      var hx = W * 0.055 + 19, hy = nearY(W * 0.055 + 13) - 27, f = now.night > 0.5 ? "150,165,200" : "255,255,255";
      for (i = 0; i < 6; i++) { var u = (t * 0.13 + i / 6) % 1; g.globalAlpha = (1 - u) * 0.42 * min(1, u * 8); g.fillStyle = "rgb(" + f + ")"; g.beginPath(); g.arc(hx + u * 11 + sin(t * 0.8 + u * 5) * 2.4 * u, hy - u * 24, 1.5 + u * 4.6, 0, TAU); g.fill(); }
    }
    if (lamps.length) {
      lamps.forEach(function (l) { var on = 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 2.1 + l[3])); g.globalAlpha = on * (0.28 + now.night * 0.3); g.fillStyle = "rgb(" + l[2] + ")"; g.beginPath(); g.arc(l[0], l[1], 3.4, 0, TAU); g.fill(); g.globalAlpha = 0.45 + on * 0.55; g.beginPath(); g.arc(l[0], l[1], 1.25, 0, TAU); g.fill(); });
      g.globalAlpha = 1; g.fillStyle = "#ffd34d"; star5(g, W * 0.6, nearY(W * 0.6) + 4 - 52, 4.2);
    }
    var wind = sin(t / 6) * 5 + sin(t / 2.3) * 2;
    for (i = 0; i < bits.length; i++) {
      var b = bits[i], z = b.s; b.y += b.vy * dt; b.x += ((b.vx || 0) + wind * (b.glow ? 0 : z / 8) + sin(t * b.q + b.p) * b.sw) * dt; if (b.glow) b.y += cos(t * b.q * 0.8 + b.p) * 5 * dt; b.a += b.spin * dt; if (b.born != null) b.born = min(1, b.born + dt * 1.5);
      if (b.y > H + z || b.y < -14 || b.x < -46 || b.x > W + 46) { b = bits[i] = make(false); z = b.s; }
      g.globalAlpha = b.o * (b.born == null ? 1 : b.born) * (b.glow ? max(0, sin(t * b.q + b.p)) : 1);
      if (b.spin || b.lean) { var a = b.lean ? sin(t * b.q + b.p) * 0.3 : b.a, f2 = b.flip ? 0.35 + 0.65 * Math.abs(cos(t * b.q + b.p)) : 1, c = cos(a) * DPR, s = sin(a) * DPR; g.setTransform(c * f2, s * f2, -s, c, b.x * DPR, b.y * DPR); g.drawImage(sprite(b.k), -z / 2, -z / 2, z, z); g.setTransform(DPR, 0, 0, DPR, 0, 0); }
      else g.drawImage(sprite(b.k), b.x - z / 2, b.y - z / 2, z, z);
    }
    g.globalAlpha = 1;
  }
  function frame(ms) {
    raf = requestAnimationFrame(frame); if (ms - prev < 31) return;            /* sekundiga 30 kadr atrofida */
    var dt = min(0.1, (ms - prev) / 1000); prev = ms;
    try { var t0 = performance.now(); if (Date.now() - painted > 60000) build(); draw(dt, ms); var d = performance.now() - t0; stats.n++; stats.sum += d; stats.max = max(stats.max, d); } catch (e) { fail(e); }
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function go() { stop(); if (!host || !seen || document.hidden || !W) return; try { if (Date.now() - painted > 60000) build(); if (calm.matches) draw(0, 4000); else { prev = performance.now(); draw(0, prev); raf = requestAnimationFrame(frame); } } catch (e) { fail(e); } }
  function fail(e) { stop(); if (watch) watch.disconnect(); if (sizer) sizer.disconnect(); if (host) host.hidden = true; host = null; if (window.console) console.warn("Manzara:", e); }
  function fit() { var w = host ? host.clientWidth : 0; if (!w || w === W) return; W = w; DPR = min(window.devicePixelRatio || 1, 3); cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); sprites = {}; bits = []; clouds = []; painted = -1; go(); }

  window.Manzara = {
    stats: stats,
    mount: function (box) {
      if (host || !window.IntersectionObserver || !window.ResizeObserver) return;
      try {
        host = box; cv = document.createElement("canvas"); g = cv.getContext("2d", { alpha: false }); host.replaceChildren(cv);
        sizer = new ResizeObserver(fit); sizer.observe(host);
        /* boshqa bo'limga o'tilsa yoki pastga surilsa, chizish to'liq to'xtaydi */
        watch = new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; if (seen) { fit(); go(); } else stop(); }); watch.observe(host);
        document.addEventListener("visibilitychange", go); if (calm.addEventListener) calm.addEventListener("change", go);
        setInterval(function () { if (calm.matches && !raf) go(); }, 60000);
      } catch (e) { fail(e); }
    }
  };
})();
