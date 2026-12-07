/* GaussPilot project page. No dependencies. Without this file the page still shows every number:
   it adds the day / night switch, the scroll reveal, the interactive robustness chart, sorting of the
   result tables, the tabs and the copy button. The method diagram is system.js. */
(function () {
  "use strict";

  window.__gp = true;

  var doc = document;
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasIO = "IntersectionObserver" in window;

  function all(selector, root) {
    return Array.prototype.slice.call((root || doc).querySelectorAll(selector));
  }

  /* Day and night version. The inline script of the page has set data-theme on <html>; the button turns it over and the
     choice is kept. Without a choice the page follows the system. */
  (function () {
    var html = doc.documentElement, button = doc.querySelector(".theme-toggle"), meta = doc.querySelector('meta[name="theme-color"]');
    var system = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
    function stored() {
      try { var v = localStorage.getItem("gp-theme"); return v === "light" || v === "dark" ? v : null; } catch (e) { return null; }
    }
    function apply(theme) {
      html.setAttribute("data-theme", theme);
      if (meta) meta.setAttribute("content", theme === "light" ? "#ffffff" : "#050607");
      if (button) button.setAttribute("aria-label", theme === "light" ? "Switch to the night version" : "Switch to the day version");
    }
    apply(html.getAttribute("data-theme") === "light" ? "light" : "dark");
    if (button) {
      button.hidden = false;
      button.addEventListener("click", function () {
        var next = html.getAttribute("data-theme") === "light" ? "dark" : "light";
        try { localStorage.setItem("gp-theme", next); } catch (e) {}
        apply(next);
      });
    }
    if (system && system.addEventListener) {
      system.addEventListener("change", function () { if (!stored()) apply(system.matches ? "light" : "dark"); });
    }
  })();

  /* Scroll reveal. Neighbours in a row come in one after the other. */
  var revealed = all(".reveal");
  if (!hasIO || reduced) {
    revealed.forEach(function (el) { el.classList.add("is-in"); });
  } else {
    revealed.forEach(function (el) {
      var siblings = all(":scope > .reveal", el.parentElement);
      var i = siblings.indexOf(el);
      if (i > 0) el.style.transitionDelay = Math.min(i, 4) * 80 + "ms";
    });
    var revealer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        revealer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealed.forEach(function (el) { revealer.observe(el); });
  }

  /* Headline numbers count up once, when they come into view. */
  function countUp(el) {
    var target = parseFloat(el.getAttribute("data-count"));
    if (!isFinite(target)) return;
    var duration = 1300;
    var start = null;
    function frame(now) {
      if (start === null) start = now;
      var p = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(1);
      if (p < 1) requestAnimationFrame(frame);
      else el.textContent = target.toFixed(1);
    }
    el.textContent = (0).toFixed(1);
    requestAnimationFrame(frame);
  }

  if (hasIO && !reduced) {
    var counter = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        countUp(entry.target);
        counter.unobserve(entry.target);
      });
    }, { threshold: 0.6 });
    all("[data-count]").forEach(function (el) { counter.observe(el); });
  }

  /* The background loop of the title plays only while it is in view. */
  function play(video) {
    var p = video.play();
    if (p && typeof p.catch === "function") p.catch(function () { video.controls = true; });
  }

  var clips = all("video[data-clip]");
  if (reduced || !hasIO) {
    clips.forEach(function (video) { video.controls = true; });
    var heroBg = doc.querySelector(".hero-bg");
    if (heroBg && reduced) {
      heroBg.removeAttribute("autoplay");
      heroBg.pause();
    }
  } else {
    var player = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting) play(video);
        else if (!video.paused) video.pause();
      });
    }, { threshold: 0.25 });
    clips.forEach(function (video) { player.observe(video); });
    all(".hero-bg").forEach(function (video) { player.observe(video); });
  }

  /* Overview video: a play button over the poster, until the video is first played. */
  all("[data-play]").forEach(function (button) {
    var video = doc.getElementById(button.getAttribute("data-play"));
    if (!video) return;
    function reveal() {
      button.hidden = true;
      video.controls = true;
    }
    button.hidden = false;
    video.controls = false;
    button.addEventListener("click", function () {
      reveal();
      play(video);
      video.focus();
    });
    video.addEventListener("play", reveal);
  });

  /* Robustness (Fig. 3 of the paper): one chart, the error type and the severity are chosen by the visitor.
     The numbers are the JSON block #robust-data, written by build_parts.py. */
  (function () {
    var root = doc.getElementById("robust");
    var source = doc.getElementById("robust-data");
    if (!root || !source) return;
    var data;
    try { data = JSON.parse(source.textContent); } catch (e) { return; }

    var state = { type: 3, level: 3, view: "abs" };
    var typesEl = root.querySelector(".rb-types");
    var levelsEl = root.querySelector(".rb-levels");
    var chart = root.querySelector(".rb-chart");
    var schema = root.querySelector(".rb-schema");
    var what = root.querySelector(".rb-what");
    var read = root.querySelector(".rb-read");
    var W = 640, H = 330, x0 = 46, x1 = 606, y0 = 16, y1 = 276;

    function X(i) { return x0 + 34 + (x1 - x0 - 68) * i / 3; }
    function value(t, v, i) {
      var m = data.types[t].mean[v];
      return state.view === "abs" ? m[i] : m[i] - m[0];
    }
    function signed(x, digits) {
      var s = Math.abs(x).toFixed(digits);
      return (x < 0 && parseFloat(s) !== 0 ? "\u2212" : x > 0 ? "+" : "") + s;
    }

    data.types.forEach(function (type, t) {
      var b = doc.createElement("button");
      b.type = "button";
      b.className = "rb-type";
      b.setAttribute("role", "tab");
      b.innerHTML = "<b>" + type.name + "</b>";
      b.addEventListener("click", function () { state.type = t; render(); });
      b.addEventListener("keydown", function (event) {
        var n = data.types.length;
        var to = event.key === "ArrowRight" ? (t + 1) % n : event.key === "ArrowLeft" ? (t + n - 1) % n : -1;
        if (to < 0) return;
        event.preventDefault();
        state.type = to;
        render();
        typesEl.children[to].focus();
      });
      typesEl.appendChild(b);
    });
    for (var l = 0; l < 4; l++) {
      (function (level) {
        var b = doc.createElement("button");
        b.type = "button";
        b.addEventListener("click", function () { state.level = level; render(); });
        levelsEl.appendChild(b);
      })(l);
    }
    all(".rb-view button", root).forEach(function (b) {
      b.addEventListener("click", function () { state.view = b.getAttribute("data-view"); render(); });
    });
    data.scorers.forEach(function (scorer) {
      var li = doc.createElement("li");
      li.className = "rb-row rb-" + scorer.key;
      li.innerHTML = '<span class="rb-name"><i></i>' + scorer.name + '</span><b class="rb-val"></b><span class="rb-drop"><i></i></span><em class="rb-delta"></em>';
      read.appendChild(li);
    });

    function drawChart() {
      var type = data.types[state.type];
      var abs = state.view === "abs";
      var lo = abs ? 87 : -5.6, hi = abs ? 96.6 : 0.6;
      var grid = abs ? [88, 90, 92, 94, 96] : [-5, -4, -3, -2, -1, 0];
      function Y(v) { return y0 + (y1 - y0) * (1 - (v - lo) / (hi - lo)); }
      var s = "";
      grid.forEach(function (g) {
        s += '<line class="rb-grid' + (!abs && g === 0 ? " rb-zero" : "") + '" x1="' + x0 + '" x2="' + x1 + '" y1="' + Y(g).toFixed(1) + '" y2="' + Y(g).toFixed(1) + '"/>' +
             '<text class="rb-y" x="' + (x0 - 9) + '" y="' + (Y(g) + 4).toFixed(1) + '">' + (abs ? g : signed(g, 0)) + "</text>";
      });
      s += '<rect class="rb-now" x="' + (X(state.level) - 30) + '" y="' + y0 + '" width="60" height="' + (y1 - y0) + '"/>';
      type.ticks.forEach(function (tick, i) {
        s += '<text class="rb-x' + (i === state.level ? " is-on" : "") + '" x="' + X(i).toFixed(1) + '" y="' + (y1 + 24) + '">' + tick + "</text>";
      });
      s += '<text class="rb-xl" x="' + ((x0 + x1) / 2) + '" y="' + (y1 + 46) + '">' + type.sub + "</text>";
      for (var v = 3; v >= 0; v--) {
        var key = data.scorers[v].key, pts = [], marks = "";
        for (var i = 0; i < 4; i++) {
          var m = value(state.type, v, i), sd = type.std[v][i], x = X(i), y = Y(m);
          pts.push(x.toFixed(1) + "," + y.toFixed(1));
          if (sd > 0) {
            var a = Y(m + sd), b = Y(m - sd);
            marks += '<path class="rb-sd" d="M' + x.toFixed(1) + " " + a.toFixed(1) + "V" + b.toFixed(1) + "M" + (x - 4).toFixed(1) + " " + a.toFixed(1) + "h8M" + (x - 4).toFixed(1) + " " + b.toFixed(1) + 'h8"/>';
          }
          marks += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + ((v === 0 ? 4.6 : 3.4) + (i === state.level ? 2 : 0)) + '"' + (i === state.level ? ' class="is-on"' : "") + "/>";
        }
        s += '<g class="rb-s rb-' + key + '"><polyline points="' + pts.join(" ") + '"/>' + marks + "</g>";
      }
      for (var k = 0; k < 4; k++) {
        var left = k === 0 ? x0 : (X(k - 1) + X(k)) / 2, right = k === 3 ? x1 : (X(k) + X(k + 1)) / 2;
        s += '<rect class="rb-hit" data-level="' + k + '" x="' + left + '" y="0" width="' + (right - left) + '" height="' + H + '"/>';
      }
      chart.setAttribute("viewBox", "0 0 " + W + " " + H);
      chart.innerHTML = s;
      chart.setAttribute("aria-label", type.name + ": " + (abs ? "PDMS" : "change of PDMS from clean") + " of the four scorers at " + type.ticks.join(", "));
    }

    function box(x, y, w, h, cls) {
      return '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3"/>';
    }

    /* A drawing of what the error does to the forecast: gold = Gaussians of a road user, dashed white = where it really is. */
    function drawSchema() {
      var t = state.type, n = state.level, s = '<rect class="sc-road" x="1" y="18" width="258" height="56" rx="4"/><line class="sc-lane" x1="8" x2="252" y1="46" y2="46"/>';
      if (t === 0) {
        var d = [0, 6, 12, 24][n];                                        // 12 px per metre, as the 4.7 m box
        s += box(74, 34, 56, 24, "sc-true") + box(74 + d, 34, 56, 24, "sc-gold");
        if (n) s += '<path class="sc-arrow" d="M102 26h' + d + 'm-5 -4l5 4l-5 4"/>';
      } else if (t === 1) {
        var amp = [0, 0.25, 0.5, 1][n], seed = 7;
        s += box(96, 32, 68, 28, "sc-true");
        for (var i = 0; i < 6; i++) for (var j = 0; j < 3; j++) {
          seed = (seed * 16807) % 2147483647;
          var r = seed / 2147483647 - 0.5;
          s += '<rect class="sc-cell" x="' + (99 + i * 10.6) + '" y="' + (35 + j * 7.6) + '" width="9" height="6.4" rx="1" opacity="' + Math.min(Math.max(0.62 + 0.9 * amp * r, 0.08), 1).toFixed(2) + '"/>';
        }
      } else if (t === 2) {
        for (var q = 0; q < 4; q++) s += box(14 + q * 61, 35, 48, 22, [1, 3, 0].slice(0, n).indexOf(q) >= 0 ? "sc-gone" : "sc-gold");
      } else {
        s += box(14, 35, 48, 22, "sc-gold");
        for (var f = 0; f < n; f++) s += box(84 + f * 58, f % 2 ? 24 : 46, 48, 22, "sc-phantom");
      }
      schema.innerHTML = s;
    }

    function render() {
      var type = data.types[state.type];
      all(".rb-type", typesEl).forEach(function (b, t) {
        var on = t === state.type;
        b.setAttribute("aria-selected", on ? "true" : "false");
        b.tabIndex = on ? 0 : -1;
      });
      all("button", levelsEl).forEach(function (b, i) {
        b.textContent = type.ticks[i];
        b.setAttribute("aria-pressed", i === state.level ? "true" : "false");
      });
      all(".rb-view button", root).forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-view") === state.view ? "true" : "false");
      });
      what.textContent = state.level === 0 ? "Clean: the future Gaussians are extracted from the logged frames and left as they are." : type.what[state.level - 1];
      all(".rb-row", read).forEach(function (row, v) {
        var m = type.mean[v], drop = m[state.level] - m[0];
        row.querySelector(".rb-val").textContent = m[state.level].toFixed(2);
        row.querySelector(".rb-delta").textContent = state.level === 0 ? "clean" : signed(drop, 2);
        row.querySelector(".rb-drop i").style.width = Math.min(Math.abs(Math.min(drop, 0)) / 5 * 100, 100).toFixed(1) + "%";
      });
      drawChart();
      drawSchema();
    }

    function pick(event) {
      var hit = event.target.closest ? event.target.closest(".rb-hit") : null;
      if (!hit) return;
      var level = parseInt(hit.getAttribute("data-level"), 10);
      if (level !== state.level) { state.level = level; render(); }
    }
    chart.addEventListener("click", pick);
    chart.addEventListener("pointermove", function (event) { if (event.pointerType === "mouse") pick(event); });

    root.hidden = false;
    render();
  })();

  /* Result tables: a column heading ranks the methods by that metric; a third press restores the order of the paper. */
  all("table.results").forEach(function (table) {
    if (table.classList.contains("ablation") || !table.tBodies.length) return;
    var body = table.tBodies[0];
    var original = all("tr", body);
    var rows = original.filter(function (row) { return !row.classList.contains("group"); });
    var heads = all("thead tr:last-child th", table);
    var sorted = { col: -1, dir: 0 };

    function cellValue(row, col) {
      var cell = row.children[col];
      var v = cell ? parseFloat(cell.textContent.replace("\u2212", "-")) : NaN;
      return isFinite(v) ? v : null;
    }

    function apply() {
      heads.forEach(function (th, col) {
        if (col === sorted.col && sorted.dir) th.setAttribute("aria-sort", sorted.dir > 0 ? "descending" : "ascending");
        else th.removeAttribute("aria-sort");
      });
      table.classList.toggle("is-sorted", sorted.dir !== 0);
      var order = original;
      if (sorted.dir) {
        order = rows.slice().sort(function (a, b) {
          var x = cellValue(a, sorted.col), y = cellValue(b, sorted.col);
          if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
          return sorted.dir > 0 ? y - x : x - y;
        });
      }
      order.forEach(function (row) { body.appendChild(row); });
    }

    heads.forEach(function (th, col) {
      if (col < 2) return;
      var button = doc.createElement("button");
      button.type = "button";
      button.className = "sort";
      while (th.firstChild) button.appendChild(th.firstChild);
      th.appendChild(button);
      button.addEventListener("click", function () {
        if (sorted.col !== col) sorted = { col: col, dir: 1 };
        else sorted.dir = sorted.dir === 1 ? -1 : sorted.dir === -1 ? 0 : 1;
        apply();
      });
    });
  });

  /* Result tables: tabs. Without this script all four tables are shown one after the other. */
  all('.tabs[role="tablist"]').forEach(function (list) {
    var tabs = all('[role="tab"]', list);
    var panels = tabs.map(function (tab) { return doc.getElementById(tab.getAttribute("aria-controls")); });

    function select(index, focus) {
      tabs.forEach(function (tab, i) {
        var on = i === index;
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.tabIndex = on ? 0 : -1;
        if (panels[i]) panels[i].hidden = !on;
      });
      if (focus) tabs[index].focus();
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () { select(i, false); });
      tab.addEventListener("keydown", function (event) {
        var n = tabs.length;
        var to = -1;
        if (event.key === "ArrowRight") to = (i + 1) % n;
        else if (event.key === "ArrowLeft") to = (i + n - 1) % n;
        else if (event.key === "Home") to = 0;
        else if (event.key === "End") to = n - 1;
        if (to < 0) return;
        event.preventDefault();
        select(to, true);
      });
    });

    var initial = 0;
    tabs.forEach(function (tab, i) { if (tab.getAttribute("aria-selected") === "true") initial = i; });
    select(initial, false);
  });

  /* Copy BibTeX */
  all("[data-copy]").forEach(function (button) {
    var source = doc.getElementById(button.getAttribute("data-copy"));
    if (!source) return;
    var label = button.textContent;
    var timer = 0;

    function done(ok) {
      button.textContent = ok ? "Copied" : "Press Ctrl+C";
      button.classList.toggle("is-done", ok);
      clearTimeout(timer);
      timer = setTimeout(function () {
        button.textContent = label;
        button.classList.remove("is-done");
      }, 1800);
    }

    function fallback() {
      var range = doc.createRange();
      range.selectNodeContents(source);
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      var ok = false;
      try { ok = doc.execCommand("copy"); } catch (e) { ok = false; }
      if (ok) selection.removeAllRanges();
      done(ok);
    }

    button.addEventListener("click", function () {
      var text = source.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
      } else {
        fallback();
      }
    });
  });

  /* Navigation: mark the section that is being read. */
  var links = all('.nav-links a[href^="#"]');
  var targets = links.map(function (a) { return doc.getElementById(a.getAttribute("href").slice(1)); });
  var queued = false;

  function mark() {
    queued = false;
    var line = window.innerHeight * 0.35;
    var active = -1;
    targets.forEach(function (section, i) {
      if (section && section.getBoundingClientRect().top <= line) active = i;
    });
    links.forEach(function (a, i) {
      if (i === active) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
      a.classList.toggle("is-current", i === active);
    });
  }

  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(mark);
  }

  if (links.length) {
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    mark();
  }
})();
