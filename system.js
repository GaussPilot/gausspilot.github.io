/* GaussPilot system diagram: Fig. 2 of the paper, redrawn in the colours of the page and animated. No dependencies.
   The frames, labels and captions are HTML; this file draws everything inside the frames on one canvas, in the
   units of the design (1200 x 620), and steps through the five stages of the method.
   The camera frames and LiDAR sweeps are the sensor data of one navtest scene, the bird's-eye views, the candidates,
   the attention and the scores are the model outputs on it (data/scenes/<id>.json, <id>.jpg, <id>_lidar.jpg);
   the token squares are schematic. */
(function () {
  "use strict";

  var root = document.getElementById("system");
  if (!root || !window.fetch || !window.Promise) return;

  var W = 1200, H = 620;
  /* The colours of the two versions of the page (<html data-theme>). Night follows the overview video: blue = observed,
     gold = forecast. Day follows Fig. 2 of the paper: grey = what is given, green = what GaussPilot predicts and plans,
     blue = the attention of the proxy and the training-only paths, gold = the other vehicles.
       bg .. cross      the map of a bird's-eye view            veh, seen, still, alpha   its Gaussians and their opacities
       att*             Gaussians under attention (attOverVeh: drawn over the vehicles, which keep their colour)
                                                                cand, plan, ribbon, ego*  trajectories and the ego vehicle
       obs*, fut*       frames and labels of observed and forecast times                  tok*   token squares
       chip*, link, wp* waypoint queries and their links        bar*, pick*               score table
       card*            time labels on the camera pictures      train, guide              training-only paths */
  var PALETTE = {
    dark: { bg: "#07090b", road: "#171b1f", edge: "#343b43", walk: "#0d0f12", park: "#111417", cross: "#262c33",
            veh: "#ffb81c", seen: "#8bb8e8", still: "#ffffff", alpha: [0.86, 0.15, 0.085],
            attObs: "#8bb8e8", attFut: "#ffb81c", attIdle: "#ffffff", attOverVeh: false,
            cand: "rgba(255,255,255,0.4)", plan: "#a4e01a", ribbon: "rgba(118,185,0,0.2)", egoEdge: "#a4e01a",
            obs: "#8bb8e8", obsInk: "#8bb8e8", fut: "#ffb81c", futInk: "#ffb81c", futFill: "#ffb81c", futTint: "",
            tokHist: "#8bb8e8", tokTrack: "#7d848c", tokTrackDashed: false, tokEgo: "#76b900",
            chip: "rgba(255,255,255,0.04)", chipDone: "rgba(255,255,255,0.14)", chipOn: "#ffffff", chipLine: "#353c44",
            chipText: "#a7abb0", chipSub: "#6b7076", chipTextOn: "#000000",
            link: "rgba(255,255,255,0.8)", wpPath: "rgba(255,255,255,0.75)", wpDot: "#ffffff", wpRing: "rgba(255,255,255,0.75)",
            bar: "rgba(255,255,255,0.07)", barFill: "rgba(255,255,255,0.55)", pickBg: "rgba(118,185,0,0.16)",
            cardT0: "#ffffff", cardObs: "#8bb8e8", cardFut: "#8bb8e8", train: "#8bb8e8", guide: "#ffb81c",
            line: "#353c44", lineHi: "#69727c", green: "#76b900", greenHi: "#a4e01a",
            t0: "#ffffff", t2: "#a7abb0", t3: "#6b7076", panel: "#0b0d0f" },
    light: { bg: "#ffffff", road: "#e0e0e0", edge: "#b9bbbe", walk: "#f0f0ec", park: "#ececec", cross: "#d0d0d0",
             veh: "#ffb81c", seen: "#b0b0b0", still: "#b0b0b0", alpha: [0.95, 0.22, 0.18],
             attObs: "#2774ae", attFut: "#2774ae", attIdle: "#b0b0b0", attOverVeh: true,
             cand: "#b5d76e", plan: "#4b7a00", ribbon: "rgba(118,185,0,0.4)", egoEdge: "#1a1a1a",
             obs: "#8c8c8c", obsInk: "#5e5e5e", fut: "#76b900", futInk: "#4e7d00", futFill: "#76b900", futTint: "rgba(118,185,0,0.1)",
             tokHist: "#bdbdbd", tokTrack: "#8c8c8c", tokTrackDashed: true, tokEgo: "#bdbdbd",
             chip: "#e8f1f9", chipDone: "#d3e3f1", chipOn: "#2774ae", chipLine: "#a9c7e2",
             chipText: "#005587", chipSub: "#2774ae", chipTextOn: "#ffffff",
             link: "#2774ae", wpPath: "#4b7a00", wpDot: "#4b7a00", wpRing: "#2774ae",
             bar: "#ededed", barFill: "#8c8c8c", pickBg: "#eef6db",
             cardT0: "#ffffff", cardObs: "#d6d6d6", cardFut: "#a9c7e2", train: "#2774ae", guide: "#1a1a1a",
             line: "#bdbdbd", lineHi: "#5e5e5e", green: "#76b900", greenHi: "#4e7d00",
             t0: "#1a1a1a", t2: "#5e5e5e", t3: "#767676", panel: "#f6f6f6" }
  };
  function palette() { return PALETTE[document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark"]; }
  var COL = palette();
  var STAGES = 5, DUR = [2.8, 3.8, 3.0, 5.4, 3.6], HOLD = 1.8;
  var BLOCK_STAGE = { obs: 0, enc: 0, gsf: 1, mem: 1, ptg: 2, lsp: 3, sel: 4 };
  var FOCUS = [170, 780, 116, 603, 1087];                                 // x of each stage, for panning on narrow screens

  /* bird's-eye bitmaps: x 40 m ahead .. 8 m behind, y +-20 m, 8 px per metre, forward = up */
  var PPM = 8, X_FRONT = 40, X_REAR = -8, Y_HALF = 22, BW = 2 * Y_HALF * PPM, BH = (X_FRONT - X_REAR) * PPM;
  var MINIS = [1, 3, 5, 7, 11];                                           // frames of the querying row: t0 - 1 s, t0, +1, +2, +4 s
  var MINI_LABEL = ["t0 \u2212 1 s", "t0", "+ 1 s", "+ 2 s", "+ 4 s"];
  var N_HIST = 4, FRONT = 4.049, REAR = 1.127, HALF_W = 1.1485;

  function $(sel) { return root.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, u) { return a + (b - a) * u; }
  function ease(x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); }
  function bytes(b64) {
    var s = atob(b64), n = s.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function smoothPath(pts, n) {
    var p = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]]].concat(pts), L = pts.length, out = [];
    p.push([2 * pts[L - 1][0] - pts[L - 2][0], 2 * pts[L - 1][1] - pts[L - 2][1]]);
    for (var i = 1; i < p.length - 2; i++) {
      var a = p[i - 1], b = p[i], c = p[i + 1], d = p[i + 2];
      for (var k = 0; k < n; k++) {
        var u = k / n, u2 = u * u, u3 = u2 * u;
        out.push([0.5 * (2 * b[0] + (-a[0] + c[0]) * u + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * u2 + (-a[0] + 3 * b[0] - 3 * c[0] + d[0]) * u3),
                  0.5 * (2 * b[1] + (-a[1] + c[1]) * u + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * u2 + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * u3)]);
      }
    }
    out.push(pts[L - 1].slice(0, 2));
    return out;
  }

  var SPR = 48, sprites = {};
  function sprite(color) {
    if (sprites[color]) return sprites[color];
    var c = document.createElement("canvas");
    c.width = c.height = SPR;
    var g = c.getContext("2d"), grad = g.createRadialGradient(SPR / 2, SPR / 2, 0, SPR / 2, SPR / 2, SPR / 2);
    var r = parseInt(color.slice(1, 3), 16), gr = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16);
    for (var i = 0; i <= 10; i++) {
      var rho = 2.4 * i / 10, a = Math.exp(-0.5 * rho * rho) - Math.exp(-0.5 * 2.4 * 2.4);
      grad.addColorStop(i / 10, "rgba(" + r + "," + gr + "," + b + "," + Math.max(a, 0).toFixed(4) + ")");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, SPR, SPR);
    sprites[color] = c;
    return c;
  }

  /* ------------------------------------------------------------------------------------------------ scene */
  var D = null, cam = null, lidar = null, plain = [], attnCache = { q: -1, maps: [] };

  /* one frame of the scene memory as a bitmap; query >= 0 tints the Gaussians by the attention of that waypoint query */
  function renderBev(frame, query) {
    var c = document.createElement("canvas");
    c.width = BW;
    c.height = BH;
    var g = c.getContext("2d"), m = D.map, G = D.gauss, n = G.n;
    function X(y) { return (Y_HALF - y) * PPM; }
    function Y(x) { return (X_FRONT - x) * PPM; }
    function fill(list, color, stroke) {
      g.fillStyle = color;
      for (var k = 0; k < list.length; k++) {
        var a = list[k];
        g.beginPath();
        for (var i = 0; i < a.length; i += 2) {
          if (i) g.lineTo(X(a[i + 1]), Y(a[i])); else g.moveTo(X(a[i + 1]), Y(a[i]));
        }
        g.closePath();
        g.fill();
        if (stroke) g.stroke();
      }
    }
    g.fillStyle = COL.bg;
    g.fillRect(0, 0, BW, BH);
    fill(m.walkway, COL.walk);
    fill(m.carpark, COL.park);
    fill(m.intersection, COL.road);
    g.strokeStyle = COL.edge;
    g.lineWidth = 1;
    fill(m.lane, COL.road, true);
    fill(m.crosswalk, COL.cross);

    var observed = frame < N_HIST, vehRow = frame >= N_HIST - 1 ? Math.min(Math.round((frame - (N_HIST - 1)) / 2), 4) : -1;
    var w = D.attn.wA, a0 = (query * 12 + frame) * n, peak = 1, j;
    if (query >= 0) for (j = 0; j < n; j++) if (w[a0 + j] > peak) peak = w[a0 + j];
    var sStill = sprite(COL.still), sVeh = sprite(COL.veh), sSeen = sprite(COL.seen), k2 = PPM * 0.72 * 2.4 / (SPR / 2) / 64;
    for (j = 0; j < n; j++) {
      var x = G.meanA[(frame * n + j) * 2] / 100, y = G.meanA[(frame * n + j) * 2 + 1] / 100;
      if (x < X_REAR - 4 || x > X_FRONT + 4 || Math.abs(y) > Y_HALF + 4) continue;
      var h = G.headA[frame * n + j] * (Math.PI / 2) / 127, veh = vehRow >= 0 && G.vehA[vehRow * n + j];
      g.setTransform(1, 0, 0, 1, X(y), Y(x));
      g.rotate(Math.atan2(-Math.cos(h), -Math.sin(h)));
      g.scale(G.scaleA[(frame * n + j) * 2] * k2, G.scaleA[(frame * n + j) * 2 + 1] * k2);
      if (query < 0) {
        stamp(veh ? sVeh : observed ? sSeen : sStill, COL.alpha[veh ? 0 : observed ? 1 : 2]);
      } else {
        var tw = Math.pow(w[a0 + j] / peak, 0.8), under = veh && COL.attOverVeh;
        if (under) stamp(sVeh, COL.alpha[0]);
        if (!under || tw >= 0.04) stamp(sprite(tw < 0.04 ? COL.attIdle : observed ? COL.attObs : COL.attFut), lerp(0.05, 0.9, tw));
      }
    }
    function stamp(img, alpha) {
      g.globalAlpha = alpha;
      g.drawImage(img, -SPR / 2, -SPR / 2);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    return c;
  }

  function attnMaps(q) {
    if (attnCache.q !== q) {
      attnCache.q = q;
      attnCache.maps = MINIS.map(function (f) { return renderBev(f, q); });
    }
    return attnCache.maps;
  }

  function prepare(d) {
    var g = d.gauss;
    g.meanA = new Int16Array(bytes(g.mean).buffer);
    g.scaleA = bytes(g.scale);
    g.headA = new Int8Array(bytes(g.head).buffer);
    g.vehA = bytes(g.veh);
    d.attn.wA = bytes(d.attn.w);
    d.paths = d.trajs.map(function (tr) { return smoothPath([[0, 0]].concat(tr), 6); });
    d.plan = [[0, 0, 0]].concat(d.trajs[d.pick]);
    /* five rows of the score table: the selected trajectory and four of the others, spread over the range of LSP scores */
    var best = d.q[d.pick][5];
    var others = d.q.map(function (_, i) { return i; }).filter(function (i) { return i !== d.pick && d.q[i][5] < best - 0.005; })
      .sort(function (a, b) { return d.q[b][5] - d.q[a][5]; });
    var rows = [d.pick];
    for (var k = 0; k < 4 && others.length; k++) {
      var i = others[Math.min(Math.round((k + 0.5) / 4 * others.length), others.length - 1)];
      if (rows.indexOf(i) < 0) rows.push(i);
    }
    d.rows = rows.sort(function (a, b) { return a - b; });
    D = d;
    bitmaps();
  }
  function bitmaps() {
    plain = [];
    for (var f = 0; f < 12; f++) plain.push(renderBev(f, -1));
    attnCache.q = -1;
  }

  /* ------------------------------------------------------------------------------------------------ state */
  var canvas = $(".sys-canvas"), ctx = canvas.getContext("2d"), scroller = $(".sys-scroll");
  var S = { stage: 0, u: 0, playing: false, loop: true, hold: 0, train: 0, trainOn: false, visible: false, scale: 1, dpr: 1, clock: 0,
            panBlockedUntil: 0 };
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function prog(i) { return i < S.stage ? 1 : i === S.stage ? S.u : 0; }
  function lit(i) { return i < S.stage ? 1 : i === S.stage ? lerp(0.3, 1, clamp(S.u * 5, 0, 1)) : 0.3; }

  /* ------------------------------------------------------------------------------------------------ drawing */
  function text(s, x, y, size, color, align, weight) {
    ctx.font = (weight || 500) + " " + size + "px Inter, sans-serif";
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.fillText(s, x, y);
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function line(pts, head) {
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      if (i) ctx.lineTo(pts[i][0], pts[i][1]); else ctx.moveTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
    if (!head) return;
    var a = pts[pts.length - 2], b = pts[pts.length - 1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[0] - 7 * Math.cos(ang - 0.42), b[1] - 7 * Math.sin(ang - 0.42));
    ctx.lineTo(b[0] - 7 * Math.cos(ang + 0.42), b[1] - 7 * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  function along(pts, f) {
    var len = [], total = 0, i;
    for (i = 1; i < pts.length; i++) { len.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); total += len[i - 1]; }
    var s = clamp(f, 0, 1) * total;
    for (i = 0; i < len.length; i++) {
      if (s <= len[i] || i === len.length - 1) {
        var u = len[i] ? s / len[i] : 0;
        return [lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u)];
      }
      s -= len[i];
    }
    return pts[0];
  }
  /* a connector of the pipeline: grey before its stage, light after, with a dot that runs along it when the stage starts */
  function wire(pts, stage) {
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = S.stage >= stage ? COL.lineHi : COL.line;
    line(pts, true);
    if (S.stage === stage && S.u < 0.3) {
      var p = along(pts, S.u / 0.3);
      ctx.fillStyle = COL.greenHi;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3.4, 0, 6.2832);
      ctx.fill();
    }
  }
  function squares(x, y, n, color, shown, dashed) {
    for (var i = 0; i < n; i++) {
      var a = clamp(shown * n - i, 0, 1);
      if (a <= 0) continue;
      ctx.globalAlpha *= a;
      rr(x + i * 17, y - 6.5, 13, 13, 3);
      if (dashed) {
        ctx.setLineDash([2.5, 2.5]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
      ctx.globalAlpha /= a;
    }
  }
  /* part of a bird's-eye bitmap in the rectangle r = [x, y, w, h]; 48 m along the height */
  function bev(img, r) {
    var sw = Math.min(r[2] / r[3] * BH, BW);
    ctx.drawImage(img, (BW - sw) / 2, 0, sw, BH, r[0], r[1], r[2], r[3]);
  }
  function at(r, x, y) {
    var k = r[3] / (X_FRONT - X_REAR);
    return [r[0] + r[2] / 2 - y * k, r[1] + (X_FRONT - x) * k];
  }
  function path(r, pts, upTo) {
    var n = Math.max(2, Math.round(clamp(upTo, 0, 1) * (pts.length - 1)) + 1);
    ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var p = at(r, pts[i][0], pts[i][1]);
      if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    }
    ctx.stroke();
  }
  function ego(r, pose, alpha) {
    var c = Math.cos(pose[2]), s = Math.sin(pose[2]);
    ctx.beginPath();
    [[FRONT, HALF_W], [FRONT, -HALF_W], [-REAR, -HALF_W], [-REAR, HALF_W]].forEach(function (q, i) {
      var p = at(r, pose[0] + c * q[0] - s * q[1], pose[1] + s * q[0] + c * q[1]);
      if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(118,185,0," + (0.75 * alpha).toFixed(2) + ")";
    ctx.strokeStyle = COL.egoEdge;
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }
  function frame(r, color, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    rr(r[0], r[1], r[2], r[3], 5);
    ctx.stroke();
    ctx.restore();
  }
  function clipTo(r) {
    rr(r[0], r[1], r[2], r[3], 5);
    ctx.clip();
  }

  /* 01: the four observed frames, camera and LiDAR, each as a stack with t0 in front. Under them the logged future frames:
     they exist only in training, where they give the teacher tokens, so they stay faint until the training signals are shown. */
  var OBS = { cam: [14, 44, 96, 54], lid: [132, 42, 58, 58], step: 4 };
  var FUT = { cam: [14, 152, 80, 45], lid: [132, 150, 50, 50], step: 3.5, label: 142, frames: [5, 7, 9, 11] };
  var T_LABEL = ["\u2212 1.5 s", "\u2212 1.0 s", "\u2212 0.5 s", "t0"], F_LABEL = ["+ 1 s", "+ 2 s", "+ 3 s", "+ 4 s"];
  function tile(sheet, f, w, h, r) {
    ctx.drawImage(sheet, (f % 4) * w, Math.floor(f / 4) * h, w, h, r[0], r[1], r[2], r[3]);
  }
  /* one card of a stack: an opaque backing so that the cards behind it do not show through, the picture, a time label.
     The label sits on the picture, so it has its own colour (card* of the palette). */
  function card(sheet, f, w, h, r, color, label, labelColor, dashed) {
    ctx.fillStyle = COL.panel;
    rr(r[0] - 1.5, r[1] - 1.5, r[2] + 3, r[3] + 3, 5);
    ctx.fill();
    ctx.save();
    rr(r[0], r[1], r[2], r[3], 4);
    ctx.clip();
    ctx.fillStyle = COL.bg;
    ctx.fillRect(r[0], r[1], r[2], r[3]);
    if (sheet) tile(sheet, f, w, h, r);
    if (label) {
      ctx.fillStyle = "rgba(5,6,7,0.72)";
      ctx.fillRect(r[0], r[1] + r[3] - 13, r[2], 13);
      text(label, r[0] + 5, r[1] + r[3] - 3.5, 8.5, labelColor, "left", 600);
    }
    ctx.restore();
    if (dashed) ctx.setLineDash([3, 3]);
    frame(r, color, 0.6);
    ctx.setLineDash([]);
  }
  function drawObs() {
    var u = prog(0), k, a, d, color;
    var lw = D.lidar ? D.lidar.w : 0, lh = D.lidar ? D.lidar.h : 0;
    for (k = 0; k < 4; k++) {
      a = ease((u * 1.6 - k * 0.2) / 0.3);
      if (a <= 0) continue;
      d = k * OBS.step;
      color = k === 3 ? COL.t0 : COL.obs;
      ctx.save();
      ctx.globalAlpha = a;
      card(cam, k, 320, 180, [OBS.cam[0] + d, OBS.cam[1] + d + 6 * (1 - a), OBS.cam[2], OBS.cam[3]], color, T_LABEL[k], k === 3 ? COL.cardT0 : COL.cardObs);
      if (lidar) card(lidar, k, lw, lh, [OBS.lid[0] + d, OBS.lid[1] + d + 6 * (1 - a), OBS.lid[2], OBS.lid[3]], color);
      ctx.restore();
    }
    var shown = ease((u - 0.7) / 0.3) * lerp(0.42, 1, S.train);
    if (shown <= 0) return;
    ctx.save();
    ctx.globalAlpha = shown;
    text("Future \u00b7 training only", FUT.cam[0], FUT.label, 9, COL.train, "left", 500);
    for (k = 0; k < 4; k++) {
      d = k * FUT.step;
      card(cam, FUT.frames[k], 320, 180, [FUT.cam[0] + d, FUT.cam[1] + d, FUT.cam[2], FUT.cam[3]], COL.train, F_LABEL[k], COL.cardFut, true);
      if (lidar) card(lidar, FUT.frames[k], lw, lh, [FUT.lid[0] + d, FUT.lid[1] + d, FUT.lid[2], FUT.lid[3]], COL.train, "", "", true);
    }
    ctx.restore();
  }

  function drawEnc() {
    var a = lit(0), busy = S.stage === 0 && S.u > 0.35 ? 0.5 + 0.5 * Math.sin(S.clock * 9) : 0;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = busy ? COL.greenHi : COL.t2;
    ctx.lineWidth = 1.8;
    rr(266, 86, 22, 17, 3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(277, 86, 6.5, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }

  /* 02: tokens in, future Gaussians out; the eight gold squares and the eight gold planes of the memory appear together */
  var ROWS = [78, 118, 158];
  function drawGsf() {
    var a = lit(1), u0 = prog(0), u1 = prog(1);
    ctx.save();
    ctx.globalAlpha = Math.max(a, 0.3 + 0.7 * clamp(u0 * 2 - 1, 0, 1));
    squares(458, ROWS[0], 4, COL.tokHist, clamp((u0 - 0.5) / 0.45, 0, 1));
    ctx.globalAlpha = a;
    squares(458, ROWS[1], 4, COL.tokTrack, 1, COL.tokTrackDashed);
    squares(458, ROWS[2], 4, COL.tokEgo, 1);
    ctx.strokeStyle = S.stage === 1 && S.u < 0.4 ? COL.greenHi : COL.lineHi;
    ctx.lineWidth = 1.2;
    ROWS.forEach(function (y) { line([[531, y], [548, y]], true); });
    ctx.strokeStyle = S.stage === 1 && S.u > 0.25 && S.u < 0.95 ? COL.fut : COL.lineHi;
    line([[664, 118], [684, 118]], true);
    var out = clamp((u1 - 0.3) / 0.6, 0, 1);
    squares(690, 104, 4, COL.futFill, clamp(out * 2, 0, 1));
    squares(690, 121, 4, COL.futFill, clamp(out * 2 - 1, 0, 1));
    ctx.restore();
    if (S.train > 0.01) {
      ctx.save();
      ctx.globalAlpha = S.train;
      squares(458, 200, 4, COL.train, 1, true);
      ctx.strokeStyle = COL.train;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = -S.clock * 16;
      line([[216, 200], [234, 200]], true);
      line([[320, 200], [338, 200]], true);
      line([[531, 200], [724, 200], [724, 136]], true);
      ctx.restore();
    }
  }

  /* the shared scene memory: twelve planes, the newest in front */
  var PL = { o: [820, 78], f: [160, -36], l: [36, 28], d: [8, 9.5] };
  function drawMem() {
    var u0 = prog(0), u1 = prog(1), k;
    for (k = 0; k < 12; k++) {
      var e = k < N_HIST ? ease((u0 - 0.5 - k * 0.1) / 0.2) : ease((u1 - 0.3 - (k - N_HIST) * 0.075) / 0.14);
      if (e <= 0) continue;
      var ox = PL.o[0] + k * PL.d[0], oy = PL.o[1] + k * PL.d[1] - 16 * (1 - e);
      var color = k < N_HIST ? COL.obs : COL.fut, half = 12 * PPM;
      ctx.save();
      ctx.globalAlpha = e;
      ctx.transform(PL.l[0] / (2 * half), PL.l[1] / (2 * half), -PL.f[0] / BH, -PL.f[1] / BH, ox + PL.f[0], oy + PL.f[1]);
      ctx.drawImage(plain[k], BW / 2 - half, 0, 2 * half, BH, 0, 0, 2 * half, BH);
      if (k >= N_HIST && COL.futTint) {
        ctx.fillStyle = COL.futTint;
        ctx.fillRect(0, 0, 2 * half, BH);
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = e * (k === 3 || k === 11 ? 1 : 0.75);
      ctx.strokeStyle = k === 3 ? COL.t0 : color;
      ctx.lineWidth = k === 3 ? 1.4 : 1;
      line([[ox, oy], [ox + PL.f[0], oy + PL.f[1]], [ox + PL.f[0] + PL.l[0], oy + PL.f[1] + PL.l[1]], [ox + PL.l[0], oy + PL.l[1]], [ox, oy]]);
      ctx.restore();
    }
    function tag(k, label, color, weight) {
      var shown = k < N_HIST ? u0 > 0.55 + k * 0.1 : u1 > 0.33 + (k - N_HIST) * 0.075;
      if (!shown) return;
      text(label, PL.o[0] + k * PL.d[0] + PL.f[0] + PL.l[0] + 9, PL.o[1] + k * PL.d[1] + PL.f[1] + PL.l[1] + 3.5, 9.5, color, "left", weight || 500);
    }
    tag(0, "t0 \u2212 1.5 s", COL.obsInk);
    tag(3, "t0", COL.t0, 600);
    tag(7, "+ 2 s", COL.futInk);
    tag(11, "+ 4 s", COL.futInk);
  }

  /* 03: the 64 candidates grow out of the ego vehicle */
  var R_PTG = [14, 314, 204, 236], R_SEL = [985, 314, 204, 236];
  function drawPtg() {
    var a = lit(2), u = ease(prog(2) * 1.25), i;
    ctx.save();
    clipTo(R_PTG);
    ctx.globalAlpha = a;
    bev(plain[3], R_PTG);
    if (u > 0) {
      ctx.lineWidth = 0.8;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = COL.cand;
      for (i = 0; i < D.paths.length; i++) if (i !== D.pick || S.stage < 4) path(R_PTG, D.paths[i], u);
      if (S.stage >= 4) {
        ctx.strokeStyle = COL.plan;
        ctx.lineWidth = 2.2;
        path(R_PTG, D.paths[D.pick], 1);
      }
    }
    ego(R_PTG, [0, 0, 0], 1);
    ctx.restore();
    frame(R_PTG, COL.line, 1);
  }

  /* 04: every waypoint is a query on the frames of the memory; the scores of the candidates fill in */
  var CHIP = { x: 262, y: 346, w: 48, h: 22, step: 27 }, MINI = { x: 338, y: 366, w: 72, h: 184, step: 82 }, BUS = 355;
  var SCORE = { x: 764, y: 352, step: 36, bar: 96 };
  function drawLsp() {
    var a = lit(3), u = prog(3), on = S.stage >= 3, q = on ? clamp(Math.floor(u * 8.0001), 0, 7) : -1, j, k;
    ctx.save();
    ctx.globalAlpha = a;
    for (j = 0; j < 8; j++) {
      var cy = CHIP.y + j * CHIP.step, active = j === q && S.stage === 3, done = on && j <= q;
      rr(CHIP.x, cy, CHIP.w, CHIP.h, 5);
      ctx.fillStyle = active ? COL.chipOn : done ? COL.chipDone : COL.chip;
      ctx.fill();
      ctx.strokeStyle = active ? COL.chipOn : COL.chipLine;
      ctx.lineWidth = 1;
      ctx.stroke();
      text("q", CHIP.x + 13, cy + 15, 11, active ? COL.chipTextOn : COL.chipText, "left", 600);
      text(String(j + 1), CHIP.x + 20.5, cy + 17.5, 8, active ? COL.chipTextOn : COL.chipText, "left", 600);
      text("+" + ((j + 1) * 0.5).toFixed(1), CHIP.x + CHIP.w - 5, cy + 15, 8.5, active ? COL.chipTextOn : COL.chipSub, "right", 500);
    }
    var maps = on ? attnMaps(q + 1) : null, wp = on ? D.plan[q + 1] : null;
    for (k = 0; k < 5; k++) {
      var r = [MINI.x + k * MINI.step, MINI.y, MINI.w, MINI.h], obs = MINIS[k] < N_HIST;
      ctx.save();
      clipTo(r);
      bev(on ? maps[k] : plain[MINIS[k]], r);
      ctx.strokeStyle = COL.wpPath;
      ctx.lineWidth = 1;
      if (on) {
        path(r, D.paths[D.pick], 1);
        var p = at(r, wp[0], wp[1]);
        ctx.fillStyle = COL.wpDot;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 2.6, 0, 6.2832);
        ctx.fill();
        ctx.strokeStyle = COL.wpRing;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 6, 0, 6.2832);
        ctx.stroke();
      }
      ctx.restore();
      frame(r, obs ? COL.obs : COL.fut, 0.8);
      text(MINI_LABEL[k], r[0] + r[2] / 2, MINI.y + MINI.h + 14, 9.5, obs ? COL.obsInk : COL.futInk, "center", MINIS[k] === 3 ? 600 : 500);
    }
    if (S.stage === 3) {
      var y0 = CHIP.y + q * CHIP.step + CHIP.h / 2, last = MINI.x + 4 * MINI.step + MINI.w / 2;
      ctx.strokeStyle = COL.link;
      ctx.lineWidth = 1;
      line([[CHIP.x + CHIP.w, y0], [324, y0], [324, BUS], [last, BUS]]);
      for (k = 0; k < 5; k++) {
        var cx = MINI.x + k * MINI.step + MINI.w / 2;
        line([[cx, BUS], [cx, MINI.y - 1]], true);
      }
    }
    var fill = on ? ease(u * 1.15) : 0;
    D.rows.forEach(function (c, i) {
      var y = SCORE.y + i * SCORE.step, v = D.q[c][5], pick = c === D.pick && S.stage >= 4;
      if (pick) {
        rr(SCORE.x - 6, y - 5, 190, 28, 5);
        ctx.fillStyle = COL.pickBg;
        ctx.fill();
        ctx.strokeStyle = COL.green;
        ctx.stroke();
      }
      text("\u03c4", SCORE.x, y + 13, 12, pick ? COL.greenHi : COL.t2, "left", 600);
      text(String(c + 1), SCORE.x + 8, y + 15.5, 8, pick ? COL.greenHi : COL.t3, "left", 600);
      rr(SCORE.x + 30, y + 5, SCORE.bar, 8, 4);
      ctx.fillStyle = COL.bar;
      ctx.fill();
      if (fill * v > 0.02) {
        rr(SCORE.x + 30, y + 5, SCORE.bar * fill * v, 8, 4);
        ctx.fillStyle = pick ? COL.green : COL.barFill;
        ctx.fill();
      }
      text(on ? (v * fill).toFixed(2) : "\u2013", SCORE.x + 178, y + 13, 11, pick ? COL.greenHi : COL.t0, "right", 600);
    });
    text("\u22ee", SCORE.x + 78, SCORE.y + 5 * SCORE.step + 12, 14, COL.t3, "center", 600);
    ctx.restore();
  }

  /* 05: the selected trajectory, driven through the forecast */
  function poseAt(tau) {
    var f = clamp(tau / 0.5, 0, 8), i = Math.min(Math.floor(f), 7), u = f - i, a = D.plan[i], b = D.plan[i + 1];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  }
  function drawSel() {
    var a = lit(4), u = prog(4), tau = S.stage === 4 ? clamp((u - 0.3) / 0.65, 0, 1) * 4 : 0;
    ctx.save();
    clipTo(R_SEL);
    ctx.globalAlpha = a;
    bev(plain[N_HIST - 1 + Math.round(tau * 2)], R_SEL);
    if (S.stage >= 4) {
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = COL.ribbon;
      ctx.lineWidth = 2 * HALF_W * R_SEL[3] / (X_FRONT - X_REAR);
      path(R_SEL, D.paths[D.pick], ease(u / 0.3));
      ctx.strokeStyle = COL.plan;
      ctx.lineWidth = 2.2;
      path(R_SEL, D.paths[D.pick], ease(u / 0.3));
    }
    ego(R_SEL, poseAt(tau), 1);
    ctx.restore();
    frame(R_SEL, S.stage >= 4 ? COL.green : COL.line, 1);
  }

  function drawWires() {
    wire([[216, 116], [234, 116]], 0);
    wire([[320, 116], [338, 116]], 0);
    wire([[778, 116], [796, 116]], 1);
    wire([[998, 232], [998, 254], [116, 254], [116, 276]], 2);
    wire([[600, 254], [600, 276]], 3);
    wire([[232, 432], [250, 432]], 3);
    wire([[956, 432], [974, 432]], 4);
    if (S.train > 0.01) {
      ctx.save();
      ctx.globalAlpha = S.train;
      ctx.strokeStyle = COL.guide;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -S.clock * 18;
      line([[852, 582], [852, 604], [116, 604], [116, 584]], true);
      ctx.restore();
    }
  }

  function draw() {
    if (!D || !S.scale) return;
    var k = S.scale * S.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = "alphabetic";
    drawWires();
    drawObs();
    drawEnc();
    drawGsf();
    drawMem();
    drawPtg();
    drawLsp();
    drawSel();
  }

  /* ------------------------------------------------------------------------------------------------ stages */
  var chips = $$(".sys-step"), caption = $(".sys-caption-text"), captionNum = $(".sys-caption-num"), blocks = $$(".sys-block");
  var playBtn = $(".sys-play"), trainBtn = $(".sys-train");
  var texts = $$(".sys-steps li").map(function (li) { return { name: li.querySelector("button").lastChild.textContent.trim(), text: li.querySelector("p").textContent }; });
  var shownStage = -1;

  function syncDom() {
    chips.forEach(function (chip, i) {
      chip.style.setProperty("--p", (i < S.stage ? 1 : i === S.stage ? S.u : 0).toFixed(3));
    });
    if (shownStage === S.stage) return;
    shownStage = S.stage;
    chips.forEach(function (chip, i) {
      if (i === S.stage) chip.setAttribute("aria-current", "step"); else chip.removeAttribute("aria-current");
    });
    blocks.forEach(function (b) {
      var st = BLOCK_STAGE[b.getAttribute("data-block")];
      b.classList.toggle("is-active", st === S.stage);
      b.classList.toggle("is-off", st > S.stage);
    });
    root.setAttribute("data-stage", S.stage);
    captionNum.textContent = "0" + (S.stage + 1) + " " + texts[S.stage].name;
    caption.textContent = texts[S.stage].text;
    if (scroller.scrollWidth > scroller.clientWidth + 4 && S.playing && performance.now() > S.panBlockedUntil) {
      var x = FOCUS[S.stage] * S.scale - scroller.clientWidth / 2;
      if (scroller.scrollTo) scroller.scrollTo({ left: Math.max(x, 0), behavior: "smooth" }); else scroller.scrollLeft = Math.max(x, 0);
    }
  }

  function setStage(i, u) {
    S.stage = clamp(i, 0, STAGES - 1);
    S.u = u;
    S.hold = 0;
    syncDom();
  }

  var last = 0, raf = 0;
  function tick(now) {
    raf = 0;
    var dt = last ? clamp((now - last) / 1000, 0, 0.05) : 0;          // frame times only: they can be older than performance.now()
    last = now;
    S.clock += dt;
    S.train = clamp(S.train + (S.trainOn ? dt : -dt) * 3, 0, 1);
    if (S.playing) {
      if (S.u < 1) {
        S.u = Math.min(S.u + dt / DUR[S.stage], 1);
      } else if (S.loop) {
        S.hold += dt;
        if (S.stage < STAGES - 1) setStage(S.stage + 1, 0);
        else if (S.hold > HOLD) setStage(0, 0);
      } else {
        setPlaying(false);
      }
      syncDom();
    }
    draw();
    if (S.visible && (S.playing || S.trainOn || (S.train > 0 && S.train < 1))) request(); else last = 0;
  }
  function request() {
    if (raf) return;
    raf = requestAnimationFrame(tick);
  }
  function setPlaying(on) {
    S.playing = on;
    playBtn.setAttribute("aria-pressed", on ? "true" : "false");
    playBtn.setAttribute("aria-label", on ? "Pause the animation" : "Play the animation");
    if (on) request();
  }

  chips.forEach(function (chip, i) {
    chip.addEventListener("click", function () {
      S.loop = false;                                                     // play this stage, then stay on it
      setStage(i, reduced ? 1 : 0);
      if (reduced) { draw(); return; }
      setPlaying(true);
    });
  });
  playBtn.addEventListener("click", function () {
    if (S.playing) { setPlaying(false); return; }
    S.loop = true;
    if (S.stage === STAGES - 1 && S.u >= 1) setStage(0, 0);
    setPlaying(true);
  });
  trainBtn.addEventListener("click", function () {
    S.trainOn = !S.trainOn;
    trainBtn.setAttribute("aria-pressed", S.trainOn ? "true" : "false");
    root.classList.toggle("is-training", S.trainOn);
    if (reduced) { S.train = S.trainOn ? 1 : 0; draw(); }
    request();
  });
  ["pointerdown", "wheel", "touchstart"].forEach(function (name) {
    scroller.addEventListener(name, function () { S.panBlockedUntil = performance.now() + 8000; }, { passive: true });
  });

  function resize() {
    var w = canvas.parentElement.clientWidth;
    if (!w) return;
    S.dpr = Math.min(window.devicePixelRatio || 1, 2);
    S.scale = w / W;
    canvas.width = Math.round(w * S.dpr);
    canvas.height = Math.round(w * H / W * S.dpr);
    draw();
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas.parentElement);
  else window.addEventListener("resize", resize);

  /* day / night: the bird's-eye views are bitmaps, so they are made again in the new colours */
  if ("MutationObserver" in window) {
    new MutationObserver(function () {
      if (COL === palette()) return;
      COL = palette();
      if (!D) return;
      bitmaps();
      draw();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  /* ------------------------------------------------------------------------------------------------ start */
  var src = root.getAttribute("data-scene");
  function start() {
    Promise.all([
      fetch(src + ".json").then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
      new Promise(function (ok, fail) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = fail; im.src = src + ".jpg"; }),
      new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src + "_lidar.jpg"; })
    ]).then(function (res) {
      cam = res[1];
      lidar = res[0].lidar ? res[2] : null;                               // scenes exported without LiDAR show the cameras only
      prepare(res[0]);
      var sim = $(".sys-sim");
      if (sim) sim.textContent = D.sim[D.pick][5].toFixed(2);
      root.classList.add("is-ready");
      resize();
      if (reduced) { setStage(STAGES - 1, 1); draw(); return; }
      setStage(0, 0);
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          S.visible = entries[0].isIntersecting;
          if (S.visible) request();
        }, { threshold: 0.15 }).observe(root);
      } else {
        S.visible = true;
      }
      setPlaying(true);
    }).catch(function () {
      root.classList.add("is-error");
    });
  }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      start();
    }, { rootMargin: "500px 0px" });
    io.observe(root);
  } else {
    start();
  }

  root.classList.add("is-live");
})();
