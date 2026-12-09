/* Sample data for the prototype. Fictional. "Today" is pinned so screenshots are stable. */
(function (root) {
  "use strict";

  var TODAY = "2026-12-09";

  var members = [
    { id: "m1", name: "Minh", role: "Chủ hộ", initial: "M", tone: 1 },
    { id: "m2", name: "Lan", role: "Vợ", initial: "L", tone: 2 }
  ];

  // c = colour slot 1..10 (maps to --cat-N)
  var categories = [
    { id: "e_food", type: "expense", name: "Ăn uống", icon: "utensils", c: 1, hidden: false },
    { id: "e_groc", type: "expense", name: "Đi chợ", icon: "cart", c: 4, hidden: false },
    { id: "e_cafe", type: "expense", name: "Cà phê", icon: "coffee", c: 2, hidden: false },
    { id: "e_trans", type: "expense", name: "Đi lại", icon: "car", c: 6, hidden: false },
    { id: "e_home", type: "expense", name: "Nhà cửa", icon: "home", c: 7, hidden: false },
    { id: "e_util", type: "expense", name: "Điện nước", icon: "bolt", c: 3, hidden: false },
    { id: "e_kids", type: "expense", name: "Con cái", icon: "baby", c: 9, hidden: false },
    { id: "e_shop", type: "expense", name: "Mua sắm", icon: "bag", c: 8, hidden: false },
    { id: "e_health", type: "expense", name: "Sức khoẻ", icon: "heart", c: 5, hidden: false },
    { id: "e_fun", type: "expense", name: "Giải trí", icon: "film", c: 7, hidden: false },
    { id: "e_gift", type: "expense", name: "Quà tặng", icon: "gift", c: 9, hidden: false },
    { id: "e_edu", type: "expense", name: "Học tập", icon: "book", c: 6, hidden: false },
    { id: "e_travel", type: "expense", name: "Du lịch", icon: "plane", c: 5, hidden: true },
    { id: "e_other", type: "expense", name: "Khác", icon: "dots", c: 10, hidden: false },
    { id: "i_salary", type: "income", name: "Lương", icon: "wallet", c: 6, hidden: false },
    { id: "i_bonus", type: "income", name: "Thưởng", icon: "sparkle", c: 2, hidden: false },
    { id: "i_sell", type: "income", name: "Bán hàng", icon: "tag", c: 5, hidden: false },
    { id: "i_interest", type: "income", name: "Lãi tiết kiệm", icon: "trend", c: 4, hidden: false },
    { id: "i_other", type: "income", name: "Thu khác", icon: "dots", c: 10, hidden: false }
  ];

  var n = 0;
  function tx(type, cat, amount, date, note, by, extra) {
    n += 1;
    return Object.assign({ id: "t" + n, type: type, cat: cat, amount: amount, date: date, note: note, by: by, created: date + " 08:" + (10 + n % 50), rule: null }, extra || {});
  }

  var txs = [
    tx("expense", "e_cafe", 45000, "2026-12-09", "Cà phê sáng", "m1"),
    tx("expense", "e_groc", 320000, "2026-12-09", "Siêu thị Bách Hoá Xanh", "m2"),
    tx("expense", "e_food", 85000, "2026-12-09", "Phở bò", "m1"),
    tx("expense", "e_trans", 60000, "2026-12-08", "Grab đi làm", "m1"),
    tx("expense", "e_kids", 450000, "2026-12-08", "Sữa cho bé", "m2"),
    tx("expense", "e_food", 210000, "2026-12-07", "Ăn tối cuối tuần", "m2"),
    tx("expense", "e_fun", 180000, "2026-12-07", "Xem phim", "m1"),
    tx("expense", "e_groc", 540000, "2026-12-06", "Chợ cuối tuần", "m2"),
    tx("expense", "e_health", 125000, "2026-12-06", "Thuốc cảm", "m2"),
    tx("income", "i_salary", 25000000, "2026-12-05", "Lương tháng 12", "m1"),
    tx("income", "i_salary", 14000000, "2026-12-05", "Lương tháng 12", "m2"),
    tx("expense", "e_util", 1180000, "2026-12-05", "Tiền điện", "m1"),
    tx("income", "i_bonus", 2000000, "2026-12-04", "Thưởng dự án", "m1"),
    tx("expense", "e_shop", 890000, "2026-12-03", "Áo khoác", "m2"),
    tx("expense", "e_trans", 70000, "2026-12-03", "Đổ xăng", "m1", { rule: "r6" }),
    tx("expense", "e_gift", 500000, "2026-12-02", "Mừng cưới", "m1"),
    tx("expense", "e_cafe", 55000, "2026-12-02", "", "m2"),
    tx("expense", "e_home", 8500000, "2026-12-01", "Tiền nhà tháng 12", "m1", { rule: "r1" }),
    tx("expense", "e_util", 250000, "2026-12-01", "Internet FPT", "m2", { rule: "r2" }),

    // November (so the month switcher and reports have history)
    tx("income", "i_salary", 25000000, "2026-11-05", "Lương tháng 11", "m1"),
    tx("income", "i_salary", 14000000, "2026-11-05", "Lương tháng 11", "m2"),
    tx("income", "i_interest", 350000, "2026-11-20", "Lãi tiết kiệm", "m1", { rule: "r4" }),
    tx("expense", "e_home", 8500000, "2026-11-01", "Tiền nhà tháng 11", "m1", { rule: "r1" }),
    tx("expense", "e_util", 1420000, "2026-11-06", "Tiền điện + nước", "m1"),
    tx("expense", "e_groc", 2650000, "2026-11-15", "Đi chợ cả tháng", "m2"),
    tx("expense", "e_food", 1900000, "2026-11-18", "Ăn ngoài", "m1"),
    tx("expense", "e_kids", 2100000, "2026-11-10", "Sữa, tã, học phí", "m2"),
    tx("expense", "e_edu", 1800000, "2026-11-15", "Học tiếng Anh", "m2", { rule: "r3" }),
    tx("expense", "e_trans", 640000, "2026-11-22", "Xăng + Grab", "m1"),
    tx("expense", "e_shop", 1250000, "2026-11-25", "Mua sắm Black Friday", "m2"),
    tx("expense", "e_cafe", 310000, "2026-11-28", "Cà phê", "m1")
  ];

  // [income, expense] for months without a full sample list
  var history = {
    "2026-07": [38000000, 21500000],
    "2026-08": [39200000, 23800000],
    "2026-09": [38000000, 19600000],
    "2026-10": [41500000, 26400000]
  };

  // per-category monthly limit (VND)
  var budgets = {
    e_groc: 1000000,
    e_cafe: 90000,
    e_kids: 500000,
    e_food: 3000000,
    e_trans: 600000,
    e_fun: 400000,
    e_shop: 1500000
  };

  // frequency: week | month | year. next = next run date.
  var rules = [
    { id: "r1", type: "expense", cat: "e_home", amount: 8500000, note: "Tiền nhà", freq: "month", start: "2026-01-01", next: "2027-01-01", on: true },
    { id: "r2", type: "expense", cat: "e_util", amount: 250000, note: "Internet FPT", freq: "month", start: "2026-01-01", next: "2027-01-01", on: true },
    { id: "r3", type: "expense", cat: "e_edu", amount: 1800000, note: "Học tiếng Anh", freq: "month", start: "2026-03-15", next: "2026-12-15", on: true },
    { id: "r4", type: "income", cat: "i_interest", amount: 350000, note: "Lãi tiết kiệm", freq: "month", start: "2026-02-20", next: "2026-12-20", on: true },
    { id: "r6", type: "expense", cat: "e_trans", amount: 70000, note: "Đổ xăng", freq: "week", start: "2026-06-06", next: "2026-12-12", on: true },
    { id: "r5", type: "expense", cat: "e_health", amount: 4200000, note: "Bảo hiểm sức khoẻ", freq: "year", start: "2026-03-12", next: "2027-03-12", on: false }
  ];

  root.FBData = { TODAY: TODAY, members: members, categories: categories, txs: txs, history: history, budgets: budgets, rules: rules };
})(window);
