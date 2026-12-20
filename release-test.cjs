const { spawn } = require("child_process"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  http = require("http"),
  assert = require("node:assert/strict"),
  { version } = require("./version.json");
const source = process.argv.includes("--source");
const pkg = source ? __dirname : path.join(__dirname, "out", `幕格编辑器-v${version}`);
const node = source ? process.execPath : path.join(pkg, "runtime", "node.exe");
if (!fs.existsSync(node)) {
  console.error("缺少内置 node：" + node);
  process.exit(1);
}
function get(url) {
  return new Promise((ok, no) => {
    http
      .get(url, (r) => {
        let d = "";
        r.setEncoding("utf8");
        r.on("data", (c) => (d += c));
        r.on("end", () => ok({ status: r.statusCode, body: d, version: r.headers["x-muge-version"] }));
      })
      .on("error", no);
  });
}
async function checkColorHistory(page) {
  const picker = page.locator(".color-picker:popover-open");
  const swatch = (name) => page.getByLabel(name, { exact: true });
  const background = () => page.locator(".stage").evaluate((node) => node.style.backgroundColor);
  async function drag(selector, fraction, during) {
    const box = await picker.locator(selector).boundingBox();
    const middle = box.y + box.height / 2;
    await page.mouse.move(box.x + 5, middle);
    await page.mouse.down();
    await page.mouse.move(box.x + fraction * box.width, middle, { steps: 16 });
    if (during) await during();
    await page.mouse.up();
  }
  await page.getByRole("button", { name: "布局", exact: true }).click();
  const paper = swatch("背景");
  const original = await background();
  await paper.click();
  await drag(".color-plane", 0.8, async () => assert.notEqual(await background(), original));
  const first = await background();
  await drag(".color-hue", 0.1);
  const second = await background();
  assert.notEqual(first, second);
  await page.keyboard.press("Control+z");
  assert.equal(await background(), first);
  await page.keyboard.press("Control+z");
  assert.equal(await background(), original);
  await page.keyboard.press("Control+y");
  assert.equal(await background(), first);
  await drag(".color-plane", 0.3, () => page.keyboard.press("Escape"));
  assert.equal(await background(), first);
  await page.keyboard.press("Control+Shift+z");
  assert.equal(await background(), second);
  await page.keyboard.press("Control+z");
  await paper.focus();
  await paper.evaluate((control) => {
    for (const color of ["#113355", "#447799", "#224466"]) {
      control.value = color;
      control.dispatchEvent(new Event("input", { bubbles: true }));
    }
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
  assert.equal(await background(), "rgb(34, 68, 102)");
  await page.keyboard.press("Control+y");
  assert.equal(await background(), "rgb(34, 68, 102)");
  await page.keyboard.press("Control+z");
  assert.equal(await background(), first);
  const text = swatch("槽位编号");
  const textBefore = await text.inputValue();
  await text.click();
  await drag(".color-plane", 0.6);
  assert.notEqual(await text.inputValue(), textBefore);
  await page.getByTitle("Ctrl+Z").click();
  assert.equal(await text.inputValue(), textBefore);
  const cells = page.locator(".cell");
  await cells.first().click();
  await cells.nth(1).click({ modifiers: ["Control"] });
  const colors = () => cells.evaluateAll((nodes) => nodes.slice(0, 2).map((node) => node.style.backgroundColor));
  const before = await colors();
  await swatch("底色").click();
  await drag(".color-plane", 0.5);
  const after = await colors();
  assert.notEqual(after[0], before[0]);
  assert.equal(after[0], after[1]);
  await page.getByTitle("Ctrl+Z").click();
  assert.deepEqual(await colors(), before);
  await page.getByTitle("Ctrl+Y").click();
  assert.deepEqual(await colors(), after);
  await page.getByTitle("Ctrl+Z").click();
  await page.getByTitle("Ctrl+Z").click();
  assert.equal(await background(), original);
  await cells.first().click();
  console.log("调色板：实时预览、连续拖动、取消、多选槽位及逐次撤销重做均正常");
}
async function checkFocus(page) {
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("槽位");
  const name = "新建一幕时保留当前焦点";
  const checkbox = page.getByRole("checkbox", { name, exact: true });
  const text = page.getByText(name, { exact: true });
  assert.equal(await checkbox.isChecked(), false);
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await checkbox.boundingBox();
    const caption = await text.boundingBox();
    const button = await page.getByRole("button", { name: "加入焦点" }).boundingBox();
    const offset = Math.abs(box.y + box.height / 2 - caption.y - caption.height / 2);
    const gap = caption.x - box.x - box.width;
    assert(box.y >= button.y + button.height, "保留焦点应位于焦点按钮下方");
    assert(offset <= 1 && gap >= 0 && gap <= 12, "保留焦点复选框与文字没有同行对齐");
    console.log(`槽位栏 ${width}px：中心偏差 ${offset}px，水平间距 ${gap}px`);
  }
  await page.locator(".panel").screenshot({ path: path.join(os.tmpdir(), `muge-focus-${version}.png`) });
  await click("加入焦点");
  await text.click();
  assert(await checkbox.isChecked());
  await click("＋ 下一幕");
  assert.equal(await page.locator(".cell.lit").count(), 1);
  await checkbox.uncheck();
  await click("＋ 下一幕");
  assert.equal(await page.locator(".cell.lit").count(), 0);
  console.log("保留焦点：点击文字、勾选保留、取消清除均正常");
}
(async () => {
  const child = spawn(node, [path.join(pkg, "server.cjs")], {
    cwd: pkg,
    env: { ...process.env, MUGE_PORT: "0", MUGE_NO_OPEN: "1" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "", browser;
  child.stdout.setEncoding("utf8").on("data", (b) => (log += b));
  child.stderr.on("data", (b) => (log += b));
  try {
    const started = /幕格编辑器已启动：(http:\/\/127\.0\.0\.1:\d+)\s/;
    for (let attempt = 0; attempt < 100 && !started.test(log); attempt++) {
      if (child.exitCode !== null) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const url = started.exec(log)?.[1];
    assert(url, "测试服务未启动，拒绝复用已有服务");
    for (const file of ["/", "/dist/editor.js", "/style.css", "/预置素材/presets.json"]) {
      const response = await get(url + file);
      assert.equal(response.status, 200, file);
      assert.equal(response.version, version, file);
    }
    console.log(`已确认 v${version} 服务、脚本、样式和素材清单`);
    const { chromium } = require(path.join(pkg, "tools/node_modules/playwright-core"));
    browser = await chromium.launch({
      executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("dialog", (d) => {
      errors.push("弹窗：" + d.message());
      d.dismiss();
    });
    await page.goto(url);
    await page.waitForSelector(".cell");
    assert((await page.title()).endsWith(` v${version}`));
    await checkColorHistory(page);
    await checkFocus(page);
    const example = path.join(pkg, source ? "examples" : ".", "示例工程.json");
    await page.locator('input[accept=".json"]').setInputFiles(example);
    await page.waitForTimeout(1500);
    const scenes = await page.locator(".scene").count();
    console.log("示例工程读取：" + scenes + " 幕");
    const dl = page.waitForEvent("download", { timeout: 180000 });
    await page.getByRole("button", { name: "导出 MP4", exact: true }).click();
    const file = path.join(os.tmpdir(), "release.mp4");
    await (await dl).saveAs(file);
    console.log("导出 MP4：" + (fs.statSync(file).size / 1048576).toFixed(2) + " MB");
    await page.screenshot({ path: path.join(os.tmpdir(), "release.png"), fullPage: false });
    assert.equal(errors.length, 0, errors.join("\n"));
  } catch (e) {
    console.error("失败：" + e.message);
    console.error(log);
    process.exitCode = 1;
  } finally {
    child.kill();
    await browser?.close();
  }
})();
