const { server, url, chromium } = require("./server.cjs"),
  assert = require("node:assert/strict"),
  os = require("os"),
  path = require("path"),
  fs = require("fs");
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") test();
  else throw e;
});
server.listen(17843, "127.0.0.1", test);
async function test() {
  let b;
  try {
    b = await chromium.launch({ channel: "msedge" });
    const ctx = await b.newContext();
    await ctx.addInitScript(() => {
      window.sounds = [];
      window.Audio = class extends Audio {
        constructor(src) {
          super(src);
          window.sounds.push(this);
        }
      };
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on("pageerror", console.error);
    p.on("dialog", (d) => {
      console.log(d.message());
      d.accept();
    });
    await p.goto(url);
    const btn = (name) => p.getByRole("button", { name, exact: true }).click();
    await p.getByLabel("持续秒数").fill("1");
    await p.getByLabel("持续秒数").press("Enter");
    await btn("配乐");
    await p.getByLabel("选择独立配乐").selectOption("01");
    await btn("试听本幕");
    await p.waitForFunction(() =>
      sounds.some((a) => !a.paused && a.currentTime > 36),
    );
    await btn("停止试听");
    await btn("＋ 下一幕");
    await btn("移除配乐");
    await p
      .locator('input[accept="audio/*"]')
      .setInputFiles("预置素材/review/AB.m4a");
    await btn("试听本幕");
    await p.waitForFunction(() =>
      sounds.some(
        (a) => a.src.startsWith("data:") && !a.paused && a.currentTime > 0.1,
      ),
    );
    await btn("停止试听");
    assert.equal(await p.locator(".cell img").count(), 0);
    for (const ext of ["JSON", "HTML", "MP4"]) {
      const dl = p.waitForEvent("download", { timeout: 30000 });
      await btn("导出 " + ext);
      const dest = path.join(os.tmpdir(), "muge-audio." + ext.toLowerCase());
      await (await dl).saveAs(dest);
      console.log(ext, fs.statSync(dest).size);
      if (ext === "JSON") {
        await btn("新建");
        await p.locator('input[accept=".json"]').setInputFiles(dest);
        await p.locator(".scene").nth(1).click();
        await p
          .locator("span")
          .getByText("AB.m4a", { exact: true })
          .or(p.locator("span").filter({ hasText: "AB.m4a" }))
          .first()
          .waitFor();
        assert.equal(await p.locator(".cell img").count(), 0);
      }
      if (ext === "HTML") {
        const q = await ctx.newPage();
        await q.goto(require("url").pathToFileURL(dest).href);
        await q.keyboard.press("Space");
        await q.waitForFunction(() =>
          sounds.some((a) => !a.paused && a.currentTime > 36),
        );
        await q.waitForFunction(() =>
          sounds.some((a) => !a.paused && a.currentTime < 1),
        );
        await q.close();
      }
    }
  } finally {
    await b?.close();
    if (server.listening) server.close();
  }
}
