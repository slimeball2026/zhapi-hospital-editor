const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  http = require("http"),
  { spawn, execFileSync } = require("child_process"),
  { version } = require("./version.json");
let chromium = null;
try {
  ({ chromium } = require("./tools/node_modules/playwright-core"));
} catch {}
let port = Number(process.env.MUGE_PORT || 17843),
  url = `http://127.0.0.1:${port}`;
const presets = require("./预置素材/presets.json").presets;
const webRoot = fs.existsSync(path.join(__dirname, "src")) ? "src" : ".";
const files = new Set([
  "index.html",
  "style.css",
  "dist/editor.js",
  "预置素材/presets.json",
  ...presets.flatMap((x) => [
    "预置素材/" + x.image,
    "预置素材/" + x.audio.file,
  ]),
]);
function firstFile(list) {
  for (const p of list.filter(Boolean))
    try {
      if (fs.statSync(p).isFile()) return p;
    } catch {}
  return "";
}
function findEdge() {
  const roots = [
    process.env["PROGRAMFILES(X86)"],
    process.env.PROGRAMFILES,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Microsoft"),
  ];
  const local = firstFile(
    roots.flatMap((r) =>
      r
        ? [
            path.join(r, "Microsoft", "Edge", "Application", "msedge.exe"),
            path.join(r, "Edge", "Application", "msedge.exe"),
          ]
        : [],
    ),
  );
  if (local) return local;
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
      const exe = hit && firstFile([hit[1].trim().replace(/^"|"$/g, "")]);
      if (exe) return exe;
    } catch {}
  }
  return "";
}
function findFfmpeg() {
  const local = firstFile([
    process.env.MUGE_FFMPEG,
    path.join(__dirname, "runtime", "ffmpeg.exe"),
    path.join(__dirname, "runtime", "ffmpeg", "bin", "ffmpeg.exe"),
    path.join(__dirname, "runtime", "ffmpeg", "ffmpeg.exe"),
    path.join(__dirname, "tools", "ffmpeg", "ffmpeg.exe"),
  ]);
  if (local) return local;
  try {
    execFileSync("ffmpeg", ["-version"], {
      windowsHide: true,
      stdio: ["ignore", "ignore", "ignore"],
    });
    return "ffmpeg";
  } catch {}
  return "";
}
const edgePath = findEdge(),
  ffmpegPath = findFfmpeg();
function ff(args, cwd) {
  return new Promise((ok, no) => {
    if (!ffmpegPath) return no(Error("找不到 FFmpeg，无法导出 MP4。"));
    const proc = spawn(ffmpegPath, ["-v", "error", ...args], {
      cwd,
      windowsHide: true,
    });
    let log = "";
    proc.stderr.on("data", (b) => (log += b));
    proc.on("error", (e) => no(Error("FFmpeg 启动失败：" + e.message)));
    proc.on("close", (code) => (code ? no(Error(log.slice(-800))) : ok()));
  });
}
async function render({ p, faces, clips, w, h }, dir) {
  if (!chromium) throw Error("找不到 playwright-core，请先安装依赖或使用完整发布包。");
  if (
    ![
      [1080, 1440],
      [1080, 1920],
      [1920, 1080],
      [1080, 1080],
    ].some(([a, b]) => a === w && b === h)
  )
    throw Error("画布尺寸无效");
  const num = (x) => {
    if (!Number.isFinite(x) || x < 0 || x > 86400) throw Error("参数无效");
    return x;
  };
  const browser = await chromium.launch({
    ...(edgePath ? { executablePath: edgePath } : { channel: "msedge" }),
    headless: true,
  });
  let time = 0,
    n = 0,
    list = "",
    last = "";
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(url + "/")
        ? r.continue()
        : r.abort(),
    );
    await page.goto(url + "/capture");
    await page.evaluate(
      (data) => (document.querySelector("#data").textContent = data),
      JSON.stringify({ p, faces: faces.map((f) => ({ ...f, music: "" })) }),
    );
    await page.addScriptTag({ path: path.join(__dirname, "dist/player.js") });
    for (const s of p.scenes) {
      const end = time + num(s.d);
      if (end > 14400) throw Error("工程过长");
      let frame = Math.round(time * 30),
        stop = Math.round(end * 30);
      while (frame < stop) {
        const elapsed = Math.max(0, frame / 30 - time);
        let step = stop - frame;
        if (
          s.fx === "警报" ||
          (s.fx === "闪烁" && elapsed < 1) ||
          (s.fx === "震动" && elapsed < 0.6)
        )
          step = Math.min(3, step);
        if (s.fx === "弹出" && elapsed < 0.16) step = 1;
        await page.evaluate(
          (t) => window.seekFrame(t),
          time + elapsed + 0.000001,
        );
        last = `f${n++}.png`;
        await page.screenshot({ path: path.join(dir, last) });
        list += `file ${last}\noption framerate 30\nduration ${step / 30}\n`;
        frame += step;
      }
      time = end;
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(
    path.join(dir, "frames.txt"),
    list + `file ${last}\noption framerate 30\n`,
  );
  let args = ["-f", "concat", "-safe", "0", "-i", "frames.txt"],
    filters = [],
    labels = "";
  for (const [i, c] of clips.entries()) {
    const f = faces.find((x) => x.id === c.id);
    let file = f.music;
    if (files.has(file) && file.endsWith(".m4a")) file = path.resolve(__dirname, file);
    else if (/^data:audio\/[\w.+-]+;base64,/.test(file)) {
      const src = file;
      file = `a${i}.bin`;
      fs.writeFileSync(
        path.join(dir, file),
        Buffer.from(src.split(",")[1], "base64"),
      );
    } else throw Error("音频格式无效");
    args.push("-stream_loop", "-1", "-i", file);
    const ms = Math.round(num(c.start) * 1000);
    filters.push(
      `[${i + 1}:a]aresample=44100,atrim=start=${num(c.cue)}:duration=${num(c.end - c.start)},asetpts=PTS-STARTPTS,volume=${num(c.gain)},adelay=${ms}:all=1[a${i}]`,
    );
    labels += `[a${i}]`;
  }
  if (filters.length) {
    filters.push(
      `${labels}amix=inputs=${clips.length}:normalize=0,alimiter=limit=0.96:level=false,apad[mix]`,
    );
    args.push(
      "-filter_complex",
      filters.join(";"),
      "-map",
      "0:v",
      "-map",
      "[mix]",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
    );
  }
  await ff(
    [
      ...args,
      "-t",
      String(time),
      "-vf",
      "fps=30,tpad=stop_mode=clone:stop_duration=3600",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "17",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "out.mp4",
    ],
    dir,
  );
  return fs.readFileSync(path.join(dir, "out.mp4"));
}
let busy = false;
const server = http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== `127.0.0.1:${port}`) throw Error("地址不符");
    const file = decodeURIComponent(req.url.split("?")[0].slice(1)) || "index.html";
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Muge-Version", version);
    res.setHeader("X-Frame-Options", "DENY");
    if (
      file === "render" &&
      req.method === "POST" &&
      req.headers.origin === url &&
      req.headers["content-type"] === "application/json"
    ) {
      if (busy) throw Error("正在导出");
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "muge-"));
      busy = true;
      try {
        let data = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          data += chunk;
          if (data.length > 500000000) throw Error("素材太大");
        }
        const out = await render(JSON.parse(data), dir);
        res.setHeader("Content-Type", "video/mp4");
        res.end(out);
      } finally {
        busy = false;
        fs.rmSync(dir, { recursive: true, force: true });
      }
      return;
    }
    if (file === "capture") {
      res.setHeader("Content-Type", "text/html");
      return res.end(
        '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><body class="player"><div id="root"></div><script id="data" type="application/json"></script>',
      );
    }
    if (!files.has(file)) {
      res.writeHead(404);
      return res.end();
    }
    const type = {
      ".png": "image/png",
      ".m4a": "audio/mp4",
      ".js": "application/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".json": "application/json",
    }[path.extname(file)];
    res.setHeader("Content-Type", type);
    const localFile = path.resolve(
      __dirname,
      file === "index.html" || file === "style.css" ? path.join(webRoot, file) : file,
    );
    if (!fs.existsSync(localFile)) {
      res.writeHead(404);
      return res.end();
    }
    const size = fs.statSync(localFile).size,
      range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    let start = 0,
      end = size - 1;
    res.setHeader("Accept-Ranges", "bytes");
    if (range) {
      start = +range[1];
      if (range[2]) end = Math.min(+range[2], end);
      if (start > end) {
        res.writeHead(416);
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
    }
    res.setHeader("Content-Length", end - start + 1);
    fs.createReadStream(localFile, { start, end }).pipe(res);
  } catch (e) {
    console.error(e);
    res.writeHead(500);
    res.end(String(e));
  }
});
server.on("listening", () => {
  const addr = server.address();
  if (addr && typeof addr === "object") {
    port = addr.port;
    url = `http://127.0.0.1:${port}`;
  }
});
function open() {
  if (edgePath) {
    try {
      spawn(edgePath, ["--app=" + url], {
        windowsHide: true,
        detached: true,
        stdio: "ignore",
      }).unref();
      return;
    } catch {}
  }
  spawn("cmd", ["/c", "start", "", url], {
    windowsHide: true,
    detached: true,
    stdio: "ignore",
  }).unref();
}
if (require.main === module) {
  server.on("error", async (e) => {
    if (e.code === "EADDRINUSE") {
      const response = await fetch(url, {
        method: "HEAD",
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);
      if (!response?.ok || response.headers.get("X-Muge-Version") !== version) {
        console.error(`端口 ${port} 被旧版幕格或其他程序占用，未打开 v${version}。`);
        console.error("请先保存工程，关闭旧版的黑色服务窗口，再双击新版「启动幕格.cmd」。");
        process.exitCode = 4;
        return;
      }
      console.log("编辑器已经在运行，正在打开现有窗口：" + url);
      if (!process.env.MUGE_NO_OPEN) open();
      process.exitCode = 3;
    } else if (e.code === "EACCES" || e.code === "EPERM") {
      console.error(`端口 ${port} 无法使用，请先保存工程并关闭旧版服务窗口后重试。`);
      process.exit(4);
    } else throw e;
  });
  server.listen(port, "127.0.0.1", () => {
    port = server.address().port;
    url = `http://127.0.0.1:${port}`;
    console.log("幕格编辑器已启动：" + url);
    console.log("请保持这个窗口开启，关闭即停止服务。");
    if (!edgePath)
      console.log(
        "未找到 Microsoft Edge，已改用默认浏览器。若窗口没有弹出，请手动访问上面的地址。",
      );
    if (!ffmpegPath)
      console.log("未找到 FFmpeg，编辑和导出 JSON / HTML 可正常使用，导出 MP4 会失败。");
    if (!process.env.MUGE_NO_OPEN) open();
  });
}
module.exports = { server, url, chromium, edgePath, ffmpegPath, findEdge, findFfmpeg, render, ff, getUrl: () => url };
