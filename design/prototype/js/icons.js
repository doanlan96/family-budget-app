/* Inline SVG icon set (24x24, 1.75 stroke, currentColor). No external assets. */
(function (root) {
  "use strict";
  var P = function (d) { return '<path d="' + d + '"/>'; };
  var C = function (cx, cy, r) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>'; };
  var F = function (cx, cy, r) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="currentColor" stroke="none"/>'; };
  var R = function (x, y, w, h, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '"/>'; };

  var ICONS = {
    plus: P("M12 5v14M5 12h14"),
    minus: P("M5 12h14"),
    close: P("M6 6l12 12M18 6L6 18"),
    check: P("M5 12.5l4.5 4.5L19 7.5"),
    chevL: P("M15 5l-7 7 7 7"),
    chevR: P("M9 5l7 7-7 7"),
    chevD: P("M5 9l7 7 7-7"),
    backspace: P("M10 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9l-6-6 6-6z") + P("M12.5 10l4 4M16.5 10l-4 4"),
    calendar: R(4, 4.5, 16, 15.5, 2.5) + P("M4 10h16M8.5 3v3M15.5 3v3"),
    chart: P("M5 20V11M12 20V5M19 20v-7"),
    target: C(12, 12, 9) + C(12, 12, 5) + C(12, 12, 1),
    sliders: P("M4 7h9M17 7h3M4 17h3M11 17h9") + C(15, 7, 2) + C(9, 17, 2),
    utensils: P("M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 1.5-3 4-3 7 0 2 1 3 3 3v8"),
    cart: C(9, 20, 1.3) + C(18, 20, 1.3) + P("M3 4h2.5l2.2 11h10.3l2-8H6.5"),
    home: P("M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1v-9z"),
    bolt: P("M13 3L5 14h6l-1 7 8-11h-6l1-7z"),
    car: P("M3.5 16.5v-4l2-5.5h13l2 5.5v4z M3.5 12.5h17") + C(7.5, 16.5, 1.2) + C(16.5, 16.5, 1.2),
    coffee: P("M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8z M16 10h2a2.5 2.5 0 0 1 0 5h-2 M8 3v2M12 3v2"),
    heart: P("M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"),
    baby: C(12, 12, 9) + P("M8.5 14a4.5 4.5 0 0 0 7 0") + F(9, 10, 0.9) + F(15, 10, 0.9),
    bag: P("M5 8h14l-1 12H6L5 8z M9 8V6a3 3 0 0 1 6 0v2"),
    film: R(3, 5, 18, 14, 2.5) + P("M8 5v14M16 5v14M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5"),
    gift: R(3, 8, 18, 4, 1) + R(5, 12, 14, 8, 1) + P("M12 8v12M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0"),
    book: P("M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z M5 17a3 3 0 0 1 3-3h10"),
    moreV: F(12, 5.5, 1.5) + F(12, 12, 1.5) + F(12, 18.5, 1.5),
    phone: R(7, 2.5, 10, 19, 2.5) + P("M11 18.5h2"),
    dots: F(6, 12, 1.4) + F(12, 12, 1.4) + F(18, 12, 1.4),
    wallet: P("M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3 M4 7.5V17a2 2 0 0 0 2 2h13V8H6.5A2.5 2.5 0 0 1 4 7.5z") + F(16, 13.5, 1),
    sparkle: P("M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z M18.5 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"),
    tag: P("M3 12V4h8l10 10-8 8L3 12z") + C(7.5, 8.5, 1.2),
    trend: P("M3 17l6-6 4 4 8-8M15 7h6v6"),
    plane: P("M3 11l18-7-5 17-4-7-9-3z M12 14l4-5"),
    shirt: P("M8 4l-5 3 2.5 4L8 10v10h8V10l2.5 1L21 7l-5-3a4 4 0 0 1-8 0z"),
    repeat: P("M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"),
    trash: P("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"),
    edit: P("M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4"),
    eye: P("M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z") + C(12, 12, 3),
    eyeOff: P("M3 3l18 18M10.6 6.2A9 9 0 0 1 12 6c5 0 8.5 4 9.5 6-.5 1-1.5 2.6-3 3.9M6.5 7.5C4.6 8.9 3.3 10.7 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.8-.3 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2"),
    user: C(12, 8, 4) + P("M4 20a8 8 0 0 1 16 0"),
    users: C(9, 8, 3.5) + P("M2.5 19a6.5 6.5 0 0 1 13 0") + C(17, 9, 2.5) + P("M16 14.2a5.5 5.5 0 0 1 5.5 4.8"),
    link: P("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"),
    download: P("M12 4v11M7 11l5 5 5-5M4 20h16"),
    palette: P("M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z") + F(7.5, 11, 1) + F(10, 7, 1) + F(15, 7, 1),
    moon: P("M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"),
    wifiOff: P("M3 3l18 18M8.5 15a5 5 0 0 1 7 0M5 11.5a10 10 0 0 1 4-2.4M19 11.5a10 10 0 0 0-5-2.9M2 8.5a14 14 0 0 1 4-2.6M22 8.5a14 14 0 0 0-9.5-4") + F(12, 19, 1),
    sync: P("M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5"),
    alert: P("M12 3l10 18H2L12 3z M12 10v5") + F(12, 18, 0.9),
    info: C(12, 12, 9) + P("M12 11v5") + F(12, 8, 0.9),
    down: P("M12 5v14M6 13l6 6 6-6"),
    arrowUp: P("M7 17L17 7M8 7h9v9"),
    arrowDown: P("M17 7L7 17M16 17H7V8"),
    logout: P("M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9"),
    share: P("M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"),
    copy: R(9, 9, 11, 11, 2) + P("M5 15V6a2 2 0 0 1 2-2h8"),
    mail: R(3, 5, 18, 14, 2.5) + P("M3 7l9 6 9-6"),
    lock: R(5, 11, 14, 9, 2.5) + P("M8 11V8a4 4 0 0 1 8 0v3"),
    plusSquare: R(3, 3, 18, 18, 4) + P("M12 8v8M8 12h8"),
    note: R(5, 4, 14, 16, 2) + P("M9 9h6M9 13h6M9 17h3"),
    clock: C(12, 12, 9) + P("M12 7v5l3 2"),
    shield: P("M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z M9 12l2 2 4-4")
  };

  // categories can pick these (order = picker order)
  var PICKABLE = ["utensils", "cart", "home", "bolt", "car", "coffee", "heart", "baby", "bag", "film", "gift", "book", "plane", "shirt", "wallet", "sparkle", "tag", "trend", "repeat", "dots"];

  root.FBIcons = {
    PICKABLE: PICKABLE,
    svg: function (name, cls) {
      var inner = ICONS[name] || ICONS.dots;
      return '<svg class="icon' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + inner + "</svg>";
    }
  };
})(window);
