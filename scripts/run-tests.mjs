import { spawnSync } from "node:child_process";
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

function run(project, command, args) {
  const result = spawnSync(command, args, {
    cwd: join(root, project), stdio: "inherit", windowsHide: true,
    env: { ...process.env, NODE_ENV: "test" },
  });
  if (result.error) console.error("Không thể chạy kiểm thử", result.error.message);
  if (result.signal) throw new Error("Kiểm thử bị ngắt bởi " + result.signal);
  return result.status === 0;
}

function runSdk(project, tool, args) {
  if (process.platform !== "win32") return run(project, tool, args);
  if (args.some(arg => !/^[\w./=-]+$/.test(arg))) throw new Error("Đối số SDK không hợp lệ");
  return run(project, "cmd.exe", ["/d", "/c", tool, ...args]);
}

function execute(name) {
  const [project, list] = groups[name];
  console.log("\n▶ " + name + " (" + list.length + " tệp)");
  if (!list.length) return false;
  if (name === "app") {
    const args = ["test", "--no-pub", "--concurrency=2", "--reporter=expanded"];
    return runSdk(project, "flutter", args);
  }
  if (name === "smoke" || name === "browser") {
    let passed = true;
    for (const file of list) {
      console.log(file);
      const ok = name === "browser" ? run(project, process.execPath, [file])
        : runSdk(project, "dart", ["--enable-asserts", file]);
      if (!ok) {
        console.error("Không đạt: " + file);
        passed = false;
      }
    }
    return passed;
  }
  const preload = name === "legacy" ? ["-r", "ts-node/register/transpile-only"] : [];
  return run(project, process.execPath, [...preload, "--test", "--test-reporter=tap",
    "--test-concurrency=" + (name === "integration" ? 1 : 2), ...list]);
}

const target = process.argv[2] ?? "node";
if (target === "unit") {
  if (!run(".", process.execPath, ["--test", "--test-concurrency=2", ...unit])) process.exitCode = 1;
} else if (target === "list") {
  for (const [key, [project, list]] of Object.entries(groups)) {
    console.log("\n" + key + " (" + list.length + ") · " + project +
      (Object.hasOwn(targets, key) ? "" : " · chạy riêng"));
    for (const file of list) console.log("  " + file + (unit.includes(project + "/" + file) ? " [unit]" : ""));
  }
} else if (Object.hasOwn(targets, target)) {
  const failed = targets[target].filter(name => !execute(name));
  if (failed.length) {
    console.error("Nhóm kiểm thử thất bại: " + failed.join(", "));
    process.exitCode = 1;
  }
} else {
  console.error("Nhóm không hợp lệ. Dùng npm run test:list để xem danh sách.");
  process.exitCode = 1;
}
