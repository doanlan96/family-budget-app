/* Theme engine. Loaded synchronously in <head> so the right theme is on <html>
   before first paint (no flash). Persists to localStorage key "fb.theme". */
(function (root) {
  "use strict";
  var KEY = "fb.theme";
  var C = root.FBColor;
  var PRESETS = [
    { id: "ocean", name: "Xanh biển" },
    { id: "forest", name: "Xanh lá" },
    { id: "violet", name: "Tím" },
    { id: "orange", name: "Cam" },
    { id: "rose", name: "Hồng" },
    { id: "slate", name: "Xám than" }
  ];
  var ACCENT_VARS = ["--accent", "--on-accent", "--accent-text", "--accent-soft"];
  var DEFAULT = { preset: "ocean", mode: "auto", custom: "#0b6b86" };
  var mq = root.matchMedia ? root.matchMedia("(prefers-color-scheme: dark)") : null;
  var listeners = [];
  var state = load();

  function load() {
    try {
      var s = JSON.parse(root.localStorage.getItem(KEY));
      if (s && typeof s === "object") return Object.assign({}, DEFAULT, s);
    } catch (e) { /* ignore */ }
    return Object.assign({}, DEFAULT);
  }
  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }
  function scheme() {
    if (state.mode === "light" || state.mode === "dark") return state.mode;
    return mq && mq.matches ? "dark" : "light";
  }

  function apply() {
    var el = root.document.documentElement;
    var sch = scheme();
    el.setAttribute("data-scheme", sch);
    el.setAttribute("data-preset", state.preset);
    // clear previous custom overrides, then re-derive when needed
    ACCENT_VARS.forEach(function (v) { el.style.removeProperty(v); });
    var info = null;
    if (state.preset === "custom") {
      var cs = root.getComputedStyle(el);
      var surfaces = { bg: cs.getPropertyValue("--bg").trim(), surface: cs.getPropertyValue("--surface").trim() };
      info = C.deriveAccent(state.custom, sch, surfaces);
      el.style.setProperty("--accent", info.accent);
      el.style.setProperty("--on-accent", info.onAccent);
      el.style.setProperty("--accent-text", info.accentText);
      el.style.setProperty("--accent-soft", info.accentSoft);
    }
    // Keep ONE theme-color meta in sync (the media-query variants in index.html are
    // only the pre-JS fallback; they are removed so the chosen theme always wins).
    var metas = root.document.querySelectorAll('meta[name="theme-color"]');
    for (var m = 1; m < metas.length; m++) metas[m].remove();
    if (metas[0]) {
      metas[0].removeAttribute("media");
      metas[0].setAttribute("content", root.getComputedStyle(el).getPropertyValue("--bg").trim() || "#f1f6f8");
    }
    listeners.forEach(function (fn) { fn(state, info); });
  }

  function set(patch) {
    Object.assign(state, patch);
    save();
    apply();
  }
  function onChange(fn) { listeners.push(fn); }
  if (mq) {
    mq.addEventListener("change", function () { if (state.mode === "auto") apply(); });
  }
  apply();

  root.FBTheme = {
    PRESETS: PRESETS,
    get: function () { return Object.assign({}, state); },
    scheme: scheme,
    set: set,
    reset: function () { state = Object.assign({}, DEFAULT); save(); apply(); },
    onChange: onChange,
    derived: function () { // derived accent info for the current custom colour (for the UI readout)
      if (state.preset !== "custom") return null;
      var el = root.document.documentElement, cs = root.getComputedStyle(el);
      return {
        accent: cs.getPropertyValue("--accent").trim(),
        onAccent: cs.getPropertyValue("--on-accent").trim(),
        accentText: cs.getPropertyValue("--accent-text").trim(),
        bg: cs.getPropertyValue("--bg").trim()
      };
    }
  };
})(window);
