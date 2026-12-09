/* Colour maths shared by the prototype (theme.js) and the contrast checker
   (design/tools/contrast.mjs). Pure functions, no DOM. */
(function (root) {
  "use strict";

  function hexToRgb(hex) {
    var h = String(hex).replace("#", "").trim();
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHex(rgb) {
    return "#" + rgb.map(function (v) {
      var s = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return s.length === 1 ? "0" + s : s;
    }).join("");
  }
  // WCAG 2.x relative luminance
  function luminance(hex) {
    var c = hexToRgb(hex).map(function (v) {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }
  function rgbToHsl(rgb) {
    var r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(hsl) {
    var h = hsl[0], s = hsl[1], l = hsl[2];
    if (s === 0) return [l * 255, l * 255, l * 255];
    function f(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
  }
  function mix(a, b, t) { // t = share of a
    var x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex([0, 1, 2].map(function (i) { return x[i] * t + y[i] * (1 - t); }));
  }
  // Move lightness one step at a time (toward dir = -1 darker / +1 lighter)
  // until ok(hex) holds. Returns the first hex that passes, or the last tried.
  function shiftUntil(hex, dir, ok) {
    var hsl = rgbToHsl(hexToRgb(hex)), cur = hex, i;
    for (i = 0; i < 100 && !ok(cur); i++) {
      hsl[2] = Math.max(0, Math.min(1, hsl[2] + dir * 0.01));
      cur = rgbToHex(hslToRgb(hsl));
    }
    return cur;
  }

  var DARK_INK = "#10151c";
  var WHITE = "#ffffff";

  // surfaces = { bg, surface } of the current scheme
  // Returns the five accent roles for a user-picked colour.
  function deriveAccent(hex, scheme, surfaces) {
    var dir = scheme === "dark" ? 1 : -1;
    // 1. fill must separate from the page by >= 3:1 (WCAG 1.4.11)
    var accent = shiftUntil(hex, dir, function (c) { return contrast(c, surfaces.bg) >= 3; });
    // 2. text on the fill: whichever of white / ink is stronger. Mid-tones can leave
    //    both just under 4.5:1, so nudge the fill further in the same direction
    //    (darker on light, lighter on dark) until one of them reaches AA.
    accent = shiftUntil(accent, dir, function (c) { return Math.max(contrast(c, WHITE), contrast(c, DARK_INK)) >= 4.5; });
    var onAccent = contrast(accent, WHITE) >= contrast(accent, DARK_INK) ? WHITE : DARK_INK;
    // 3. tinted background for selected items
    var soft = mix(accent, surfaces.surface, scheme === "dark" ? 0.22 : 0.14);
    // 4. accent used as text/icon: must reach 4.5:1 on bg, surface and soft
    var accentText = shiftUntil(accent, dir, function (c) {
      return contrast(c, surfaces.bg) >= 4.5 && contrast(c, surfaces.surface) >= 4.5 && contrast(c, soft) >= 4.5;
    });
    return { accent: accent, onAccent: onAccent, accentText: accentText, accentSoft: soft };
  }

  var api = {
    hexToRgb: hexToRgb, rgbToHex: rgbToHex, luminance: luminance, contrast: contrast,
    rgbToHsl: rgbToHsl, hslToRgb: hslToRgb, mix: mix, deriveAccent: deriveAccent,
    DARK_INK: DARK_INK, WHITE: WHITE
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FBColor = api;
})(typeof window !== "undefined" ? window : globalThis);
