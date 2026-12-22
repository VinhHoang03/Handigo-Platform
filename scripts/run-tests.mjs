import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { root, backend, groups, targets, unit } from './test-groups.mjs';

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
  if (process.argv.includes("--coverage") && ["backend", "web"].includes(name)) {
    preload.push("--require", join(root, "scripts/coverage-source.cjs"));
  }
  return run(project, process.execPath, [...preload, "--test", "--test-reporter=tap",
    "--test-concurrency=" + (name === "integration" ? 1 : 2), ...list]);
}

const target = process.argv[2] ?? "node";
if (target === "ai-unit" || target === "ai-integration") {
  const integration = target === "ai-integration";
  const suite = integration ? groups.integration : groups.backend;
  const selected = suite[1].filter(file => /^tests\/(admin-ai\.|agent-|ai-)/.test(file));
  if (!selected.length || !run(backend, process.execPath, [
    "--test", "--test-concurrency=" + (integration ? 1 : 2), ...selected,
  ])) process.exitCode = 1;
} else if (target === "unit") {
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
