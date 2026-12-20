const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(file, dependencies) {
  const source = fs.readFileSync(require.resolve("../src/" + file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => dependencies[name] ?? {});
  return exports;
}

test("Tính tiền đơn báo giá, cọc, hoàn tiền và thanh toán chờ xác nhận", () => {
  const { customerAmounts } = load("services/customerDashboard.service.ts", {});
  const order = { status: "completed", paymentStatus: "paid", inspectionRequired: true,
    pricing: { totalPaidAmount: 50000, promotionDiscountAmount: 2000, voucherDiscountAmount: 3000 } };
  assert.deepEqual(customerAmounts(order, 300000, 20000), { spent: 280000, saved: 5000 });
  assert.equal(customerAmounts({ ...order, paymentStatus: "partially_paid" }, 300000, 0).spent, 50000);
  assert.equal(customerAmounts({ ...order, inspectionRequired: false }, undefined, 90000).spent, 0);
  for (const changes of [{ paymentStatus: "unpaid" }, { paymentStatus: "refunded" }, { status: "cancelled" }]) {
    assert.deepEqual(customerAmounts({ ...order, ...changes }, 300000, 0), { spent: 0, saved: 0 });
  }
});

test("Chỉ truy vấn đơn chưa xóa của chính khách hàng", async () => {
  const Order = { find(filter) {
    assert.deepEqual(filter, { customerId: "khach", isDeleted: false });
    return { sort() { return this; }, select() { return this; }, lean: async () => [] };
  } };
  const { loadCustomerDashboard } = load("services/customerDashboard.service.ts", { "../models/order.model": { Order } });
  assert.deepEqual(await loadCustomerDashboard("khach"), []);
});

test("Tổng quan cá nhân chỉ cho phép vai trò khách hàng sau xác thực", () => {
  const routes = new Map();
  const middleware = [];
  const authMiddleware = () => {};
  load("routes/dashboard.routes.ts", {
    express: { Router: () => ({
      use: fn => middleware.push(fn),
      get: (path, ...handlers) => routes.set(path, handlers),
      patch() {},
    }) },
    "../middlewares/auth.middleware": { authMiddleware },
    "../middlewares/role.middleware": load("middlewares/role.middleware.ts", {}),
  });
  assert.equal(middleware[0], authMiddleware);
  const [guard] = routes.get("/customer");
  for (const role of ["CUSTOMER", "PROVIDER", "ADMIN", undefined]) {
    let allowed = false;
    const response = { status(code) { assert.equal(code, 403); return this; }, json() {} };
    guard({ user: role && { role }, query: { role: "CUSTOMER" } }, response, () => { allowed = true; });
    assert.equal(allowed, role === "CUSTOMER");
  }
});
