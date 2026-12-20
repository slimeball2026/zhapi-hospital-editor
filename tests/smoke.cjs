const { server, url, chromium } = require("../server.cjs"),
  fs = require("fs"),
  assert = require("assert"),
  os = require("os"),
  path = require("path");
server.listen(Number(new URL(url).port), "127.0.0.1", async () => {
  let b;
  try {
    b = await chromium.launch({ channel: "msedge" });
    const p = await b.newPage({ viewport: { width: 1366, height: 850 } });
    p.setDefaultTimeout(8000);
    p.on("pageerror", console.error);
    p.on("dialog", (d) => {
      console.error(d.message());
      d.dismiss();
    });
    await p.goto(url);
    const btn = (name) => p.getByRole("button", { name, exact: true }).click();
    const cell = p.locator(".cell"),
      img = p.locator("footer img");
    await cell.first().click();
    await img.first().click();
    await p.getByLabel("右上角标").fill("初诊");
    await cell.nth(1).click();
    await img.nth(3).click();
    await btn("配乐");
    assert.equal(await p.locator(".lit").count(), 2);
    await btn("叠加");
    await btn("剧情");
    await p.getByLabel("持续秒数").fill("1");
    await p.getByLabel("持续秒数").press("Enter");
    await btn("＋ 下一幕");
    await p.locator(".panel select").selectOption("弹出");
    await p.screenshot({ path: path.join(os.tmpdir(), "muge.png") });
    for (const ext of ["JSON", "HTML", "MP4"]) {
      const dl = p.waitForEvent("download", { timeout: 45000 });
      await btn("导出 " + ext);
      const dest = path.join(os.tmpdir(), "muge." + ext.toLowerCase());
      await (await dl).saveAs(dest);
      console.log(ext, fs.statSync(dest).size);
      if (ext === "HTML") {
        const q = await b.newPage();
        q.on("pageerror", console.error);
        await q.goto(require("url").pathToFileURL(dest).href);
        await q.waitForSelector(".lit", { timeout: 3000 });
        await q.keyboard.press("Space");
        await q.close();
      }
    }
    await p.locator('input[accept=".json"]').setInputFiles('examples/示例工程.json');
    await p.locator('.scene').nth(1).click();
    await btn('配乐');
    await btn('指定');
    await p.locator('input[type=radio]').first().check();
    await btn('自动');
    fs.mkdirSync('out/smoke', { recursive: true });
    await p.screenshot({path:'out/smoke/编辑器预览.png'});
    const demo=p.waitForEvent('download',{timeout:45000});
    await btn('导出 MP4');
    await (await demo).saveAs('out/smoke/示例成片.mp4');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await b?.close();
    server.closeAllConnections();
    server.close();
  }
});
