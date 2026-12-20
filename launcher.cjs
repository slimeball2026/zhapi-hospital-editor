const fs = require("fs"),
  path = require("path"),
  { spawn, execFileSync } = require("child_process");
const color =
  Boolean(process.stdout.isTTY) &&
  !process.env.NO_COLOR &&
  (Boolean(process.env.WT_SESSION) || process.env.TERM_PROGRAM === "vscode");
const paint = (codeText, text) =>
  color ? `\x1b[${codeText}m${text}\x1b[0m` : text;
const root = __dirname,
  mark = (ok) => (ok ? paint("32", "[ 正常 ]") : paint("33", "[ 缺失 ]"));
function has(rel) {
  try {
    return fs.statSync(path.join(root, rel)).isFile();
  } catch {
    return false;
  }
}
function findEdge() {
  const roots = [
    process.env["PROGRAMFILES(X86)"],
    process.env.PROGRAMFILES,
    process.env.LOCALAPPDATA,
  ];
  const list = roots.flatMap((r) =>
    r
      ? [
          path.join(r, "Microsoft", "Edge", "Application", "msedge.exe"),
          path.join(r, "Microsoft", "Edge", "Application", "msedge.exe"),
        ]
      : [],
  );
  for (const p of list)
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {}
  for (const hive of ["HKLM", "HKCU"]) {
    try {
      const out = execFileSync(
        "reg",
        [
          "query",
          `${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\msedge.exe`,
          "/ve",
        ],
        { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
      );
      const hit = /REG_SZ\s+(.+?\.exe)/i.exec(out);
      if (hit && fs.statSync(hit[1].trim()).isFile()) return hit[1].trim();
    } catch {}
  }
  return "";
}
function findFfmpeg() {
  const local = path.join(root, "runtime", "ffmpeg.exe");
  if (fs.existsSync(local)) return local;
  try {
    execFileSync("ffmpeg", ["-version"], {
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore"],
    });
    return "ffmpeg";
  } catch {}
  return "";
}
function stop(lines) {
  console.log("");
  for (const line of lines) console.log(line);
  console.log("");
  process.exit(1);
}
const webRoot = fs.existsSync(path.join(root, "src")) ? "src" : ".";
const missing = [
  [path.join(webRoot, "index.html"), "编辑器页面"],
  ["version.json", "版本信息"],
  [path.join(webRoot, "style.css"), "界面样式"],
  ["dist/editor.js", "编辑器程序"],
  ["预置素材/presets.json", "预置素材清单"],
  ["tools/node_modules/playwright-core/index.js", "导出组件"],
]
  .filter(([rel]) => !has(rel))
  .map(([, name]) => name);
if (missing.length)
  stop([
    "发布包不完整，缺少：" + missing.join("、"),
    "请重新解压整个压缩包，不要只复制其中一部分文件。",
  ]);
const edge = findEdge(),
  ffmpeg = findFfmpeg(),
  consoleOk = process.stdout.isTTY || Boolean(process.env.MUGE_VERBOSE);
console.log("幕格 · 扎啤医院剧情编辑器 v" + require("./version.json").version);
if (consoleOk) {
  console.log("--------------------------------------------");
  console.log(mark(has("runtime/node.exe")) + " 运行环境（内置 Node.js）");
  console.log(mark(Boolean(edge)) + " 显示窗口（Microsoft Edge）");
  console.log(mark(Boolean(ffmpeg)) + " 视频编码（FFmpeg，仅导出 MP4 需要）");
  console.log("--------------------------------------------");
  console.log("编辑器窗口马上打开，请稍候……");
  console.log("");
}
if (!edge)
  console.log("提示：没有找到 Microsoft Edge，将改用系统默认浏览器打开。");
if (!ffmpeg)
  console.log("提示：没有找到 FFmpeg，编辑和导出 JSON / HTML 照常可用，导出 MP4 会失败。");
const child = spawn(process.execPath, [path.join(root, "server.cjs")], {
  cwd: root,
  env: { ...process.env, MUGE_FFMPEG: ffmpeg },
  windowsHide: true,
  stdio: "inherit",
});
let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  if (consoleOk) {
    console.log("");
    if (code === 3) console.log("编辑器服务已经在运行，正在使用的就是刚才打开的窗口。");
    else if (code === 0) console.log("编辑器服务已停止，可以关闭这个窗口了。");
  }
  process.exit(code === 3 ? 0 : code);
}
process.on("SIGINT", () => {
  child.kill();
  shutdown(0);
});
child.on("exit", (code) => shutdown(code || 0));
child.on("error", (e) => {
  console.log("");
  console.log("无法启动编辑器服务：" + e.message);
  shutdown(1);
});
