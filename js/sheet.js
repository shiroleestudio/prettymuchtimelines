/* ------------------------------------------------------------------
   표 — 표 테마(<html class="is-sheet">)에서 그림판 대신 보이는 진짜 HTML 표

   스프레드시트처럼 생긴 표 한 장. 그림판(줌·눕히기·카드)은 쓰지 않는다.
     · 열 = A 연도 + 켜 둔 카테고리(매니페스트 순서). 맨 위 줄은 열 문자, 1행은 열 이름
     · 행 = 시작 해 순서. 같은 해에 시작한 항목은 한 행에 나란히 — 같은 행이면 같은 해
       (한 열에 같은 해 항목이 여럿이면 그 해의 행이 그만큼 늘어난다)
     · 1칸 1항목 — 칸에는 제목만. 연도는 숫자(기원전은 음수)라 표 프로그램에서 바로 정렬된다

   고르기와 복사 — 표 프로그램처럼 네모 범위로
     · 마우스: 칸에서 끌면 범위, Shift+누르기로 넓히기, 열 문자·행 번호를 누르면 열·행 전체, 왼쪽 위 칸은 전체
     · 손가락: 칸을 꾹 누른 채(0.4초) 끌면 범위. 그냥 밀면 스크롤
     · Ctrl/⌘+C 나 '복사' 단추 → 탭으로 나눈 글 + <table>(HTML). 엑셀·구글 시트에 붙이면 칸이 그대로.
       항목이 없는 행·열은 복사할 때 뺀다
     · 움직이지 않고 한 번 누른 항목 칸은 상세 팝업(app.js openEntry)
   ------------------------------------------------------------------ */
(function (global) {
  'use strict';

  var C = global.BigHistoryCommon;
  var HOLD_MS = 400;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /** 0 → A, 25 → Z, 26 → AA */
  function colLetter(i) {
    var t = '';
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + (i - 1) % 26) + t;
    return t;
  }

  /**
   * 같은 해에 시작한 항목을 한 행에 — [{ year, cells: [열마다 항목 또는 null] }]
   * 왕조처럼 긴 것은 시작 해의 행에 한 번만(기간은 팝업과 칸의 풍선 글에).
   */
  function layoutRows(entries, columns) {
    var colOf = {};
    columns.forEach(function (ds, i) { colOf[ds.id] = i; });
    var byYear = {};
    entries.forEach(function (e) {
      var c = colOf[e._dataset];
      if (c == null) return;
      var slot = byYear[e.start_year] || (byYear[e.start_year] = columns.map(function () { return []; }));
      slot[c].push(e);
    });
    var rows = [];
    Object.keys(byYear).map(Number).sort(function (a, b) { return a - b; }).forEach(function (y) {
      var slot = byYear[y];
      var n = Math.max.apply(null, slot.map(function (l) { return l.length; }));
      slot.forEach(function (l) { l.sort(function (a, b) { return (b.end_year - b.start_year) - (a.end_year - a.start_year); }); });
      for (var k = 0; k < n; k += 1) rows.push({ year: y, cells: slot.map(function (l) { return l[k] || null; }) });
    });
    return rows;
  }

  /** 범위의 값 → 탭 구분 글과 HTML 표 */
  function toClipboard(values) {
    var cell = function (v) { return /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var text = values.map(function (r) { return r.map(cell).join('\t'); }).join('\r\n');
    var html = '<table>' + values.map(function (r) {
      return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</table>';
    return { text: text, html: html };
  }

  /**
   * @param root  표를 넣을 상자(스크롤도 이 상자가 한다)
   * @param opts  openEntry(entry) — 항목 칸을 눌렀을 때
   *              onSelect(info|null) — 범위가 바뀔 때 { count: 고른 칸 수, items: 그 안의 항목 수 }
   */
  function create(root, opts) {
    var values = [];   // [행][열] 글자 — 0행은 열 이름, 0열은 연도
    var items = [];    // [행][열] 항목(없으면 null)
    var tds = [];      // [행][열] <td>
    var sel = null;    // { r0, c0, r1, c1 } — 고른 네모(끝 포함)
    var anchor = null; // 범위의 시작 칸 { r, c }
    var drag = null;   // 마우스로 넓히는 중

    function render(entries, columns) {
      var rows = layoutRows(entries, columns);
      values = [['연도'].concat(columns.map(function (ds) { return ds.label; }))];
      items = [[null].concat(columns.map(function () { return null; }))];
      rows.forEach(function (r) {
        values.push([String(r.year)].concat(r.cells.map(function (e) { return e ? e.title : ''; })));
        items.push([null].concat(r.cells));
      });
      var h = ['<table class="xl"><thead><tr><th class="xl__corner" data-all="1" title="전체 고르기"></th>'];
      values[0].forEach(function (v, c) { h.push('<th class="xl__col' + (c ? '' : ' xl__year') + '" data-col="' + c + '">' + colLetter(c) + '</th>'); });
      h.push('</tr>');
      values.forEach(function (row, r) {
        if (r === 1) h.push('</thead><tbody>');   // 1행(열 이름)까지 머리에 — 머리 전체가 위에 붙는다
        h.push('<tr' + (r ? '' : ' class="xl__head"') + '><th class="xl__row" data-row="' + r + '">' + (r + 1) + '</th>');
        row.forEach(function (v, c) {
          var e = items[r][c];
          var cls = c ? (e ? 'xl__cell' : '') : 'xl__year';
          var title = e ? (e.era_note || C.periodLabel(e.start_year, e.end_year)) : (r && !c ? C.yearLabel(Number(v)) : '');
          var dot = !r && c ? '<i class="xl__dot" style="background:' + esc(columns[c - 1].color) + '" aria-hidden="true"></i>' : '';
          h.push('<td data-r="' + r + '" data-c="' + c + '"' + (cls ? ' class="' + cls + '"' : '') + (title ? ' title="' + esc(title) + '"' : '') + '>' + dot + esc(v) + '</td>');
        });
        h.push('</tr>');
      });
      h.push('</tbody></table>');
      root.innerHTML = h.join('');
      tds = [];
      Array.prototype.forEach.call(root.querySelectorAll('td[data-r]'), function (td) {
        var r = +td.getAttribute('data-r');
        (tds[r] = tds[r] || [])[+td.getAttribute('data-c')] = td;
      });
      sel = anchor = null;
      notify();
    }

    // ---------------------------------------------------------- 고르기

    function norm(s) {
      return { r0: Math.min(s.r0, s.r1), r1: Math.max(s.r0, s.r1), c0: Math.min(s.c0, s.c1), c1: Math.max(s.c0, s.c1) };
    }

    function paint(on) {
      if (!sel) return;
      var s = norm(sel);
      for (var r = s.r0; r <= s.r1; r += 1) {
        for (var c = s.c0; c <= s.c1; c += 1) {
          var td = tds[r] && tds[r][c];
          if (!td) continue;
          td.classList.toggle('is-sel', on);
          td.classList.toggle('is-top', on && r === s.r0);
          td.classList.toggle('is-bottom', on && r === s.r1);
          td.classList.toggle('is-left', on && c === s.c0);
          td.classList.toggle('is-right', on && c === s.c1);
        }
      }
      Array.prototype.forEach.call(root.querySelectorAll('[data-col]'), function (th) {
        var c = +th.getAttribute('data-col');
        th.classList.toggle('is-sel', on && c >= s.c0 && c <= s.c1);
      });
      Array.prototype.forEach.call(root.querySelectorAll('[data-row]'), function (th) {
        var r = +th.getAttribute('data-row');
        th.classList.toggle('is-sel', on && r >= s.r0 && r <= s.r1);
      });
    }

    function select(s) {
      paint(false);
      sel = s;
      paint(true);
      notify();
    }

    function notify() {
      if (!opts.onSelect) return;
      if (!sel) { opts.onSelect(null); return; }
      var s = norm(sel);
      var n = 0;
      for (var r = s.r0; r <= s.r1; r += 1) for (var c = s.c0; c <= s.c1; c += 1) if (items[r] && items[r][c]) n += 1;
      opts.onSelect({ count: (s.r1 - s.r0 + 1) * (s.c1 - s.c0 + 1), items: n });
    }

    function clear() { if (sel) select(null); anchor = null; }

    /**
     * 고른 범위의 값(복사용) { text, html }. 없으면 null.
     * 항목이 하나도 없는 행·열은 뺀다 — 붙여 넣은 표에 빈 줄이 끼지 않게. 머리 줄(1행)과
     * 연도 열(A)은 그 행·열에 항목이 남아 있으면 둔다.
     */
    function selected() {
      if (!sel) return null;
      var s = norm(sel);
      var rows = [], cols = [];
      var r, c;
      for (c = s.c0; c <= s.c1; c += 1) {
        var keepC = c === 0;
        for (r = Math.max(1, s.r0); r <= s.r1 && !keepC; r += 1) if (items[r][c]) keepC = true;
        if (keepC) cols.push(c);
      }
      for (r = s.r0; r <= s.r1; r += 1) {
        var keepR = r === 0;
        for (var k = 0; k < cols.length && !keepR; k += 1) if (items[r][cols[k]]) keepR = true;
        if (keepR) rows.push(r);
      }
      var data = cols.some(function (cc) { return cc > 0; }) && rows.some(function (rr) { return rr > 0; });
      if (!data) {   // 빈 칸만 골랐으면 고른 그대로(머리 줄이나 연도만 복사하려는 경우)
        rows = []; cols = [];
        for (r = s.r0; r <= s.r1; r += 1) rows.push(r);
        for (c = s.c0; c <= s.c1; c += 1) cols.push(c);
      }
      return toClipboard(rows.map(function (rr) { return cols.map(function (cc) { return values[rr][cc]; }); }));
    }

    function cellAt(target) {
      var td = target && target.closest && target.closest('td[data-r]');
      return td && root.contains(td) ? { r: +td.getAttribute('data-r'), c: +td.getAttribute('data-c') } : null;
    }

    function lastRow() { return values.length - 1; }
    function lastCol() { return values[0].length - 1; }

    /** 열 문자·행 번호·왼쪽 위 칸 — 누르면 그 열·행 전체, Shift 면 앞서 고른 열·행부터 */
    function headerPick(target, shift) {
      var th = target && target.closest && target.closest('th');
      if (!th || !root.contains(th)) return false;
      var s;
      if (th.hasAttribute('data-all')) s = { r0: 0, c0: 0, r1: lastRow(), c1: lastCol() };
      else if (th.hasAttribute('data-col')) {
        var c = +th.getAttribute('data-col');
        s = shift && sel && sel.r0 === 0 && sel.r1 === lastRow() ? { r0: 0, r1: lastRow(), c0: sel.c0, c1: c } : { r0: 0, r1: lastRow(), c0: c, c1: c };
      } else if (th.hasAttribute('data-row')) {
        var r = +th.getAttribute('data-row');
        s = shift && sel && sel.c0 === 0 && sel.c1 === lastCol() ? { c0: 0, c1: lastCol(), r0: sel.r0, r1: r } : { c0: 0, c1: lastCol(), r0: r, r1: r };
      } else return false;
      select(s);
      return true;
    }

    // 마우스 — 누르고 끌면 범위, 움직이지 않고 떼면 그 칸 하나(항목 칸이면 상세 팝업)
    root.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      if (headerPick(e.target, e.shiftKey)) { e.preventDefault(); return; }
      var at = cellAt(e.target);
      if (!at) return;
      e.preventDefault();   // 브라우저의 글자 고르기 대신
      if (e.shiftKey && anchor) { select({ r0: anchor.r, c0: anchor.c, r1: at.r, c1: at.c }); return; }
      anchor = at;
      drag = { r: at.r, c: at.c, moved: false };
      select({ r0: at.r, c0: at.c, r1: at.r, c1: at.c });
    });
    root.addEventListener('mouseover', function (e) {
      if (!drag) return;
      var at = cellAt(e.target);
      if (!at || (at.r === sel.r1 && at.c === sel.c1)) return;
      drag.moved = true;
      select({ r0: anchor.r, c0: anchor.c, r1: at.r, c1: at.c });
    });
    global.addEventListener('mouseup', function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      var e = !d.moved && items[d.r] && items[d.r][d.c];
      if (e && opts.openEntry) opts.openEntry(e);
    });

    // 손가락 — 꾹 누르고 있으면 범위 고르기, 그냥 밀면 스크롤. 톡은 그 칸(항목이면 상세 팝업)
    var touch = null;
    root.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { touch = null; return; }
      var t = e.touches[0];
      var at = cellAt(e.target);
      var me = touch = { x: t.clientX, y: t.clientY, at: at, holding: false, moved: false };
      if (!at) return;
      me.timer = setTimeout(function () {
        if (touch !== me || me.moved) return;
        me.holding = true;
        anchor = at;
        select({ r0: at.r, c0: at.c, r1: at.r, c1: at.c });
        if (global.navigator && navigator.vibrate) navigator.vibrate(10);
      }, HOLD_MS);
    }, { passive: true });
    root.addEventListener('touchmove', function (e) {
      if (!touch) return;
      var t = e.touches[0];
      if (touch.holding) {
        e.preventDefault();   // 고르는 동안은 스크롤하지 않는다
        var at = cellAt(document.elementFromPoint(t.clientX, t.clientY));
        if (at && sel && (at.r !== sel.r1 || at.c !== sel.c1)) select({ r0: anchor.r, c0: anchor.c, r1: at.r, c1: at.c });
        return;
      }
      if (Math.abs(t.clientX - touch.x) + Math.abs(t.clientY - touch.y) > 8) { touch.moved = true; clearTimeout(touch.timer); }
    }, { passive: false });
    root.addEventListener('touchend', function (e) {
      var me = touch;
      touch = null;
      if (!me) return;
      clearTimeout(me.timer);
      if (me.moved) return;
      e.preventDefault();   // 뒤따르는 가짜 마우스 이벤트를 막는다
      if (me.holding) return;
      if (!me.at) { headerPick(e.target, false); return; }
      anchor = me.at;
      select({ r0: me.at.r, c0: me.at.c, r1: me.at.r, c1: me.at.c });
      var it = items[me.at.r] && items[me.at.r][me.at.c];
      if (it && opts.openEntry) opts.openEntry(it);
    });

    /** 그 항목의 칸으로 스크롤하고 그 칸을 고른다(검색·퀴즈 등에서 왔을 때) */
    function reveal(entry) {
      for (var r = 1; r < items.length; r += 1) {
        var c = items[r].indexOf(entry);
        if (c < 0) continue;
        anchor = { r: r, c: c };
        select({ r0: r, c0: c, r1: r, c1: c });
        tds[r][c].scrollIntoView({ block: 'center', inline: 'center' });
        return;
      }
    }

    return { render: render, reveal: reveal, selected: selected, clear: clear };
  }

  global.BigHistorySheet = { create: create, layoutRows: layoutRows, toClipboard: toClipboard };
})(window);
