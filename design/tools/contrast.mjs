// Contrast checker for the design tokens. Run: node design/tools/contrast.mjs
// Reads src/styles/_tokens.scss (the app tokens, single source of truth), so the numbers always match.
// Writes a Markdown report to stdout; exits 1 if any AA pair fails.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, "../../src/styles/_tokens.scss"), "utf8");
const require = createRequire(import.meta.url);
const C = require(path.join(here, "../prototype/js/color.js"));

// --- parse "selector { --a: #fff; ... }" blocks into { selector: {var: value} }
function blocks(src) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  src = src.replace(/\/\*[\s\S]*?\*\//g, "");
  while ((m = re.exec(src))) {
    const vars = {};
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[d[1]] = d[2].trim();
    out.push({ sel: m[1].trim().split(",").map((s) => s.trim()), vars });
  }
  return out;
}
const all = blocks(css);
function tokensFor(preset, scheme) {
  const t = {};
  for (const b of all) {
    for (const s of b.sel) {
      const isRoot = s === ":root";
      const isScheme = s === `[data-scheme="${scheme}"]`;
      const isPreset = s === `[data-preset="${preset}"][data-scheme="${scheme}"]`;
      // :root holds the light defaults + the ocean-light preset
      if ((isRoot && scheme === "light") || isScheme || isPreset) Object.assign(t, b.vars);
    }
  }
  return t;
}

const PRESETS = ["ocean", "forest", "violet", "orange", "rose", "slate"];
const rows = [];
let fails = 0;
function check(theme, label, fg, bg, min) {
  const r = C.contrast(fg, bg);
  const ok = r >= min;
  if (!ok) fails++;
  rows.push({ theme, label, fg, bg, r, min, ok });
}

for (const preset of PRESETS) {
  for (const scheme of ["light", "dark"]) {
    const t = tokensFor(preset, scheme);
    const th = `${preset}/${scheme}`;
    // body text (AA 4.5)
    for (const surf of ["bg", "surface", "surface-2"]) {
      check(th, `text on ${surf}`, t["--text"], t[`--${surf}`], 4.5);
      check(th, `text-2 on ${surf}`, t["--text-2"], t[`--${surf}`], 4.5);
      check(th, `text-3 on ${surf}`, t["--text-3"], t[`--${surf}`], 4.5);
    }
    check(th, "on-accent on accent (button text)", t["--on-accent"], t["--accent"], 4.5);
    for (const surf of ["bg", "surface", "accent-soft"]) check(th, `accent-text on ${surf}`, t["--accent-text"], t[`--${surf}`], 4.5);
    check(th, "text on accent-soft", t["--text"], t["--accent-soft"], 4.5);
    // money semantics as text
    for (const k of ["income", "expense"]) {
      for (const surf of ["bg", "surface"]) check(th, `${k} on ${surf}`, t[`--${k}`], t[`--${surf}`], 4.5);
      check(th, `${k} on ${k}-soft`, t[`--${k}`], t[`--${k}-soft`], 4.5);
    }
    check(th, "warning-text on warning-soft (hint)", t["--warning-text"], t["--warning-soft"], 4.5);
    check(th, "warning-text on bg (banner/pct)", t["--warning-text"], t["--bg"], 4.5);
    check(th, "warning-text on surface", t["--warning-text"], t["--surface"], 4.5);
    check(th, "danger on danger-soft (alert/hint/toast)", t["--danger"], t["--danger-soft"], 4.5);
    check(th, "danger on surface", t["--danger"], t["--surface"], 4.5);
    check(th, "bg on text (inverse toast)", t["--bg"], t["--text"], 4.5);
    check(th, "surface on danger (destructive dialog button)", t["--surface"], t["--danger"], 4.5);
    // non-text UI (3:1)
    check(th, "border-strong on surface (inputs, chips)", t["--border-strong"], t["--surface"], 3);
    check(th, "border-strong on bg", t["--border-strong"], t["--bg"], 3);
    check(th, "accent on bg (fill vs page)", t["--accent"], t["--bg"], 3);
    check(th, "accent on surface-2 (progress fill vs track)", t["--accent"], t["--surface-2"], 3);
    check(th, "warning on surface-2 (progress fill)", t["--warning"], t["--surface-2"], 3);
    check(th, "danger on surface-2 (progress fill)", t["--danger"], t["--surface-2"], 3);
    check(th, "warning on surface", t["--warning"], t["--surface"], 3);
    check(th, "income on income-soft (split bar edge)", t["--income"], t["--income-soft"], 3);
    check(th, "surface (switch knob) on border-strong (switch off)", t["--surface"], t["--border-strong"], 3);
    check(th, "surface (switch knob) on accent (switch on)", t["--surface"], t["--accent"], 3);
    // category palette: icon glyph on fill, fill on surface (donut)
    for (let i = 1; i <= 10; i++) {
      check(th, `cat-${i}: glyph on fill`, t["--on-cat"], t[`--cat-${i}`], 3);
      check(th, `cat-${i}: fill on surface`, t[`--cat-${i}`], t["--surface"], 3);
    }
  }
}

// Colour-blind separation of income vs expense (Machado 2009, severity 1.0).
const SIM = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
};
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v) => { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); };
function simulate(hex, m) {
  const c = C.hexToRgb(hex).map(lin);
  return C.rgbToHex(m.map((row) => gam(row[0] * c[0] + row[1] * c[1] + row[2] * c[2])));
}
function lab(hex) { // sRGB -> CIELAB (D65)
  const [r, g, b] = C.hexToRgb(hex).map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const dE = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const cvd = [];
for (const scheme of ["light", "dark"]) {
  const t = tokensFor("ocean", scheme);
  const row = { scheme, normal: dE(t["--income"], t["--expense"]) };
  for (const [n, m] of Object.entries(SIM)) row[n] = dE(simulate(t["--income"], m), simulate(t["--expense"], m));
  row.lum = C.contrast(t["--income"], t["--expense"]);
  cvd.push(row);
}

// Custom accent: stress test the derivation with awkward colours.
const customSamples = ["#ffd60a", "#ffffff", "#000000", "#00ff00", "#ff00ff", "#1a237e", "#8bc34a", "#e91e63", "#795548", "#ff5722", "#9e9e9e", "#00bcd4"];
const surfaces = { light: { bg: "#f4f5f6", surface: "#ffffff" }, dark: { bg: "#0f1114", surface: "#181b1f" } };
const custom = [];
for (const hex of customSamples) {
  for (const scheme of ["light", "dark"]) {
    const d = C.deriveAccent(hex, scheme, surfaces[scheme]);
    const s = surfaces[scheme];
    const r = {
      hex, scheme, accent: d.accent, onAccent: d.onAccent, accentText: d.accentText,
      btn: C.contrast(d.onAccent, d.accent), fillVsBg: C.contrast(d.accent, s.bg),
      textBg: C.contrast(d.accentText, s.bg), textSurface: C.contrast(d.accentText, s.surface), textSoft: C.contrast(d.accentText, d.accentSoft)
    };
    r.ok = r.btn >= 4.5 && r.fillVsBg >= 3 && r.textBg >= 4.5 && r.textSurface >= 4.5 && r.textSoft >= 4.5;
    if (!r.ok) fails++;
    custom.push(r);
  }
}

// ---- report
const f = (n) => n.toFixed(2);
const out = [];
out.push(`# Contrast report (generated)\n`);
const failing = rows.filter((r) => !r.ok);
out.push(`Pairs checked: ${rows.length}. Failing: ${failing.length}.\n`);
if (failing.length) {
  out.push("## Failing pairs\n", "| Theme | Pair | fg | bg | ratio | needs |", "|---|---|---|---|---|---|");
  for (const r of failing) out.push(`| ${r.theme} | ${r.label} | ${r.fg} | ${r.bg} | ${f(r.r)} | ${r.min} |`);
  out.push("");
}
out.push("## Minimum ratio per pair, across all 12 theme variants\n", "| Pair | worst variant | min ratio | needs |", "|---|---|---|---|");
const byLabel = {};
for (const r of rows) {
  const key = r.label.replace(/^cat-\d+: /, "cat: ");
  if (!byLabel[key] || r.r < byLabel[key].r) byLabel[key] = r;
}
for (const [k, r] of Object.entries(byLabel)) out.push(`| ${k} | ${r.theme} | ${f(r.r)} | ${r.min} |`);
out.push("", "## Per preset: key pairs\n", "| Variant | text/bg | text-3/surface | on-accent/accent | accent-text/surface | accent/bg | income/surface | expense/surface |", "|---|---|---|---|---|---|---|---|");
for (const preset of PRESETS) for (const scheme of ["light", "dark"]) {
  const t = tokensFor(preset, scheme), c = (a, b) => f(C.contrast(t[a], t[b]));
  out.push(`| ${preset}/${scheme} | ${c("--text", "--bg")} | ${c("--text-3", "--surface")} | ${c("--on-accent", "--accent")} | ${c("--accent-text", "--surface")} | ${c("--accent", "--bg")} | ${c("--income", "--surface")} | ${c("--expense", "--surface")} |`);
}
out.push("", "## Income vs expense under colour blindness (CIE76 deltaE, >= 20 is easy to tell apart)\n", "| Scheme | normal | protanopia | deuteranopia | tritanopia | luminance ratio |", "|---|---|---|---|---|---|");
for (const r of cvd) out.push(`| ${r.scheme} | ${f(r.normal)} | ${f(r.protanopia)} | ${f(r.deuteranopia)} | ${f(r.tritanopia)} | ${f(r.lum)} |`);
out.push("", "## Custom accent derivation (12 stress colours x 2 schemes)\n", "| Picked | Scheme | accent | on-accent | accent-text | button text | fill/bg | text/bg | text/surface | text/soft | ok |", "|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of custom) out.push(`| ${r.hex} | ${r.scheme} | ${r.accent} | ${r.onAccent} | ${r.accentText} | ${f(r.btn)} | ${f(r.fillVsBg)} | ${f(r.textBg)} | ${f(r.textSurface)} | ${f(r.textSoft)} | ${r.ok ? "yes" : "NO"} |`);
console.log(out.join("\n"));
process.exit(fails ? 1 : 0);
