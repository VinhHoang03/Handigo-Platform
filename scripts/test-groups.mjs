import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const backend = "handigo-backend";
const web = "handigo-web";
const app = "handigo-app";

function files(project, folder, pattern) {
  const cwd = join(root, project);
  return readdirSync(join(cwd, folder), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && pattern.test(entry.name))
    .map(entry => relative(cwd, join(entry.parentPath ?? entry.path, entry.name)).replaceAll("\\", "/"))
    .sort();
}

const special = /\.(browser|integration)\.test\.cjs$/;
const local = project => files(project, "tests", /\.test\.cjs$/).filter(file => !special.test(file));
const groups = {
  backend: [backend, local(backend)],
  web: [web, [...local(web), "tests/payosQr.cjs"]],
  scripts: [".", [...files(".", "scripts", /\.test\.mjs$/),
    "handigo-backend/data/service-content-2026-10-06/test-mongosh.cjs"]],
  // Chỉ chạy các tiện ích đã kiểm tra để tránh chạy nhầm script ghi dữ liệu.
  legacy: [backend, [
    "testAdminAIAutomaticBacklog.cjs", "testAdminAIProviderReview.cjs",
    "testMergeDuplicateConversations.cjs", "testOrderWorkflowAdjustments.ts",
    "testQuotationWalletPayment.cjs", "testUnusedRewardVouchers.ts",
  ].map(file => "src/scripts/" + file)],
  integration: [backend, files(backend, "tests", /\.integration\.test\.cjs$/)],
  browser: [web, files(web, "tests", /(?:\.browser\.(cjs|mjs)|^agent-booking-web\.mjs|^payosQrBrowser\.mjs)$/)],
  app: [app, files(app, "test", /_test\.dart$/)],
  smoke: [app, files(app, "test", /_smoke\.dart$/)],
  "admin-browser": [backend, files(backend, "tests", /\.browser\.test\.cjs$/)],
  "time-wheel": [web, ["tests/booking-time-wheel.mjs"]],
  "real-api": [web, files(web, "tests/e2e", /\.spec\.ts$/)],
};

// Các kịch bản cần máy chủ thật hoặc Playwright bên ngoài chỉ được liệt kê.
const defaults = ["backend", "web", "scripts", "legacy"];
const targets = {
  node: defaults,
  all: [...defaults, "app", "smoke", "integration", "browser"],
  ...Object.fromEntries([...defaults, "app", "smoke", "integration", "browser"].map(key => [key, [key]])),
};

// Tập con chạy nhanh, không cộng lặp các tệp này khi kiểm kê hoặc chạy toàn bộ.
const unit = [
  "handigo-backend/tests/booking-hours.test.cjs",
  "handigo-backend/tests/order-reschedule-policy.test.cjs",
  "handigo-web/tests/customer-dashboard.test.cjs",
  "handigo-web/tests/chart-preferences.test.cjs",
];

export { root, backend, groups, defaults, targets, unit };
