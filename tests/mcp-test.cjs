const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const SERVER_PATH = path.join(ROOT_DIR, "mcp-server.cjs");
const DIMS = {
  "3:4": [1080, 1440],
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "1:1": [1080, 1080],
};

// Mirror of src/editor.tsx validate(p)
function assertFrontendValidate(p) {
  assert.equal(p.version, 1, "project.version must be 1");
  if (p.music !== undefined) {
    assert.ok(Array.isArray(p.music), "project.music must be an array");
    for (const m of p.music) {
      assert.ok(
        typeof m.music === "string" && m.music.startsWith("data:audio/"),
        "music item must start with data:audio/",
      );
      assert.ok(Number.isFinite(m.cue) && m.cue >= 0, "music cue must be >= 0");
    }
  }
  assert.ok(Object.hasOwn(DIMS, p.ratio), `invalid ratio: ${p.ratio}`);
  assert.ok(Array.isArray(p.scenes) && p.scenes.length > 0, "scenes must be non-empty array");
  for (const x of [p.rows, p.cols, p.wide, p.labels.length]) {
    assert.ok(Number.isInteger(x) && x > 0 && x <= 10, `invalid grid count: ${x}`);
  }
  assert.ok(Array.isArray(p.custom), "custom must be an array");
  for (const f of p.custom) {
    assert.ok(f.image.startsWith("data:image/"), "custom face image must be data:image/");
    assert.ok(f.music.startsWith("data:audio/"), "custom face music must be data:audio/");
  }
  for (const s of p.scenes) {
    assert.ok(Array.isArray(s.focus), "scene.focus must be an array");
    assert.ok(s.cells && typeof s.cells === "object", "scene.cells must be object");
    assert.ok(s.vol && typeof s.vol === "object", "scene.vol must be object");
    assert.equal(typeof s.body, "string", "scene.body must be string");
    assert.ok(Number.isFinite(s.d) && s.d >= 0.1 && s.d <= 3600, `invalid scene.d: ${s.d}`);
    if (s.photo) {
      assert.ok(s.photo.startsWith("data:image/"), "scene.photo must start with data:image/");
    }
    if (s.source !== undefined) {
      assert.equal(typeof s.source, "string", "scene.source must be string");
    }
  }
}

class McpTestClient {
  constructor(mode = "jsonl") {
    this.mode = mode;
    this.nextId = 1;
    this.buffer = Buffer.alloc(0);
    this.pending = new Map();
    this.stderrLogs = [];
    this.proc = spawn(process.execPath, [SERVER_PATH], {
      cwd: ROOT_DIR,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    this.proc.stderr.on("data", (chunk) => {
      this.stderrLogs.push(chunk.toString("utf8"));
    });

    this.proc.stdout.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });

    this.proc.on("exit", (code) => {
      for (const [, { reject }] of this.pending) {
        reject(new Error(`MCP server exited unexpectedly with code ${code}\n${this.stderrLogs.join("")}`));
      }
      this.pending.clear();
    });
  }

  drain() {
    while (this.buffer.length > 0) {
      if (this.mode === "lsp") {
        let skip = 0;
        while (skip < this.buffer.length && (this.buffer[skip] === 0x0d || this.buffer[skip] === 0x0a)) {
          skip++;
        }
        if (skip > 0) this.buffer = this.buffer.subarray(skip);
        if (this.buffer.length === 0) break;

        const sep = this.buffer.indexOf("\r\n\r\n");
        if (sep === -1) break;
        const header = this.buffer.subarray(0, sep).toString("ascii");
        const m = /Content-Length:\s*(\d+)/i.exec(header);
        assert.ok(m, `Missing Content-Length in header: ${header}`);
        const len = Number(m[1]);
        const start = sep + 4;
        if (this.buffer.length < start + len) break;
        const raw = this.buffer.subarray(start, start + len).toString("utf8");
        this.buffer = this.buffer.subarray(start + len);
        this.onMessage(JSON.parse(raw));
      } else {
        const nl = this.buffer.indexOf(0x0a);
        if (nl === -1) break;
        const line = this.buffer.subarray(0, nl).toString("utf8").replace(/\r$/, "").trim();
        this.buffer = this.buffer.subarray(nl + 1);
        if (!line) continue;
        this.onMessage(JSON.parse(line));
      }
    }
  }

  onMessage(msg) {
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const { resolve } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      resolve(msg);
    }
  }

  sendRaw(obj) {
    const json = JSON.stringify(obj);
    if (this.mode === "lsp") {
      const body = Buffer.from(json, "utf8");
      const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
      this.proc.stdin.write(Buffer.concat([header, body]));
    } else {
      this.proc.stdin.write(json + "\n");
    }
  }

  request(method, params = {}, timeoutMs = 15000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Timeout waiting for ${method} (id=${id})`));
        }
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.sendRaw({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method, params = {}) {
    this.sendRaw({ jsonrpc: "2.0", method, params });
  }

  async close() {
    if (this.proc.exitCode === null) {
      this.proc.stdin.end();
      await new Promise((resolve) => {
        const t = setTimeout(() => {
          this.proc.kill();
          resolve();
        }, 2000);
        this.proc.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  }
}

function parseToolText(resp) {
  assert.ok(!resp.error, `Unexpected JSON-RPC error: ${JSON.stringify(resp.error)}`);
  assert.ok(resp.result && Array.isArray(resp.result.content), "Missing tool result content");
  const textItem = resp.result.content.find((c) => c.type === "text");
  assert.ok(textItem, "Missing text content in tool result");
  return {
    isError: Boolean(resp.result.isError),
    text: textItem.text,
    json: resp.result.isError ? null : JSON.parse(textItem.text),
    content: resp.result.content,
  };
}

async function testProtocolHandshake(mode) {
  const client = new McpTestClient(mode);
  try {
    const init = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      clientInfo: { name: "mcp-test", version: "1.0.0" },
    });
    assert.equal(init.result.protocolVersion, "2024-11-05");
    assert.equal(init.result.serverInfo.name, "zhapi-hospital-editor");
    assert.ok(init.result.capabilities.tools);
    assert.ok(init.result.capabilities.resources);
    assert.ok(init.result.capabilities.prompts);

    client.notify("notifications/initialized", {});

    const toolsResp = await client.request("tools/list");
    const toolNames = toolsResp.result.tools.map((t) => t.name);
    for (const expected of [
      "get_guidelines",
      "list_presets",
      "create_project",
      "validate_project",
      "render_scene_preview",
      "render_video",
    ]) {
      assert.ok(toolNames.includes(expected), `[${mode}] Missing tool: ${expected}`);
    }

    const createSchema = toolsResp.result.tools.find((t) => t.name === "create_project").inputSchema;
    assert.deepEqual(createSchema.required, ["scenes"], `[${mode}] create_project required should only be ["scenes"]`);
    assert.ok(createSchema.properties.footerNote, "create_project should expose footerNote");
    assert.ok(createSchema.properties.domain, "create_project should expose domain");
    assert.ok(createSchema.properties.disclaimer, "create_project should expose disclaimer");
    assert.ok(createSchema.properties.sourceVerified, "create_project should expose sourceVerified");

    const renderSchema = toolsResp.result.tools.find((t) => t.name === "render_video").inputSchema;
    assert.ok(
      !renderSchema.required || !renderSchema.required.includes("medicalAccuracyConfirmed"),
      `[${mode}] render_video must not require medicalAccuracyConfirmed`,
    );

    const resList = await client.request("resources/list");
    const uris = resList.result.resources.map((r) => r.uri);
    assert.ok(uris.includes("muge://guidelines/agent"));
    assert.ok(uris.includes("muge://presets/catalog"));
    assert.ok(uris.includes("muge://examples/sample"));

    for (const uri of uris) {
      const readResp = await client.request("resources/read", { uri });
      assert.ok(readResp.result.contents.length > 0, `[${mode}] Empty resource for ${uri}`);
      assert.ok(readResp.result.contents[0].text.length > 20);
    }

    const promptsList = await client.request("prompts/list");
    const promptNames = promptsList.result.prompts.map((p) => p.name);
    assert.ok(promptNames.includes("create_duty_video"), `[${mode}] Missing create_duty_video prompt`);
    assert.ok(promptNames.includes("create_medical_duty_video"), `[${mode}] Missing create_medical_duty_video prompt`);

    const p1 = await client.request("prompts/get", {
      name: "create_duty_video",
      arguments: { role: "大学辅导员", caseCount: 5, ratio: "9:16" },
    });
    assert.ok(p1.result.messages[0].content.text.includes("大学辅导员"));

    const p2 = await client.request("prompts/get", {
      name: "create_medical_duty_video",
      arguments: { department: "感染科", caseCount: 4, ratio: "3:4" },
    });
    assert.ok(p2.result.messages[0].content.text.includes("感染科"));

    console.log(`[PASS] Protocol handshake & discovery (${mode})`);
  } finally {
    await client.close();
  }
}

async function testProjectCreationAndCompliance(client, tempDir) {
  // 1. Medical domain case WITHOUT passing medicalAccuracyConfirmed, with autoAppendCreditsScene: true
  const medResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "感染科一线医生",
      autoAppendCreditsScene: true,
      scenes: [
        {
          time: "08:30",
          phase: "上午门诊",
          event: "第 01 位",
          headline: "持续高热伴皮疹",
          score: "T 39.4℃ · WBC 3.1×10⁹/L",
          body: "发热第 4 天出现躯干斑丘疹，重点排查**登革热与药物热**，完善血常规与 NS1 抗原。",
          source: "《传染病学（第10版）》人民卫生出版社",
          cells: { "0-0": { badge: "高热", title: "待查", face: "12" } },
          fx: "弹出",
        },
        {
          time: "14:20",
          phase: "急诊会诊",
          event: "第 02 位",
          headline: "脓毒症休克早期识别",
          score: "Lac 4.6 mmol/L · MAP 58 mmHg",
          body: "立即启动**1小时集束化治疗**：留取血培养后尽早广谱抗感染并充分液体复苏。",
          source: "Surviving Sepsis Campaign 2021 国际指南",
          cells: { "1-0": { badge: "休克", title: "抢救", face: "32" } },
          fx: "警报",
        },
      ],
    },
  });
  const med = parseToolText(medResp);
  assert.equal(med.isError, false, `Medical project should pass without medicalAccuracyConfirmed: ${med.text}`);
  const medProj = med.json.project;
  assertFrontendValidate(medProj);
  assert.equal(medProj.scenes.length, 3, "Should append 1 credits scene");
  // Default embedSourceInBody is false -> body should not repeat source
  assert.ok(!medProj.scenes[0].body.includes("出处："), "Should not embed source in body by default");
  assert.equal(medProj.scenes[0].source, "《传染病学（第10版）》人民卫生出版社");
  assert.ok(medProj.scenes[2].body.includes("参考资料与出处"));
  assert.ok(medProj.scenes[2].body.includes("@Ryuvanha"));
  assert.ok(medProj.scenes[2].body.includes("线下正规诊疗"));
  assert.ok(med.json.publishDescription.includes("@Ryuvanha"));
  assert.ok(med.json.publishDescription.includes("https://space.bilibili.com/111047096"));
  assert.ok(med.json.publishDescription.includes("《传染病学（第10版）》人民卫生出版社"));
  console.log("[PASS] Case 1: Medical domain create_project (auto credits, no body duplication)");

  // 2. Non-medical domain case ("高校一线辅导员", footerNote, autoAppendCreditsScene: false)
  const eduResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "高校一线辅导员",
      footerNote: "校园案例改编 · 模板 @Ryuvanha",
      autoAppendCreditsScene: false,
      scenes: [
        {
          time: "09:00",
          phase: "日常值班",
          event: "事件 01",
          headline: "大一新生申请校外租房",
          score: "重点核查：家长知情与安全协议",
          body: "先核实居住原因与校外地址，按流程通知监护人确认并做好**安全责任告知与定期走访**。",
          source: "教育部《普通高等学校学生管理规定》（教育部令第41号）",
          cells: { "0-0": { badge: "常规", title: "租房审批", face: "05" } },
          fx: "无",
        },
        {
          time: "22:40",
          phase: "夜间应急",
          event: "事件 02",
          headline: "宿舍楼内违规使用大功率电器",
          score: "处置原则：现场断电 + 消防教育",
          body: "立即断电排查隐患并留存记录，避免引发**宿舍电气火灾风险**，次日开展安全约谈。",
          source: "《高等学校消防安全管理规定》（教育部 公安部令第28号）",
          cells: { "1-0": { badge: "隐患", title: "违章电器", face: "19" } },
          fx: "震动",
        },
      ],
    },
  });
  const edu = parseToolText(eduResp);
  assert.equal(edu.isError, false, `Non-medical project should pass: ${edu.text}`);
  const eduProj = edu.json.project;
  assertFrontendValidate(eduProj);
  assert.equal(eduProj.scenes.length, 2, "autoAppendCreditsScene: false should not add credits scene");
  assert.equal(eduProj.footerNote, "校园案例改编 · 模板 @Ryuvanha");
  assert.deepEqual(eduProj.labels, ["常规", "突发"], "Non-medical default labels should not be medical");
  assert.ok(!eduProj.scenes[0].body.includes("出处："), "Non-medical body must not duplicate source");
  assert.ok(!eduProj.scenes[1].body.includes("教育部"), "Non-medical body must not duplicate source");
  assert.ok(!edu.json.publishDescription.includes("线下就医"), "Non-medical description must not mention 线下就医");
  assert.ok(!edu.json.publishDescription.includes("医学科普"), "Non-medical description must not mention 医学科普");
  assert.ok(edu.json.publishDescription.includes("@Ryuvanha"));
  assert.ok(edu.json.publishDescription.includes("https://space.bilibili.com/111047096"));
  assert.ok(edu.json.publishDescription.includes("教育部令第41号"));

  // Non-medical without @Ryuvanha in footerNote and autoAppendCreditsScene: false -> should STILL pass with friendly warning
  const noAttrResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "系统运维值班工程师",
      autoAppendCreditsScene: false,
      scenes: [
        {
          time: "03:15",
          phase: "凌晨告警",
          event: "P1 故障",
          headline: "数据库连接池耗尽",
          score: "Active 500/500 · P99 12s",
          body: "先**限流降级**保核心链路，排查慢 SQL 与未释放事务，回滚近期变更。",
          source: "《Site Reliability Engineering》(Google SRE Book)",
          cells: { "0-0": { badge: "P1", title: "连接池满", face: "24" } },
        },
      ],
    },
  });
  const noAttr = parseToolText(noAttrResp);
  assert.equal(noAttr.isError, false, "Missing in-canvas @Ryuvanha should NOT fail when autoAppendCreditsScene is false");
  assert.ok(
    noAttr.json.warnings.some((w) => w.includes("@Ryuvanha")),
    "Should emit friendly reminder warning for @Ryuvanha",
  );
  assert.ok(!noAttr.json.publishDescription.includes("线下就医"));

  // Non-medical with autoAppendCreditsScene: true and credits-only source (case scene omits source)
  const creditsOnlyResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "企业法务值班",
      scenes: [
        {
          headline: "劳动合同试用期解除争议",
          body: "未证明不符合录用条件时不得随意**单方解除劳动合同**，须核查考核证据链。",
          cells: { "0-0": { badge: "合规", title: "试用期", face: "11" } },
        },
        {
          id: "credits-scene",
          headline: "参考资料与模板致谢",
          body: "**参考资料与出处**\n1. 《中华人民共和国劳动合同法》第21条、第39条\n\n模板原作者：@Ryuvanha（https://space.bilibili.com/111047096）",
          source: "《中华人民共和国劳动合同法》；模板原作者 @Ryuvanha",
          cells: {},
          focus: [],
          mode: "静音",
        },
      ],
    },
  });
  const creditsOnly = parseToolText(creditsOnlyResp);
  assert.equal(creditsOnly.isError, false, `Credits-only source project should pass: ${creditsOnly.text}`);
  assert.ok(!creditsOnly.json.publishDescription.includes("线下就医"));
  assert.ok(creditsOnly.json.publishDescription.includes("劳动合同法"));

  console.log("[PASS] Case 2: Non-medical domain create_project (footerNote, credits-only source, no false blocks, no medical boilerplate)");

  // 3. Compliance rejection tests
  const noSourceResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "高校一线辅导员",
      autoAppendCreditsScene: false,
      scenes: [
        {
          headline: "未标注出处的案例",
          body: "没有任何出处信息。",
          cells: { "0-0": { badge: "测试", title: "无出处", face: "01" } },
        },
      ],
    },
  });
  const noSource = parseToolText(noSourceResp);
  assert.equal(noSource.isError, true, "All scenes missing source and no credits sources must be blocked");

  for (const badSource of ["编造", "待定", "无", "虚构"]) {
    const badResp = await client.request("tools/call", {
      name: "create_project",
      arguments: {
        title: "系统运维值班工程师",
        autoAppendCreditsScene: false,
        scenes: [
          {
            headline: "测试无效占位词",
            body: "测试正文内容。",
            source: badSource,
            cells: { "0-0": { badge: "告警", title: "测试", face: "02" } },
          },
        ],
      },
    });
    const bad = parseToolText(badResp);
    assert.equal(bad.isError, true, `Placeholder source "${badSource}" must be blocked`);
  }

  const falseVerifiedResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "系统运维值班工程师",
      sourceVerified: false,
      scenes: [
        {
          headline: "未核实信源",
          body: "测试显式传入 sourceVerified: false。",
          source: "Linux 内核文档",
          cells: { "0-0": { badge: "告警", title: "测试", face: "03" } },
        },
      ],
    },
  });
  assert.equal(parseToolText(falseVerifiedResp).isError, true, "sourceVerified: false must be blocked");

  const falseLegacyResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "感染科一线医生",
      medicalAccuracyConfirmed: false,
      scenes: [
        {
          headline: "旧参数显式 false",
          body: "测试显式传入 medicalAccuracyConfirmed: false。",
          source: "《内科学（第10版）》",
          cells: { "0-0": { badge: "发热", title: "测试", face: "04" } },
        },
      ],
    },
  });
  assert.equal(parseToolText(falseLegacyResp).isError, true, "medicalAccuracyConfirmed: false must be blocked");

  // Long body (> 140 chars) should only warn, NOT fail
  const longBodyResp = await client.request("tools/call", {
    name: "create_project",
    arguments: {
      title: "高校一线辅导员",
      autoAppendCreditsScene: false,
      footerNote: "模板 @Ryuvanha",
      scenes: [
        {
          headline: "超长正文建议测试",
          body: "这是一段超过一百四十个字符的测试正文，用于验证字数建议不会作为硬性错误拦截创建流程。".repeat(5),
          source: "教育部《普通高等学校学生管理规定》",
          cells: { "0-0": { badge: "常规", title: "长文", face: "01" } },
        },
      ],
    },
  });
  const longBody = parseToolText(longBodyResp);
  assert.equal(longBody.isError, false, "Long body should be warning only, not an error");
  assert.ok(longBody.json.warnings.some((w) => w.includes("超过 140 字")));

  // validate_project strictCompliance check
  const invalidProjCheck = await client.request("tools/call", {
    name: "validate_project",
    arguments: {
      strictCompliance: true,
      project: {
        ...eduProj,
        scenes: [
          {
            ...eduProj.scenes[0],
            source: "编造",
          },
        ],
      },
    },
  });
  assert.equal(parseToolText(invalidProjCheck).isError, true, "validate_project must reject fabricated source");

  console.log("[PASS] Case 3: Compliance blocking & warning-only editorial suggestions");

  return { medProj, eduProj, tempDir };
}

async function testHeadlessRendering(client, eduProj, tempDir) {
  // Keep scene durations short (0.5s each) for fast E2E MP4 verification while preserving compliance
  const fastProj = {
    ...eduProj,
    scenes: eduProj.scenes.map((s) => ({ ...s, d: 0.5 })),
  };

  // 1. render_scene_preview
  const previewPath = path.join(tempDir, "preview-scene-1.png");
  const prevResp = await client.request(
    "tools/call",
    {
      name: "render_scene_preview",
      arguments: {
        project: fastProj,
        sceneIndex: 0,
        outputPngPath: previewPath,
        allowPlaceholderAssets: true,
      },
    },
    60000,
  );
  const prev = parseToolText(prevResp);
  assert.equal(prev.isError, false, `render_scene_preview failed: ${prev.text}`);
  assert.ok(fs.existsSync(previewPath), "Preview PNG was not created");
  const pngBuf = fs.readFileSync(previewPath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(pngBuf.subarray(0, 8).equals(pngSig), "Invalid PNG signature");
  const pngWidth = pngBuf.readUInt32BE(16);
  const pngHeight = pngBuf.readUInt32BE(20);
  assert.equal(pngWidth, 1080, "PNG width should be 1080");
  assert.equal(pngHeight, 1440, "PNG height should be 1440");
  assert.ok(
    prev.content.some((c) => c.type === "image" && c.mimeType === "image/png"),
    "render_scene_preview should return base64 PNG image block",
  );
  console.log(`[PASS] render_scene_preview: ${pngWidth}x${pngHeight}, ${pngBuf.length} bytes`);

  // 2. render_video (without passing medicalAccuracyConfirmed)
  const videoOutDir = path.join(tempDir, "video-out");
  const renderResp = await client.request(
    "tools/call",
    {
      name: "render_video",
      arguments: {
        project: fastProj,
        outputDir: videoOutDir,
        baseName: "辅导员值班测试",
        formats: ["mp4", "html", "json", "txt"],
        allowPlaceholderAssets: true,
      },
    },
    120000,
  );
  const rendered = parseToolText(renderResp);
  assert.equal(rendered.isError, false, `render_video failed: ${rendered.text}`);

  const { files } = rendered.json;
  for (const key of ["mp4", "html", "json", "description"]) {
    assert.ok(files[key] && fs.existsSync(files[key]), `Missing exported file for ${key}`);
  }

  const mp4Size = fs.statSync(files.mp4).size;
  const htmlSize = fs.statSync(files.html).size;
  const jsonSize = fs.statSync(files.json).size;
  const txtSize = fs.statSync(files.description).size;

  assert.ok(mp4Size > 1000, `MP4 size too small: ${mp4Size}`);
  assert.ok(htmlSize > 10000, `HTML size too small: ${htmlSize}`);
  assert.ok(jsonSize > 100, `JSON size too small: ${jsonSize}`);
  assert.ok(txtSize > 50, `Description txt size too small: ${txtSize}`);

  const txtContent = fs.readFileSync(files.description, "utf8");
  assert.ok(txtContent.includes("@Ryuvanha"), ".简介.txt must contain @Ryuvanha");
  assert.ok(
    txtContent.includes("https://space.bilibili.com/111047096"),
    ".简介.txt must contain author Bilibili URL",
  );
  assert.ok(
    txtContent.includes("教育部令第41号"),
    ".简介.txt must contain case source",
  );
  assert.ok(
    !txtContent.includes("线下就医"),
    "Non-medical .简介.txt must not force medical disclaimer",
  );

  const exportedJson = JSON.parse(fs.readFileSync(files.json, "utf8"));
  assertFrontendValidate(exportedJson);

  const htmlContent = fs.readFileSync(files.html, "utf8");
  assert.ok(htmlContent.includes('id="data"') && htmlContent.includes("window.seekFrame"), "HTML export missing player bundle");

  console.log(
    `[PASS] render_video E2E: mp4=${mp4Size}B, html=${htmlSize}B, json=${jsonSize}B, txt=${txtSize}B`,
  );
}

async function main() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "muge-mcp-test-"));
  const client = new McpTestClient("jsonl");
  try {
    await testProtocolHandshake("jsonl");
    await testProtocolHandshake("lsp");

    await client.request("initialize", { protocolVersion: "2024-11-05" });
    client.notify("notifications/initialized", {});

    const { eduProj } = await testProjectCreationAndCompliance(client, tempDir);
    await testHeadlessRendering(client, eduProj, tempDir);

    console.log("ALL MCP TESTS PASSED!");
  } finally {
    await client.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
