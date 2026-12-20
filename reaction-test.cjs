const { server, url, chromium } = require("./server.cjs"),
  assert = require("node:assert/strict");
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") test();
  else throw e;
});
server.listen(17843, "127.0.0.1", test);
async function test() {
  let b;
  try {
    b = await chromium.launch({ channel: "msedge" });
    const p = await b.newPage();
    p.setDefaultTimeout(16000);
    await p.goto(url);
    const btn = p.locator(".story-face"),
      img = btn.locator("img");
    const id = async () =>
      Number((await img.getAttribute("src")).match(/(\d+)\.png/)[1]);
    assert.equal(await id(), 8);
    for (const [i, duration] of [2.688, 2.832, 12.192, 2.688].entries()) {
      await btn.click();
      await p.waitForFunction(
        () => document.querySelector(".panel audio").currentTime > 0,
      );
      assert.equal(await id(), i === 2 ? 12 : 11);
      const d = await p.locator(".panel audio").evaluate((a) => a.duration);
      assert(Math.abs(d - duration) < 0.1);
      if (i === 2) {
        await p.waitForFunction(
          () => document.querySelector(".panel audio").currentTime > 3.6,
        );
        console.log("mid", await id());
        await p.waitForFunction(
          () => document.querySelector(".panel audio").currentTime > 10.5,
        );
        assert.equal(await id(), 1);
      }
      await p.locator(".story-face[aria-disabled=false]").waitFor();
      assert.equal(await id(), 8);
      console.log(i + 1, d, await id());
    }
  } finally {
    await b?.close();
    if (server.listening) server.close();
  }
}
