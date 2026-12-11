/* ------------------------------------------------------------------
   탐험 — 역사 전체를 한 장의 거대한 그림(캔버스)으로 (ChronoZoom · Prezi 에서 얻은 생각)

   세로 = 시간(위가 옛날), 가로 = 카테고리마다 한 열(국가사 → 주제사).
   그림은 화면보다 크고, 상하좌우 어디로든 끌고 던질 수 있다.
     · 핀치(트랙패드·손가락)·⌘/Ctrl+휠로 줌 — 시간축과 열 너비가 함께 커지고 작아진다.
       두 손가락 스크롤·마우스 휠은 이동(무한 캔버스 앱의 표준 — Figma·Miro·tldraw)
       멀리서 보면 모든 열이 시대 띠를 가로지르는 포스터, 다가가면 열이 넓어져 카드가 펼쳐진다
     · 시간 눈금은 줌에 맞춰 1만 년 → 1천 년 → 100년 → 10년 → 1년
     · 열마다 사건이 자리를 잡는다: 넉넉하면 카드, 빠듯하면 이름표, 더 빠듯하면 점, 그래도 안 되면 '+N'
       (중요한 것부터 — 나라·왕조 > 시대 > 나머지)
     · 국가사 열 = 왕조·시대 칸(나무위키 왕조 표처럼). 같은 때의 나라는 폭을 나눠 나란히,
       하위 시기(parent)는 상위 칸 안에, 주변 지역(area)은 오른쪽 가장자리 줄에.
       열 왼쪽 띠는 시대 묶음(매니페스트 periods — 삼국 시대·송원 시대 …)
     · 연도 축은 국가사 열과 주제사 열 사이에 끼어 그림과 함께 옆으로 움직이고,
       화면 밖으로 나가려 하면 왼쪽·오른쪽 가장자리에 붙어 따라온다
     · 열 이름은 화면 위에 붙어 따라온다(시대 이름은 계기판 알약에)
     · 먼 곳으로 갈 때는 잠깐 물러났다 다가가는 비행(Prezi 의 장면 전환)
     · 끝에 닿아도 벽처럼 멈추지 않는다 — 손가락을 따라 고무줄처럼 늘어났다가 놓으면 튕겨 돌아온다
     · 눕히기(스타워즈 오프닝처럼) — 두 손가락을 나란히 위아래로 밀거나 Alt(Option)+휠, Alt+끌기, T 키.
       과거가 저 멀리, 지금이 코앞에 오도록 그림판이 뒤로 눕는다

   캔버스가 두 장이다.
     · 판(plane)  — 열·사건·왕조 띠·연도 눈금. js/plane.js 의 붓이 칠한다 —
                     Three.js(WebGL2)가 되면 GPU 로, 눕히기는 원근 카메라를 기울여서.
                     안 되면 Canvas 2D 로 칠하고 눕히기는 CSS 3D 로(판 좌표계는 어느 쪽이든 그대로).
     · 덮개(#zoom) — 화면에 납작하게 붙은 열 이름. 손가락 입력도 여기서 받아
                     원근을 거꾸로 풀어 판 좌표로 바꾼다. 그래서 눕혀도 손가락 밑의 점이 그대로 따라온다.

   시간축은 '눌러 보기' 축이다 — 사건이 드문 구간(선사·고대 초기)은 1년의 길이를 줄이고, 빽빽한 근현대는
   그대로 둔다(매니페스트 time_scale). 모든 열이 같은 축을 쓰므로 같은 해는 늘 같은 높이에 있고,
   연도 눈금은 그 자리의 실제 간격에 맞춰 촘촘해지거나 성글어진다. 카메라(cam.t0·cam.s)는 눌린 축의
   단위(τ)로 움직이고, 해 ↔ τ 변환은 tauOf()·yearAt() 만 거친다.
   그리기는 <canvas> 하나. 화면이 움직일 때만 다시 그린다.
   ------------------------------------------------------------------ */
(function (global) {
  'use strict';

  var reduced = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var S_MAX = 260;           // 최대 줌(1년당 px)
  var FRICTION = 2.3;        // 던진 뒤 감속(작을수록 멀리 미끄러진다)
  var RUBBER = 0.55;         // 끝을 넘겨 끌 때 따라오는 비율(iOS 의 고무줄)
  var SPRING = 13;           // 넘친 만큼 되돌아오는 빠르기
  var TILT_MAX = 60 * Math.PI / 180;   // 가장 많이 눕혔을 때
  var TILT_SNAP = 5 * Math.PI / 180;   // 이보다 덜 눕힌 채 손을 떼면 납작하게 돌아온다
  var TILT_ON = 40 * Math.PI / 180;    // T 키로 눕힐 때
  var CARD_H = 56;
  var LABEL_H = 24;
  var DOT = 12;
  var UNIT = 8;              // 자리 잡기 격자(px)
  var HEAD_H = 34;           // 위에 붙는 열 이름 줄
  var COL_MAX = 270;         // 열 너비(가장 가까이)
  var COL_MIN = 46;          // 열 너비(가장 멀리)
  var STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  var KIND_RANK = { polity: 0, era: 1 };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  /**
   * 줌하며 날아가는 경로 — van Wijk & Nuij(2003) 'Smooth and efficient zooming and panning'.
   * ChronoZoom 같은 확대형 화면과 d3.interpolateZoom 이 쓰는 그 곡선. 화면에서 느끼는 속도가 고르게,
   * 먼 곳이면 알맞게 물러났다가 다가간다. 1차원(시간 축): c = 초점선의 해, w = 화면에 보이는 햇수
   * @returns { S: 경로 길이(시간 배분용), at(t): { c, w, k(이동 진행 0..1) } }
   */
  function zoomPath(c0, w0, c1, w1) {
    var rho = Math.SQRT2;
    var rho2 = 2;
    var rho4 = 4;
    var dx = c1 - c0;
    var d2 = dx * dx;
    if (d2 < 1e-12) {
      var S0 = Math.log(w1 / w0) / rho;
      return {
        S: Math.abs(S0),
        at: function (t) { return { c: c0 + dx * t, w: w0 * Math.exp(rho * t * S0), k: t }; }
      };
    }
    var d1 = Math.sqrt(d2);
    var b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
    var b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    var r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    var r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    var S = (r1 - r0) / rho;
    var cosh = function (x) { return (Math.exp(x) + Math.exp(-x)) / 2; };
    var sinh = function (x) { return (Math.exp(x) - Math.exp(-x)) / 2; };
    var tanh = function (x) { var e2 = Math.exp(2 * x); return (e2 - 1) / (e2 + 1); };
    var coshr0 = cosh(r0);
    return {
      S: Math.abs(S),
      at: function (t) {
        var sx = t * S;
        var u = w0 / (rho2 * d1) * (coshr0 * tanh(rho * sx + r0) - sinh(r0));
        return { c: c0 + u * dx, w: w0 * coshr0 / cosh(rho * sx + r0), k: clamp(u, 0, 1) };
      }
    };
  }

  /**
   * 시간 눌러 보기 — 해(year) ↔ 눌린 축 좌표(τ).
   * knots: [{ year, scale }] — 그 해 부근에서 1년이 차지하는 길이의 비율(1 = 근현대와 같게).
   * 매듭 사이는 비율을 로그 직선으로 잇고(갑자기 꺾이지 않게) 적분해 표를 만든다. 매듭이 둘 미만이면 그대로(비율 1).
   * 표 밖(처음·끝 너머)은 끝 비율로 이어진다. 단조 증가라 같은 해는 늘 같은 τ.
   */
  function makeWarp(knots) {
    var ks = (knots || []).filter(function (k) { return k && isFinite(k.year) && k.scale > 0; })
      .slice().sort(function (a, b) { return a.year - b.year; });
    if (ks.length < 2) {
      return { tau: function (y) { return y; }, year: function (t) { return t; }, slope: function () { return 1; } };
    }
    var ys = [ks[0].year];
    var ts = [0];
    var ss = [ks[0].scale];
    for (var i = 1; i < ks.length; i += 1) {
      var y0 = ks[i - 1].year, y1 = ks[i].year, s0 = ks[i - 1].scale, s1 = ks[i].scale;
      var len = y1 - y0;
      if (len <= 0) continue;
      var k = Math.log(s1 / s0) / len;
      var n = Math.max(1, Math.min(64, Math.ceil(len / 25)));
      for (var j = 1; j <= n; j += 1) {
        var a = y0 + len * (j - 1) / n;
        var b = y0 + len * j / n;
        var sa = s0 * Math.exp(k * (a - y0));
        var sb = s0 * Math.exp(k * (b - y0));
        var area = Math.abs(k) < 1e-12 ? s0 * (b - a) : (sb - sa) / k;
        ys.push(b);
        ts.push(ts[ts.length - 1] + area);
        ss.push(sb);
      }
    }
    var N = ys.length - 1;
    function seg(arr, v) {   // v 가 들어가는 조각 번호(0..N-1)
      var lo = 0, hi = N - 1;
      while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (arr[mid] <= v) lo = mid; else hi = mid - 1; }
      return lo;
    }
    function rate(i) { return (ts[i + 1] - ts[i]) / (ys[i + 1] - ys[i]); }
    return {
      tau: function (y) {
        if (y <= ys[0]) return ts[0] + (y - ys[0]) * ss[0];
        if (y >= ys[N]) return ts[N] + (y - ys[N]) * ss[N];
        var i = seg(ys, y);
        return ts[i] + (y - ys[i]) * rate(i);
      },
      year: function (t) {
        if (t <= ts[0]) return ys[0] + (t - ts[0]) / ss[0];
        if (t >= ts[N]) return ys[N] + (t - ts[N]) / ss[N];
        var i = seg(ts, t);
        return ys[i] + (t - ts[i]) / rate(i);
      },
      /** 그 해 부근에서 τ 1 이 몇 년인지의 역수 — 1년당 τ */
      slope: function (y) {
        if (y <= ys[0]) return ss[0];
        if (y >= ys[N]) return ss[N];
        return rate(seg(ys, y));
      }
    };
  }

  function yearText(y) { return y < 0 ? '기원전 ' + Math.abs(y) : String(y); }
  function now() { return global.performance ? performance.now() : Date.now(); }

  /** 시간 줌(1년당 px)에 따라 열 너비가 함께 변한다 — 한 장의 그림을 줌하는 느낌 */
  function colWidth(s) { return clamp(COL_MAX * Math.pow(s / 2, 0.35), COL_MIN, COL_MAX); }

  /** 겹치는 기간을 나란한 줄로 나눈다(시작 순서대로 빈 줄에) */
  function packLanes(list) {
    var lanes = [];
    list.slice().sort(function (a, b) { return a.start_year - b.start_year || (b.end_year - a.end_year); })
      .forEach(function (e) {
        for (var i = 0; i < lanes.length; i += 1) {
          if (lanes[i] <= e.start_year) { lanes[i] = e.end_year; e.lane = i; return; }
        }
        lanes.push(e.end_year);
        e.lane = lanes.length - 1;
      });
    return lanes.length;
  }

  var AREA_F = 0.16;   // 가장자리 지역 줄(탐라·류큐 등) 하나가 차지하는 폭 비율

  /**
   * 국가사 열의 왕조 칸 — 나무위키 왕조 표처럼.
   * 시간을 시작·끝 해마다 잘라, 그 조각에 살아 있는 나라끼리 폭을 똑같이 나눈다(혼자면 꽉 차게).
   * parent 가 있는 항목은 상위 칸 안에서 같은 방식으로, area 가 있는 항목은 오른쪽 가장자리 줄에.
   * @returns [{ entry, y0, y1, fx0, fx1, depth, shade }]  — fx 는 칸 영역 폭에 대한 비율(0..1), y 는 해
   */
  function layoutBlocks(list) {
    var byId = {};
    list.forEach(function (e) { byId[e.id] = e; });
    var kids = {};
    var top = [];
    list.forEach(function (e) {
      if (e.parent && byId[e.parent] && e.parent !== e.id) (kids[e.parent] = kids[e.parent] || []).push(e);
      else top.push(e);
    });
    // 이웃한 칸이 같은 색으로 붙어 보이지 않게 시작 순서대로 진하기를 번갈아
    var shade = {};
    list.slice().sort(function (a, b) { return a.start_year - b.start_year; })
      .forEach(function (e, i) { shade[e.id] = i % 2; });
    var pieces = [];

    function place(spans, fx0, fx1, y0, y1, depth) {
      spans = spans.filter(function (e) { return e.end_year > y0 && e.start_year < y1; });
      if (!spans.length || depth > 3) return;
      var main = spans.filter(function (e) { return !e.area; });
      var side = spans.filter(function (e) { return e.area; });
      var lanes = main.map(function (e) {
        return { entry: e, start_year: Math.max(e.start_year, y0), end_year: Math.min(e.end_year, y1) };
      });
      packLanes(lanes);
      var laneOf = {};
      lanes.forEach(function (l) { laneOf[l.entry.id] = l.lane; });
      var areas = [];
      side.slice().sort(function (a, b) { return a.start_year - b.start_year; })
        .forEach(function (e) { if (areas.indexOf(e.area) < 0) areas.push(e.area); });

      var cuts = [y0, y1];
      spans.forEach(function (e) {
        if (e.start_year > y0 && e.start_year < y1) cuts.push(e.start_year);
        if (e.end_year > y0 && e.end_year < y1) cuts.push(e.end_year);
      });
      cuts.sort(function (a, b) { return a - b; });
      var open = {};   // 항목 id → 지금 늘이고 있는 조각
      var mine = [];
      function put(e, a, b, l, r) {
        var p = open[e.id];
        if (p && p.y1 === a && p.fx0 === l && p.fx1 === r) { p.y1 = b; return; }
        p = { entry: e, y0: a, y1: b, fx0: l, fx1: r, depth: depth, shade: shade[e.id] };
        open[e.id] = p;
        mine.push(p);
      }
      for (var k = 0; k + 1 < cuts.length; k += 1) {
        var a = cuts[k];
        var b = cuts[k + 1];
        if (b <= a) continue;
        var live = function (e) { return e.start_year <= a && e.end_year >= b; };
        var act = main.filter(live).sort(function (p, q) { return laneOf[p.id] - laneOf[q.id]; });
        var actAreas = areas.filter(function (ar) { return side.some(function (e) { return e.area === ar && live(e); }); });
        var span = fx1 - fx0;
        var sideW = actAreas.length ? Math.min(0.45, actAreas.length * AREA_F) * span : 0;
        var mainR = act.length ? fx1 - sideW : fx1;
        var slot = act.length ? (mainR - fx0) / act.length : 0;
        act.forEach(function (e, i) { put(e, a, b, fx0 + slot * i, fx0 + slot * (i + 1)); });
        var aw = actAreas.length ? (fx1 - (act.length ? mainR : fx0)) / actAreas.length : 0;
        side.filter(live).forEach(function (e) {
          var j = actAreas.indexOf(e.area);
          var l = (act.length ? mainR : fx0) + aw * j;
          put(e, a, b, l, l + aw);
        });
      }
      mine.forEach(function (p) {
        pieces.push(p);
        if (kids[p.entry.id]) place(kids[p.entry.id], p.fx0, p.fx1, p.y0, p.y1, depth + 1);
      });
    }

    place(top, 0, 1, -Infinity, Infinity, 0);
    return pieces;
  }

  /** 칸 안 이름 — 괄호 속 덧말은 좁을 때 뺀다: '삼한(마한·진한·변한)' → '삼한' */
  function shortTitle(t) { return t.replace(/\s*\([^)]*\)\s*$/, '').trim() || t; }

  /**
   * @param canvas  <canvas id="zoom">
   * @param opts    { eras, timeScale, present, focusY(): px, onCamera(info), openEntry(entry) }
   */
  function create(canvas, opts) {
    var plane = opts.plane;                 // 눕는 판
    var octx = canvas.getContext('2d');     // 납작한 덮개
    var ctx = octx;                         // 덮개에 그리는 도우미들이 쓴다
    var pp = global.BigHistoryPlane.create(plane, { force2d: opts.force2d, onAsset: function () { invalidate(); } });   // 판을 칠하는 붓

    /** 사건의 카테고리 아이콘(js/icons.js) — 없는 카테고리면 '' 이고 그때는 색 점을 그린다 */
    function iconOf(ev) { return global.ICONS ? global.ICONS.svg('category', ev._dataset) : ''; }
    var ICON = 14;
    var dpr = 1;
    var W = 0;
    var H = 0;      // 판 높이 — 눕히면 화면보다 길어진다(먼 곳까지)
    var Hv = 0;     // 화면(덮개) 높이
    // 원근 — on 이면 판이 커져 있다. th 는 눕힌 각도(0 이어도 on 일 수 있다)
    var geo = { on: false, th: 0, c: 1, s: 0, P: 1000, yP: 0, Dtop: 0, B: 0 };
    var tilt = { cur: 0, target: 0, snapTimer: 0 };
    var active = false;
    var raf = 0;
    var lastT = 0;

    var eras = opts.eras;
    var T_MIN = eras[0].start_year;
    var T_MAX = eras[eras.length - 1].end_year;
    var PRESENT = opts.present || T_MAX;
    var HOME_YEAR = -4200;   // 처음 열 때 위쪽 해(문명사의 시작 언저리)
    var warp = makeWarp(opts.timeScale);
    function tauOf(year) { return warp.tau(year); }
    /** 두 해 사이의 길이(τ) */
    function tauSpan(a, b) { return Math.max(1e-6, warp.tau(b) - warp.tau(a)); }
    // 열 너비는 '1년당 px' 에 따라 변하는데, 눌린 축에서는 문명사 전체(HOME_YEAR~지금)의 평균 비율로 셈해
    // 처음 화면의 열 너비가 누르기 전과 같다
    var COL_K = tauSpan(HOME_YEAR, T_MAX) / (T_MAX - HOME_YEAR);

    var cols = [];   // { ds, events(우선순위 순), blocks(왕조 칸 조각), periods(시대 묶음) }
    // 맨 위의 해, 1년당 px, 화면 왼쪽(여백 다음)에 오는 그림의 가로 위치(px)
    var cam = { t0: -4200, s: 0.1, x0: 0 };
    var motion = { mode: 'idle', vt: 0, vx: 0, fly: null, zoomTo: null };
    var axisAt = 0;   // 연도 축이 끼는 자리 — 이 번호의 열 앞(국가사 열 수)
    var pointers = {};
    var gesture = null;
    var hits = [];
    var colors = {};
    var labelWidth = {};
    var stats = { draw: 0 };   // 마지막 프레임을 그리는 데 든 시간(ms, 확인용)
    var fonts = {};
    var lastTap = null;
    var pendingOpen = 0;   // 왕조 칸 톡 — 두 번 톡인지 보려고 잠깐 미룬 열기
    var sel = null;        // 표 테마의 고른 범위 { c0, c1(열 번호), y0, y1(해) } — 복사해 표 프로그램에 붙인다
    var focus = null;      // 펼쳐 둔 항목 { id, entry, links, block } — 열을 채우며 커지고, 이름 아래로 설명이 나온다
    var grow = { col: -1, g: 0, target: 0 };   // 펼친 항목의 열이 넓어진 정도(0..1)
    var reading = false;   // 펼친 항목의 설명이 나와 있는가

    // ----------------------------------------------------------- 좌표

    function narrow() { return W < 640; }
    var MARGIN = 8;
    function axisW() { return narrow() ? 58 : 84; }
    function viewW() { return Math.max(1, W - MARGIN * 2); }
    function cw() { return colWidth(cam.s * COL_K); }
    function focusY() { return unproj(W / 2, opts.focusY ? opts.focusY() : Hv * 0.36).y; }
    /** 화면 y → 판 y (가운데 열 기준). 눕혀져 있으면 둘이 다르므로, 화면 위치로 연도를 셈할 때는 꼭 이걸 거친다 */
    function planeY(screenY) { return unproj(W / 2, screenY).y; }
    function yOf(year) { return (tauOf(year) - cam.t0) * cam.s; }
    function yearAt(y) { return warp.year(cam.t0 + y / cam.s); }
    function tauAt(y) { return cam.t0 + y / cam.s; }

    // 가로 — 그림(world) px. 열들 사이 axisAt 자리에 연도 축 칸(axisW)이 끼어 있다.
    // 항목을 펼치면 그 열만 잠시 넓어진다(ChronoZoom 처럼 그 왕조가 커지며 이름 아래로 설명이 나올 자리)
    function growW() { return narrow() ? Math.min(330, W - axisW() - 24) : 420; }
    function colW(i) {
      var c = cw();
      return i === grow.col && grow.g > 0 ? c + Math.max(0, growW() - c) * grow.g : c;
    }
    function unitW(k) { return k === axisAt ? axisW() : colW(k < axisAt ? k : k - 1); }   // u 한 칸의 폭
    function colWX(i) { return wxOfU(colU(i)); }
    function worldW() { return wxOfU(cols.length + 1); }
    function sxOf(wx) { return MARGIN + wx - cam.x0; }          // 그림 px → 화면 x
    function xOfCol(i) { return sxOf(colWX(i)); }
    /** 연도 축 칸의 화면 왼쪽 — 화면 밖으로 나가려 하면 가장자리에 붙는다 */
    function axisLeft() { return clamp(sxOf(wxOfU(axisAt)), 0, W - axisW()); }
    /** 오른쪽 가장자리에 붙었으면 눈금을 뒤집어 그림 쪽(왼쪽)을 보게 */
    function axisFlip() { return sxOf(wxOfU(axisAt)) > W - axisW(); }
    /** 연도 축 선(눈금·초점 고리가 붙는 쪽)의 x */
    function axisLine() { return axisFlip() ? axisLeft() : axisLeft() + axisW(); }

    // 줌하면 열 너비가 바뀌므로, 가리키던 자리를 '열 좌표 u'로 기억했다가 다시 px 로 푼다.
    // u: 축 앞 열은 0..axisAt, 축 칸은 axisAt..axisAt+1, 그 뒤 열은 axisAt+1.. (끊김 없이 이어진다)
    function uOfWX(wx) {
      if (wx < 0) return wx / cw();
      var n = cols.length + 1;
      var acc = 0;
      for (var k = 0; k < n; k += 1) {
        var w = unitW(k);
        if (wx < acc + w) return k + (wx - acc) / w;
        acc += w;
      }
      return n + (wx - acc) / cw();
    }
    function wxOfU(u) {
      if (u < 0) return u * cw();
      var n = cols.length + 1;
      var acc = 0;
      for (var k = 0; k < n; k += 1) {
        if (u < k + 1) return acc + (u - k) * unitW(k);
        acc += unitW(k);
      }
      return acc + (u - n) * cw();
    }
    function uAtScreen(x) { return uOfWX(cam.x0 + x - MARGIN); }
    /** 화면 x 에 u 가 오도록 */
    function pinU(u, x) { cam.x0 = wxOfU(u) - (x - MARGIN); }
    function colU(i) { return i < axisAt ? i : i + 1; }   // 진짜 열 번호 → u
    function sMin() { return (Hv * 0.92) / tauSpan(T_MIN, T_MAX); }

    // ----------------------------------------------------------- 원근

    /** 판 위의 점 → 화면. f 는 그 깊이에서의 축소 비율 */
    function proj(x, y) {
      if (!geo.on) return { x: x, y: y, f: 1 };
      var d = geo.Dtop - y;                       // 회전축(yP)에서 판을 따라 위로 잰 거리
      var f = geo.P / Math.max(geo.P * 0.05, geo.P + d * geo.s);
      return { x: W / 2 + (x - W / 2) * f, y: geo.yP - d * geo.c * f, f: f };
    }

    /** 화면의 점 → 판 위의 점(지평선 너머는 판 끝 너머로 본다) */
    function unproj(x, y) {
      if (!geo.on) return { x: x, y: y, f: 1 };
      var q = geo.yP - y;
      var den = geo.c * geo.P - q * geo.s;
      var dMax = geo.Dtop + Hv;
      var d = den > 1e-3 ? Math.min(dMax, (q * geo.P) / den) : dMax;
      var f = geo.P / (geo.P + d * geo.s);
      return { x: W / 2 + (x - W / 2) / f, y: geo.Dtop - d, f: f };
    }


    /** 카메라가 머물 수 있는 범위 — 초점선의 해는 역사 안, 화면은 열들 안 */
    function limits() {
      var fy = focusY();
      var ww = worldW();
      var vis = viewW();
      var mid = -(vis - ww) / 2;                           // 그림이 화면보다 좁으면 가운데
      var pad = cw() * 0.25;
      return {
        tA: tauOf(T_MIN) - fy / cam.s, tB: tauOf(T_MAX) - fy / cam.s,
        xA: ww <= vis ? mid : -pad, xB: ww <= vis ? mid : ww - vis + pad
      };
    }

    /** 손가락이 끌고 있거나, 던졌거나, 튕겨 돌아오는 중엔 범위를 잠깐 넘어도 된다 */
    function loose() {
      return (gesture && gesture.kind === 'pan') || motion.mode === 'fling' || motion.mode === 'spring';
    }

    function clampCam() {
      cam.s = clamp(cam.s, sMin(), S_MAX);
      if (loose()) return;
      var L = limits();
      cam.t0 = clamp(cam.t0, L.tA, L.tB);
      cam.x0 = clamp(cam.x0, L.xA, L.xB);
    }

    // 넘친 거리 o(px) → 화면에서 실제로 넘어가 보이는 거리. 멀리 끌수록 덜 따라온다
    function band(o, dim) { return (o * RUBBER * dim) / (o * RUBBER + dim); }
    function unband(y, dim) { y = Math.min(y, dim * 0.98); return (y * dim) / (RUBBER * (dim - y)); }

    /** 손가락이 가리키는 자리(raw) → 화면에 보일 자리. 값은 각 축의 단위, k 는 단위당 px */
    function rubber(v, a, b, k, dim) {
      if (v < a) return a - band((a - v) * k, dim) / k;
      if (v > b) return b + band((v - b) * k, dim) / k;
      return v;
    }

    function unrubber(v, a, b, k, dim) {
      if (v < a) return a - unband((a - v) * k, dim) / k;
      if (v > b) return b + unband((v - b) * k, dim) / k;
      return v;
    }

    // ----------------------------------------------------------- 색

    function readColors() {
      var cs = getComputedStyle(document.documentElement);
      var v = function (name, fb) { return (cs.getPropertyValue(name) || '').trim() || fb; };
      colors = {
        ink: v('--ink', '#3a2a24'),
        ink2: v('--ink-2', '#7a6058'),
        inkBg: v('--ink-bg', '#3a2a24'),
        inkBg2: v('--ink-bg-2', '#7a6058'),
        foam: v('--foam', '#fff8ef'),
        sky: v('--sky', '#f3e7d8'),
        line: v('--line-bg', 'rgba(92,61,46,.2)'),
        star: v('--star', '#b57a3e'),
        head: v('--grid-head', '') || v('--sky', '#f3e7d8'),   // 표 테마 — 열 머리·연도 칸 바탕
        grid: v('--grid-line', '') || v('--line-bg', 'rgba(92,61,46,.2)'),   // 표 테마 — 격자선
        sheet: document.documentElement.classList.contains('is-sheet'),
        display: v('--display', 'sans-serif'),
        sans: v('--sans', 'sans-serif')
      };
      labelWidth = {};
      fonts = {};
    }

    // ----------------------------------------------------------- 데이터

    /**
     * @param entries  지금 켜진 카테고리의 항목들(_dataset, _color, _label, _track)
     * @param columns  켜진 카테고리(열 순서 = 매니페스트 순서)
     */
    function setData(entries, columns) {
      var keepU = cols.length && W ? uAtScreen(W / 2) : null;   // 가운데 보던 자리
      if (sel) { sel = null; notifySelect(); }   // 열이 바뀌면 고른 범위는 뜻을 잃는다
      cols = columns.map(function (ds) {
        var mine = entries.filter(function (e) { return e._dataset === ds.id; });
        var events = mine.slice().sort(function (a, b) {
          var ra = KIND_RANK[a.kind] != null ? KIND_RANK[a.kind] : 2;
          var rb = KIND_RANK[b.kind] != null ? KIND_RANK[b.kind] : 2;
          if (ra !== rb) return ra - rb;
          return (b.end_year - b.start_year) - (a.end_year - a.start_year);
        });
        var blocks = ds.track === 'nation'
          ? layoutBlocks(mine.filter(function (e) { return (e.kind === 'polity' || e.kind === 'era') && e.end_year > e.start_year; }))
          : [];
        blocks.sort(function (a, b) { return a.depth - b.depth; });   // 상위 칸을 먼저 칠한다
        return { ds: ds, events: events, blocks: blocks, periods: ds.track === 'nation' ? (ds.periods || []) : [] };
      });
      // 연도 축은 앞쪽 국가사 열들 뒤에. 국가사만·주제사만 켜져 있으면 맨 앞에
      var nations = 0;
      while (nations < cols.length && cols[nations].ds.track === 'nation') nations += 1;
      axisAt = nations > 0 && nations < cols.length ? nations : 0;
      if (keepU != null) pinU(keepU, W / 2);
      clampCam();
      invalidate();
    }

    // ----------------------------------------------------------- 그리기

    function resize() {
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      // 크기를 다시 재도(탭 전환·회전) 초점 고리의 해는 그대로
      var keep = W ? yearAt(focusY()) : null;
      var wasOn = geo.on;
      if (wasOn) setPlane(false);
      // 화면 배율 그대로(상한 4). 2.5 로 막았을 때는 dpr 3 폰에서 캔버스가 1.2배 늘려져 글자가 통째로 흐렸다
      dpr = Math.min(4, global.devicePixelRatio || 1);
      W = r.width;
      Hv = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(Hv * dpr);
      geo.B = clamp(Hv * 0.16, 80, 150);          // 회전축 아래(계기판·탭에 가리는 쪽)
      geo.yP = Hv - geo.B;
      geo.P = Math.max(Hv * 1.1, 600);
      if (wasOn) setPlane(true);
      else sizePlane(Hv);
      if (keep != null) cam.t0 = tauOf(keep) - focusY() / cam.s;
      clampCam();
      invalidate();
    }

    function sizePlane(h) {
      H = h;
      pp.resize(W, h, Hv, dpr);
    }

    /**
     * 판 키우기/되돌리기. 키우면 판이 회전축 위쪽으로 길어지므로(먼 과거까지 보이게)
     * 같은 그림이 같은 자리에 있도록 맨 위의 해(t0)를 그만큼 당겨 둔다.
     */
    function setPlane(on) {
      if (on === geo.on || !W) return;
      motion.mode = 'idle';
      if (on) {
        // GL 은 판이 길어도 메모리가 들지 않아 지평선 가까이까지, 2D 는 캔버스 크기 때문에 덜 길게
        var h = pp.kind === 'gl' ? Math.round(Hv * 4) : Math.round(Math.min(Hv * 2.6, Hv + 2400));
        geo.Dtop = h - geo.B;
        cam.t0 -= (h - Hv) / cam.s;
        geo.on = true;
        sizePlane(h);
      } else {
        cam.t0 += (H - Hv) / cam.s;
        geo.on = false;
        geo.th = 0; geo.c = 1; geo.s = 0;
        sizePlane(Hv);
      }
      applyTilt();
    }

    function applyTilt() {
      var st = plane.style;
      if (!geo.on) {
        st.top = '0px';
        st.transform = '';
        st.webkitMaskImage = st.maskImage = '';
        canvas.classList.remove('is-tilted');
        return;
      }
      // 눕히는 동안에도 초점 고리에 걸린 해는 그대로 — 보던 것이 제자리에 있게
      var keep = yearAt(focusY());
      geo.th = tilt.cur;
      geo.c = Math.cos(geo.th);
      geo.s = Math.sin(geo.th);
      cam.t0 = tauOf(keep) - focusY() / cam.s;
      canvas.classList.toggle('is-tilted', geo.th > 0.02);
      if (pp.kind === 'gl') return;   // GL 은 그릴 때 카메라를 기울인다
      st.top = (geo.yP - geo.Dtop) + 'px';
      st.transformOrigin = '50% ' + geo.Dtop + 'px';
      st.transform = 'perspective(' + geo.P.toFixed(0) + 'px) rotateX(' + (geo.th * 180 / Math.PI).toFixed(2) + 'deg)';
      // 먼 끝은 별빛 속으로 사라지듯
      var fade = 'linear-gradient(to bottom, transparent 0, #000 ' + (geo.th > 0.02 ? 22 : 0) + '%)';
      st.webkitMaskImage = st.maskImage = fade;
    }

    /** 각도를 정한다. instant 가 아니면 스르륵 */
    function setTilt(th, instant) {
      th = clamp(th, 0, TILT_MAX);
      tilt.target = th;
      if (th > 0 && !geo.on) setPlane(true);
      if (instant || reduced) {
        tilt.cur = th;
        applyTilt();
        if (th === 0) setPlane(false);
      }
      lastT = 0;
      invalidate();
    }

    /** 손을 뗐을 때 조금만 눕혀져 있으면 납작하게 */
    function settleTilt() {
      if (tilt.target < TILT_SNAP) setTilt(0);
    }

    function stepTilt(dt) {
      if (tilt.cur === tilt.target) return false;
      tilt.cur += (tilt.target - tilt.cur) * (1 - Math.exp(-dt * 9));
      if (Math.abs(tilt.target - tilt.cur) < 0.002) tilt.cur = tilt.target;
      applyTilt();
      if (tilt.cur === 0 && tilt.target === 0) setPlane(false);
      return tilt.cur !== tilt.target;
    }

    function invalidate() {
      if (!active) return;
      if (!raf) raf = global.requestAnimationFrame(frame);
    }

    function roundRect(x, y, w, h, r) {
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    /** 모서리 반지름 — 표 테마는 각지게(2px 까지만) */
    function R(r) { return colors.sheet ? Math.min(r, 2) : r; }

    // 판에 쓰는 글꼴 — 붓에 넘기는 { px, weight, family }
    function font(px, weight, display) {
      var key = px + '|' + (weight || '') + '|' + (display ? 'd' : 's');
      var f = fonts[key];
      if (!f) f = fonts[key] = { px: px, weight: weight || '', family: display ? colors.display : colors.sans };
      return f;
    }

    /** 판 글자를 폭에 맞게 줄임(붓으로 잰다) */
    function pfit(text, maxW, f) {
      if (maxW <= 8) return '';
      if (pp.measure(text, f) <= maxW) return text;
      var t = text;
      while (t.length > 1 && pp.measure(t + '…', f) > maxW) t = t.slice(0, -1);
      return t + '…';
    }

    function fitText(text, maxW) {
      if (maxW <= 8) return '';
      if (ctx.measureText(text).width <= maxW) return text;
      var t = text;
      while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
      return t + '…';
    }

    function draw() {
      pp.begin();
      hits = [];
      var yTop = yearAt(-40);
      var yBot = yearAt(H + 40);
      var axL = axisLeft();
      var focusYear = yearAt(focusY());

      var ticks = axisTicks(yTop, yBot);

      // 1) 시대 띠(아주 옅은 면 + 경계선). 표 테마는 면 없이 경계선만 회색으로, 그 위에 행 격자
      eras.forEach(function (era) {
        var a = yOf(era.start_year);
        var b = yOf(era.end_year);
        if (b < -10 || a > H + 10) return;
        if (colors.sheet) { pp.rect(0, a, W, 1.5, colors.ink2, 0.35); return; }
        var strip = era.strip || '#8c6a4f';
        pp.rect(0, Math.max(a, 0), W, Math.min(b, H) - Math.max(a, 0), strip, 0.06);
        pp.rect(0, a, W, 1.5, strip, 0.5);
      });
      if (colors.sheet) drawRowGrid(ticks);

      // 2) 열 — 경계선, 그리고 열마다 왕조 띠와 사건
      for (var i = 0; i < cols.length; i += 1) {
        var x = xOfCol(i);
        var ci = colW(i);
        if (x > W || x + ci < 0) continue;
        var ca = colors.sheet ? 1 : 0.5;
        pp.line(x, 0, x, H, colors.sheet ? colors.grid : colors.line, ca, 1);
        // 축 바로 앞 열과 마지막 열은 오른쪽 경계도
        if (i === cols.length - 1 || i === axisAt - 1) pp.line(x + ci, 0, x + ci, H, colors.sheet ? colors.grid : colors.line, ca, 1);
        drawColumn(cols[i], x, ci, yTop, yBot, focusYear);
      }

      // 3) 시간 눈금 — 열들 사이에 끼어 함께 움직이고, 화면 밖으로 나가려 하면 가장자리에 붙는다
      drawAxis(axL, ticks);
      pp.end({
        th: geo.on ? geo.th : 0, P: geo.P, yP: geo.yP,
        pivot: geo.on ? geo.Dtop : geo.yP,          // 납작할 땐 판 좌표 = 화면 좌표
        fade: geo.th > 0.02 ? [0, H * 0.22] : null  // 먼 끝은 별빛 속으로 사라지듯
      });

      // 여기부터는 납작한 덮개 — 눕혀도 똑바로 읽히게
      ctx = octx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, Hv);

      reading = !!focus && grow.g > 0.5;

      // 4) 표 테마의 고른 범위, 그리고 열 이름 — 화면 위에 붙어 있다
      if (sel && colors.sheet && !geo.on) drawSelection();
      drawHeads();
    }

    /** 시대 묶음 띠 폭 — 열이 넓을 때만 글자가 들어갈 만큼 */
    function periodW(col, c) {
      if (!col.periods.length) return 0;
      return c >= 110 ? 20 : (c >= 60 ? 6 : 0);
    }

    /** 세로쓰기(한 글자씩 아래로) — 좁은 칸·띠의 이름 */
    function drawVertical(text, cx, y, f, color, alpha, lineH) {
      var chars = text.replace(/\s+/g, '').split('');
      chars.forEach(function (ch, i) { pp.text(ch, cx, y + i * lineH, f, color, alpha, 'center'); });
      return chars.length * lineH;
    }

    function stickyTop() { return geo.on ? 0 : HEAD_H + 6; }

    /** 시대 묶음(삼국 시대·송원 시대…) — 열 왼쪽 띠. 누르면 그 시대로 */
    function drawPeriods(col, x, pw) {
      var top = stickyTop();
      col.periods.forEach(function (pd, i) {
        var a = yOf(pd.start_year);
        var b = yOf(pd.end_year);
        if (b < 0 || a > H) return;
        pp.rect(x + 2, a + 1, pw - 3, Math.max(2, b - a - 2), col.ds.color, i % 2 ? 0.34 : 0.2, R(4));
        hits.push({ x: x, y: a, w: pw, h: b - a, era: pd });
        if (pw < 16) return;
        var f = font(11, '700');
        var y = Math.max(a, top) + 15;
        var label = (b - y - 6 >= pd.label.replace(/\s+/g, '').length * 13) ? pd.label : pd.label.replace(/\s*시대$/, '');
        if (b - y - 6 < label.replace(/\s+/g, '').length * 13) return;
        drawVertical(label, x + 2 + (pw - 3) / 2, y, f, colors.inkBg, 0.9, 13);
      });
    }

    /**
     * 왕조 칸 — 옅은 색 칸 + 이름(보이는 부분 위쪽에 붙어 따라온다).
     * @returns { labeled: {항목 id: true}, rects: [이름이 차지한 자리] } — 사건 이름표가 피해 가게
     */
    function drawBlocks(col, bx, bw, focusYear) {
      var top = stickyTop();
      var cand = {};   // 항목마다 이름을 쓸 수 있는 조각들 — 그중 가장 이른(위쪽) 것에 쓴다
      var mine = [];   // 펼친 항목의 조각들 — 옆 칸을 덮으며 위에 그리고, 바깥 윤곽 하나로 두른다
      var G = focus && focus.block && focus.entry._dataset === col.ds.id ? grow.g : 0;
      col.blocks.forEach(function (p) {
        var a = yOf(p.y0);
        var b = yOf(p.y1);
        if (b < 0 || a > H) return;
        var e = p.entry;
        var me = !!focus && focus.id === e.id;
        var k = me ? G : 0;   // 펼친 항목은 열을 꽉 채우도록 넓어진다
        var inset = p.depth * 3 * (1 - k);
        var fx0 = p.fx0 * (1 - k);
        var fx1 = p.fx1 + (1 - p.fx1) * k;
        var px = bx + fx0 * bw + inset + 1;
        var w = (fx1 - fx0) * bw - inset * 2 - 2;
        if (w < 1.5) return;
        var live = e.start_year <= focusYear && focusYear < e.end_year;
        var alpha = (p.depth ? 0.16 : (e.kind === 'era' ? 0.14 : 0.2)) + p.shade * 0.07 + (live ? 0.1 : 0);
        // 한 나라가 여러 조각으로 나뉘어도(이웃 나라가 생기고 사라질 때마다 폭이 바뀐다) 한 덩어리로 보이게,
        // 틈과 둥근 모서리는 그 나라가 시작·끝나는 곳에만
        var first = p.y0 <= e.start_year;
        var last = p.y1 >= e.end_year;
        var ga = first ? 1 : 0;
        var gb = last ? 1 : 0;
        var rad = first && last ? R(Math.min(6, w / 2)) : 0;
        var hh = Math.max(2, b - a - ga - gb);
        if (me) mine.push({ x: px, y: a + ga, w: w, h: hh, color: e._color, alpha: alpha + 0.06, rad: rad, e: e });
        else {
          pp.rect(px, a + ga, w, hh, e._color, alpha, rad);
          hits.push({ x: px, y: a, w: w, h: b - a, entry: e, block: true });
        }
        var vis = b - Math.max(a, top);
        if (vis >= 20) (cand[e.id] = cand[e.id] || []).push({ p: p, x: px, w: w, a: a, b: b });
      });

      // 펼친 항목 — 옆 칸들을 덮으며 위에(바탕을 먼저 깔아 아래 칸이 비치지 않게)
      mine.forEach(function (r) {
        if (G > 0) pp.rect(r.x, r.y, r.w, r.h, colors.sky, 0.94 * G, r.rad);
        pp.rect(r.x, r.y, r.w, r.h, r.color, r.alpha, r.rad);
        hits.push({ x: r.x, y: r.y, w: r.w, h: r.h, entry: r.e, block: true });
      });
      if (mine.length) contour(mine);

      // 이름 자리: 화면에 보이는 조각 중 가장 위의 것부터, 가로(줄여서라도) 또는 세로로 들어가는 첫 조각
      function fits(k) {
        var e = k.p.entry;
        var y = labelY(k);
        if (y + 4 > k.b) return false;
        var f = font(k.p.depth ? 12 : 13, '700');
        if (pp.measure(shortTitle(e.title), f) <= k.w - 10 || k.w >= 44) return true;
        var n = shortTitle(e.title).replace(/\s+/g, '').length;
        return k.w >= 13 && k.b - (y - 4) >= n * 12 + 6;
      }
      function labelY(k) { return Math.max(k.a, top) + 17; }
      var best = {};
      Object.keys(cand).forEach(function (id) {
        var list = cand[id].sort(function (p, q) { return p.a - q.a; });
        for (var i = 0; i < list.length; i += 1) { if (fits(list[i])) { best[id] = list[i]; return; } }
      });

      var labeled = {};
      var rects = [];
      function overlap(r, q) { return r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h; }
      function hitsLabel(r) {
        return rects.some(function (q) { return overlap(r, q); });
      }
      // 펼친 항목 — 이름 아래로 연도·설명·출처가 나온다. 덮인 옆 칸들의 이름은 쓰지 않는다
      var fk = focus && best[focus.id];
      if (fk) {
        var fb = yOf(fk.p.entry.end_year);
        var fr = drawBlockText(fk, Math.max(fk.a, top) + 17, fb, G);
        labeled[focus.id] = true;
        rects.push(fr);
      }
      var cover = G > 0.3 ? mine : [];
      if (G > 0.3) {
        // 펼친 칸 기간 안에서 시작하는 다른 칸은 덮였다 — 이름도, 사건 이름표도 쓰지 않는다
        var fe = focus.entry;
        col.blocks.forEach(function (p) {
          var s0 = p.entry.start_year;
          if (p.entry.id !== fe.id && s0 >= fe.start_year && s0 < fe.end_year) labeled[p.entry.id] = true;
        });
      }
      // 상위 칸 이름부터 — 하위 칸 이름이 같은 자리에 오면(같은 해에 시작) 한 줄씩 아래로 비킨다
      Object.keys(best).map(function (id) { return best[id]; })
        .sort(function (p, q) { return p.p.depth - q.p.depth || p.a - q.a; })
        .forEach(function (k) {
          var e = k.p.entry;
          var id = e.id;
          if (labeled[id]) return;
          var y = labelY(k);
          var f = font(k.p.depth ? 12 : 13, '700');
          var title = e.title;
          var tw = pp.measure(title, f);
          if (tw > k.w - 10) { title = shortTitle(e.title); tw = pp.measure(title, f); }
          var vt = shortTitle(e.title).replace(/\s+/g, '');
          var vertOk = k.w >= 13 && k.b - (y - 4) >= vt.length * 12 + 6;
          // 안 들어가면: 넉넉히 넓으면 줄여 쓰고, 좁으면(줄이면 '아바…'처럼 되니) 세로로
          if (tw <= k.w - 10 || (k.w >= 44 && y + 4 < k.b && !(vertOk && k.w < 90))) {
            var t = pfit(title, k.w - 10, f);
            if (!t) return;
            tw = pp.measure(t, f);
            var r = { x: k.x + 2, y: y - 15, w: tw + 10, h: 21 };
            if (cover.some(function (q) { return overlap(r, q); })) { labeled[id] = true; return; }   // 덮였으면 사건으로도 쓰지 않는다
            while (hitsLabel(r) && r.y + 40 < k.b) r.y += 18;
            if (hitsLabel(r) || r.y + 19 > k.b) return;
            pp.text(t, k.x + 6, r.y + 15, f, colors.ink, 0.88);
            labeled[id] = true;
            rects.push(r);
            // 넉넉히 커지면 이름 아래로 한 문장 설명이 비쳐 나온다(줌할수록 또렷하게)
            var room = colors.sheet ? 0 : clamp((k.w - 150) / 60, 0, 1);   // 표 테마는 칸에 제목만
            if (room > 0 && e.description) {
              var fd = font(12.5);
              var lines = wrap(e.description, k.w - 14, fd);
              var ly = r.y + 15;
              var n = 0;
              while (n < lines.length && n < 4 && ly + 18 + 4 <= k.b) {
                var dr = { x: k.x + 2, y: ly + 6, w: k.w - 4, h: 17 };
                if (hitsLabel(dr)) break;
                ly += 18;
                pp.text(lines[n], k.x + 6, ly, fd, colors.ink, 0.72 * room);
                rects.push(dr);
                n += 1;
              }
            }
            return;
          }
          // 좁은 칸은 세로로
          if (!vertOk) return;
          var rv = { x: k.x, y: y - 15, w: k.w, h: vt.length * 12 + 6 };
          if (cover.some(function (q) { return overlap(rv, q); })) { labeled[id] = true; return; }
          if (hitsLabel(rv)) return;
          drawVertical(vt, k.x + k.w / 2, y - 2, font(11, '700'), colors.ink, 0.88, 12);
          labeled[id] = true;
          rects.push(rv);
        });
      return { labeled: labeled, rects: rects };
    }

    function drawColumn(col, x, c, yTop, yBot, focusYear) {
      if (!col) return;
      var pw = periodW(col, c);
      if (pw) drawPeriods(col, x, pw);

      // 나라별 왕조·시대 칸(겹치면 나란히, 하위 시기는 안쪽에)
      var lab = col.blocks.length ? drawBlocks(col, x + 3 + pw, c - 6 - pw, focusYear) : { labeled: {}, rects: [] };

      // 사건 — 이 열 안에서만 자리를 잡는다. 이름이 이미 칸에 쓰인 왕조는 다시 쓰지 않는다
      var ex = x + 6 + pw;
      var ew = Math.max(0, c - 12 - pw);
      if (ew < DOT + 2) return;
      var grid = [];
      var unitsN = Math.max(1, Math.floor(ew / UNIT));
      for (var u = 0; u < unitsN; u += 1) grid.push([]);
      lab.rects.forEach(function (r) {
        var c0 = Math.floor((r.x - ex) / UNIT);
        mark(grid, c0, Math.ceil((r.x + r.w - ex) / UNIT) - c0, r.y, r.y + r.h);
      });
      // 펼친 사건 — 카드가 열 폭으로 커지며 제목 아래로 설명이 나온다. 다른 사건은 그 둘레에
      var fe = focus && !focus.block && focus.entry._dataset === col.ds.id ? focus.entry : null;
      if (fe && fe.start_year >= yTop && fe.start_year <= yBot) {
        var fy = yOf(fe.start_year);
        var fh = drawFocusCard(fe, ex, fy - 12, ew, grow.g);
        mark(grid, 0, grid.length, fy - 15, fy - 12 + fh + 3);
      }
      var hidden = {};
      for (var k = 0; k < col.events.length; k += 1) {
        var ev = col.events[k];
        if (lab.labeled[ev.id] || ev === fe) continue;
        if (ev.start_year < yTop || ev.start_year > yBot) continue;
        var y = yOf(ev.start_year);
        if (!tryPlace(grid, ex, ew, ev, y)) {
          var bucket = Math.floor(y / 44);
          hidden[bucket] = hidden[bucket] || { n: 0, sum: 0 };
          hidden[bucket].n += 1;
          hidden[bucket].sum += ev.start_year;
        }
      }
      // 자리가 없어 숨은 사건 묶음 — 누르면 그쪽으로 다가간다
      Object.keys(hidden).forEach(function (key) {
        var g = hidden[key];
        var cy = Number(key) * 44 + 22;
        var label = '+' + g.n;
        var f = font(11, '700');
        var w = pp.measure(label, f) + 12;
        var bx = x + c - w - 4;
        pp.rect(bx, cy - 9, w, 18, colors.inkBg, 0.78, R(9));
        pp.text(label, bx + 6, cy + 4, f, colors.foam);
        hits.push({ x: bx - 4, y: cy - 13, w: w + 8, h: 26, cluster: g.sum / g.n, col: col });
      });
    }

    /** 연도 눈금 자리 — [{ y, yr, step }]. 연도 축과 표 테마의 행 격자가 함께 쓴다 */
    function axisTicks(yTop, yBot) {
      // 눌린 축이라 1년의 길이가 자리마다 다르다 — 눈금 간격은 그 자리의 실제 px 로 고른다(56px 이상).
      // 큰 간격(1만 년)부터 작은 간격 순으로, 이미 놓인 눈금과 48px 이상 떨어지는 자리에만 놓는다.
      // 그래서 드문 구간에는 성긴 눈금이, 빽빽한 구간에는 촘촘한 눈금이 한 화면에 나란히 나온다
      function stepAt(year) {
        var px = cam.s * warp.slope(year);
        for (var k = 0; k < STEPS.length; k += 1) { if (STEPS[k] * px >= 56) return STEPS[k]; }
        return STEPS[STEPS.length - 1];
      }
      var lastTick = Math.min(yBot, PRESENT);   // 지금 뒤(아직 오지 않은 해)에는 눈금을 긋지 않는다
      var top = Math.max(yTop, T_MIN);          // 역사 시작 앞에는 눈금이 없다
      var placed = [];                          // [{ y, yr, step }]
      function free(y) {
        for (var i = 0; i < placed.length; i += 1) { if (Math.abs(placed[i].y - y) < 48) return false; }
        return true;
      }
      for (var k = STEPS.length - 1; k >= 0; k -= 1) {
        var step = STEPS[k];
        if (step * cam.s < 56) break;           // 가장 빽빽한 자리(비율 1)에서도 너무 촘촘한 간격
        for (var yr = Math.ceil(top / step) * step; yr <= lastTick; yr += step) {
          if (yr === 0 || step < stepAt(yr)) continue;
          var y = yOf(yr);
          if (!free(y)) continue;
          placed.push({ y: y, yr: yr, step: step });
        }
      }
      return placed;
    }

    /** 표 테마의 행 격자 — 연도 눈금마다 한 줄, 그 사이를 약 24px 칸으로 나눠 옅은 줄 */
    function drawRowGrid(ticks) {
      var ys = ticks.map(function (t) { return t.y; }).sort(function (a, b) { return a - b; });
      ys.forEach(function (y, i) {
        pp.line(0, y, W, y, colors.grid, 1, 1);
        var next = ys[i + 1];
        if (next == null) return;
        var n = Math.round((next - y) / 24);
        for (var k = 1; k < n; k += 1) pp.line(0, y + (next - y) * k / n, W, y + (next - y) * k / n, colors.grid, 0.55, 1);
      });
    }

    /** axL = 연도 축 칸의 왼쪽(화면 x). 눈금·글자는 칸 오른쪽 선(ax)에 붙는다 */
    function drawAxis(axL, placed) {
      var flip = axisFlip();
      var ax = axisLine();
      var dir = flip ? -1 : 1;                 // 눈금이 그림 쪽으로 뻗는 방향의 반대
      var tx = flip ? axL + 12 : ax - 12;      // 연도 글자 자리
      var align = flip ? 'left' : 'right';
      // 눈금 칸 바탕(가장자리에 붙어 열 위에 얹혀도 읽히게). 눕히면 비스듬한 띠가 무거워 보여 옅게.
      // 표 테마는 행 번호 칸처럼 회색 바탕을 꽉 채운다
      if (colors.sheet) {
        pp.rect(axL, 0, axisW(), H, colors.head, geo.th > 0.02 ? 0.7 : 1);
        pp.line(axL, 0, axL, H, colors.grid, 1, 1);
      } else {
        pp.rect(axL, 0, axisW(), H, colors.sky, geo.th > 0.02 ? 0.5 : 0.86);
      }

      placed.forEach(function (tk) {
        var y = tk.y;
        var yr = tk.yr;
        var major = (yr / tk.step) % 5 === 0;
        pp.line(ax - dir * (major ? 10 : 6), y, ax, y, colors.line, major ? 0.9 : 0.45, 1);
        var ink = major ? colors.inkBg : colors.inkBg2;
        var fNum = font(12, major ? '700' : '');
        if (yr < 0) {
          pp.text('기원전', tx, y - 6, font(10), ink, 1, align);
          pp.text(String(-yr), tx, y + 8, fNum, ink, 1, align);
        } else {
          pp.text(String(yr), tx, y + 4, fNum, ink, 1, align);
        }
      });
      var yNow = Math.min(H, yOf(PRESENT));
      pp.line(ax, Math.max(0, yOf(T_MIN)), ax, yNow, colors.line, 1, 2);

      // '지금' — 시간축의 끝
      if (yNow > 0 && yNow < H) {
        pp.line(0, yNow, W, yNow, colors.star, 1, 2);
        pp.circle(ax, yNow, 5, colors.star);
        // 축이 오른쪽 가장자리에 붙어 있으면 글은 축 왼쪽에
        var right = ax + 260 < W;
        pp.text('지금', right ? ax + 10 : axL - 10, yNow + 24, font(15, '700', true), colors.star, 1, right ? 'left' : 'right');
        pp.text('이야기는 여기서부터 아직 쓰이는 중', right ? ax + 50 : axL - 50, yNow + 24, font(12), colors.inkBg2, 1, right ? 'left' : 'right');
      }
    }

    /** 열 이름 줄 — 화면 맨 위에 붙어 있다. 좁으면 색 점만 */
    function drawHeads() {
      // 눕혀 있으면 머리글 줄 높이(화면)에 닿는 판의 깊이에서 열이 어디 있는지로 줄 세운다
      var py = Math.max(0, unproj(W / 2, HEAD_H / 2).y);
      var f = proj(W / 2, py).f;
      var left = proj(0, py).x;
      var right = proj(W, py).x;
      var sheet = colors.sheet;
      ctx.fillStyle = sheet ? colors.head : colors.sky;
      ctx.globalAlpha = sheet ? 1 : 0.9;
      ctx.fillRect(0, 0, W, HEAD_H);
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.beginPath(); ctx.rect(left, 0, right - left, HEAD_H); ctx.clip();
      for (var i = 0; i < cols.length; i += 1) {
        var col = cols[i];
        var x = W / 2 + (xOfCol(i) - W / 2) * f;
        var c = colW(i) * f;
        if (x > W || x + c < 0) continue;
        if (sheet) {
          // 표 테마 — 스프레드시트의 열 머리칸: 칸 경계선, 왼쪽에 열 문자(A, B, …), 그다음 색 점과 이름
          var sr = selRange();
          if (sr && i >= sr.c0 && i <= sr.c1) {   // 고른 열의 머리칸은 옅은 초록
            ctx.fillStyle = colors.star;
            ctx.globalAlpha = 0.14;
            ctx.fillRect(x, 0, c, HEAD_H);
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = colors.grid;
          ctx.fillRect(Math.round(x + c) - 0.5, 0, 1, HEAD_H);
          var letter = colLetter(i);
          ctx.font = '12px ' + colors.sans;
          ctx.fillStyle = colors.ink2;
          var lw = c > 40 ? ctx.measureText(letter).width + 8 : 0;
          if (lw) ctx.fillText(letter, x + 7, HEAD_H / 2 + 4);
          ctx.fillStyle = col.ds.color;
          ctx.beginPath(); ctx.arc(x + 10 + lw, HEAD_H / 2, 4, 0, 6.2832); ctx.fill();
          if (c > 64) {
            ctx.font = '600 12px ' + colors.sans;
            ctx.fillStyle = colors.ink;
            ctx.fillText(fitText(col.ds.label, c - 30 - lw), x + 19 + lw, HEAD_H / 2 + 4);
          }
        } else {
          ctx.fillStyle = colors.foam;
          roundRect(x + 3, 4, c - 6, HEAD_H - 8, 10);
          ctx.fill();
          ctx.fillStyle = col.ds.color;
          ctx.beginPath(); ctx.arc(x + 14, HEAD_H / 2, 4.5, 0, 6.2832); ctx.fill();
          if (c > 64) {
            ctx.font = '700 12px ' + colors.sans;
            ctx.fillStyle = colors.ink;
            ctx.fillText(fitText(col.ds.label, c - 34), x + 24, HEAD_H / 2 + 4);
          }
        }
        hits.push({ x: x, y: 0, w: c, h: HEAD_H, head: i, scr: true });
      }
      ctx.restore();
      ctx.strokeStyle = sheet ? colors.grid : colors.line;
      ctx.beginPath(); ctx.moveTo(0, HEAD_H); ctx.lineTo(W, HEAD_H); ctx.stroke();
    }

    // ------------------------------------------------- 표 테마: 범위 고르기 → 복사

    /** 화면 x → 열 번호(열 사이 연도 축 칸이면 가까운 쪽). 열이 없으면 -1 */
    function colAtX(x) {
      var best = -1, bd = Infinity;
      for (var i = 0; i < cols.length; i += 1) {
        var a = xOfCol(i), b = a + colW(i);
        if (x >= a && x < b) return i;
        var d = Math.min(Math.abs(x - a), Math.abs(x - b));
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }

    function setSelEnd(p) {
      var c = colAtX(p.sx);
      if (c < 0) return;
      sel.c1 = c;
      sel.y1 = clamp(yearAt(p.sy), T_MIN, PRESENT);
    }

    function selRange() {
      if (!sel) return null;
      return {
        c0: Math.min(sel.c0, sel.c1), c1: Math.max(sel.c0, sel.c1),
        y0: Math.min(sel.y0, sel.y1), y1: Math.max(sel.y0, sel.y1)
      };
    }

    /** 고른 범위에 걸친 항목 — 열(왼쪽부터)과, 시작 해 순서의 항목들 */
    function selection() {
      var r = selRange();
      if (!r) return null;
      var columns = [];
      var rows = [];
      for (var i = r.c0; i <= r.c1; i += 1) {
        var col = cols[i];
        if (!col) continue;
        var k = columns.length;
        columns.push(col.ds.label);
        col.events.forEach(function (e) {
          if (e.start_year <= r.y1 && e.end_year >= r.y0) rows.push({ entry: e, col: k });
        });
      }
      rows.sort(function (a, b) {
        return a.entry.start_year - b.entry.start_year || a.col - b.col || a.entry.end_year - b.entry.end_year;
      });
      return { columns: columns, rows: rows, y0: r.y0, y1: r.y1 };
    }

    function notifySelect() {
      if (opts.onSelect) opts.onSelect(sel ? selection() : null);
    }

    function clearSelection() {
      if (!sel) return;
      sel = null;
      notifySelect();
      invalidate();
    }

    /** 고른 범위 — 옅은 초록 면에 초록 테두리, 고른 열의 머리칸도 칠한다(표 프로그램처럼) */
    function drawSelection() {
      var r = selRange();
      if (!cols[r.c0] || !cols[r.c1]) return;
      var x0 = xOfCol(r.c0);
      var x1 = xOfCol(r.c1) + colW(r.c1);
      var y0 = Math.max(yOf(r.y0), HEAD_H);
      var y1 = Math.min(yOf(r.y1), Hv);
      if (y1 < y0) y1 = y0;
      ctx.save();
      ctx.fillStyle = colors.star;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(x0, y0, x1 - x0, Math.max(2, y1 - y0));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colors.star;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 1, y0 + 1, x1 - x0 - 2, Math.max(2, y1 - y0) - 2);
      ctx.fillRect(x1 - 4, y1 - 4, 6, 6);   // 오른쪽 아래 모서리 점
      ctx.restore();
    }

    /** 고르는 중 손가락·커서가 화면 가장자리에 가면 그쪽으로 저절로 넘긴다 */
    function stepSelectScroll(dt) {
      if (!gesture || gesture.kind !== 'select' || !gesture.active || !gesture.last) return false;
      var p = gesture.last;
      var top = HEAD_H + 24;
      var bot = Hv - (opts.bottomCover ? opts.bottomCover() : 0) - 24;
      var vy = p.sy < top ? p.sy - top : (p.sy > bot ? p.sy - bot : 0);
      var vx = p.sx < 24 ? p.sx - 24 : (p.sx > W - 24 ? p.sx - (W - 24) : 0);
      if (!vx && !vy) return false;
      cam.t0 += clamp(vy, -80, 80) * 10 * dt / cam.s;
      cam.x0 += clamp(vx, -80, 80) * 10 * dt;
      clampCam();
      setSelEnd(p);
      return true;
    }

    function colIndexOf(entry) {
      for (var i = 0; i < cols.length; i += 1) { if (cols[i].ds.id === entry._dataset) return i; }
      return -1;
    }

    /** 0 → A, 25 → Z, 26 → AA — 표 테마의 열 머리 문자 */
    function colLetter(i) {
      var t = '';
      for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + (i - 1) % 26) + t;
      return t;
    }

    // ------------------------------------------------- 자리 잡기(겹치지 않게)

    function free(grid, c0, span, top, bottom) {
      if (c0 + span > grid.length) return false;
      for (var c = c0; c < c0 + span; c += 1) {
        var list = grid[c];
        for (var k = 0; k < list.length; k += 1) {
          if (list[k][0] < bottom && list[k][1] > top) return false;
        }
      }
      return true;
    }

    function mark(grid, c0, span, top, bottom) {
      var end = Math.min(grid.length, c0 + span);   // 여백까지 잡을 때 격자 끝을 넘지 않게
      for (var c = Math.max(0, c0); c < end; c += 1) grid[c].push([top, bottom]);
    }

    function findSlot(grid, wPx, top, bottom, stride) {
      var span = Math.ceil(wPx / UNIT);
      for (var c = 0; c + span <= grid.length; c += stride) {
        if (free(grid, c, span, top - 3, bottom + 3)) return c;
      }
      return -1;
    }

    function tryPlace(grid, ex, ew, ev, y) {
      if (y < HEAD_H - 20) return true;   // 열 이름 줄 밑으로 들어간 것은 그리지 않고 묶음으로도 세지 않는다
      // 카드 — 열이 충분히 넓을 때(표 테마는 카드 없이 제목 칸만 — 1칸 1항목, 상세는 눌러서 팝업으로)
      if (ew >= 150 && !colors.sheet) {
        var cardW = Math.min(ew, 260);
        var cardSpan = Math.ceil((cardW + 8) / UNIT);
        var c = findSlot(grid, cardW, y - 12, y - 12 + CARD_H, cardSpan);
        if (c >= 0) {
          mark(grid, c, cardSpan, y - 15, y - 12 + CARD_H + 3);
          drawCard(ev, ex + c * UNIT, y - 12, cardW);
          return true;
        }
      }
      // 이름표
      if (ew >= 70) {
        var lw = Math.min(measureLabel(ev), ew);
        var c2 = findSlot(grid, lw, y - LABEL_H / 2, y + LABEL_H / 2, 2);
        if (c2 >= 0) {
          mark(grid, c2, Math.ceil(lw / UNIT), y - LABEL_H / 2 - 2, y + LABEL_H / 2 + 2);
          drawLabel(ev, ex + c2 * UNIT, y - LABEL_H / 2, lw);
          return true;
        }
      }
      // 점
      var c3 = findSlot(grid, DOT, y - DOT / 2, y + DOT / 2, 2);
      if (c3 >= 0) {
        mark(grid, c3, 2, y - DOT / 2 - 1, y + DOT / 2 + 1);
        drawDot(ev, ex + c3 * UNIT + DOT / 2, y);
        return true;
      }
      return false;
    }

    function measureLabel(ev) {
      if (labelWidth[ev.id]) return labelWidth[ev.id];
      var w = colors.sheet
        ? Math.min(190, pp.measure(ev.title, font(13))) + 16   // 표 칸: 왼쪽 색 띠 3 + 여백
        : Math.min(190, pp.measure(ev.title, font(13))) + (iconOf(ev) ? 34 : 30);   // drawLabel 의 왼쪽 여백과 같아야 글자가 잘리지 않는다
      labelWidth[ev.id] = w;
      return w;
    }

    /** 펼친 항목 테두리 */
    function outline(x, y, w, h) {
      contour([{ x: x, y: y, w: w, h: h }]);
    }

    /**
     * 위아래로 이어진 조각들(이웃 나라가 생기고 사라질 때마다 폭이 바뀐다)의 바깥 윤곽 하나.
     * 옆선은 조각마다, 가로선은 맨 위·맨 아래와, 이음매에서 폭이 어긋난 부분에만 긋는다.
     */
    function contour(list) {
      var t = 2.5;
      var col = colors.star;
      var GAP = 3;   // 이음매 틈(1px 씩)과 반올림
      list.sort(function (p, q) { return p.y - q.y; });
      function hline(x0, x1, y) { if (x1 - x0 > 0.5 && y >= -10 && y <= H + 10) pp.rect(x0 - t, y, x1 - x0 + t * 2, t, col, 0.95); }
      list.forEach(function (r, i) {
        var top = Math.max(r.y, -10);
        var bot = Math.min(r.y + r.h, H + 10);
        if (bot > top) {
          pp.rect(r.x - t, top, t, bot - top, col, 0.95);
          pp.rect(r.x + r.w, top, t, bot - top, col, 0.95);
        }
        var prev = list[i - 1];
        var joined = prev && r.y - (prev.y + prev.h) <= GAP;
        if (!joined) hline(r.x, r.x + r.w, r.y - t);
        else {
          // 이음매 — 위 조각과 겹치지 않는 가로 구간만, 이음매 틈도 옆선으로 메운다
          var y = prev.y + prev.h;
          pp.rect(r.x - t, y, t, r.y - y, col, 0.95);
          pp.rect(r.x + r.w, y, t, r.y - y, col, 0.95);
          hline(Math.min(prev.x, r.x), Math.max(prev.x, r.x), y);
          hline(Math.min(prev.x + prev.w, r.x + r.w), Math.max(prev.x + prev.w, r.x + r.w), y);
        }
        var next = list[i + 1];
        if (!next || next.y - (r.y + r.h) > GAP) hline(r.x, r.x + r.w, r.y + r.h);
      });
    }


    function drawCard(ev, x, y, w) {
      pp.card(x, y, w, CARD_H, R(14), colors.foam, 'rgba(58, 42, 36, .14)', 12, 4);
      pp.strip(x, y, w, CARD_H, R(14), 6, ev._color);
      var years = ev.end_year !== ev.start_year ? yearText(ev.start_year) + '–' + yearText(ev.end_year) : yearText(ev.start_year);
      var fy = font(11);
      var ft = font(14, '700');
      var ic = iconOf(ev);
      if (ic) pp.icon(ic, x + 15, y + 9, ICON, ev._color);
      pp.text(pfit(years, w - (ic ? 44 : 26), fy), x + (ic ? 34 : 16), y + 20, fy, colors.ink2);
      pp.text(pfit(ev.title, w - 26, ft), x + 16, y + 42, ft, colors.ink);
      hits.push({ x: x, y: y, w: w, h: CARD_H, entry: ev });
    }

    function drawLabel(ev, x, y, w) {
      var f = font(13);
      if (colors.sheet) {
        // 표 칸 — 흰 칸에 격자색 테두리, 왼쪽에 카테고리 색 띠, 제목만
        pp.rect(x, y, w, LABEL_H, colors.foam, 1);
        pp.rect(x, y, w, 1, colors.grid, 1);
        pp.rect(x, y + LABEL_H - 1, w, 1, colors.grid, 1);
        pp.rect(x + w - 1, y, 1, LABEL_H, colors.grid, 1);
        pp.rect(x, y, 3, LABEL_H, ev._color, 1);
        pp.text(pfit(ev.title, w - 14, f), x + 8, y + LABEL_H / 2 + 4.5, f, colors.ink);
        hits.push({ x: x, y: y, w: w, h: LABEL_H, entry: ev });
        return;
      }
      pp.rect(x, y, w, LABEL_H, colors.foam, 0.92, R(12));
      var ic = iconOf(ev);
      if (ic) pp.icon(ic, x + 7, y + (LABEL_H - ICON) / 2, ICON, ev._color);
      else pp.circle(x + 12, y + LABEL_H / 2, 4.5, ev._color);
      pp.text(pfit(ev.title, w - (ic ? 34 : 30), f), x + (ic ? 25 : 22), y + LABEL_H / 2 + 4.5, f, colors.ink);
      hits.push({ x: x, y: y, w: w, h: LABEL_H, entry: ev });
    }

    function drawDot(ev, x, y) {
      if (colors.sheet) {   // 표 테마는 점 대신 작은 색 칸
        pp.rect(x - 5, y - 5, 10, 10, ev._color, 0.9);
        hits.push({ x: x - 9, y: y - 9, w: 18, h: 18, entry: ev });
        return;
      }
      pp.circle(x, y, DOT / 2 - 1 + 0.75, colors.foam);
      pp.circle(x, y, DOT / 2 - 1 - 0.75, ev._color);
      hits.push({ x: x - 9, y: y - 9, w: 18, h: 18, entry: ev });
    }


    // ----------------------------------------------------------- 펼친 항목의 상세

    /** 글을 폭에 맞춰 줄로 나눈다 — 띄어쓰기에서, 한 낱말이 너무 길면 글자에서 */
    function wrap(text, maxW, f) {
      var out = [];
      var line = '';
      String(text).split(/\s+/).forEach(function (word) {
        if (!word) return;
        var t = line ? line + ' ' + word : word;
        if (pp.measure(t, f) <= maxW) { line = t; return; }
        if (line) out.push(line);
        while (word.length > 1 && pp.measure(word, f) > maxW) {
          var n = word.length - 1;
          while (n > 1 && pp.measure(word.slice(0, n), f) > maxW) n -= 1;
          out.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      });
      if (line) out.push(line);
      return out;
    }

    /** 설명 아래 줄들 — 한 문장 설명 · 출처(누르면 원문) · 갈림길. y 는 0 에서 아래로 */
    function bodyRows(entry, links, w) {
      var rows = [];
      var y = 0;
      var fd = font(14);
      wrap(entry.description || '', w, fd).forEach(function (line) { y += 21; rows.push({ s: line, y: y, f: fd, c: colors.ink }); });
      y += 12;
      rows.push({ rule: true, y: y });
      y += 2;
      var fs = font(12);
      var src = entry.sources || [];
      if (!src.length) {
        y += 18;
        rows.push({ s: '출처 · 아직 확인 전(검토 전 초안)', y: y, f: fs, c: colors.ink2, a: 0.8 });
      }
      src.forEach(function (raw, i) {
        // "이름 https://…" 꼴이면 이름을 링크로
        var m = /^(.*?)\s*(https?:\/\/\S+)$/.exec(raw);
        var text = (i ? '' : '출처 · ') + (m ? (m[1] || m[2]) : raw);
        wrap(text, w, fs).forEach(function (line) {
          y += 18;
          rows.push({ s: line, y: y, f: fs, c: colors.ink2, url: m && m[2] });
        });
      });
      if (src.length && entry.status !== 'reviewed') {
        y += 18;
        rows.push({ s: '검토 전 초안', y: y, f: fs, c: colors.ink2, a: 0.7 });
      }
      // 재미로 보는 주제사 — 묶음의 안내(매니페스트 tracks[].note)를 출처 아래에 흐리게
      if (entry._note) {
        y += 6;
        wrap(entry._label + ' · ' + entry._note, w, fs).forEach(function (line) {
          y += 17;
          rows.push({ s: line, y: y, f: fs, c: colors.ink2, a: 0.7 });
        });
      }
      (links || []).forEach(function (l) {
        y += 10;
        rows.push({ pill: l, y: y, h: 30 });
        y += 30;
      });
      return { rows: rows, h: y };
    }

    /** 줄들을 (x, y) 에서부터 쓴다. bottom 아래로 넘치는 줄은 쓰지 않는다 */
    function drawRows(rows, x, y, w, alpha, bottom) {
      rows.forEach(function (r) {
        var ry = y + r.y;
        if (ry + (r.h || 4) > bottom) return;
        if (r.rule) { pp.line(x, ry, x + w, ry, colors.line, alpha, 1, [3, 4]); return; }
        if (r.pill) {
          var fp = font(13, '700');
          pp.rect(x, ry, w, r.h, colors.sky, alpha, R(r.h / 2));
          pp.text(pfit(r.pill.label + ' →', w - 24, fp), x + 14, ry + 20, fp, colors.ink, alpha);
          if (alpha > 0.5) hits.push({ x: x, y: ry, w: w, h: r.h, act: r.pill.run });
          return;
        }
        pp.text(r.s, x, ry, r.f, r.c, alpha * (r.a || 1));
        if (r.url) {
          var tw = pp.measure(r.s, r.f);
          pp.rect(x, ry + 3, tw, 1, r.c, alpha * 0.6);
          if (alpha > 0.5) hits.push({ x: x - 4, y: ry - 15, w: tw + 8, h: 22, act: openUrl(r.url) });
        }
      });
    }

    /**
     * 펼친 왕조 칸의 글 — 이름(크게) · 연도 · 설명 · 출처. 칸 위쪽에 붙어 따라오고 칸 끝에서 잘린다.
     * G 는 열이 넓어진 정도 — 넓어지는 만큼 설명이 떠오른다. @returns 글이 차지한 자리
     */
    function drawBlockText(k, y, bottom, G) {
      var e = k.p.entry;
      var x = k.x + 8;
      var w = k.w - 16;
      var big = G > 0.5;
      var ft = big ? font(21, '700', true) : font(k.p.depth ? 12 : 13, '700');
      var y0 = y;
      var lines = big ? wrap(e.title, w, ft).slice(0, 2) : [pfit(e.title, w, ft)];
      lines.forEach(function (line, i) {
        if (i) y += 27;
        pp.text(line, k.x + 6, big ? y + 4 : y, ft, colors.ink, 0.92);
      });
      if (big) y += 4;
      if (G > 0.02) {
        var fe = font(12, '700', true);
        var C = global.BigHistoryCommon;
        y += 22;
        var ic = iconOf(e);
        if (ic) pp.icon(ic, x - 1, y - 11.5, ICON, e._color, G);
        else pp.circle(x + 3, y - 4, 4, e._color, G);
        pp.text(e.era_note || (C ? C.periodLabel(e.start_year, e.end_year) : yearText(e.start_year)), x + (ic ? 17 : 13), y, fe, colors.ink2, G);
        var body = bodyRows(e, focus.links, w);
        drawRows(body.rows, x, y + 4, w, G, bottom - 6);
        y += 4 + body.h;
      }
      return { x: k.x, y: y0 - 15, w: k.w, h: y - y0 + 22 };
    }

    /** 펼친 사건 카드 — 열 폭으로 커지며 제목 아래로 설명이 나온다. @returns 카드 높이 */
    function drawFocusCard(ev, x, y, w, G) {
      var body = bodyRows(ev, focus.links, w - 32);
      var h = CARD_H + (body.h + 14) * G;
      outline(x, y, w, h);
      pp.card(x, y, w, h, R(14), colors.foam, 'rgba(58, 42, 36, .16)', 14, 4);
      pp.strip(x, y, w, h, R(14), 6, ev._color);
      hits.push({ x: x, y: y, w: w, h: h, entry: ev });
      var years = ev.era_note || (ev.end_year !== ev.start_year ? yearText(ev.start_year) + '–' + yearText(ev.end_year) : yearText(ev.start_year));
      var fy = font(11);
      var ft = font(14, '700');
      var ic = iconOf(ev);
      if (ic) pp.icon(ic, x + 15, y + 9, ICON, ev._color);
      pp.text(pfit(years, w - (ic ? 44 : 26), fy), x + (ic ? 34 : 16), y + 20, fy, colors.ink2);
      pp.text(pfit(ev.title, w - 26, ft), x + 16, y + 42, ft, colors.ink);
      if (G > 0.02) drawRows(body.rows, x + 16, y + CARD_H - 2, w - 32, G, y + h);
      return h;
    }

    function openUrl(url) {
      return function () { global.open(url, '_blank', 'noopener'); };
    }

    // ----------------------------------------------------------- 움직임

    function frame(t) {
      raf = 0;
      var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60;
      lastT = t;
      var moving = step(dt, t);
      if (stepTilt(dt)) moving = true;
      clampCam();
      var td = now();
      draw();
      stats.draw = now() - td;
      if (opts.onCamera) {
        opts.onCamera({
          year: clamp(yearAt(focusY()), T_MIN, T_MAX),   // 고무줄로 넘친 동안에도 역사 밖 해는 안 보이게
          s: cam.s,
          sYear: cam.s * warp.slope(yearAt(focusY())),   // 초점선 자리에서 실제 1년당 px(눌린 축이라 자리마다 다르다)
          moving: moving,
          dragging: !!(gesture && gesture.active),
          ringX: proj(axisLine(), focusY()).x,
          tilt: tilt.cur,
          reading: reading   // 설명이 나와 있는 동안엔 초점선이 글 위를 지나가지 않게
        });
      }
      if (moving) raf = global.requestAnimationFrame(frame);
      else lastT = 0;
    }

    function step(dt, t) {
      var g = stepGrow(dt);
      var sc = stepSelectScroll(dt);
      return stepMotion(dt, t) || g || sc;
    }

    /** 펼친 항목의 열이 넓어지거나 돌아온다 — 날아가는 중이 아니면 화면 가운데 자리를 붙든 채 */
    function stepGrow(dt) {
      if (grow.g === grow.target) return false;
      var uC = uAtScreen(W / 2);
      var g = grow.g + (grow.target - grow.g) * (1 - Math.exp(-dt * 7));
      if (Math.abs(grow.target - g) < 0.004) g = grow.target;
      grow.g = g;
      if (!g) grow.col = -1;
      if (motion.mode !== 'fly' && motion.mode !== 'zoom') pinU(uC, W / 2);
      return true;
    }

    function stepMotion(dt, t) {
      if (motion.mode === 'fling') {
        cam.t0 += motion.vt * dt;
        cam.x0 += motion.vx * dt;
        var k = Math.exp(-FRICTION * dt);
        var L = limits();
        // 끝을 넘어서면 확 붙잡혀 느려진다 — 그다음엔 튕겨 돌아오기
        var outT = cam.t0 < L.tA || cam.t0 > L.tB;
        var outU = cam.x0 < L.xA || cam.x0 > L.xB;
        var hard = Math.exp(-26 * dt);
        motion.vt *= outT ? hard : k;
        motion.vx *= outU ? hard : k;
        var slowT = Math.abs(motion.vt * cam.s) < (outT ? 60 : 8);
        var slowU = Math.abs(motion.vx) < (outU ? 60 : 8);
        if (slowT && slowU) motion.mode = outT || outU ? 'spring' : 'idle';
        return motion.mode !== 'idle';
      }
      if (motion.mode === 'spring') {
        var B = limits();
        var pull = 1 - Math.exp(-SPRING * dt);
        var gt = clamp(cam.t0, B.tA, B.tB);
        var gx = clamp(cam.x0, B.xA, B.xB);
        cam.t0 += (gt - cam.t0) * pull;
        cam.x0 += (gx - cam.x0) * pull;
        if (Math.abs(gt - cam.t0) * cam.s < 0.4 && Math.abs(gx - cam.x0) < 0.4) {
          cam.t0 = gt;
          cam.x0 = gx;
          motion.mode = 'idle';
        }
        return motion.mode !== 'idle';
      }
      if (motion.mode === 'fly') {
        var f = motion.fly;
        var p = clamp((t - f.t0) / f.dur, 0, 1);
        var v = f.path.at(easeInOutCubic(p));
        cam.s = clamp(Hv / v.w, sMin() * 0.5, S_MAX);
        cam.t0 = v.c - focusY() / cam.s;   // 초점선은 지금 값으로 — 나는 동안 눕히기가 바뀌어도(펼치며 세울 때) 목표 해가 초점선에 온다
        pinU(f.u0 + (f.u1 - f.u0) * v.k, W / 2);   // 가운데 보던 자리(또는 고른 열)를 가운데에 — 이동이 진행된 만큼
        if (p >= 1) motion.mode = 'idle';
        return motion.mode !== 'idle';
      }
      if (motion.mode === 'zoom') {
        var z = motion.zoomTo;
        var cur = Math.log(cam.s);
        var nxt = cur + (z.logS - cur) * (1 - Math.exp(-dt * 16));
        if (Math.abs(z.logS - nxt) < 0.002) nxt = z.logS;
        cam.s = clamp(Math.exp(nxt), sMin(), S_MAX);
        cam.t0 = z.t - z.y / cam.s;
        pinU(z.u, z.x);
        if (nxt === z.logS) motion.mode = 'idle';
        return motion.mode !== 'idle';
      }
      return false;
    }

    /**
     * 초점선에 year 가 오도록 s 배율로 날아간다. 멀면 잠깐 물러났다 다가간다.
     * o.col 을 주면 그 열이 화면 가운데로 오게 가로로도 움직인다.
     */
    function flyTo(year, s, o) {
      o = o || {};
      s = clamp(s || cam.s, sMin(), S_MAX);
      var fy = focusY();
      var t0 = tauAt(fy);
      year = clamp(year, T_MIN, T_MAX);
      var t1 = tauOf(year);
      var u0 = uAtScreen(W / 2);
      var u1 = o.col != null && o.col >= 0 ? colU(o.col) + 0.5 : u0;
      if (reduced || o.instant) {
        cam.s = s;
        cam.t0 = t1 - fy / s;
        pinU(u1, W / 2);
        motion.mode = 'idle';
        invalidate();
        return;
      }
      // 시간 축의 '보이는 구간' 기준으로 줌·이동 경로를 짠다 — 멀리 갈수록 잠깐 물러났다가 다가간다
      var path = zoomPath(t0, Hv / cam.s, t1, Hv / s);
      motion.fly = {
        t0: now(), dur: clamp(path.S * 620, 420, 1900),
        path: path, u0: u0, u1: u1
      };
      motion.mode = 'fly';
      lastT = 0;
      invalidate();
    }

    /** 연도 구간 [a, b] 가 화면에 들어오게 */
    function flyToRange(a, b, o) {
      var span = tauSpan(a, b);
      var s = ((Hv - HEAD_H) * 0.84) / span;
      flyTo(warp.year(tauOf(a) + (focusY() - planeY(HEAD_H)) / s - (Hv * 0.05) / s), s, o);
    }

    function zoomAround(x, y, factor) {
      var cur = motion.mode === 'zoom' ? motion.zoomTo.logS : Math.log(cam.s);
      var target = clamp(cur + Math.log(factor), Math.log(sMin()), Math.log(S_MAX));
      var same = motion.mode === 'zoom' && Math.abs(motion.zoomTo.y - y) < 2 && Math.abs(motion.zoomTo.x - x) < 2;
      motion.zoomTo = {
        logS: target, x: x, y: y,
        t: same ? motion.zoomTo.t : tauAt(y),
        u: same ? motion.zoomTo.u : uAtScreen(x)
      };
      motion.mode = 'zoom';
      lastT = 0;
      invalidate();
    }

    /** 손가락을 그대로 따라가는 줌(트랙패드 핀치) — 부드럽게 늦추지 않고 바로 */
    function zoomNow(x, y, factor) {
      motion.mode = 'idle';
      var t = tauAt(y);
      var u = uAtScreen(x);
      cam.s = clamp(cam.s * factor, sMin(), S_MAX);
      cam.t0 = t - y / cam.s;
      pinU(u, x);
      invalidate();
    }

    /**
     * 항목 펼치기 — 그 왕조·시대가 화면을 채우도록 날아가고 테두리를 두른다(ChronoZoom 처럼).
     * 기간이 있으면 그 기간이 화면 높이에 맞게, 한 해짜리 사건이면 앞뒤 수십 년이 보이게.
     * @param col   그 항목의 열 번호(켜진 열 기준). 없으면 가로는 그대로
     * @param links 상세 아래에 붙일 길 [{ label, run }] (갈림길 등)
     */
    function focusEntry(entry, col, links) {
      var c = cols[col];
      focus = {
        id: entry.id, entry: entry, links: links || [],
        block: !!c && c.blocks.some(function (p) { return p.entry.id === entry.id; })
      };
      // 그 열이 넓어지기 시작한다(다른 열이 넓어져 있었으면 화면 가운데를 붙든 채 바로 되돌린다)
      if (grow.col !== col) {
        var uC = uAtScreen(W / 2);
        grow.col = col;
        grow.g = 0;
        pinU(uC, W / 2);
      }
      grow.target = col >= 0 ? 1 : 0;
      var o = { col: col };
      var span = entry.end_year > entry.start_year ? tauSpan(entry.start_year, entry.end_year) : 0;
      // 눕힌 채로는 읽기 어렵고, 아래 셈은 납작한 화면 기준이라(눕힌 판 좌표로 셈하면 수천 px 만큼
      // 미래로 튀어 연표 맨 아래로 간다) 펼칠 때는 먼저 납작하게 세운다. 세우는 동안 초점선의 해는 그대로다
      if (tilt.target > 0) setTilt(0);
      if (span > 0) {
        // 위아래로 숨 쉴 틈을 두고 기간을 화면에 맞춘다(아래쪽 계기판 자리도 남겨 둔다)
        var room = Math.max(120, Hv - HEAD_H - (opts.bottomCover ? opts.bottomCover() : 0));
        var s = clamp((room * 0.62) / span, sMin(), S_MAX);
        var top = HEAD_H + room * 0.12;
        var fyScreen = opts.focusY ? opts.focusY() : Hv * 0.36;   // 납작할 때의 초점선(화면 px)
        flyTo(warp.year(tauOf(entry.start_year) + (fyScreen - top) / s), s, o);
      } else {
        // 한 해짜리 사건 — 앞뒤로 수십 년(그 자리의 실제 햇수)이 보이게
        flyTo(entry.start_year, clamp(Math.max(cam.s, Hv / tauSpan(entry.start_year - 35, entry.start_year + 35)), sMin(), S_MAX), o);
      }
      invalidate();
    }

    function blur() {
      if (!focus) return;
      focus = null;
      grow.target = 0;
      invalidate();
    }

    function panBy(dy, dx) {
      motion.mode = 'idle';
      if (dx) { cam.x0 += dx; clampCam(); }
      flyTo(yearAt(focusY() + (dy || 0)), cam.s);
    }

    // ----------------------------------------------------------- 입력

    /** 화면 좌표(sx, sy)와, 원근을 풀어 낸 판 좌표(x, y) */
    function local(e) {
      var r = canvas.getBoundingClientRect();
      var sx = e.clientX - r.left;
      var sy = e.clientY - r.top;
      var q = unproj(sx, sy);
      return { x: q.x, y: q.y, sx: sx, sy: sy };
    }

    function hitAt(p) {
      for (var i = hits.length - 1; i >= 0; i -= 1) {
        var h = hits[i];
        var x = h.scr ? p.sx : p.x;   // 덮개에 그린 것(열 이름)은 화면 좌표로
        var y = h.scr ? p.sy : p.y;
        if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
      }
      return null;
    }

    var TILT_PER_PX = function () { return TILT_MAX / Math.max(240, Hv * 0.5); };   // 화면 반 높이를 밀면 끝까지

    /**
     * 두 손가락 — 처음 조금 움직인 모양으로 가른다.
     * 나란히 놓인 두 손가락이 같이 위아래로 움직이면 눕히기(구글 지도처럼), 아니면 핀치 줌.
     */
    function classifyTwo(g) {
      var a = pointers[g.ids[0]];
      var b = pointers[g.ids[1]];
      if (!a || !b) return null;
      var dax = a.sx - g.a0.sx, day = a.sy - g.a0.sy;
      var dbx = b.sx - g.b0.sx, dby = b.sy - g.b0.sy;
      // 손가락 이벤트는 하나씩 번갈아 오니, 둘 다 움직인 뒤에 가른다(한쪽만 크게 움직였으면 핀치)
      var ma = Math.hypot(dax, day);
      var mb = Math.hypot(dbx, dby);
      if (Math.max(ma, mb) < 10 || (Math.min(ma, mb) < 5 && Math.max(ma, mb) < 32)) return null;
      var sideBySide = Math.abs(g.a0.sx - g.b0.sx) > Math.abs(g.a0.sy - g.b0.sy) * 0.9;
      var together = day * dby > 0 && Math.abs(day) > Math.abs(dax) * 1.2 && Math.abs(dby) > Math.abs(dbx) * 1.2;
      var d0 = Math.hypot(g.a0.sx - g.b0.sx, g.a0.sy - g.b0.sy);
      var d1 = Math.hypot(a.sx - b.sx, a.sy - b.sy);
      var steady = Math.abs(d1 - d0) < 0.45 * (Math.abs(day) + Math.abs(dby)) / 2;
      return sideBySide && together && steady ? 'tilt' : 'pinch';
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (!active) return;
      // 표 테마에서는 마우스 가운데 단추로 끌어 옮긴다(왼쪽 끌기는 범위 고르기)
      var midPan = colors.sheet && e.pointerType === 'mouse' && e.button === 1;
      if (e.pointerType === 'mouse' && e.button !== 0 && !midPan) return;
      if (midPan) e.preventDefault();
      var p = local(e);
      pointers[e.pointerId] = p;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
      var ids = Object.keys(pointers);
      motion.mode = 'idle';
      if (ids.length === 1 && e.altKey) {
        // Alt(Option)+끌기 — 위로 밀면 눕고 아래로 당기면 선다
        gesture = { kind: 'tilt1', id: e.pointerId, sy0: p.sy, th0: tilt.target, active: true };
        canvas.classList.add('is-dragging');
      } else if (ids.length === 1 && colors.sheet && !geo.on && e.pointerType === 'mouse' && !midPan) {
        // 표 테마 + 마우스 — 끌면 범위를 고른다(조금도 안 움직이고 떼면 톡)
        gesture = { kind: 'select', id: e.pointerId, sx0: p.sx, sy0: p.sy, at: e.timeStamp, active: false, p0: p };
      } else if (ids.length === 1) {
        // 튕겨 돌아오던 중에 잡아도 튀지 않게, 지금 보이는 자리를 손가락 기준 자리로 되돌려 둔다
        var L = limits();
        gesture = {
          kind: 'pan', id: e.pointerId, x0: p.x, y0: p.y, sx0: p.sx, sy0: p.sy, at: e.timeStamp, active: false, samples: [],
          t0: unrubber(cam.t0, L.tA, L.tB, cam.s, Hv), cx0: unrubber(cam.x0, L.xA, L.xB, 1, W)
        };
        // 표 테마 + 손가락 — 꾹 누르고 있으면(0.45초) 그 자리부터 범위 고르기로 바뀐다. 그냥 밀면 옮기기
        if (colors.sheet && !geo.on && e.pointerType !== 'mouse') {
          var g0 = gesture;
          g0.press = setTimeout(function () {
            if (gesture !== g0 || g0.active) return;
            gesture = { kind: 'select', id: g0.id, sx0: p.sx, sy0: p.sy, at: g0.at, active: true, p0: p, last: p };
            sel = { c0: Math.max(0, colAtX(p.sx)), c1: Math.max(0, colAtX(p.sx)), y0: yearAt(p.sy), y1: yearAt(p.sy) };
            if (global.navigator && navigator.vibrate) navigator.vibrate(12);
            invalidate();
          }, 450);
        }
      } else if (ids.length === 2) {
        // 어느 쪽인지 정해질 때까지 그대로 — 정해지면 처음 자리 기준으로 이어 간다
        if (gesture) clearTimeout(gesture.press);
        gesture = { kind: 'two', ids: ids, a0: pointers[ids[0]], b0: pointers[ids[1]], th0: tilt.target, active: true };
      }
    });

    function startPinch(a, b) {
      var mx = (a.x + b.x) / 2;
      var my = (a.y + b.y) / 2;
      gesture = { kind: 'pinch', d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), s0: cam.s, t: tauAt(my), u: uAtScreen(mx), active: true };
    }

    canvas.addEventListener('pointermove', function (e) {
      if (!active) return;
      var p = local(e);
      if (!pointers[e.pointerId]) {
        var h = hitAt(p);   // 마우스를 올렸을 때 누를 수 있는 것 위면 손가락 모양
        canvas.style.cursor = h ? 'pointer' : (colors.sheet && !geo.on ? 'cell' : 'grab');
        return;
      }
      pointers[e.pointerId] = p;
      if (!gesture) return;
      if (gesture.kind === 'two') {
        var kind = classifyTwo(gesture);
        if (!kind) return;
        if (kind === 'pinch') startPinch(gesture.a0, gesture.b0);
        else gesture.kind = 'tilt';
      }
      if (gesture.kind === 'tilt') {
        var pa = pointers[gesture.ids[0]];
        var pb = pointers[gesture.ids[1]];
        if (!pa || !pb) return;
        var my2 = ((pa.sy - gesture.a0.sy) + (pb.sy - gesture.b0.sy)) / 2;
        setTilt(gesture.th0 - my2 * TILT_PER_PX(), true);
        return;
      }
      if (gesture.kind === 'tilt1' && e.pointerId === gesture.id) {
        setTilt(gesture.th0 - (p.sy - gesture.sy0) * TILT_PER_PX(), true);
        return;
      }
      if (gesture.kind === 'select' && e.pointerId === gesture.id) {
        gesture.last = p;
        if (!gesture.active) {
          if (Math.abs(p.sy - gesture.sy0) + Math.abs(p.sx - gesture.sx0) < 5) return;
          gesture.active = true;
          var c0 = colAtX(gesture.sx0);
          sel = { c0: Math.max(0, c0), c1: Math.max(0, c0), y0: yearAt(gesture.sy0), y1: yearAt(gesture.sy0) };
        }
        setSelEnd(p);
        invalidate();
        return;
      }
      if (gesture.kind === 'pan' && e.pointerId === gesture.id) {
        var dx = p.x - gesture.x0;
        var dy = p.y - gesture.y0;
        if (!gesture.active && Math.abs(p.sy - gesture.sy0) + Math.abs(p.sx - gesture.sx0) < 6) return;
        clearTimeout(gesture.press);
        gesture.active = true;
        canvas.classList.add('is-dragging');
        // 상하좌우 어디로든 — 그림 한 장을 손으로 미는 것처럼. 끝 너머로는 고무줄처럼
        var L = limits();
        cam.t0 = rubber(gesture.t0 - dy / cam.s, L.tA, L.tB, cam.s, Hv);
        cam.x0 = rubber(gesture.cx0 - dx, L.xA, L.xB, 1, W);
        gesture.samples.push({ t: e.timeStamp, t0: cam.t0, x0: cam.x0 });
        while (gesture.samples.length > 2 && e.timeStamp - gesture.samples[0].t > 100) gesture.samples.shift();
        invalidate();
      } else if (gesture.kind === 'pinch') {
        var ids = Object.keys(pointers);
        if (ids.length < 2) return;
        var a = pointers[ids[0]];
        var b = pointers[ids[1]];
        var d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
        var mx = (a.x + b.x) / 2;
        var my = (a.y + b.y) / 2;
        cam.s = clamp(gesture.s0 * d / gesture.d0, sMin(), S_MAX);
        cam.t0 = gesture.t - my / cam.s;
        pinU(gesture.u, mx);
        invalidate();
      }
    });

    function release(e) {
      if (!pointers[e.pointerId]) return;
      var p = pointers[e.pointerId];
      delete pointers[e.pointerId];
      var g = gesture;
      if (!g) return;
      if (g.kind === 'tilt' || g.kind === 'tilt1' || g.kind === 'two') {
        // 눕히기가 끝나면 남은 손가락은 다시 놓을 때까지 쉰다
        gesture = null;
        canvas.classList.remove('is-dragging');
        settleTilt();
        return;
      }
      clearTimeout(g.press);
      if (g.kind === 'select') {
        gesture = null;
        if (g.active) { notifySelect(); invalidate(); return; }
        g = { kind: 'select', at: g.at, active: false };   // 움직이지 않았으면 아래의 톡으로
      }
      if (g.kind === 'pinch') {
        // 손가락 하나가 남으면 그 손가락으로 이어서 끌 수 있게
        var rest = Object.keys(pointers);
        gesture = rest.length === 1
          ? { kind: 'pan', id: Number(rest[0]), x0: pointers[rest[0]].x, y0: pointers[rest[0]].y, sx0: pointers[rest[0]].sx, sy0: pointers[rest[0]].sy, t0: cam.t0, cx0: cam.x0, at: e.timeStamp, active: true, samples: [] }
          : null;
        return;
      }
      gesture = null;
      canvas.classList.remove('is-dragging');
      var L = limits();
      var out = cam.t0 < L.tA || cam.t0 > L.tB || cam.x0 < L.xA || cam.x0 > L.xB;
      if (g.active) {
        var s = g.samples;
        if (s.length > 1 && e.timeStamp - s[s.length - 1].t < 90) {
          var span = Math.max(8, s[s.length - 1].t - s[0].t) / 1000;
          motion.vt = (s[s.length - 1].t0 - s[0].t0) / span;
          motion.vx = (s[s.length - 1].x0 - s[0].x0) / span;
          motion.mode = 'fling';
        } else {
          motion.mode = out ? 'spring' : 'idle';
        }
        lastT = 0;
        invalidate();
        return;
      }
      if (out) {   // 튕겨 돌아오던 걸 톡 잡았다 놓았으면 마저 돌아간다
        motion.mode = 'spring';
        lastT = 0;
        invalidate();
      }
      // 톡 — 사건이면 상세, 시대 묶음 띠면 그 시대로, 열 이름이면 그 열로, 묶음이면 다가가기. 두 번 톡이면 줌인
      if (e.timeStamp - g.at > 450) return;
      var tapAt = e.timeStamp;
      if (lastTap && tapAt - lastTap.t < 320 && Math.abs(lastTap.y - p.sy) < 30 && Math.abs(lastTap.x - p.sx) < 30) {
        lastTap = null;
        clearTimeout(pendingOpen);   // 두 번 톡이면 열기·닫기를 미룬 것은 취소
        zoomAround(p.x, p.y, 2.6);
        return;
      }
      lastTap = { t: tapAt, x: p.sx, y: p.sy };
      var h = hitAt(p);
      if (colors.sheet && !geo.on) {
        // 표 테마 — 톡 한 칸이 곧 고른 범위(그 항목 한 칸). 빈 곳을 톡 하면 고르기 해제
        var hc = h && h.entry ? colIndexOf(h.entry) : -1;
        if (hc >= 0) sel = { c0: hc, c1: hc, y0: h.entry.start_year, y1: h.entry.end_year };
        else if (!h) sel = null;
        notifySelect();
        invalidate();
      }
      if (h && h.act) {   // 펼친 항목 안 — 출처·갈림길
        clearTimeout(pendingOpen);
        h.act();
        return;
      }
      if (!h) {
        if (focus) {
          clearTimeout(pendingOpen);
          pendingOpen = setTimeout(function () { blur(); }, 300);   // 두 번 톡(줌)이면 닫지 않는다
        }
        return;
      }
      // 왕조 칸은 열 바탕을 거의 다 덮으므로, 두 번 톡(줌)일 수 있게 잠깐 기다렸다 연다(지도 앱과 같은 방식)
      if (h.block && opts.openEntry) {
        clearTimeout(pendingOpen);
        pendingOpen = setTimeout(function () { opts.openEntry(h.entry); }, 300);
        return;
      }
      if (h.entry && opts.openEntry) opts.openEntry(h.entry);
      else if (h.era) flyToRange(h.era.start_year, h.era.end_year);
      else if (h.head != null) flyTo(yearAt(focusY()), Math.max(cam.s, 1.2), { col: h.head });
      else if (h.cluster != null) flyTo(h.cluster, cam.s * 3.2, { col: cols.indexOf(h.col) });
    }

    canvas.addEventListener('pointerup', release);
    // 가운데 단추 — 브라우저의 자동 스크롤 대신 그림판 옮기기(표 테마)
    canvas.addEventListener('mousedown', function (e) { if (e.button === 1 && colors.sheet) e.preventDefault(); });
    canvas.addEventListener('pointercancel', release);

    // 마우스·트랙패드 — 무한 캔버스 앱(Figma·Miro·tldraw)의 표준을 따른다.
    //   두 손가락 스크롤·마우스 휠 = 이동(위아래 = 시간, 옆 = 열). 맥은 손을 떼도 OS 가 관성 스크롤을 이어 보낸다
    //   트랙패드 핀치 = 커서 자리에서 줌(크롬·파이어폭스·엣지는 ctrlKey 가 붙은 휠, 사파리는 gesture 이벤트)
    //   ⌘/Ctrl + 휠 = 줌(마우스), Alt(Option) + 휠 = 눕히기, Shift + 휠 = 가로 이동(윈도 마우스)
    var safariPinch = null;
    canvas.addEventListener('wheel', function (e) {
      if (!active) return;
      e.preventDefault();
      var p = local(e);
      var unit = e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? H : 1);
      var dy = e.deltaY * unit;
      var dx = e.deltaX * unit;
      if (e.altKey) {
        // Alt(Option)+휠 — 굴려 올리면 눕고 내리면 선다. 맥에서 Option+휠은 가로로 올 때가 있어 큰 쪽을 쓴다
        var dd = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        setTilt(tilt.target - dd * 0.0035, true);
        clearTimeout(tilt.snapTimer);
        tilt.snapTimer = setTimeout(settleTilt, 260);
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (safariPinch) return;   // 사파리가 핀치를 gesture 와 휠로 겹쳐 보내도 한 번만
        // 마우스 휠 한 칸(줄 단위이거나 큰 값)은 부드럽게, 트랙패드 핀치(작은 값이 잇달아)는 손가락 그대로
        var notch = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50;
        if (notch) zoomAround(p.x, p.y, Math.exp(-clamp(dy, -100, 100) * 0.0035));
        else zoomNow(p.x, p.y, Math.exp(-clamp(dy, -30, 30) * 0.012));
        return;
      }
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }   // 윈도 마우스: Shift+휠은 가로(맥은 OS 가 이미 가로로 바꿔 보낸다)
      motion.mode = 'idle';
      cam.x0 += dx;
      cam.t0 += dy / cam.s;
      invalidate();
    }, { passive: false });

    // 사파리(맥) 트랙패드 핀치 — 휠 대신 gesture 이벤트로 온다. 막지 않으면 페이지 전체가 확대된다.
    // 아이폰·아이패드의 손가락 핀치도 gesture 를 보내지만 그건 포인터 이벤트가 이미 처리하므로 건너뛴다
    function touchActive() { return Object.keys(pointers).length > 0; }
    canvas.addEventListener('gesturestart', function (e) {
      e.preventDefault();
      if (!active || touchActive()) return;
      safariPinch = { scale: 1 };
    });
    canvas.addEventListener('gesturechange', function (e) {
      e.preventDefault();
      if (!safariPinch || touchActive()) return;
      var p = local(e);
      zoomNow(p.x, p.y, e.scale / safariPinch.scale);
      safariPinch.scale = e.scale;
    });
    canvas.addEventListener('gestureend', function (e) {
      e.preventDefault();
      safariPinch = null;
    });

    canvas.addEventListener('dragstart', function (e) { e.preventDefault(); });

    if (global.ResizeObserver) new ResizeObserver(function () { if (active) resize(); }).observe(canvas);

    // 웹 글꼴이 늦게 도착하면 대체 글꼴로 재 둔 폭·써 둔 글자를 버리고 다시
    if (document.fonts && document.fonts.addEventListener) {
      document.fonts.addEventListener('loadingdone', function () {
        labelWidth = {};
        pp.resetText();
        invalidate();
      });
    }

    readColors();

    return {
      setData: setData,
      setActive: function (on) {
        active = !!on;
        if (active) { readColors(); resize(); }
      },
      resize: resize,
      refreshTheme: function () { readColors(); if (!colors.sheet) clearSelection(); invalidate(); },
      redraw: invalidate,
      flyTo: flyTo,
      selection: function () { return sel ? selection() : null; },   // 표 테마의 고른 범위(복사용)
      clearSelection: clearSelection,
      flyToRange: flyToRange,
      focusEntry: focusEntry,
      blur: blur,
      focused: function () { return focus ? focus.id : null; },
      zoomBy: function (f) { zoomAround(W / 2, focusY(), f); },
      panBy: panBy,
      axisX: function () { return proj(axisLine(), focusY()).x; },
      /** 눕히기 — 0(납작) ~ TILT_MAX 라디안 */
      setTilt: function (th, instant) { setTilt(th, instant); if (!instant) settleTilt(); },
      toggleTilt: function () { setTilt(tilt.target > TILT_SNAP ? 0 : TILT_ON); },
      get tilt() { return tilt.cur; },
      get painter() { return pp.kind; },
      get stats() { return stats; },   // 'gl'(Three.js) | '2d'(대체)
      /** 처음 열 때 — 문명사(기원전 4200년~지금)가 화면에 들어오게 */
      home: function () {
        setTilt(0, true);
        cam.s = clamp(((Hv - HEAD_H) * 0.86) / tauSpan(HOME_YEAR, T_MAX), sMin(), S_MAX);
        cam.t0 = tauOf(HOME_YEAR) - (Hv * 0.04 + HEAD_H) / cam.s;
        // 연도 축이 화면 가운데에(국가사는 왼쪽, 주제사는 오른쪽).
        // 폰처럼 좁은 화면에서는 축을 오른쪽 끝에 붙여 왼쪽의 국가사 열(한·중·일)이 한 화면에 다 들어오게 한다.
        // 열 너비는 그대로라 글자 크기는 변하지 않고, 주제사는 옆으로 밀면 나온다.
        if (narrow()) pinU(axisAt + 1, W - MARGIN); else pinU(axisAt + 0.5, W / 2);
        clampCam();
        invalidate();
      },
      /** 그려진 사건들(개발·테스트 확인용) */
      items: function () {
        return hits.filter(function (h) { return h.entry; }).map(function (h) {
          var q = proj(h.x + Math.min(h.w, 40) / 2, h.y + h.h / 2);   // 화면 좌표로
          return { title: h.entry.title, x: q.x, y: q.y };
        });
      },
      get year() { return clamp(yearAt(focusY()), T_MIN, T_MAX); },
      get scale() { return cam.s; },
      /** 화면 가운데의 열 좌표(축 칸 포함, 확인용) */
      get column() { return uAtScreen(W / 2); }
    };
  }

  global.BigHistoryZoom = { create: create };
})(window);
