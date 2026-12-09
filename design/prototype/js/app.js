/* Sổ Nhà: clickable prototype. Plain JS, hash routing, in-memory data.
   Not production code: it exists to be looked at and to fix the UI contract. */
(function () {
  "use strict";

  var D = window.FBData, IC = window.FBIcons, TH = window.FBTheme, CL = window.FBColor;
  var root = document.getElementById("app");
  var icon = IC.svg;

  /* ------------------------------------------------------------------ util */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function group(n) { return String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function vnd(n) { return group(n) + " ₫"; }
  function signed(type, n) { return (type === "income" ? "+" : "−") + vnd(n); }
  function short(n) {
    if (n >= 1e6) { var m = n / 1e6; return (m % 1 ? m.toFixed(1).replace(".", ",") : m) + "tr"; }
    if (n >= 1e3) return Math.round(n / 1e3) + "k";
    return String(n);
  }
  var WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  function parse(s) { var p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function longDate(s) { var d = parse(s); return WD[d.getDay()] + ", " + d.getDate() + " tháng " + (d.getMonth() + 1); }
  function shortDate(s) { var d = parse(s); return d.getDate() + " tháng " + (d.getMonth() + 1); }
  function fullDate(s) { return longDate(s) + ", " + parse(s).getFullYear(); }
  function monthLabel(m) { var p = m.split("-"); return "Tháng " + Number(p[1]) + ", " + p[0]; }
  function monthShort(m) { return "T" + Number(m.split("-")[1]); }
  function shiftMonth(m, n) { var p = m.split("-").map(Number); var d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2); }
  function dayLabel(s) { return s === D.TODAY ? "Hôm nay" : s === addDays(D.TODAY, -1) ? "Hôm qua" : longDate(s); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function sum(list, f) { return list.reduce(function (a, x) { return a + f(x); }, 0); }
  var MONTH_MIN = "2026-11", MONTH_MAX = "2026-12";

  /* ----------------------------------------------------------------- state */
  var S = {
    cats: clone(D.categories), txs: clone(D.txs), rules: clone(D.rules), budgets: clone(D.budgets),
    month: "2026-12", me: "m1", spouseJoined: true,
    repMonth: "2026-12", repSpan: 1, repType: "expense", repSel: null, repBarSel: "2026-12",
    catType: "expense",
    draft: null, form: null, formKey: null,
    forceOffline: false, syncBusy: false,
    ui: { dialog: null, sheet: null, toast: null },
    wipeText: "", lastRoute: null, undo: null, pwError: false
  };
  var plat = "auto";
  try { plat = localStorage.getItem("fb.platform") || "auto"; } catch (e) { /* ignore */ }
  function platform() {
    if (plat !== "auto") return plat;
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "android";
  }
  S.deferred = null; S.bannerDismissed = false;
  // Real Chrome/Android install prompt. We keep the event and show our own banner.
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); S.deferred = e; if (current) render({ keepOverlay: true }); });
  var simSafe = false;
  try { simSafe = localStorage.getItem("fb.sim") === "1"; } catch (e) { /* ignore */ }
  document.documentElement.classList.toggle("sim-safe", simSafe);

  /* ----------------------------------------------------------------- model */
  function cat(id) { return byId(S.cats, id) || { id: id, name: "?", icon: "dots", c: 10, type: "expense" }; }
  function member(id) { return byId(D.members, id) || D.members[0]; }
  function monthTx(m) { return S.txs.filter(function (t) { return t.date.slice(0, 7) === m; }); }
  function totals(list) {
    var i = sum(list.filter(function (t) { return t.type === "income"; }), function (t) { return t.amount; });
    var o = sum(list.filter(function (t) { return t.type === "expense"; }), function (t) { return t.amount; });
    return { income: i, expense: o, balance: i - o };
  }
  function monthTotals(m) {
    if (monthTx(m).length) { var t = totals(monthTx(m)); return { income: t.income, expense: t.expense }; }
    var h = D.history[m];
    return h ? { income: h[0], expense: h[1] } : { income: 0, expense: 0 };
  }
  function recentCats(type) {
    var seen = {}, out = [];
    S.txs.forEach(function (t) { if (t.type === type && !seen[t.cat] && !cat(t.cat).hidden) { seen[t.cat] = 1; out.push(t.cat); } });
    S.cats.forEach(function (c) { if (c.type === type && !c.hidden && !seen[c.id]) { seen[c.id] = 1; out.push(c.id); } });
    return out;
  }
  function spentBy(m) {
    var map = {};
    monthTx(m).forEach(function (t) { if (t.type === "expense") map[t.cat] = (map[t.cat] || 0) + t.amount; });
    return map;
  }
  function budgetState(spent, limit) {
    var p = limit ? spent / limit : 0;
    return { pct: p, state: p > 1 ? "over" : p >= 0.8 ? "warn" : "ok" };
  }
  function budgetAlerts(m) {
    var spent = spentBy(m), out = [];
    Object.keys(S.budgets).forEach(function (id) {
      var b = budgetState(spent[id] || 0, S.budgets[id]);
      if (b.state !== "ok") out.push({ id: id, state: b.state, pct: b.pct, over: (spent[id] || 0) - S.budgets[id] });
    });
    out.sort(function (a, b) { return (a.state === "over" ? 0 : 1) - (b.state === "over" ? 0 : 1) || b.pct - a.pct; });
    return out;
  }
  function breakdown(m, type) {
    var list = monthTx(m), map = {};
    if (list.length) {
      list.forEach(function (t) { if (t.type === type) map[t.cat] = (map[t.cat] || 0) + t.amount; });
      return map;
    }
    var ref = breakdown("2026-11", type), mt = monthTotals(m), rt = monthTotals("2026-11");
    var k = (type === "income" ? mt.income / rt.income : mt.expense / rt.expense) || 0;
    Object.keys(ref).forEach(function (id) { map[id] = Math.round(ref[id] * k / 1000) * 1000; });
    return map;
  }

  /* -------------------------------------------------------------- fragments */
  function chip(c, size, income) {
    return '<span class="chip chip--' + (size || "md") + " cat-bg-" + c.c + '">' + icon(c.icon) +
      (income ? '<span class="chip__badge">' + icon("arrowDown") + "</span>" : "") + "</span>";
  }
  function avatar(id, cls) { var m = member(id); return '<span class="avatar avatar--' + m.tone + " " + (cls || "") + '" aria-hidden="true">' + m.initial + "</span>"; }
  function appbar(title, o) {
    o = o || {};
    return '<header class="appbar">' +
      (o.back ? '<a class="icon-btn" href="' + o.back + '" aria-label="' + esc(o.backLabel || "Quay lại") + '">' + icon("chevL") + "</a>" : '<span class="appbar__side"></span>') +
      '<h1 class="appbar__title">' + esc(title) + "</h1>" + (o.right || '<span class="appbar__side"></span>') + "</header>";
  }
  function bigTitle(title, right) { return '<header class="bigtitle"><h1>' + esc(title) + "</h1>" + (right || "") + "</header>"; }
  function seg(name, items, current, act, label) {
    return '<div class="seg" role="radiogroup" aria-label="' + esc(label) + '">' + items.map(function (it) {
      var on = it.v === current;
      return '<button type="button" class="seg__btn' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" data-act="' + act + '" data-v="' + it.v + '">' + esc(it.t) + "</button>";
    }).join("") + "</div>";
  }
  function progress(pct, state, label) {
    var w = Math.min(100, Math.round(pct * 100));
    return '<div class="progress progress--' + state + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(pct * 100) + '" aria-label="' + esc(label) + '"><span class="progress__bar" style="--p:' + w + '%"></span></div>';
  }
  function sw(on, act, data, label) {
    return '<button type="button" class="switch' + (on ? " is-on" : "") + '" role="switch" aria-checked="' + on + '" aria-label="' + esc(label) + '" data-act="' + act + '" ' + (data || "") + "><span></span></button>";
  }
  function cell(o) {
    var tag = o.href ? "a" : "button", attrs = o.href ? ' href="' + o.href + '"' : ' type="button" data-act="' + o.act + '" ' + (o.data || "");
    return "<" + tag + ' class="cell' + (o.danger ? " cell--danger" : "") + '"' + attrs + ">" +
      (o.icon ? '<span class="cell__icon">' + icon(o.icon) + "</span>" : "") +
      '<span class="cell__body"><span class="cell__title">' + esc(o.title) + "</span>" + (o.sub ? '<span class="cell__sub">' + o.sub + "</span>" : "") + "</span>" +
      (o.value ? '<span class="cell__value">' + o.value + "</span>" : "") +
      (o.chev === false ? "" : icon("chevR", "cell__chev")) + "</" + tag + ">";
  }
  function empty(svg, title, text, btn) {
    return '<div class="empty">' + svg + '<h2 class="empty__title">' + esc(title) + '</h2><p class="empty__text">' + esc(text) + "</p>" + (btn || "") + "</div>";
  }
  var EMPTY_ART = '<svg class="empty__art" viewBox="0 0 120 96" aria-hidden="true"><rect class="art-page" x="22" y="10" width="68" height="78" rx="10"/><rect class="art-line" x="34" y="28" width="44" height="5" rx="2.5"/><rect class="art-line" x="34" y="42" width="32" height="5" rx="2.5"/><rect class="art-line" x="34" y="56" width="38" height="5" rx="2.5"/><circle class="art-coin" cx="86" cy="68" r="20"/><path class="art-plus" d="M86 60v16M78 68h16"/></svg>';

  /* ---------------------------------------------------------------- routes */
  function parseRoute() {
    var h = location.hash.replace(/^#/, "") || "/";
    var qi = h.indexOf("?"), path = qi < 0 ? h : h.slice(0, qi), qs = qi < 0 ? "" : h.slice(qi + 1);
    var q = {};
    qs.split("&").forEach(function (kv) { if (kv) { var p = kv.split("="); q[p[0]] = decodeURIComponent(p[1] || ""); } });
    return { path: path, parts: path.split("/").filter(Boolean), q: q, raw: h };
  }
  function tabbar(active) {
    function tab(id, href, ic, label) {
      var on = active === id;
      return '<a class="tab' + (on ? " is-active" : "") + '" href="' + href + '"' + (on ? ' aria-current="page"' : "") + ">" + icon(ic) + "<span>" + label + "</span></a>";
    }
    return '<nav class="tabbar" aria-label="Điều hướng chính">' + tab("month", "#/", "calendar", "Tháng") + tab("reports", "#/reports", "chart", "Báo cáo") +
      '<a class="tab-add" href="#/add" aria-label="Thêm giao dịch">' + icon("plus") + "</a>" +
      tab("budget", "#/budget", "target", "Ngân sách") + tab("settings", "#/settings", "sliders", "Cài đặt") + "</nav>";
  }

  /* ---- Tháng (home) ---- */
  function syncPill(status) {
    var map = {
      synced: ["check", "Đã đồng bộ"],
      syncing: ["sync", "Đang đồng bộ"],
      offline: ["wifiOff", "Offline, 2 khoản chờ gửi"]
    };
    var m = map[status];
    // icon-only to keep the top row calm; the label is for screen readers and long-press tooltip
    return '<span class="sync sync--' + status + '" role="status" title="' + m[1] + '">' + icon(m[0], status === "syncing" ? "spin" : "") + '<span class="sr">' + m[1] + "</span>" + (status === "offline" ? '<span class="sync__n" aria-hidden="true">2</span>' : "") + "</span>";
  }
  function skeletonHome() {
    var rows = "";
    for (var i = 0; i < 6; i++) rows += '<li class="row row--skel"><span class="skel skel--chip"></span><span class="row__main"><span class="skel skel--line"></span><span class="skel skel--line skel--short"></span></span><span class="skel skel--amt"></span></li>';
    return '<section class="screen" aria-busy="true" aria-label="Đang tải"><div class="scroll"><div class="home-head"><span class="skel skel--pill"></span><span class="skel skel--title"></span><span class="skel skel--pill"></span></div>' +
      '<div class="card summary"><span class="skel skel--label"></span><span class="skel skel--big"></span><span class="skel skel--bar"></span><div class="summary__cols"><span class="skel skel--stat"></span><span class="skel skel--stat"></span></div></div>' +
      '<ul class="card rows rows--skel">' + rows + "</ul></div></section>";
  }
  function txRow(t) {
    var c = cat(t.cat), inc = t.type === "income";
    return '<li><a class="row" href="#/tx/' + t.id + '">' + chip(c, "md", inc) +
      '<span class="row__main"><span class="row__title">' + esc(t.note || c.name) + '</span><span class="row__sub">' + avatar(t.by) + '<span class="sr">' + esc(member(t.by).name) + " nhập. </span>" +
      (inc ? '<span class="tag tag--income">Thu</span>' : "") + esc(c.name) + (t.rule ? " · định kỳ" : "") + "</span></span>" +
      '<span class="row__amt money ' + (inc ? "amt--income" : "amt--expense") + '">' + signed(t.type, t.amount) + "</span></a></li>";
  }
  function dayGroups(list) {
    var days = {}, order = [];
    list.forEach(function (t) { if (!days[t.date]) { days[t.date] = []; order.push(t.date); } days[t.date].push(t); });
    order.sort().reverse();
    return order.map(function (d) {
      var items = days[d], net = sum(items, function (t) { return t.type === "income" ? t.amount : -t.amount; });
      var rel = d === D.TODAY || d === addDays(D.TODAY, -1);
      return '<section class="day"><h2 class="day__head"><span class="day__label">' + dayLabel(d) + "</span>" + (rel ? '<span class="day__date">' + longDate(d) + "</span>" : "") +
        '<span class="day__total money">' + (net < 0 ? "−" : "+") + vnd(net) + '</span></h2><ul class="card rows">' + items.map(txRow).join("") + "</ul></section>";
    }).join("");
  }
  function homeScreen(mode, syncStatus) {
    if (mode === "loading") return { html: skeletonHome(), tab: "month" };
    var list = mode === "empty" ? [] : monthTx(S.month).sort(function (a, b) { return b.date.localeCompare(a.date); });
    var t = totals(list), alerts = list.length ? budgetAlerts(S.month) : [];
    var prevOk = S.month > MONTH_MIN, nextOk = S.month < MONTH_MAX;
    var head = '<div class="home-head"><div class="home-head__who" aria-label="Hộ gia đình: Minh và Lan">' + avatar("m1", "avatar--sm") + avatar("m2", "avatar--sm") + "</div>" +
      '<div class="monthnav"><button type="button" class="icon-btn" data-act="month-prev" aria-label="Tháng trước"' + (prevOk ? "" : " disabled") + ">" + icon("chevL") + "</button>" +
      '<h1 class="monthnav__label">' + monthLabel(S.month) + '</h1><button type="button" class="icon-btn" data-act="month-next" aria-label="Tháng sau"' + (nextOk ? "" : " disabled") + ">" + icon("chevR") + "</button></div>" +
      syncPill(syncStatus) + "</div>";
    var body;
    if (!list.length) {
      body = empty(EMPTY_ART, "Chưa có giao dịch tháng này", "Chạm nút + để ghi khoản đầu tiên. Chỉ mất vài giây.", '<a class="btn btn--primary" href="#/add">' + icon("plus") + "Thêm giao dịch</a>");
    } else {
      var pct = t.income ? Math.min(100, Math.round(t.expense / t.income * 100)) : 100;
      var neg = t.balance < 0;
      body = '<section class="card summary" aria-label="Tổng quan ' + monthLabel(S.month).toLowerCase() + '"><p class="summary__label">Còn lại</p>' +
        '<p class="summary__balance money' + (neg ? " is-negative" : "") + '">' + (neg ? "−" : "") + vnd(t.balance) + "</p>" +
        '<div class="split" role="img" aria-label="Đã chi ' + pct + '% thu nhập"><span class="split__fill" style="--p:' + pct + '%"></span></div>' +
        '<p class="summary__hint">Đã chi ' + pct + "% thu nhập</p>" +
        '<div class="summary__cols"><div class="stat stat--income"><span class="stat__label">' + icon("arrowDown") + 'Thu</span><span class="stat__value money">+' + vnd(t.income) + "</span></div>" +
        '<div class="stat stat--expense"><span class="stat__label">' + icon("arrowUp") + 'Chi</span><span class="stat__value money">−' + vnd(t.expense) + "</span></div></div></section>";
      if (alerts.length) {
        var bits = alerts.slice(0, 2).map(function (a) {
          return a.state === "over" ? esc(cat(a.id).name) + " vượt " + vnd(a.over) : esc(cat(a.id).name) + " đã dùng " + Math.round(a.pct * 100) + "%";
        });
        var anyOver = alerts.some(function (a) { return a.state === "over"; });
        body += '<a class="hint hint--' + (anyOver ? "danger" : "warn") + '" href="#/budget">' + icon("alert") + '<span class="hint__text"><strong>' + (anyOver ? "Vượt ngân sách" : "Sắp hết ngân sách") + "</strong> " + bits.join(" · ") + "</span>" + icon("chevR", "hint__chev") + "</a>";
      }
      body += dayGroups(list);
    }
    var banner = S.installBannerNow && !S.bannerDismissed ? installBannerHtml() : "";
    return { html: '<section class="screen"><div class="scroll">' + head + banner + body + "</div></section>", tab: "month", nav: "tab" };
  }

  /* ---- Thêm giao dịch ---- */
  function newDraft(type) {
    return { id: null, type: type || "expense", amount: "", cat: recentCats(type || "expense")[0], date: D.TODAY, note: "" };
  }
  function amountText(d) { return d.amount ? group(+d.amount) : "0"; }
  function addScreen(r) {
    var d = S.draft, edit = !!d.id;
    var rec = recentCats(d.type).slice(0, 7);
    if (rec.indexOf(d.cat) < 0) rec = [d.cat].concat(rec.slice(0, 6));
    var cells = rec.map(function (id) {
      var c = cat(id), on = id === d.cat;
      return '<button type="button" class="catcell' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" data-act="add-cat" data-id="' + id + '">' + chip(c, "md") + '<span class="catcell__name">' + esc(c.name) + "</span>" + (on ? '<span class="catcell__check">' + icon("check") + "</span>" : "") + "</button>";
    }).join("") + '<button type="button" class="catcell" data-act="sheet" data-name="cats">' + '<span class="chip chip--md chip--ghost">' + icon("dots") + '</span><span class="catcell__name">Tất cả</span></button>';
    var isToday = d.date === D.TODAY, isYest = d.date === addDays(D.TODAY, -1), other = !isToday && !isYest;
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(function (k) { return '<button type="button" class="key" data-act="key" data-k="' + k + '">' + k + "</button>"; }).join("");
    var ok = +d.amount > 0;
    var html = '<section class="screen screen--add is-' + d.type + '" data-type="' + d.type + '">' +
      '<header class="add-head"><button type="button" class="icon-btn" data-act="add-close" aria-label="Đóng">' + icon("close") + "</button>" +
      seg("type", [{ v: "expense", t: "Chi" }, { v: "income", t: "Thu" }], d.type, "add-type", "Loại giao dịch") +
      '<span class="add-head__side">' + (edit ? '<span class="tag">Đang sửa</span>' : "") + "</span></header>" +
      '<div class="add-body"><div class="add-amount" id="amtBox" aria-live="polite" aria-atomic="true"><span class="add-amount__sign" aria-hidden="true">' + (d.type === "income" ? "+" : "−") + '</span><span class="add-amount__num money" id="amt">' + amountText(d) + '</span><span class="add-amount__cur">₫</span></div>' +
      '<label class="add-note">' + icon("note") + '<span class="sr">Ghi chú</span><input class="add-note__input" type="text" maxlength="80" placeholder="Thêm ghi chú (không bắt buộc)" enterkeyhint="done" autocomplete="off" data-bind="draft.note" value="' + esc(d.note) + '"></label>' +
      '<div class="add-cats"><div class="add-label"><span>Danh mục</span><span class="add-label__hint">Dùng gần đây trước</span></div><div class="catgrid" role="radiogroup" aria-label="Danh mục">' + cells + "</div></div>" +
      '<div class="add-date"><span class="add-label"><span>Ngày</span></span><div class="chips" role="radiogroup" aria-label="Ngày giao dịch">' +
      '<button type="button" class="chipbtn' + (isToday ? " is-on" : "") + '" role="radio" aria-checked="' + isToday + '" data-act="add-date" data-date="' + D.TODAY + '">Hôm nay</button>' +
      '<button type="button" class="chipbtn' + (isYest ? " is-on" : "") + '" role="radio" aria-checked="' + isYest + '" data-act="add-date" data-date="' + addDays(D.TODAY, -1) + '">Hôm qua</button>' +
      '<label class="chipbtn chipbtn--picker' + (other ? " is-on" : "") + '">' + icon("calendar") + "<span>" + (other ? shortDate(d.date) : "Ngày khác") + '</span><input class="chipbtn__input" type="date" aria-label="Chọn ngày khác" value="' + d.date + '" max="' + D.TODAY + '" data-change="add-date-pick"></label></div></div></div>' +
      '<div class="keypad" role="group" aria-label="Bàn phím số">' + keys +
      '<button type="button" class="key key--fn" data-act="key" data-k="back" aria-label="Xoá số cuối">' + icon("backspace") + "</button>" +
      '<button type="button" class="key key--fn" data-act="key" data-k="000">000</button>' +
      '<button type="button" class="key" data-act="key" data-k="0">0</button>' +
      '<button type="button" class="key key--save" id="saveBtn" data-act="add-save" aria-disabled="' + (!ok) + '">' + icon("check") + "<span>" + (edit ? "Lưu" : "Lưu") + "</span></button></div></section>";
    return { html: html, nav: "sheet" };
  }
  function patchAdd() {
    var d = S.draft, a = document.getElementById("amt"), box = document.getElementById("amtBox"), save = document.getElementById("saveBtn");
    if (!a) return;
    a.textContent = amountText(d);
    box.classList.toggle("is-empty", !d.amount);
    box.classList.toggle("is-long", d.amount.length > 8);
    box.classList.toggle("is-xlong", d.amount.length > 10);
    save.setAttribute("aria-disabled", String(!(+d.amount > 0)));
  }

  /* ---- Chi tiết ---- */
  function txScreen(r) {
    var t = byId(S.txs, r.parts[1]);
    if (!t) return { html: '<section class="screen">' + appbar("Chi tiết", { back: "#/" }) + '<div class="scroll">' + empty(EMPTY_ART, "Không tìm thấy giao dịch", "Giao dịch này có thể đã bị xoá.", '<a class="btn btn--primary" href="#/">Về trang Tháng</a>') + "</div></section>", nav: "push" };
    var c = cat(t.cat), inc = t.type === "income", m = member(t.by);
    var rows = [["Ngày", fullDate(t.date)], ["Danh mục", '<span class="inline-chip">' + chip(c, "xs") + esc(c.name) + "</span>"], ["Người nhập", '<span class="inline-chip">' + avatar(t.by) + esc(m.name) + "</span>"], ["Ghi chú", t.note ? esc(t.note) : '<span class="muted">Không có</span>']];
    if (t.rule) rows.push(["Từ khoản định kỳ", '<a class="link" href="#/rule/' + t.rule + '">' + esc(byId(S.rules, t.rule) ? byId(S.rules, t.rule).note : "Định kỳ") + "</a>"]);
    rows.push(["Nhập lúc", esc(shortDate(t.created.slice(0, 10)) + ", " + t.created.slice(11))]);
    var html = '<section class="screen">' + appbar("Chi tiết", { back: "#/" }) + '<div class="scroll"><div class="detail-hero">' + chip(c, "xl", inc) +
      '<p class="detail-hero__type">' + (inc ? "Thu nhập" : "Chi tiêu") + '</p><p class="detail-hero__amt money ' + (inc ? "amt--income" : "amt--expense") + '">' + signed(t.type, t.amount) + '</p><p class="detail-hero__note">' + esc(t.note || c.name) + "</p></div>" +
      '<dl class="card kv">' + rows.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + x[1] + "</dd></div>"; }).join("") + "</dl></div>" +
      '<footer class="actionbar"><button type="button" class="btn btn--danger-outline" data-act="tx-delete" data-id="' + t.id + '">' + icon("trash") + 'Xoá</button><a class="btn btn--primary" href="#/add/' + t.id + '">' + icon("edit") + "Sửa</a></footer></section>";
    return { html: html, nav: "push" };
  }

  /* ---- Danh mục ---- */
  function categoriesScreen() {
    var list = S.cats.filter(function (c) { return c.type === S.catType; });
    function row(c) {
      return '<li><a class="row' + (c.hidden ? " is-dim" : "") + '" href="#/category/' + c.id + '">' + chip(c, "md") + '<span class="row__main"><span class="row__title">' + esc(c.name) + "</span>" + (c.hidden ? '<span class="row__sub">' + icon("eyeOff", "inline-icon") + "Đang ẩn</span>" : "") + "</span>" + icon("chevR", "cell__chev") + "</a></li>";
    }
    var shown = list.filter(function (c) { return !c.hidden; }), hidden = list.filter(function (c) { return c.hidden; });
    var html = '<section class="screen">' + appbar("Danh mục", { back: "#/settings" }) + '<div class="scroll"><div class="pad-x">' + seg("catType", [{ v: "expense", t: "Chi" }, { v: "income", t: "Thu" }], S.catType, "cat-type", "Loại danh mục") + "</div>" +
      '<ul class="card rows">' + shown.map(row).join("") + "</ul>" +
      (hidden.length ? '<h2 class="section-title">Đã ẩn</h2><ul class="card rows">' + hidden.map(row).join("") + '</ul><p class="footnote">Danh mục đã ẩn không hiện khi thêm giao dịch, nhưng các giao dịch cũ vẫn giữ nguyên.</p>' : "") + "</div>" +
      '<footer class="actionbar actionbar--single"><a class="btn btn--primary btn--block" href="#/category/new?type=' + S.catType + '">' + icon("plus") + "Thêm danh mục " + (S.catType === "expense" ? "chi" : "thu") + "</a></footer></section>";
    return { html: html, tab: "settings", nav: "push" };
  }
  var COLORS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  var COLOR_NAMES = ["Cam", "Vàng", "Chanh", "Xanh lá", "Xanh ngọc", "Xanh trời", "Chàm", "Tím", "Hồng", "Xám"];
  function categoryEditScreen(r) {
    var f = S.form, isNew = !f.id;
    var iconsHtml = IC.PICKABLE.map(function (n) {
      var on = f.icon === n;
      return '<button type="button" class="pick' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" aria-label="' + n + '" data-act="cat-icon" data-v="' + n + '">' + icon(n) + "</button>";
    }).join("");
    var colorsHtml = COLORS.map(function (c, i) {
      var on = f.c === c;
      return '<button type="button" class="pick pick--color cat-bg-' + c + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" aria-label="' + COLOR_NAMES[i] + '" data-act="cat-color" data-v="' + c + '">' + (on ? icon("check") : "") + "</button>";
    }).join("");
    var html = '<section class="screen">' + appbar(isNew ? "Danh mục mới" : "Sửa danh mục", { back: "#/categories", backLabel: "Huỷ" }) + '<div class="scroll"><div class="cat-preview">' + chip(f, "xl") + '<p class="cat-preview__name">' + esc(f.name || "Tên danh mục") + "</p></div>" +
      '<div class="card form"><label class="field"><span class="field__label">Tên</span><input class="input" type="text" maxlength="24" placeholder="Ví dụ: Cà phê" data-bind="form.name" data-live="cat-name" value="' + esc(f.name) + '"></label></div>' +
      '<h2 class="section-title">Biểu tượng</h2><div class="card pickgrid" role="radiogroup" aria-label="Biểu tượng">' + iconsHtml + "</div>" +
      '<h2 class="section-title">Màu</h2><div class="card pickgrid pickgrid--color" role="radiogroup" aria-label="Màu">' + colorsHtml + "</div>" +
      '<ul class="card rows"><li class="row row--static"><span class="cell__icon">' + icon("eyeOff") + '</span><span class="row__main"><span class="row__title">Ẩn danh mục</span><span class="row__sub">Giữ giao dịch cũ, không hiện khi thêm mới</span></span>' + sw(f.hidden, "cat-hidden", "", "Ẩn danh mục") + "</li></ul></div>" +
      '<footer class="actionbar actionbar--single"><button type="button" class="btn btn--primary btn--block" data-act="cat-save"' + (f.name.trim() ? "" : ' aria-disabled="true"') + ">Lưu danh mục</button></footer></section>";
    return { html: html, nav: "push" };
  }

  /* ---- Ngân sách ---- */
  function budgetScreen() {
    var spent = spentBy(S.month), ids = Object.keys(S.budgets).filter(function (id) { return !cat(id).hidden; });
    var order = { over: 0, warn: 1, ok: 2 };
    ids.sort(function (a, b) { return order[budgetState(spent[a] || 0, S.budgets[a]).state] - order[budgetState(spent[b] || 0, S.budgets[b]).state] || (spent[b] || 0) / S.budgets[b] - (spent[a] || 0) / S.budgets[a]; });
    var tl = sum(ids, function (id) { return S.budgets[id]; }), ts = sum(ids, function (id) { return Math.min(spent[id] || 0, 1e12); });
    var tb = budgetState(ts, tl);
    function row(id) {
      var c = cat(id), lim = S.budgets[id], sp = spent[id] || 0, b = budgetState(sp, lim);
      var msg = b.state === "over" ? icon("alert") + "Vượt " + vnd(sp - lim) : b.state === "warn" ? icon("alert") + "Sắp hết, còn " + vnd(lim - sp) : "Còn " + vnd(lim - sp);
      return '<li><button type="button" class="row row--budget" data-act="sheet" data-name="budget" data-id="' + id + '">' + chip(c, "md") + '<span class="row__main"><span class="row__title">' + esc(c.name) + '</span><span class="row__sub money">' + vnd(sp) + " / " + vnd(lim) + "</span>" +
        progress(b.pct, b.state, "Đã dùng " + Math.round(b.pct * 100) + "% ngân sách " + c.name) + '<span class="budget-msg budget-msg--' + b.state + '">' + msg + '</span></span><span class="pct pct--' + b.state + ' money">' + Math.round(b.pct * 100) + "%</span></button></li>";
    }
    var unset = S.cats.filter(function (c) { return c.type === "expense" && !c.hidden && !(c.id in S.budgets); });
    var html = '<section class="screen"><div class="scroll">' + bigTitle("Ngân sách", '<span class="bigtitle__meta">' + monthLabel(S.month) + "</span>") +
      '<section class="card summary summary--compact" aria-label="Tổng ngân sách"><p class="summary__label">Đã dùng trong tháng</p><p class="summary__balance summary__balance--md money">' + vnd(ts) + '<span class="of"> / ' + vnd(tl) + "</span></p>" + progress(tb.pct, tb.state, "Tổng ngân sách đã dùng " + Math.round(tb.pct * 100) + "%") + "</section>" +
      '<h2 class="section-title">Theo danh mục</h2><ul class="card rows">' + ids.map(row).join("") + "</ul>" +
      (unset.length ? '<h2 class="section-title">Chưa đặt hạn mức</h2><ul class="card rows">' + unset.map(function (c) {
        return '<li><button type="button" class="row" data-act="sheet" data-name="budget" data-id="' + c.id + '">' + chip(c, "md") + '<span class="row__main"><span class="row__title">' + esc(c.name) + '</span><span class="row__sub">Chưa giới hạn</span></span><span class="link-btn">Đặt</span></button></li>';
      }).join("") + "</ul>" : "") +
      '<ul class="card rows card--gap">' + '<li>' + cell({ href: "#/recurring", icon: "repeat", title: "Giao dịch định kỳ", sub: S.rules.filter(function (x) { return x.on; }).length + " khoản đang bật" }) + "</li></ul></div></section>";
    return { html: html, tab: "budget", nav: "tab" };
  }

  /* ---- Định kỳ ---- */
  var FREQ = { week: "Hằng tuần", month: "Hằng tháng", year: "Hằng năm" };
  function freqText(r) {
    var d = parse(r.start);
    if (r.freq === "week") return "Hằng tuần · " + WD[d.getDay()];
    if (r.freq === "month") return "Hằng tháng · ngày " + d.getDate();
    return "Hằng năm · " + d.getDate() + " tháng " + (d.getMonth() + 1);
  }
  function recurringScreen() {
    var rows = S.rules.map(function (r) {
      var c = cat(r.cat);
      return '<li class="row row--rule' + (r.on ? "" : " is-dim") + '"><a class="row__link" href="#/rule/' + r.id + '">' + chip(c, "md", r.type === "income") +
        '<span class="row__main"><span class="row__title">' + esc(r.note || c.name) + '</span><span class="row__sub">' + freqText(r) + '</span><span class="row__sub">' + (r.on ? "Lần tới: " + longDate(r.next) : "Đang tắt") + "</span></span>" +
        '<span class="row__amt money ' + (r.type === "income" ? "amt--income" : "amt--expense") + '">' + signed(r.type, r.amount) + "</span></a>" + sw(r.on, "rule-toggle", 'data-id="' + r.id + '"', (r.on ? "Tắt " : "Bật ") + (r.note || c.name)) + "</li>";
    }).join("");
    var html = '<section class="screen">' + appbar("Giao dịch định kỳ", { back: "#/settings" }) + '<div class="scroll">' + (S.rules.length ? '<ul class="card rows">' + rows + '</ul><p class="footnote">Khoản định kỳ tự thêm vào sổ khi bạn mở app vào ngày đến hạn. Mỗi khoản chỉ được thêm một lần, dù cả hai đều mở app.</p>' :
      empty(EMPTY_ART, "Chưa có khoản định kỳ", "Tiền nhà, internet, lương... thêm một lần, app tự ghi mỗi kỳ.", "")) + "</div>" +
      '<footer class="actionbar actionbar--single"><a class="btn btn--primary btn--block" href="#/rule/new">' + icon("plus") + "Thêm khoản định kỳ</a></footer></section>";
    return { html: html, tab: "settings", nav: "push" };
  }
  function ruleEditScreen() {
    var f = S.form, isNew = !f.id, cats = S.cats.filter(function (c) { return c.type === f.type && !c.hidden; });
    var catChips = cats.map(function (c) {
      var on = c.id === f.cat;
      return '<button type="button" class="chipbtn chipbtn--cat' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" data-act="rule-cat" data-id="' + c.id + '"><span class="chip chip--xs cat-bg-' + c.c + '">' + icon(c.icon) + "</span>" + esc(c.name) + "</button>";
    }).join("");
    var html = '<section class="screen">' + appbar(isNew ? "Khoản định kỳ mới" : "Sửa khoản định kỳ", { back: "#/recurring", backLabel: "Huỷ" }) + '<div class="scroll"><div class="pad-x">' + seg("ruleType", [{ v: "expense", t: "Chi" }, { v: "income", t: "Thu" }], f.type, "rule-type", "Loại") + "</div>" +
      '<div class="card form">' +
      '<label class="field"><span class="field__label">Số tiền</span><span class="input-wrap"><input class="input input--money money" type="text" inputmode="numeric" placeholder="0" data-bind="form.amount" data-money="1" value="' + (f.amount ? group(f.amount) : "") + '"><span class="input-suffix">₫</span></span></label>' +
      '<div class="field"><span class="field__label" id="lblRuleCat">Danh mục</span><div class="chips chips--wrap" role="radiogroup" aria-labelledby="lblRuleCat">' + catChips + "</div></div>" +
      '<div class="field"><span class="field__label" id="lblFreq">Lặp lại</span>' + seg("freq", [{ v: "week", t: "Tuần" }, { v: "month", t: "Tháng" }, { v: "year", t: "Năm" }], f.freq, "rule-freq", "Tần suất") + "</div>" +
      '<label class="field"><span class="field__label">Bắt đầu từ</span><input class="input" type="date" data-bind="form.start" value="' + f.start + '"></label>' +
      '<label class="field"><span class="field__label">Ghi chú</span><input class="input" type="text" maxlength="80" placeholder="Ví dụ: Tiền nhà" data-bind="form.note" value="' + esc(f.note) + '"></label></div>' +
      '<ul class="card rows"><li class="row row--static"><span class="row__main"><span class="row__title">Đang bật</span><span class="row__sub">Tắt để tạm dừng, không mất cài đặt</span></span>' + sw(f.on, "rule-on", "", "Đang bật") + "</li></ul>" +
      (isNew ? "" : '<button type="button" class="btn btn--plain-danger btn--block" data-act="rule-delete">' + icon("trash") + "Xoá khoản định kỳ</button>") + "</div>" +
      '<footer class="actionbar actionbar--single"><button type="button" class="btn btn--primary btn--block" data-act="rule-save"' + (+f.amount > 0 ? "" : ' aria-disabled="true"') + ">Lưu</button></footer></section>";
    return { html: html, nav: "push" };
  }

  /* ---- Báo cáo ---- */
  function chartDonut(segs, total, selIdx) {
    var cx = 90, cy = 90, r = 66, sw = 24, C = 2 * Math.PI * r, gap = segs.length > 1 ? 3 : 0, off = 0;
    var circles = segs.map(function (s, i) {
      var len = C * s.value / total, dash = Math.max(len - gap, 0.5);
      var el = '<circle class="donut__seg stroke-cat-' + s.c + (i === selIdx ? " is-sel" : "") + '" cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke-width="' + sw + '" stroke-dasharray="' + dash.toFixed(2) + " " + (C - dash).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 ' + cx + " " + cy + ')" data-act="rep-sel" data-i="' + i + '"/>';
      off += len;
      return el;
    }).join("");
    var sel = selIdx != null ? segs[selIdx] : null;
    var l1 = sel ? sel.name : "Tổng " + (S.repType === "income" ? "thu" : "chi"), l2 = sel ? vnd(sel.value) : vnd(total), l3 = sel ? Math.round(sel.value / total * 100) + "%" : "";
    return '<svg class="donut" viewBox="0 0 180 180" role="img" aria-label="Biểu đồ tròn theo danh mục, tổng ' + vnd(total) + '"><circle class="donut__track" cx="90" cy="90" r="66" fill="none" stroke-width="24"/>' + circles +
      '<text class="donut__t1" x="90" y="80" text-anchor="middle">' + esc(l1) + '</text><text class="donut__t2 money" x="90" y="100" text-anchor="middle">' + l2 + "</text>" + (l3 ? '<text class="donut__t3" x="90" y="118" text-anchor="middle">' + l3 + "</text>" : "") + "</svg>";
  }
  var MONTHS6 = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  function chartBars() {
    var data = MONTHS6.map(function (m) { var t = monthTotals(m); return { m: m, i: t.income, o: t.expense }; });
    var max = Math.max.apply(null, data.map(function (x) { return Math.max(x.i, x.o); })), top = Math.ceil(max / 1e7) * 1e7;
    var W = 340, H = 190, x0 = 34, base = 160, ph = 130, gw = (W - x0 - 4) / 6, bw = 15, g = "";
    [0, 0.5, 1].forEach(function (f) {
      var y = base - ph * f;
      g += '<line class="grid" x1="' + x0 + '" x2="' + (W - 4) + '" y1="' + y + '" y2="' + y + '"/><text class="axis" x="' + (x0 - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + (f ? short(top * f) : "0") + "</text>";
    });
    data.forEach(function (d, i) {
      var cx = x0 + gw * i + gw / 2, hi = ph * d.i / top, ho = ph * d.o / top, sel = d.m === S.repBarSel;
      g += '<g class="barg' + (sel ? " is-sel" : "") + '" data-act="rep-bar" data-m="' + d.m + '" tabindex="0" role="button" aria-label="' + monthLabel(d.m) + ": thu " + vnd(d.i) + ", chi " + vnd(d.o) + '">' +
        '<rect class="hit" x="' + (cx - gw / 2) + '" y="10" width="' + gw + '" height="' + (base - 10 + 24) + '"/>' +
        '<rect class="bar bar--income" x="' + (cx - bw - 1.5) + '" y="' + (base - hi) + '" width="' + bw + '" height="' + hi + '" rx="3"/>' +
        '<rect class="bar bar--expense" x="' + (cx + 1.5) + '" y="' + (base - ho) + '" width="' + bw + '" height="' + ho + '" rx="3"/>' +
        '<text class="axis axis--m" x="' + cx + '" y="' + (base + 18) + '" text-anchor="middle">' + monthShort(d.m) + "</text></g>";
    });
    var sel = byMonth(data, S.repBarSel);
    return { svg: '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="group" aria-label="Thu và chi theo tháng">' + g + "</svg>", sel: sel };
  }
  function byMonth(data, m) { for (var i = 0; i < data.length; i++) if (data[i].m === m) return data[i]; return data[data.length - 1]; }
  function chartTrend() {
    var data = MONTHS6.map(function (m) { var t = monthTotals(m); return { m: m, i: t.income, o: t.expense }; });
    var max = Math.max.apply(null, data.map(function (x) { return Math.max(x.i, x.o); })), top = Math.ceil(max / 1e7) * 1e7;
    var W = 340, H = 180, x0 = 34, base = 148, ph = 118, step = (W - x0 - 20) / 5;
    function pt(i, v) { return [x0 + 10 + step * i, base - ph * v / top]; }
    function line(key, cls, marker) {
      var pts = data.map(function (d, i) { return pt(i, d[key]); });
      var path = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
      var marks = pts.map(function (p) { return marker === "sq" ? '<rect class="mk ' + cls + '" x="' + (p[0] - 3.5) + '" y="' + (p[1] - 3.5) + '" width="7" height="7" rx="1.5"/>' : '<circle class="mk ' + cls + '" cx="' + p[0] + '" cy="' + p[1] + '" r="4"/>'; }).join("");
      return '<path class="trend ' + cls + '" d="' + path + '" fill="none"/>' + marks;
    }
    var g = "";
    [0, 0.5, 1].forEach(function (f) { var y = base - ph * f; g += '<line class="grid" x1="' + x0 + '" x2="' + (W - 4) + '" y1="' + y + '" y2="' + y + '"/><text class="axis" x="' + (x0 - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + (f ? short(top * f) : "0") + "</text>"; });
    data.forEach(function (d, i) { g += '<text class="axis axis--m" x="' + pt(i, 0)[0] + '" y="' + (base + 18) + '" text-anchor="middle">' + monthShort(d.m) + "</text>"; });
    var saved = data.map(function (d) { return d.i - d.o; });
    return { svg: '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Xu hướng thu và chi 6 tháng. Thu từ ' + vnd(data[0].i) + " đến " + vnd(data[5].i) + ", chi từ " + vnd(data[0].o) + " đến " + vnd(data[5].o) + '">' + g + line("i", "is-income", "ci") + line("o", "is-expense", "sq") + "</svg>", avg: Math.round(sum(saved, function (x) { return x; }) / 6) };
  }
  function reportsScreen() {
    var months = []; for (var k = 0; k < S.repSpan; k++) months.push(shiftMonth(S.repMonth, -k));
    var map = {};
    months.forEach(function (m) { var b = breakdown(m, S.repType); Object.keys(b).forEach(function (id) { map[id] = (map[id] || 0) + b[id]; }); });
    var ids = Object.keys(map).sort(function (a, b) { return map[b] - map[a]; });
    var segs = ids.slice(0, 6).map(function (id) { var c = cat(id); return { id: id, name: c.name, value: map[id], c: c.c, icon: c.icon }; });
    var restV = sum(ids.slice(6), function (id) { return map[id]; });
    if (restV) segs.push({ id: "_rest", name: "Còn lại", value: restV, c: 10, icon: "dots" });
    var total = sum(segs, function (s) { return s.value; });
    var selIdx = S.repSel != null && S.repSel < segs.length ? S.repSel : null;
    var spanLabel = S.repSpan === 1 ? monthLabel(S.repMonth) : S.repSpan + " tháng đến " + monthLabel(S.repMonth).toLowerCase();
    var prevOk = S.repMonth > MONTH_MIN, nextOk = S.repMonth < MONTH_MAX;
    var bars = chartBars(), tr = chartTrend(), bs = bars.sel;
    var donutBlock = total ? '<div class="donut-wrap">' + chartDonut(segs, total, selIdx) + "</div>" +
      '<ul class="legend">' + segs.map(function (s, i) {
        return '<li><button type="button" class="legend__row' + (i === selIdx ? " is-sel" : "") + '" data-act="rep-sel" data-i="' + i + '" aria-pressed="' + (i === selIdx) + '"><span class="chip chip--xs cat-bg-' + s.c + '">' + icon(s.icon) + '</span><span class="legend__name">' + esc(s.name) + '</span><span class="legend__pct money">' + Math.round(s.value / total * 100) + '%</span><span class="legend__amt money">' + vnd(s.value) + "</span></button></li>";
      }).join("") + "</ul>" : empty(EMPTY_ART, "Chưa có dữ liệu", "Thêm giao dịch để xem biểu đồ.", "");
    var html = '<section class="screen"><div class="scroll">' + bigTitle("Báo cáo") +
      '<div class="rep-ctrl"><div class="monthnav monthnav--left"><button type="button" class="icon-btn" data-act="rep-prev" aria-label="Tháng trước"' + (prevOk ? "" : " disabled") + ">" + icon("chevL") + '</button><span class="monthnav__label monthnav__label--sm">' + monthLabel(S.repMonth) + '</span><button type="button" class="icon-btn" data-act="rep-next" aria-label="Tháng sau"' + (nextOk ? "" : " disabled") + ">" + icon("chevR") + "</button></div>" +
      seg("span", [{ v: "1", t: "Tháng" }, { v: "3", t: "3 tháng" }, { v: "6", t: "6 tháng" }], String(S.repSpan), "rep-span", "Khoảng thời gian") + "</div>" +
      '<section class="card chart-card"><div class="chart-card__head"><h2 class="card-title">Theo danh mục</h2>' + seg("repType", [{ v: "expense", t: "Chi" }, { v: "income", t: "Thu" }], S.repType, "rep-type", "Loại") + '</div><p class="footnote footnote--tight">' + esc(spanLabel) + "</p>" + donutBlock + "</section>" +
      '<section class="card chart-card"><h2 class="card-title">Thu và chi theo tháng</h2><div class="key-row"><span class="key-item"><i class="swatch-sq swatch-sq--income"></i>Thu</span><span class="key-item"><i class="swatch-sq swatch-sq--expense"></i>Chi</span></div>' + bars.svg +
      '<p class="chart-readout" aria-live="polite"><strong>' + monthLabel(bs.m) + '</strong><span class="money amt--income">+' + vnd(bs.i) + '</span><span class="money amt--expense">−' + vnd(bs.o) + "</span></p></section>" +
      '<section class="card chart-card"><h2 class="card-title">Xu hướng 6 tháng</h2><div class="key-row"><span class="key-item"><i class="swatch-ln swatch-ln--income"></i>Thu</span><span class="key-item"><i class="swatch-ln swatch-ln--expense"></i>Chi</span></div>' + tr.svg +
      '<p class="footnote footnote--tight">Mỗi tháng để dành trung bình <strong class="money">' + vnd(tr.avg) + "</strong>.</p></section></div></section>";
    return { html: html, tab: "reports", nav: "tab" };
  }

  /* ---- Cài đặt ---- */
  function settingsScreen() {
    var t = TH.get(), pName = t.preset === "custom" ? "Tuỳ chỉnh" : TH.PRESETS.filter(function (p) { return p.id === t.preset; })[0].name;
    var modeName = { auto: "Tự động", light: "Sáng", dark: "Tối" }[t.mode];
    var html = '<section class="screen"><div class="scroll">' + bigTitle("Cài đặt") +
      '<a class="card household-card" href="#/household">' + '<span class="avatars">' + avatar("m1") + avatar("m2") + '</span><span class="household-card__body"><span class="cell__title">Nhà Minh &amp; Lan</span><span class="cell__sub">' + (S.spouseJoined ? "2 thành viên" : "Chờ vợ/chồng tham gia") + "</span></span>" + icon("chevR", "cell__chev") + "</a>" +
      '<h2 class="section-title">Giao diện</h2><div class="card cells">' + cell({ href: "#/theme", icon: "palette", title: "Màu và chế độ", value: '<span class="dot-accent" aria-hidden="true"></span>' + pName + " · " + modeName }) + "</div>" +
      '<h2 class="section-title">Quản lý</h2><div class="card cells">' + cell({ href: "#/categories", icon: "tag", title: "Danh mục" }) + cell({ href: "#/budget", icon: "target", title: "Ngân sách" }) + cell({ href: "#/recurring", icon: "repeat", title: "Giao dịch định kỳ" }) + "</div>" +
      '<h2 class="section-title">Dữ liệu</h2><div class="card cells">' + cell({ act: "export", icon: "download", title: "Xuất CSV", sub: "Sao lưu toàn bộ giao dịch" }) + "</div>" +
      '<h2 class="section-title">Ứng dụng</h2><div class="card cells">' + cell({ act: "install-open", icon: "phone", title: "Cài vào Màn hình chính", sub: platform() === "ios" ? "Hướng dẫn cho Safari trên iPhone" : S.deferred ? "Cài đặt chỉ với một chạm" : "Hướng dẫn cho Chrome trên Android" }) + "</div>" +
      '<h2 class="section-title">Tài khoản</h2><div class="card cells">' + cell({ icon: "user", title: "Minh", sub: "minh@example.com", chev: false, act: "noop" }) + cell({ act: "dialog", data: 'data-name="signout"', icon: "logout", title: "Đăng xuất", chev: false }) + cell({ act: "dialog", data: 'data-name="wipe"', icon: "trash", title: "Xoá toàn bộ dữ liệu", danger: true, chev: false }) + "</div>" +
      '<p class="footnote footnote--center">Sổ Nhà · bản thiết kế thử<br><a class="link" href="#/index">Danh sách màn hình (dev)</a></p></div></section>';
    return { html: html, tab: "settings", nav: "tab" };
  }
  function householdScreen(r) {
    var joined = r.q.joined !== "0";
    var html = '<section class="screen">' + appbar("Hộ gia đình", { back: "#/settings" }) + '<div class="scroll"><h2 class="section-title">Thành viên</h2><ul class="card rows">' +
      D.members.filter(function (m, i) { return i === 0 || joined; }).map(function (m) {
        return '<li class="row row--static">' + avatar(m.id, "avatar--lg") + '<span class="row__main"><span class="row__title">' + m.name + (m.id === S.me ? " (bạn)" : "") + '</span><span class="row__sub">' + m.role + "</span></span></li>";
      }).join("") + (joined ? "" : '<li class="row row--static"><span class="avatar avatar--lg avatar--ghost" aria-hidden="true">?</span><span class="row__main"><span class="row__title">Vợ/chồng</span><span class="row__sub">Chưa tham gia</span></span><span class="tag">Đang chờ</span></li>') + "</ul>" +
      (joined ? '<div class="note-card">' + icon("shield") + "<p>Sổ đã đủ hai người. Không ai khác có thể tham gia.</p></div>" :
        '<h2 class="section-title">Mời vợ/chồng</h2><div class="card invite"><p class="invite__text">Gửi link này cho người ấy. Link dùng được một lần, hết hạn sau 7 ngày.</p><div class="invite__link money" id="inviteLink">somnha.app/moi/k7Qp-9XmA</div>' +
        '<div class="invite__actions"><button type="button" class="btn btn--primary" data-act="copy-invite">' + icon("copy") + 'Sao chép link</button><button type="button" class="btn btn--secondary" data-act="toast" data-msg="Đã mở bảng chia sẻ" >' + icon("share") + "Chia sẻ</button></div></div>") + "</div></section>";
    return { html: html, tab: "settings", nav: "push" };
  }

  /* ---- Giao diện (theme picker) ---- */
  function themeScreen() {
    var t = TH.get(), cur = TH.scheme();
    var halves = function (id, extra) {
      return ["light", "dark"].map(function (s) { return '<span class="swatch__half" data-preset="' + id + '" data-scheme="' + s + '"' + (extra && extra[s] ? ' style="' + extra[s] + '"' : "") + '><i class="sw-card"></i><i class="sw-line"></i><i class="sw-pill"></i></span>'; }).join("");
    };
    var tiles = TH.PRESETS.map(function (p) {
      var on = t.preset === p.id;
      return '<button type="button" class="swatch' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" data-act="theme-preset" data-v="' + p.id + '"><span class="swatch__prev">' + halves(p.id) + '</span><span class="swatch__name">' + p.name + "</span>" + (on ? '<span class="swatch__check">' + icon("check") + "</span>" : "") + "</button>";
    }).join("");
    var cu = {}; ["light", "dark"].forEach(function (s) {
      var surf = s === "light" ? { bg: "#f4f5f6", surface: "#ffffff" } : { bg: "#0f1114", surface: "#181b1f" };
      var d = CL.deriveAccent(t.custom, s, surf);
      cu[s] = "--accent:" + d.accent + ";--accent-soft:" + d.accentSoft + ";--on-accent:" + d.onAccent;
    });
    var customOn = t.preset === "custom";
    tiles += '<button type="button" class="swatch' + (customOn ? " is-on" : "") + '" role="radio" aria-checked="' + customOn + '" data-act="theme-preset" data-v="custom"><span class="swatch__prev">' + halves("custom", cu) + '</span><span class="swatch__name">Tuỳ chỉnh</span>' + (customOn ? '<span class="swatch__check">' + icon("check") + "</span>" : "") + "</button>";
    var info = customOn ? TH.derived() : null;
    var readout = "";
    if (customOn && info) {
      var r1 = CL.contrast(info.accent, info.onAccent), r2 = CL.contrast(info.accentText, info.bg);
      readout = '<ul class="readout"><li><span class="readout__sample" style="--c:' + info.accent + ";--t:" + info.onAccent + '">Aa</span><span>Chữ trên nút: <strong>' + (info.onAccent.toLowerCase() === "#ffffff" ? "trắng" : "đen") + " · " + r1.toFixed(1) + ':1</strong></span></li><li><span class="readout__sample readout__sample--text" style="--c:' + info.accentText + '">Aa</span><span>Chữ màu nhấn trên nền: <strong>' + r2.toFixed(1) + ":1</strong></span></li></ul>";
    }
    var modeLabel = t.mode === "auto" ? "Đang theo hệ thống: " + (cur === "dark" ? "Tối" : "Sáng") : "";
    var html = '<section class="screen">' + appbar("Màu và chế độ", { back: "#/settings" }) + '<div class="scroll">' +
      '<div class="card preview" aria-label="Xem trước"><p class="summary__label">Còn lại</p><p class="summary__balance summary__balance--md money">27.540.000&nbsp;₫</p><div class="split"><span class="split__fill" style="--p:33%"></span></div>' +
      '<div class="preview__row"><span class="tag tag--accent">Xem trước</span><span class="amt--income money">+2.000.000&nbsp;₫</span><span class="amt--expense money">−8.500.000&nbsp;₫</span><span class="btn btn--primary btn--sm" aria-hidden="true">Lưu</span></div></div>' +
      '<h2 class="section-title">Chế độ</h2>' + seg("mode", [{ v: "auto", t: "Tự động" }, { v: "light", t: "Sáng" }, { v: "dark", t: "Tối" }], t.mode, "theme-mode", "Chế độ sáng tối") + (modeLabel ? '<p class="footnote">' + modeLabel + "</p>" : "") +
      '<h2 class="section-title">Màu chủ đạo</h2><div class="swatches" role="radiogroup" aria-label="Màu chủ đạo">' + tiles + "</div>" +
      '<div class="card custom">' + '<label class="custom__row" for="customColor"><span class="cell__body"><span class="cell__title">Màu tuỳ chỉnh</span><span class="cell__sub">Chữ luôn tự đổi trắng hoặc đen cho dễ đọc</span></span><input id="customColor" class="color-input" type="color" value="' + t.custom + '" data-change="theme-custom" aria-label="Chọn màu tuỳ chỉnh"></label>' + readout + "</div>" +
      '<button type="button" class="btn btn--plain btn--block" data-act="theme-reset">Đặt lại mặc định</button></div></section>';
    return { html: html, tab: "settings", nav: "push" };
  }

  /* ---- Đăng nhập / mời / giới thiệu / cài đặt ---- */
  function logoMark() { return '<span class="logo" aria-hidden="true">' + icon("wallet") + "</span>"; }
  function loginScreen(r) {
    var err = r.q.error === "1";
    var html = '<section class="screen screen--auth"><div class="scroll scroll--center"><div class="auth">' + logoMark() + '<h1 class="auth__title">Sổ Nhà</h1><p class="auth__sub">Thu chi của hai vợ chồng, trong một cuốn sổ.</p>' +
      (err ? '<div class="alert" role="alert">' + icon("alert") + "<span>Email hoặc mật khẩu chưa đúng. Kiểm tra lại rồi thử nhé.</span></div>" : "") +
      '<form class="card form" data-submit="login"><label class="field"><span class="field__label">Email</span><input class="input' + (err ? " is-error" : "") + '" type="email" inputmode="email" autocomplete="username" placeholder="ten@email.com" value="minh@example.com"></label>' +
      '<label class="field"><span class="field__label">Mật khẩu</span><input class="input' + (err ? " is-error" : "") + '" type="password" autocomplete="current-password" placeholder="Ít nhất 8 ký tự"' + (err ? ' aria-invalid="true"' : "") + "></label></form>" +
      '<button type="button" class="btn btn--primary btn--block btn--lg" data-act="login">Đăng nhập</button><a class="link auth__alt" href="#/onboarding/1">Tạo sổ mới cho gia đình</a></div></div></section>';
    return { html: html, nav: "push" };
  }
  function inviteScreen(r) {
    var expired = r.q.state === "expired";
    var body = expired ? '<div class="auth">' + logoMark() + '<h1 class="auth__title">Link đã hết hạn</h1><p class="auth__sub">Link mời chỉ dùng được một lần trong 7 ngày. Nhờ Minh gửi lại link mới nhé.</p><a class="btn btn--secondary btn--block" href="#/login">Về trang đăng nhập</a></div>' :
      '<div class="auth">' + logoMark() + '<h1 class="auth__title">Minh mời bạn vào sổ chung</h1><p class="auth__sub">Cả hai cùng ghi thu chi trong &quot;Nhà Minh &amp; Lan&quot;. Mọi thay đổi hiện ngay trên máy của nhau.</p>' +
      '<form class="card form"><label class="field"><span class="field__label">Tên của bạn</span><input class="input" type="text" autocomplete="name" placeholder="Ví dụ: Lan" value="Lan"></label><label class="field"><span class="field__label">Email</span><input class="input" type="email" inputmode="email" autocomplete="username" placeholder="ten@email.com"></label>' +
      '<label class="field"><span class="field__label">Mật khẩu</span><input class="input" type="password" autocomplete="new-password" placeholder="Ít nhất 8 ký tự"></label></form><button type="button" class="btn btn--primary btn--block btn--lg" data-act="invite-accept">Tham gia sổ chung</button></div>';
    return { html: '<section class="screen screen--auth"><div class="scroll scroll--center">' + body + "</div></section>", nav: "push" };
  }
  var ONB = [
    { ic: "plus", t: "Ghi một khoản trong 5 giây", d: "Nhập số tiền, chọn danh mục, bấm Lưu. Ngày và danh mục dùng gần nhất đã được chọn sẵn." },
    { ic: "users", t: "Hai người, một cuốn sổ", d: "Mời vợ/chồng bằng một link. Ai ghi gì cũng hiện ngay trên cả hai máy, kể cả khi mất mạng." },
    { ic: "palette", t: "Chọn màu bạn thích", d: "Đổi lúc nào cũng được trong Cài đặt." }
  ];
  function onboardingScreen(r) {
    var step = Math.min(3, Math.max(1, +r.parts[1] || 1)), o = ONB[step - 1], last = step === 3;
    var dots = [1, 2, 3].map(function (i) { return '<span class="dots__i' + (i === step ? " is-on" : "") + '"></span>'; }).join("");
    var extra = "";
    if (last) {
      var t = TH.get();
      extra = '<div class="swatches swatches--mini" role="radiogroup" aria-label="Màu chủ đạo">' + TH.PRESETS.map(function (p) {
        var on = t.preset === p.id;
        return '<button type="button" class="dotpick' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" aria-label="' + p.name + '" data-act="theme-preset" data-v="' + p.id + '"><span class="dotpick__c" data-preset="' + p.id + '" data-scheme="' + TH.scheme() + '">' + (on ? icon("check") : "") + "</span></button>";
      }).join("") + "</div>";
    }
    var html = '<section class="screen screen--auth"><div class="onb-top">' + (last ? "" : '<a class="link" href="#/index-skip" data-act="onb-skip">Bỏ qua</a>') + '</div><div class="scroll scroll--center"><div class="onb"><span class="onb__art">' + icon(o.ic) + '</span><h1 class="onb__title">' + o.t + '</h1><p class="onb__text">' + o.d + "</p>" + extra + '</div></div><footer class="onb-foot"><div class="dots" aria-label="Bước ' + step + " trên 3\">" + dots + '</div><a class="btn btn--primary btn--block btn--lg" href="' + (last ? "#/install" : "#/onboarding/" + (step + 1)) + '">' + (last ? "Bắt đầu" : "Tiếp tục") + "</a></footer></section>";
    return { html: html, nav: "push" };
  }
  function installSheetHtml(p, native) {
    var ios = p === "ios";
    var steps = ios ?
      [["share", "Chạm nút Chia sẻ", "Ở thanh dưới của Safari."], ["plusSquare", "Chọn &quot;Thêm vào Màn hình chính&quot;", "Kéo xuống trong danh sách nếu chưa thấy."], ["check", "Chạm Thêm", "Sổ Nhà xuất hiện như một app trên iPhone."]] :
      [["moreV", "Chạm nút menu ⋮", "Ở góc trên bên phải của Chrome."], ["plusSquare", "Chọn &quot;Cài đặt ứng dụng&quot;", "Một số máy ghi là &quot;Thêm vào Màn hình chính&quot;."], ["check", "Chạm Cài đặt", "Sổ Nhà xuất hiện như một app trong máy."]];
    var title = ios ? "Cài Sổ Nhà vào iPhone" : "Cài Sổ Nhà vào điện thoại";
    var actions = ios || !native ?
      '<button type="button" class="btn btn--primary btn--block" data-act="install-close">Đã hiểu</button>' :
      '<button type="button" class="btn btn--primary btn--block" data-act="install-now">' + icon("download") + "Cài đặt ứng dụng</button>";
    return '<div class="install"><h2 class="sheet__title">' + title + '</h2><p class="sheet__text">Mở nhanh từ Màn hình chính, chạy toàn màn hình và dùng được khi mất mạng.</p>' +
      (native && !ios ? "" : '<ol class="steps">' + steps.map(function (st) { return '<li><span class="steps__ic">' + icon(st[0]) + '</span><span class="steps__body"><strong>' + st[1] + "</strong><span>" + st[2] + "</span></span></li>"; }).join("") + "</ol>") +
      (ios ? '<div class="install__arrow" aria-hidden="true">' + icon("down") + "</div>" : "") +
      actions + '<button type="button" class="btn btn--plain btn--block" data-act="install-close">Để sau</button></div>';
  }
  function installBannerHtml() {
    return '<section class="install-banner" aria-label="Cài đặt ứng dụng"><span class="install-banner__ic">' + icon("phone") + '</span><span class="install-banner__body"><strong>Cài Sổ Nhà vào máy</strong><span>Mở nhanh, dùng được khi mất mạng.</span></span>' +
      '<button type="button" class="btn btn--primary btn--sm" data-act="install-now">Cài đặt</button><button type="button" class="icon-btn" data-act="install-dismiss" aria-label="Đóng gợi ý cài đặt">' + icon("close") + "</button></section>";
  }

  /* ---- Screen index (dev) ---- */
  function indexScreen() {
    var G = [
      ["Chính", [["#/", "Tháng (trang chủ)"], ["#/add", "Thêm giao dịch (Chi)"], ["#/add?type=income", "Thêm giao dịch (Thu)"], ["#/add/t1", "Sửa giao dịch"], ["#/tx/t2", "Chi tiết giao dịch (chi)"], ["#/tx/t10", "Chi tiết giao dịch (thu)"]]],
      ["Quản lý", [["#/categories", "Danh mục"], ["#/category/e_cafe", "Sửa danh mục"], ["#/category/new?type=expense", "Thêm danh mục"], ["#/budget", "Ngân sách"], ["#/recurring", "Giao dịch định kỳ"], ["#/rule/r1", "Sửa khoản định kỳ"], ["#/rule/new", "Thêm khoản định kỳ"]]],
      ["Báo cáo và cài đặt", [["#/reports", "Báo cáo"], ["#/settings", "Cài đặt"], ["#/theme", "Màu và chế độ"], ["#/household", "Hộ gia đình (chờ vợ/chồng)"], ["#/household?joined=1", "Hộ gia đình (đủ 2 người)"]]],
      ["Vào app", [["#/login", "Đăng nhập"], ["#/login?error=1", "Đăng nhập, sai mật khẩu"], ["#/invite", "Nhận lời mời"], ["#/invite?state=expired", "Lời mời hết hạn"], ["#/onboarding/1", "Giới thiệu 1/3"], ["#/onboarding/2", "Giới thiệu 2/3"], ["#/onboarding/3", "Giới thiệu 3/3"], ["#/install?p=ios", "Gợi ý cài đặt iOS (Thêm vào Màn hình chính)"], ["#/s/install-android", "Banner cài đặt Android (beforeinstallprompt)"], ["#/install?p=android&native=1", "Sheet cài đặt Android (có prompt)"], ["#/install?p=android", "Gợi ý Android không có prompt (dự phòng)"]]],
      ["Trạng thái", [["#/s/loading", "Đang tải (skeleton)"], ["#/s/empty", "Trống"], ["#/s/offline", "Offline"], ["#/s/syncing", "Đang đồng bộ"], ["#/s/error", "Lỗi (toast)"], ["#/s/delete", "Hộp thoại xoá giao dịch"], ["#/s/discard", "Hộp thoại bỏ thay đổi"], ["#/s/signout", "Hộp thoại đăng xuất"], ["#/s/wipe", "Hộp thoại xoá dữ liệu"], ["#/s/cats", "Sheet chọn danh mục"], ["#/s/budget", "Sheet sửa ngân sách"], ["#/s/toast", "Toast thành công"]]]
    ];
    var html = '<section class="screen"><div class="scroll"><header class="bigtitle"><h1>Danh sách màn hình</h1></header><p class="footnote">Trang dành cho dev. Mỗi dòng mở một màn hình hoặc trạng thái.</p>' +
      '<h2 class="section-title">Công cụ</h2><div class="card cells">' +
      '<div class="cell"><span class="cell__body"><span class="cell__title">Giả lập offline</span></span>' + sw(S.forceOffline, "dev-offline", "", "Giả lập offline") + "</div>" +
      '<div class="cell cell--stack"><span class="cell__body"><span class="cell__title">Nền tảng</span><span class="cell__sub">Quyết định gợi ý cài đặt hiện ra</span></span>' + seg("plat", [{ v: "auto", t: "Tự động" }, { v: "ios", t: "iOS" }, { v: "android", t: "Android" }], plat, "dev-platform", "Nền tảng") + "</div>" +
      '<div class="cell"><span class="cell__body"><span class="cell__title">Giả lập tai thỏ và thanh home</span><span class="cell__sub">Thêm safe area 47px / 34px</span></span>' + sw(simSafe, "dev-safe", "", "Giả lập safe area") + "</div></div>" +
      G.map(function (g) { return '<h2 class="section-title">' + g[0] + '</h2><div class="card cells">' + g[1].map(function (l) { return cell({ href: l[0], title: l[1], sub: '<code>' + l[0] + "</code>" }); }).join("") + "</div>"; }).join("") + "</div></section>";
    return { html: html, nav: "push" };
  }

  /* --------------------------------------------------------------- overlays */
  function dialogHtml(d) {
    var wipe = d.name === "wipe";
    var cfg = {
      delete: { t: "Xoá giao dịch này?", m: "Giao dịch sẽ biến mất trên cả hai máy. Bạn có thể hoàn tác ngay sau đó.", ok: "Xoá", danger: true },
      discard: { t: "Bỏ thay đổi?", m: "Số tiền và ghi chú bạn vừa nhập sẽ không được lưu.", ok: "Bỏ", cancel: "Tiếp tục nhập", danger: true },
      signout: { t: "Đăng xuất?", m: "Dữ liệu vẫn an toàn trong sổ. Bạn cần đăng nhập lại để dùng tiếp.", ok: "Đăng xuất", danger: false },
      wipe: { t: "Xoá toàn bộ dữ liệu?", m: "Mọi giao dịch, danh mục và ngân sách của cả hai người sẽ bị xoá vĩnh viễn. Không thể khôi phục.", ok: "Xoá tất cả", danger: true }
    }[d.name];
    return '<div class="scrim scrim--center"><div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgM"><h2 class="dialog__title" id="dlgT">' + cfg.t + '</h2><p class="dialog__msg" id="dlgM">' + cfg.m + "</p>" +
      (wipe ? '<label class="field dialog__field"><span class="field__label">Gõ XOÁ để xác nhận</span><input class="input" type="text" autocomplete="off" autocapitalize="characters" data-bind="wipeText" data-live="wipe" value="' + esc(S.wipeText) + '"></label>' : "") +
      '<div class="dialog__actions"><button type="button" class="dialog__btn" data-act="dlg-cancel">' + (cfg.cancel || "Huỷ") + '</button><button type="button" class="dialog__btn dialog__btn--' + (cfg.danger ? "danger" : "primary") + '" id="dlgOk" data-act="dlg-ok"' + (wipe && S.wipeText.trim().toUpperCase() !== "XOÁ" ? ' aria-disabled="true"' : "") + ">" + cfg.ok + "</button></div></div></div>";
  }
  function sheetHtml(s) {
    var body, label;
    if (s.name === "cats") {
      label = "Chọn danh mục";
      var all = S.cats.filter(function (c) { return c.type === S.draft.type && !c.hidden; });
      body = '<h2 class="sheet__title">Tất cả danh mục</h2><div class="catgrid catgrid--sheet" role="radiogroup" aria-label="Danh mục">' + all.map(function (c) {
        var on = c.id === S.draft.cat;
        return '<button type="button" class="catcell' + (on ? " is-on" : "") + '" role="radio" aria-checked="' + on + '" data-act="add-cat" data-id="' + c.id + '">' + chip(c, "md") + '<span class="catcell__name">' + esc(c.name) + "</span></button>";
      }).join("") + "</div>";
    } else if (s.name === "budget") {
      var c = cat(s.id), has = s.id in S.budgets, f = S.form && S.form.budgetFor === s.id ? S.form : (S.form = { budgetFor: s.id, limit: S.budgets[s.id] || 0 });
      label = "Hạn mức " + c.name;
      body = '<div class="sheet__head">' + chip(c, "md") + '<h2 class="sheet__title">Hạn mức ' + esc(c.name) + '</h2></div><p class="sheet__text">Tối đa mỗi tháng. Cảnh báo khi dùng từ 80%.</p>' +
        '<label class="field"><span class="field__label">Hạn mức mỗi tháng</span><span class="input-wrap"><input class="input input--money money" id="limitInput" type="text" inputmode="numeric" placeholder="0" data-bind="form.limit" data-money="1" value="' + (f.limit ? group(f.limit) : "") + '"><span class="input-suffix">₫</span></span></label>' +
        '<div class="chips" aria-label="Cộng nhanh">' + [100000, 500000, 1000000].map(function (v) { return '<button type="button" class="chipbtn" data-act="limit-add" data-v="' + v + '">+' + short(v) + "</button>"; }).join("") + "</div>" +
        '<button type="button" class="btn btn--primary btn--block" data-act="budget-save">Lưu hạn mức</button>' + (has ? '<button type="button" class="btn btn--plain-danger btn--block" data-act="budget-remove">Bỏ hạn mức</button>' : "");
    }
    return '<div class="scrim" data-act="sheet-close"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(label) + '"><span class="sheet__grab" aria-hidden="true"></span>' + body + "</div></div>";
  }
  function toastHtml(t) {
    return '<div class="toast toast--' + t.kind + '" role="' + (t.kind === "error" ? "alert" : "status") + '">' + icon(t.kind === "error" ? "alert" : t.kind === "offline" ? "wifiOff" : "check") + '<span class="toast__msg">' + esc(t.msg) + "</span>" +
      (t.action ? '<button type="button" class="toast__btn" data-act="' + t.action.act + '">' + t.action.label + "</button>" : "") + "</div>";
  }
  var toastTimer = null;
  function toast(msg, kind, action, sticky) {
    S.ui.toast = { msg: msg, kind: kind || "success", action: action || null };
    clearTimeout(toastTimer);
    if (!sticky) toastTimer = setTimeout(function () { S.ui.toast = null; paintToast(); }, 4000);
    paintToast();
  }
  function paintToast() {
    var host = root.querySelector(".toast-host");
    if (host) host.innerHTML = S.ui.toast ? toastHtml(S.ui.toast) : "";
  }

  /* ---------------------------------------------------------------- render */
  var lastKey = null;
  function ensureForm(key, make) { if (S.formKey !== key) { S.form = make(); S.formKey = key; } }

  function route() {
    var r = parseRoute(), p = r.parts, a = p[0] || "month", out;
    var online = !S.forceOffline && !(a === "s" && p[1] === "offline");
    var syncStatus = !online ? "offline" : (a === "s" && p[1] === "syncing") || S.syncBusy ? "syncing" : "synced";
    r.online = online;
    S.installBannerNow = (a === "s" && p[1] === "install-android") || (!!S.deferred && platform() === "android" && (a === "month" || a === ""));
    if (a === "month" || a === "") out = homeScreen(null, syncStatus);
    else if (a === "add") {
      var key = "add:" + (p[1] || "new") + r.q.type;
      if (S.formKey !== key) {
        S.formKey = key;
        if (p[1] && byId(S.txs, p[1])) { var t = byId(S.txs, p[1]); S.draft = { id: t.id, type: t.type, amount: String(t.amount), cat: t.cat, date: t.date, note: t.note }; }
        else S.draft = newDraft(r.q.type === "income" ? "income" : "expense");
      }
      out = addScreen(r);
    }
    else if (a === "tx") out = txScreen(r);
    else if (a === "categories") out = categoriesScreen();
    else if (a === "category") {
      ensureForm("cat:" + p[1] + r.q.type, function () {
        var c = p[1] !== "new" && byId(S.cats, p[1]);
        return c ? clone(c) : { id: null, type: r.q.type === "income" ? "income" : "expense", name: "", icon: "tag", c: 6, hidden: false };
      });
      out = categoryEditScreen(r);
    }
    else if (a === "budget") out = budgetScreen();
    else if (a === "recurring") out = recurringScreen();
    else if (a === "rule") {
      ensureForm("rule:" + p[1], function () {
        var x = p[1] !== "new" && byId(S.rules, p[1]);
        return x ? clone(x) : { id: null, type: "expense", cat: recentCats("expense")[0], amount: 0, note: "", freq: "month", start: D.TODAY, on: true };
      });
      out = ruleEditScreen(r);
    }
    else if (a === "reports") out = reportsScreen();
    else if (a === "settings") out = settingsScreen();
    else if (a === "theme") out = themeScreen();
    else if (a === "household") out = householdScreen(r);
    else if (a === "login") out = loginScreen(r);
    else if (a === "invite") out = inviteScreen(r);
    else if (a === "onboarding") out = onboardingScreen(r);
    else if (a === "install") { out = homeScreen(null, syncStatus); var ip = r.q.p || platform(); S.ui.sheet = { name: "install", p: ip, native: ip === "android" && (r.q.native === "1" || !!S.deferred) }; }
    else if (a === "index") out = indexScreen();
    else if (a === "s") {
      var st = p[1];
      if (st === "install-android") { S.bannerDismissed = false; out = homeScreen(null, syncStatus); out.banner = true; }
      else if (st === "loading") out = homeScreen("loading", syncStatus);
      else if (st === "empty") out = homeScreen("empty", syncStatus);
      else if (st === "delete") { out = txScreen({ parts: ["tx", "t2"] }); S.ui.dialog = { name: "delete", id: "t2" }; }
      else if (st === "discard") { S.formKey = "add:new" + undefined; S.draft = newDraft("expense"); S.draft.amount = "45000"; S.formKey = "add:newundefined"; out = addScreen(r); S.ui.dialog = { name: "discard" }; }
      else if (st === "signout" || st === "wipe") { out = settingsScreen(); S.ui.dialog = { name: st }; }
      else if (st === "cats") { S.formKey = "add:newundefined"; S.draft = S.draft || newDraft("expense"); out = addScreen(r); S.ui.sheet = { name: "cats" }; }
      else if (st === "budget") { out = budgetScreen(); S.ui.sheet = { name: "budget", id: "e_groc" }; }
      else out = homeScreen(null, syncStatus);
    }
    else out = homeScreen(null, syncStatus);
    out.r = r; out.syncStatus = syncStatus;
    return out;
  }

  var current = null;
  function render(opts) {
    opts = opts || {};
    var r0 = parseRoute();
    var routeChanged = r0.raw !== lastKey;
    if (routeChanged && !opts.keepOverlay) { S.ui.dialog = null; S.ui.sheet = null; }
    if (routeChanged) { S.wipeText = ""; }
    var out = route();
    var sc = root.querySelector(".scroll"), top = sc ? sc.scrollTop : 0;
    var banner = out.r.online ? "" : '<div class="banner" role="status">' + icon("wifiOff") + "<span>Đang offline, sẽ đồng bộ khi có mạng</span></div>";
    var status = '<div class="statusbar" aria-hidden="true"><span>9:41</span><span class="statusbar__r">' + icon("wifiOff", "statusbar__i") + '<i class="battery"></i></span></div>';
    var shell = status + banner + out.html + (out.tab ? tabbar(out.tab) : "") +
      '<div class="toast-host"' + (out.tab ? ' data-tab="1"' : "") + ">" + (S.ui.toast ? toastHtml(S.ui.toast) : "") + "</div>" +
      (S.ui.dialog ? dialogHtml(S.ui.dialog) : "") + (S.ui.sheet ? (S.ui.sheet.name === "install" ? '<div class="scrim" data-act="sheet-close"><div class="sheet" role="dialog" aria-modal="true" aria-label="Cài đặt app"><span class="sheet__grab" aria-hidden="true"></span>' + installSheetHtml(S.ui.sheet.p, S.ui.sheet.native) + "</div></div>" : sheetHtml(S.ui.sheet)) : "");
    root.innerHTML = shell;
    var screen = root.querySelector(".screen");
    if (screen) {
      if (routeChanged) screen.classList.add("enter-" + (out.nav || "tab"));
      else if (opts.keepScroll !== false) { var sc2 = root.querySelector(".scroll"); if (sc2) sc2.scrollTop = top; }
    }
    if (routeChanged) {
      var h = root.querySelector("h1");
      if (h) { h.setAttribute("tabindex", "-1"); try { h.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      if (!opts.keepOverlay) window.scrollTo(0, 0);
    }
    lastKey = r0.raw;
    if (S.ui.dialog) { var ok = root.querySelector(".dialog__btn"); if (ok) ok.focus(); }
    document.title = out.r.parts[0] === "add" ? "Thêm giao dịch · Sổ Nhà" : "Sổ Nhà";
    current = out;
  }

  /* ---------------------------------------------------------------- actions */
  function go(h) { if (location.hash === h) render({ keepOverlay: true }); else location.hash = h; }
  function simulateSync() {
    S.syncBusy = true; render({ keepOverlay: true });
    setTimeout(function () { S.syncBusy = false; if (/^#?\/?(\?.*)?$/.test(location.hash) || location.hash === "#/") render({ keepOverlay: true }); }, 1400);
  }
  function saveDraft() {
    var d = S.draft;
    if (!(+d.amount > 0)) { toast("Nhập số tiền trước khi lưu", "error"); return; }
    var msg;
    if (d.id) {
      var t = byId(S.txs, d.id);
      t.type = d.type; t.amount = +d.amount; t.cat = d.cat; t.date = d.date; t.note = d.note.trim();
      msg = "Đã lưu thay đổi";
    } else {
      S.txs.unshift({ id: "t" + Date.now(), type: d.type, cat: d.cat, amount: +d.amount, date: d.date, note: d.note.trim(), by: S.me, created: D.TODAY + " 09:41", rule: null });
      msg = "Đã thêm " + signed(d.type, +d.amount) + " · " + cat(d.cat).name;
    }
    S.month = d.date.slice(0, 7) < MONTH_MIN ? MONTH_MIN : d.date.slice(0, 7);
    S.formKey = null;
    location.hash = "#/";
    toast(msg, "success");
    simulateSync();
  }
  function exportCsv() {
    var rows = [["Ngày", "Loại", "Danh mục", "Số tiền", "Ghi chú", "Người nhập"]].concat(S.txs.map(function (t) {
      return [t.date, t.type === "income" ? "Thu" : "Chi", cat(t.cat).name, t.amount, t.note, member(t.by).name];
    }));
    var csv = "﻿" + rows.map(function (r) { return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(","); }).join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "so-nha-2026-12-09.csv";
    document.body.appendChild(a); a.click(); a.remove();
    toast("Đã xuất " + S.txs.length + " giao dịch", "success");
  }
  // Overlays push one history entry so the Android back button / gesture closes
  // the sheet or dialog first, and only then goes back a screen.
  var skipPop = false;
  function openOverlay() { if (!S.ovPushed) { history.pushState({ ov: 1 }, ""); S.ovPushed = true; } }
  function closeOverlay() {
    S.ui.dialog = null; S.ui.sheet = null;
    if (S.ovPushed) { S.ovPushed = false; skipPop = true; history.back(); }
    render({ keepOverlay: true });
  }
  window.addEventListener("popstate", function () {
    if (skipPop) { skipPop = false; return; }
    if (S.ovPushed) { S.ovPushed = false; S.ui.dialog = null; S.ui.sheet = null; render({ keepOverlay: true }); }
  });

  var A = {
    nav: function (el) { location.hash = el.dataset.to; },
    noop: function () {},
    "month-prev": function () { if (S.month > MONTH_MIN) { S.month = shiftMonth(S.month, -1); render({ keepScroll: false }); } },
    "month-next": function () { if (S.month < MONTH_MAX) { S.month = shiftMonth(S.month, 1); render({ keepScroll: false }); } },
    key: function (el) {
      var k = el.dataset.k, d = S.draft;
      if (k === "back") d.amount = d.amount.slice(0, -1);
      else if (d.amount.length + k.length <= 11) d.amount = (d.amount + k).replace(/^0+/, "");
      patchAdd();
    },
    "add-type": function (el) { var d = S.draft; if (d.type === el.dataset.v) return; d.type = el.dataset.v; d.cat = recentCats(d.type)[0]; render(); },
    "add-cat": function (el) { S.draft.cat = el.dataset.id; if (S.ui.sheet) closeOverlay(); else render(); },
    "add-date": function (el) { S.draft.date = el.dataset.date; render(); },
    "add-save": function (el) { if (el.getAttribute("aria-disabled") === "true") { toast("Nhập số tiền trước khi lưu", "error"); return; } saveDraft(); },
    "add-close": function () { if (+S.draft.amount > 0 && !S.draft.id) { S.ui.dialog = { name: "discard" }; openOverlay(); render({ keepOverlay: true }); } else { S.formKey = null; history.length > 1 && !S.draft.id ? location.hash = "#/" : location.hash = S.draft.id ? "#/tx/" + S.draft.id : "#/"; } },
    "tx-delete": function (el) { S.ui.dialog = { name: "delete", id: el.dataset.id }; openOverlay(); render({ keepOverlay: true }); },
    dialog: function (el) { S.ui.dialog = { name: el.dataset.name }; openOverlay(); render({ keepOverlay: true }); },
    "dlg-cancel": function () { closeOverlay(); },
    "dlg-ok": function (el) {
      var d = S.ui.dialog;
      if (el.getAttribute("aria-disabled") === "true") return;
      S.ui.dialog = null;
      if (d.name === "delete") {
        var i = S.txs.findIndex(function (t) { return t.id === d.id; }), removed = S.txs.splice(i, 1)[0];
        S.undo = { tx: removed, i: i };
        location.hash = "#/";
        toast("Đã xoá giao dịch", "success", { act: "undo", label: "Hoàn tác" });
      } else if (d.name === "discard") { S.formKey = null; location.hash = "#/"; }
      else if (d.name === "signout") { location.hash = "#/login"; }
      else if (d.name === "wipe") { S.txs = []; location.hash = "#/"; toast("Đã xoá toàn bộ dữ liệu", "success"); }
    },
    undo: function () { if (S.undo) { S.txs.splice(S.undo.i, 0, S.undo.tx); S.undo = null; S.ui.toast = null; render({ keepOverlay: true }); toast("Đã hoàn tác", "success"); } },
    sheet: function (el) { S.ui.sheet = { name: el.dataset.name, id: el.dataset.id }; S.form = null; openOverlay(); render({ keepOverlay: true }); var i = root.querySelector("#limitInput"); if (i) i.focus(); },
    "sheet-close": function (el, e) { if (e.target === el) closeOverlay(); },
    "limit-add": function (el) { var f = S.form; f.limit = (+f.limit || 0) + +el.dataset.v; var i = root.querySelector("#limitInput"); i.value = group(f.limit); },
    "budget-save": function () { var f = S.form; if (!(+f.limit > 0)) { toast("Nhập hạn mức lớn hơn 0", "error"); return; } S.budgets[f.budgetFor] = +f.limit; S.form = null; closeOverlay(); toast("Đã lưu hạn mức", "success"); },
    "budget-remove": function () { delete S.budgets[S.ui.sheet.id]; S.form = null; closeOverlay(); toast("Đã bỏ hạn mức", "success"); },
    "cat-type": function (el) { S.catType = el.dataset.v; render(); },
    "cat-icon": function (el) { S.form.icon = el.dataset.v; render(); },
    "cat-color": function (el) { S.form.c = +el.dataset.v; render(); },
    "cat-hidden": function () { S.form.hidden = !S.form.hidden; render(); },
    "cat-save": function (el) {
      var f = S.form;
      if (el.getAttribute("aria-disabled") === "true") { toast("Đặt tên cho danh mục", "error"); return; }
      f.name = f.name.trim();
      if (f.id) Object.assign(byId(S.cats, f.id), f); else { f.id = "c" + Date.now(); S.cats.push(f); }
      S.catType = f.type; S.formKey = null; location.hash = "#/categories"; toast("Đã lưu danh mục", "success");
    },
    "rule-type": function (el) { S.form.type = el.dataset.v; S.form.cat = recentCats(S.form.type)[0]; render(); },
    "rule-cat": function (el) { S.form.cat = el.dataset.id; render(); },
    "rule-freq": function (el) { S.form.freq = el.dataset.v; render(); },
    "rule-on": function () { S.form.on = !S.form.on; render(); },
    "rule-toggle": function (el) { var x = byId(S.rules, el.dataset.id); x.on = !x.on; render(); },
    "rule-save": function (el) {
      var f = S.form;
      if (el.getAttribute("aria-disabled") === "true") { toast("Nhập số tiền", "error"); return; }
      f.amount = +f.amount; f.next = f.start < D.TODAY ? addDays(D.TODAY, 7) : f.start;
      if (f.id) Object.assign(byId(S.rules, f.id), f); else { f.id = "r" + Date.now(); S.rules.push(f); }
      S.formKey = null; location.hash = "#/recurring"; toast("Đã lưu khoản định kỳ", "success");
    },
    "rule-delete": function () { S.rules = S.rules.filter(function (x) { return x.id !== S.form.id; }); S.formKey = null; location.hash = "#/recurring"; toast("Đã xoá khoản định kỳ", "success"); },
    "rep-prev": function () { if (S.repMonth > MONTH_MIN) { S.repMonth = shiftMonth(S.repMonth, -1); S.repSel = null; render(); } },
    "rep-next": function () { if (S.repMonth < MONTH_MAX) { S.repMonth = shiftMonth(S.repMonth, 1); S.repSel = null; render(); } },
    "rep-span": function (el) { S.repSpan = +el.dataset.v; S.repSel = null; render(); },
    "rep-type": function (el) { S.repType = el.dataset.v; S.repSel = null; render(); },
    "rep-sel": function (el) { var i = +el.dataset.i; S.repSel = S.repSel === i ? null : i; render(); },
    "rep-bar": function (el) { S.repBarSel = el.dataset.m; render(); },
    "theme-preset": function (el) { TH.set({ preset: el.dataset.v }); },
    "theme-mode": function (el) { TH.set({ mode: el.dataset.v }); },
    "theme-reset": function () { TH.reset(); toast("Đã đặt lại màu mặc định", "success"); },
    export: function () { exportCsv(); },
    "copy-invite": function () { try { navigator.clipboard.writeText("https://somnha.app/moi/k7Qp-9XmA"); } catch (e) { /* ignore */ } toast("Đã sao chép link mời", "success"); },
    toast: function (el) { toast(el.dataset.msg, "success"); },
    login: function () { location.hash = "#/"; },
    "invite-accept": function () { location.hash = "#/onboarding/3"; },
    "onb-skip": function (el, e) { e.preventDefault(); location.hash = "#/install"; },
    "toast-retry": function () { S.ui.toast = null; render({ keepOverlay: true }); toast("Đã đồng bộ lại", "success"); },
    "install-open": function () { var p = platform(); S.ui.sheet = { name: "install", p: p, native: p === "android" && !!S.deferred }; openOverlay(); render({ keepOverlay: true }); },
    "install-close": function () { closeOverlay(); if (/install/.test(location.hash)) location.hash = "#/"; },
    "install-dismiss": function () { S.bannerDismissed = true; render({ keepOverlay: true }); },
    "install-now": function () {
      S.bannerDismissed = true;
      if (S.deferred) { S.deferred.prompt(); S.deferred.userChoice.then(function () { S.deferred = null; render({ keepOverlay: true }); }); }
      else { closeOverlay(); toast("Đang cài đặt Sổ Nhà…", "success"); }
    },
    "dev-platform": function (el) { plat = el.dataset.v; try { localStorage.setItem("fb.platform", plat); } catch (e) { /* ignore */ } render({ keepOverlay: true }); },
    "dev-offline": function () { S.forceOffline = !S.forceOffline; render({ keepOverlay: true }); },
    "dev-safe": function () { simSafe = !simSafe; try { localStorage.setItem("fb.sim", simSafe ? "1" : "0"); } catch (e) { /* ignore */ } document.documentElement.classList.toggle("sim-safe", simSafe); render({ keepOverlay: true }); }
  };

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el || !root.contains(el)) return;
    var fn = A[el.dataset.act];
    if (fn) fn(el, e);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && (S.ui.dialog || S.ui.sheet)) { closeOverlay(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches('.barg[data-act]')) { e.preventDefault(); A["rep-bar"](e.target, e); }
  });
  document.addEventListener("input", function (e) {
    var el = e.target, b = el.dataset && el.dataset.bind;
    if (!b) return;
    var path = b.split("."), val = el.value;
    if (el.dataset.money) {
      var digits = val.replace(/\D/g, "").replace(/^0+/, "").slice(0, 12);
      val = digits; el.value = digits ? group(+digits) : "";
      val = digits ? +digits : 0;
    }
    if (path.length === 2) S[path[0]][path[1]] = val; else S[path[0]] = val;
    var live = el.dataset.live;
    if (live === "cat-name") {
      var p = root.querySelector(".cat-preview__name"); if (p) p.textContent = val || "Tên danh mục";
      var sv = root.querySelector('[data-act="cat-save"]'); if (sv) sv.setAttribute("aria-disabled", String(!String(val).trim()));
    } else if (live === "wipe") {
      var okb = document.getElementById("dlgOk"); if (okb) okb.setAttribute("aria-disabled", String(String(val).trim().toUpperCase() !== "XOÁ"));
    } else if (path[0] === "form" && path[1] === "amount") {
      var rs = root.querySelector('[data-act="rule-save"]'); if (rs) rs.setAttribute("aria-disabled", String(!(+val > 0)));
    }
  });
  document.addEventListener("change", function (e) {
    var el = e.target, c = el.dataset && el.dataset.change;
    if (c === "add-date-pick" && el.value) { S.draft.date = el.value > D.TODAY ? D.TODAY : el.value; render(); }
    else if (c === "theme-custom") { TH.set({ preset: "custom", custom: el.value }); }
    else if (el.dataset && el.dataset.bind === "form.start") { S.form.start = el.value; }
  });
  document.addEventListener("input", function (e) {
    if (e.target.dataset && e.target.dataset.change === "theme-custom") TH.set({ preset: "custom", custom: e.target.value });
  });
  document.addEventListener("submit", function (e) { e.preventDefault(); });

  // theme change repaints the current screen so previews, tiles and readouts stay in sync
  TH.onChange(function () { if (current) { var a = document.activeElement; var keepFocus = a && a.id === "customColor"; render({ keepOverlay: true }); if (keepFocus) { /* native colour popup closes on re-render; acceptable in a prototype */ } } });

  window.addEventListener("hashchange", function () { S.ovPushed = false; render(); });

  // dev: ?state=error shows a sticky error toast from #/s/error
  window.addEventListener("hashchange", function () {
    if (location.hash === "#/s/error") toast("Chưa gửi được. Sẽ thử lại khi có mạng.", "error", { act: "toast-retry", label: "Thử lại" }, true);
    else if (location.hash === "#/s/toast") toast("Đã thêm −45.000 ₫ · Cà phê", "success");
  });
  render();
  if (location.hash === "#/s/error") toast("Chưa gửi được. Sẽ thử lại khi có mạng.", "error", { act: "toast-retry", label: "Thử lại" }, true);
  if (location.hash === "#/s/toast") toast("Đã thêm −45.000 ₫ · Cà phê", "success");
})();
