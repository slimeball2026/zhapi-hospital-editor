const fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process");
const root = __dirname,
  { version } = require("./version.json"),
  name = `幕格编辑器-v${version}`,
  out = path.join(root, "out"),
  dir = path.join(out, name),
  zip = path.join(out, `${name}.zip`),
  baseDir = path.join(out, "幕格编辑器-v1.0.5");
const RUNTIME_NODE = firstDir([
  process.env.MUGE_NODE_DIR,
  path.join(process.env.USERPROFILE || "", ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"),
  "C:/Program Files/nodejs",
]);
const FFMPEG = firstFile([
  process.env.MUGE_FFMPEG,
  path.join(process.env.LOCALAPPDATA || "", "Programs/ffmpeg/bin/ffmpeg.exe"),
  "C:/Program Files/ffmpeg/bin/ffmpeg.exe",
]);
function firstDir(list) {
  for (const d of list.filter(Boolean)) if (fs.existsSync(path.join(d, "node.exe"))) return d;
  return "";
}
function firstFile(list) {
  for (const f of list.filter(Boolean)) if (fs.existsSync(f)) return f;
  return "";
}
function fail(msg) {
  console.error("打包失败：" + msg);
  process.exit(1);
}
function copy(from, to) {
  fs.cpSync(from, to, { recursive: true });
}
function need(rel) {
  if (!fs.existsSync(path.join(root, rel))) fail("缺少 " + rel);
}
function size(target) {
  let sum = 0;
  for (const e of fs.readdirSync(target, { withFileTypes: true })) {
    const p = path.join(target, e.name);
    if (e.isDirectory()) sum += size(p);
    else sum += fs.statSync(p).size;
  }
  return sum;
}
const releaseFiles = [
  "src/index.html", "src/style.css", "version.json", "server.cjs", "launcher.cjs",
  "启动幕格.cmd", "docs/使用说明.md", "docs/编辑器预览.png", "examples/示例工程.json",
];
const optionalReleaseFiles = [
  "mcp-core.cjs", "mcp-server.cjs", "AGENT.md", "AGENTS.md",
];
[...releaseFiles, "dist/editor.js", "dist/player.js", "预置素材/presets.json"].forEach(need);
if (!fs.existsSync(path.join(root, "runtime/node.exe"))) {
  if (!fs.existsSync(RUNTIME_NODE)) fail("找不到可复制的 node.exe，可用 runtime/node.exe 手动放置");
}
if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
if (fs.existsSync(baseDir)) fs.cpSync(baseDir, dir, { recursive: true });
else fs.mkdirSync(dir, { recursive: true });
for (const file of releaseFiles)
  fs.copyFileSync(path.join(root, file), path.join(dir, path.basename(file)));
for (const file of optionalReleaseFiles)
  if (fs.existsSync(path.join(root, file)))
    fs.copyFileSync(path.join(root, file), path.join(dir, path.basename(file)));
copy(path.join(root, "dist"), path.join(dir, "dist"));
if (fs.existsSync(path.join(root, "assets"))) copy(path.join(root, "assets"), path.join(dir, "assets"));
copy(path.join(root, "launcher"), path.join(dir, "launcher"));
fs.mkdirSync(path.join(dir, "预置素材"), { recursive: true });
for (const f of ["presets.json", "说明.md", "预览.png"])
  fs.copyFileSync(path.join(root, "预置素材", f), path.join(dir, "预置素材", f));
for (const d of ["faces", "music"])
  copy(path.join(root, "预置素材", d), path.join(dir, "预置素材", d));
fs.mkdirSync(path.join(dir, "tools", "node_modules"), { recursive: true });
copy(
  path.join(root, "tools/node_modules/playwright-core"),
  path.join(dir, "tools/node_modules/playwright-core"),
);
fs.mkdirSync(path.join(dir, "runtime"), { recursive: true });
if (fs.existsSync(path.join(root, "runtime/node.exe"))) {
  for (const f of fs.readdirSync(path.join(root, "runtime")))
    fs.copyFileSync(path.join(root, "runtime", f), path.join(dir, "runtime", f));
} else {
  for (const f of fs.readdirSync(RUNTIME_NODE))
    if (/^node\.exe$|\.dll$/i.test(f))
      fs.copyFileSync(path.join(RUNTIME_NODE, f), path.join(dir, "runtime", f));
}
if (!fs.existsSync(path.join(dir, "runtime", "ffmpeg.exe"))) {
  if (fs.existsSync(path.join(root, "runtime", "ffmpeg.exe")))
    fs.copyFileSync(path.join(root, "runtime", "ffmpeg.exe"), path.join(dir, "runtime", "ffmpeg.exe"));
  else if (fs.existsSync(FFMPEG))
    fs.copyFileSync(FFMPEG, path.join(dir, "runtime", "ffmpeg.exe"));
  else console.warn("警告：没有找到 ffmpeg.exe，发布包将无法导出 MP4。");
}
fs.writeFileSync(
  path.join(dir, "首次使用必看.txt"),
  [
    "幕格 · 扎啤医院剧情编辑器  " + version,
    "",
    "一、怎么打开",
    "1. 先把整个压缩包解压到硬盘上（不要直接在压缩包里双击）。",
    "   解压位置建议用 D 盘桌面或文档，路径不要太长。",
    "2. 双击文件夹里的「启动幕格.cmd」。",
    "3. 黑色的服务窗口会自动弹出编辑器窗口；这个过程通常需要几秒。",
    "4. 用完关掉黑色窗口即可退出，数据不会丢（浏览器会记住最近一份草稿）。",
    "",
    "二、不需要安装任何东西",
    "运行环境 Node.js、预置素材、导出组件和 FFmpeg 都已经在文件夹里，",
    "正常电脑不需要额外安装任何东西。唯一需要的系统组件是",
    "Windows 自带的 Microsoft Edge 浏览器。如果电脑上没有 Edge，",
    "启动器会自动改用系统默认浏览器打开，编辑器照常可用。",
    "",
    "小技巧：右键「启动幕格.cmd」→ 发送到 → 桌面快捷方式，",
    "以后双击桌面上的图标即可。也可以双击 launcher\\make-shortcut.ps1 自动创建",
    "带图标的桌面快捷方式（如果系统用记事本打开它，请右键选择用 PowerShell 运行）。",
    "",
    "三、常见问题",
    "· 窗口没弹出来：打开浏览器，手动输入 http://127.0.0.1:17843",
    "· 提示端口被占用：先保存工程并关闭旧版黑色服务窗口，再双击新版「启动幕格.cmd」。",
    "· 想彻底关闭：关掉那个黑色窗口即可，浏览器窗口可以留着。",
    "· 导出 MP4 失败：确认文件夹里的 runtime\\ffmpeg.exe 还在。",
    "· 杀毒软件拦截：选择「允许」，本程序只在本机读写自己的文件夹。",
    "· 不要只复制其中几个文件，整个文件夹要放在一起。",
    "",
    "四、文件说明",
    "启动幕格.cmd      双击启动",
    "runtime\\          内置运行环境和 FFmpeg",
    "预置素材\\         难度脸图片与配乐",
    "示例工程.json     可以打开试玩的示例",
    "使用说明.md       编辑器的完整操作说明",
    "",
  ].join("\r\n"),
);
const licenses = path.join(dir, "第三方许可");
fs.mkdirSync(licenses, { recursive: true });
for (const [from, to] of [
  ["tools/node_modules/playwright-core/LICENSE", "playwright-core-LICENSE"],
  ["tools/node_modules/playwright-core/NOTICE", "playwright-core-NOTICE"],
])
  fs.copyFileSync(path.join(root, from), path.join(licenses, to));
fs.writeFileSync(
  path.join(licenses, "nodejs-LICENSE"),
  [
    "Node.js is licensed for use as follows:",
    "",
    'Copyright Node.js contributors. All rights reserved.',
    "",
    'Permission is hereby granted, free of charge, to any person obtaining a copy',
    'of this software and associated documentation files (the "Software"), to',
    "deal in the Software without restriction, including without limitation the",
    "rights to use, copy, modify, merge, publish, distribute, sublicense, and/or",
    "sell copies of the Software, and to permit persons to whom the Software is",
    "furnished to do so, subject to the following conditions:",
    "",
    "The above copyright notice and this permission notice shall be included in",
    "all copies or substantial portions of the Software.",
    "",
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
    "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
    "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
    "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING",
    "FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS",
    "IN THE SOFTWARE.",
    "",
    "This license applies to parts of Node.js originating from the",
    "https://github.com/joyent/node repository:",
    "",
    'Copyright Joyent, Inc. and other Node contributors. All rights reserved.',
    "Permission is hereby granted, free of charge, to any person obtaining a copy",
    'of this software and associated documentation files (the "Software"), to',
    "deal in the Software without restriction, including without limitation the",
    "rights to use, copy, modify, merge, publish, distribute, sublicense, and/or",
    "sell copies of the Software, and to permit persons to whom the Software is",
    "furnished to do so, subject to the following conditions:",
    "",
    "The above copyright notice and this permission notice shall be included in",
    "all copies or substantial portions of the Software.",
    "",
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
    "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
    "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
    "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING",
    "FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS",
    "IN THE SOFTWARE.",
    "",
    "完整许可与第三方组件清单见 https://nodejs.org/dist/latest/LICENSE",
    "",
  ].join("\r\n"),
);
if (fs.existsSync(path.join(dir, "runtime", "ffmpeg.exe"))) {
  const ffDirs = [path.join(FFMPEG, "..", ".."), path.join(root, "runtime", "..")];
  for (const f of ["LICENSE", "README.txt"]) {
    const found = ffDirs
      .map((d) => path.join(d, f))
      .find((p) => fs.existsSync(p));
    if (!found) console.warn("警告：找不到 FFmpeg 的 " + f);
    else fs.copyFileSync(found, path.join(licenses, "ffmpeg-" + f));
  }
}
if (!fs.existsSync(path.join(licenses, "ffmpeg-LICENSE")))
  fail("缺少 FFmpeg 许可证，无法完成发布包");
fs.writeFileSync(
  path.join(licenses, "说明.txt"),
  [
    "本发布包包含以下第三方组件，均按各自许可分发：",
    "",
    "Node.js（MIT）  https://nodejs.org/",
    "  运行环境 runtime/node.exe",
    "",
    "FFmpeg（GPL v3，www.gyan.dev 静态构建）  https://ffmpeg.org/",
    "  仅用于导出 MP4，可执行文件为 runtime/ffmpeg.exe",
    "  对应源码：https://github.com/FFmpeg/FFmpeg",
    "  许可证全文见 ffmpeg-LICENSE",
    "",
    "playwright-core（Apache-2.0）  https://github.com/microsoft/playwright",
    "  用于调用本机 Edge 逐帧截图，目录 tools/node_modules/playwright-core",
    "",
    "预置图片与音乐来自项目自带素材，公开分发前请自行核对授权。",
    "",
  ].join("\r\n"),
);
if (fs.existsSync(zip)) fs.rmSync(zip, { force: true });
const tar = spawnSync("tar", ["-a", "-c", "-f", zip, "-C", out, name], {
  stdio: "inherit",
  windowsHide: true,
});
if (tar.status !== 0) fail("压缩失败");
console.log("");
console.log("发布目录：" + dir);
console.log("压缩包：" + zip);
console.log(
  `大小：${(size(dir) / 1048576).toFixed(1)} MB → ${(fs.statSync(zip).size / 1048576).toFixed(1)} MB`,
);
