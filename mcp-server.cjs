const fs = require("fs");
const path = require("path");
const { version } = require("./version.json");
const core = require("./mcp-core.cjs");

function log(...args) {
  process.stderr.write(`[muge-mcp] ${args.join(" ")}\n`);
}

function loadProjectInput(args) {
  if (args && args.project && typeof args.project === "object") {
    return args.project;
  }
  if (args && typeof args.projectPath === "string" && args.projectPath.trim()) {
    const abs = path.resolve(args.projectPath.trim());
    if (!fs.existsSync(abs)) {
      throw Error(`找不到工程文件：${abs}`);
    }
    return JSON.parse(fs.readFileSync(abs, "utf8"));
  }
  throw Error("请提供 project（工程 JSON 对象）或 projectPath（工程文件路径）。");
}

const TOOLS = [
  {
    name: "get_guidelines",
    description:
      "获取「幕格 · 扎啤医院剧情编辑器」的多题材二创规范、四项硬性规定（出处二选一、文本真实可靠、@Ryuvanha 署名、反恶搞声明）、编排建议及仓库 AGENT 文档。",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "list_presets",
    description:
      "列出 01–39 号预置难度脸与配乐详情（id、起播秒数 cue、时长、情绪/棘手度分级、是否在默认色板）及本机运行环境就绪状态（Edge、FFmpeg、Playwright、预置素材磁盘状态）。",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "create_project",
    description:
      "支持医学科普及各行业/学科题材（如大学辅导员、运维工程师、法务值班等）的幕格工程 JSON 构建工具。支持自动估算每幕秒数 d、保留 footerNote 与单幕 source（默认不再重复拼进 body）、可选追加片尾「参考资料与模板致谢」幕、合规审查、保存 .json 并生成 B站简介文案。",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "主标题，例如“感染科一线医生”或“高校一线辅导员”" },
        kicker: { type: "string", description: "左上角引题，默认“假如你是今天的”" },
        sub: { type: "string", description: "栏目副标题，医学默认“门诊  /  病房  /  会诊”，其他题材默认“日常  /  应急  /  复盘”" },
        domain: {
          type: "string",
          description: "可选题材领域（如 medical、education、ops、legal、general），不传时按标题与栏目自动识别",
        },
        footerNote: {
          type: "string",
          description: "可选画布底栏左注文字，例如“校园案例改编 · 模板 @Ryuvanha”",
        },
        disclaimer: {
          type: "string",
          description: "可选自定义片尾与简介说明文案（不传时按领域自动选择医学科普提示或通用内容说明）",
        },
        labels: {
          type: "array",
          items: { type: "string" },
          description: "大矩阵分组名，医学默认 [\"门诊\", \"病房\"]，其他题材默认 [\"常规\", \"突发\"]",
        },
        cols: { type: "integer", minimum: 1, maximum: 10, description: "子矩阵列数，默认 3" },
        rows: { type: "integer", minimum: 1, maximum: 10, description: "子矩阵行数，默认 2" },
        wide: { type: "integer", minimum: 1, maximum: 10, description: "大矩阵列数，默认 1" },
        ratio: {
          type: "string",
          enum: ["3:4", "9:16", "16:9", "1:1"],
          description: "画幅比例，默认 3:4",
        },
        paper: { type: "string", description: "纸张背景色，默认 #e1f7f9" },
        zoom: { type: "number", description: "正文字号（cqw），默认 2.55" },
        badge: { type: "number", description: "角标字号（cqw），默认 1.45" },
        faceSize: { type: "number", description: "槽位内难度脸缩放百分比，默认 100" },
        colors: { type: "object", description: "可选文字颜色覆写映射" },
        fonts: { type: "object", description: "可选文字字号覆写映射" },
        keepFocus: { type: "boolean" },
        cues: { type: "object", description: "可选难度脸起播秒数覆写" },
        custom: { type: "array", description: "可选自定义难度脸（含 data:image/ 与 data:audio/）" },
        music: { type: "array", description: "可选工程独立音乐（含 data:audio/）" },
        sourceVerified: {
          type: "boolean",
          description: "可选内容真实性确认标记；默认视为已核实真实信源，仅在显式传入 false 时拦截。",
        },
        medicalAccuracyConfirmed: {
          type: "boolean",
          description:
            "向后兼容旧参数（等效于 sourceVerified）；不再强制必填，仅在显式传入 false 时拦截。",
        },
        autoAppendCreditsScene: {
          type: "boolean",
          description: "是否自动在末尾追加片尾「参考资料与模板致谢」幕，默认 true；设为 false 且案例幕已有真实 source 时同样合法通过。",
        },
        embedSourceInBody: {
          type: "boolean",
          description: "是否将每幕 source 额外拼接到正文底部，默认 false（前端画布已原生在底栏渲染 scene.source）。",
        },
        strictCompliance: {
          type: "boolean",
          description: "是否开启严格合规校验，默认 true。",
        },
        outputPath: {
          type: "string",
          description: "可选保存路径，例如 out/mcp/心内科值班.json",
        },
        scenes: {
          type: "array",
          minItems: 1,
          description: "分幕打点列表（片尾汇总出处或各案例幕填写 source 二选一或兼备；禁止“无/待定/编造/虚构”占位词）",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              d: {
                type: "number",
                description: "可选停留秒数（0.1~3600）；不填时按有效字数自动打点估算（3.0~12.0s）",
              },
              time: { type: "string", description: "剧情时间，例如 08:30" },
              phase: { type: "string", description: "时段标签，例如 上午门诊 / 学生谈话 / 值班告警" },
              event: { type: "string", description: "事件编号，例如 第 01 位 / 事件 01" },
              headline: { type: "string", description: "剧情大标题" },
              score: { type: "string", description: "关键指标/数值说明" },
              body: { type: "string", description: "正文，支持 **重点词** 标红，建议不超过 140 字" },
              source: {
                type: "string",
                description: "真实可查的参考出处（教材、指南、法规、官方文件、标准文档等；禁止“无/待定/编造/虚构”等占位词）",
              },
              fx: {
                type: "string",
                enum: ["无", "震动", "闪烁", "弹出", "警报", "黑屏"],
                description: "特效，默认“无”",
              },
              cells: {
                type: "object",
                description: "槽位映射，如 {\"0-0\": {\"badge\": \"初诊\", \"title\": \"心衰\", \"face\": \"15\"}}",
              },
              focus: {
                type: "array",
                items: { type: "string" },
                description: "绿框焦点槽位键列表；省略时自动聚焦所有已填 face 的槽位",
              },
              mode: {
                type: "string",
                enum: ["自动", "指定", "叠加", "静音"],
                description: "配乐模式，默认“自动”",
              },
              pick: { type: "string", description: "mode 为“指定”时选中的槽位键或 @music" },
              vol: { type: "object", description: "各槽位/独立配乐音量系数映射，默认 1" },
              musicId: { type: "string", description: "独立配乐 ID（可填预置编号 01~39 或自定义音乐 ID）" },
              photo: { type: "string", description: "可选内嵌插图 data:image/..." },
              isTransition: { type: "boolean", description: "是否为纯过场幕" },
            },
            required: ["headline", "body"],
          },
        },
      },
      required: ["scenes"],
    },
  },
  {
    name: "validate_project",
    description:
      "校验现有工程 JSON 对象或文件：检查技术格式兼容性（与前端编辑器 validate() 一致）、参考出处完整性（片尾或案例二选一）、防恶搞占位词拦截、@Ryuvanha 署名提醒及单幕字数溢出建议。",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "object", description: "工程 JSON 对象（与 projectPath 二选一）" },
        projectPath: { type: "string", description: "工程 .json 文件路径（与 project 二选一）" },
        strictCompliance: {
          type: "boolean",
          description: "是否启用严格二创与出处合规拦截，默认 true",
        },
        sourceVerified: {
          type: "boolean",
          description: "可选真实性确认标记（显式 false 时拦截）",
        },
        medicalAccuracyConfirmed: {
          type: "boolean",
          description: "可选向后兼容确认标记（显式 false 时拦截）",
        },
      },
    },
  },
  {
    name: "render_scene_preview",
    description:
      "使用 Playwright + 无头 Edge 在独立临时端口渲染指定幕的 PNG 预览图，供 AI 或用户核查排版、文字换行与难度脸显示。纯源码缺少预置素材时可传 allowPlaceholderAssets: true。",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "object", description: "工程 JSON 对象（与 projectPath 二选一）" },
        projectPath: { type: "string", description: "工程 .json 文件路径（与 project 二选一）" },
        sceneIndex: { type: "integer", minimum: 0, description: "要预览的幕索引（从 0 开始），默认 0" },
        elapsedInScene: { type: "number", minimum: 0, description: "幕内采样秒数，默认 0.2" },
        outputPngPath: { type: "string", description: "输出 PNG 路径，默认 out/mcp/preview-scene-N.png" },
        allowPlaceholderAssets: {
          type: "boolean",
          description: "当仓库缺少 预置素材/faces/*.png 时是否自动生成编号占位图，默认 false",
        },
      },
    },
  },
  {
    name: "render_video",
    description:
      "一键全自动导出 MP4 成片、独立离线 HTML 播放器、可编辑 JSON 工程及 B站简介出处文本（.简介.txt）。渲染前会检查工程格式、有效出处与反恶搞规则，并自动在简介中署名 @Ryuvanha。",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "object", description: "工程 JSON 对象（与 projectPath 二选一）" },
        projectPath: { type: "string", description: "工程 .json 文件路径（与 project 二选一）" },
        outputDir: { type: "string", description: "输出目录，默认 out/mcp" },
        baseName: { type: "string", description: "输出文件名前缀，默认取 project.title" },
        formats: {
          type: "array",
          items: { type: "string", enum: ["mp4", "html", "json", "txt"] },
          description: "要导出的格式列表，默认 [\"mp4\", \"html\", \"json\", \"txt\"]",
        },
        sourceVerified: {
          type: "boolean",
          description: "可选真实性确认标记（显式 false 时拦截）",
        },
        medicalAccuracyConfirmed: {
          type: "boolean",
          description: "可选向后兼容确认标记（显式 false 时拦截）",
        },
        allowPlaceholderAssets: {
          type: "boolean",
          description: "纯源码无预置图音时是否启用占位 PNG + FFmpeg 静音轨，默认 false。",
        },
        strictCompliance: {
          type: "boolean",
          description: "是否强制严格合规校验，默认 true。",
        },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case "get_guidelines":
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(core.getGuidelines(), null, 2),
          },
        ],
        isError: false,
      };

    case "list_presets":
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(core.listPresets(), null, 2),
          },
        ],
        isError: false,
      };

    case "create_project": {
      const result = core.createProject(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
        isError: false,
      };
    }

    case "validate_project": {
      const project = loadProjectInput(args);
      const result = core.validateProject(project, {
        strictCompliance: args.strictCompliance !== false,
        sourceVerified: args.sourceVerified,
        medicalAccuracyConfirmed: args.medicalAccuracyConfirmed,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
        isError: !result.valid,
      };
    }

    case "render_scene_preview": {
      const project = loadProjectInput(args);
      const result = await core.renderScenePreview({
        project,
        sceneIndex: args.sceneIndex ?? 0,
        elapsedInScene: args.elapsedInScene,
        outputPngPath: args.outputPngPath,
        allowPlaceholderAssets: Boolean(args.allowPlaceholderAssets),
      });
      const content = [
        {
          type: "text",
          text: JSON.stringify(result, null, 2),
        },
      ];
      if (fs.existsSync(result.outputPngPath)) {
        const stat = fs.statSync(result.outputPngPath);
        if (stat.size <= 5 * 1024 * 1024) {
          content.push({
            type: "image",
            data: fs.readFileSync(result.outputPngPath).toString("base64"),
            mimeType: "image/png",
          });
        }
      }
      return { content, isError: false };
    }

    case "render_video": {
      const project = loadProjectInput(args);
      const result = await core.renderVideo({
        project,
        outputDir: args.outputDir,
        baseName: args.baseName,
        formats: args.formats,
        sourceVerified: args.sourceVerified,
        medicalAccuracyConfirmed: args.medicalAccuracyConfirmed,
        allowPlaceholderAssets: Boolean(args.allowPlaceholderAssets),
        strictCompliance: args.strictCompliance !== false,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result, null, 2),
          },
        ],
        isError: false,
      };
    }

    default:
      throw Error(`未知工具：${name}`);
  }
}

function getResourcesList() {
  return [
    {
      uri: "muge://guidelines/agent",
      name: "AI 创作与二创合规指南",
      description: "仓库 AGENT/AGENTS 文档及 @Ryuvanha 二创署名、多题材参考出处四项硬性规范",
      mimeType: "text/markdown",
    },
    {
      uri: "muge://presets/catalog",
      name: "01-39 难度脸与配乐目录",
      description: "预置难度脸清单、起播点、临床分级及当前运行环境检查结果",
      mimeType: "application/json",
    },
    {
      uri: "muge://examples/sample",
      name: "示例工程 JSON",
      description: "官方 3 幕示例工程结构参考（精神科一线医生）",
      mimeType: "application/json",
    },
  ];
}

function readResource(uri) {
  if (uri === "muge://guidelines/agent") {
    const g = core.getGuidelines();
    const text = [
      "# 幕格 · 扎啤医院剧情编辑器 AI 创作规范",
      "",
      `- **模板原作者**：${g.templateAuthor.name}（${g.templateAuthor.aliases.join(" / ")}）`,
      `- **原作者主页**：${g.templateAuthor.url}`,
      "",
      "## 四项硬性规定",
      ...g.mandatoryRules.map((r, i) => `${i + 1}. ${r}`),
      "",
      "## 仓库工作流文档",
      g.agentDocContent || "（当前目录未找到 AGENT.md / AGENTS.md）",
    ].join("\n");
    return {
      contents: [{ uri, mimeType: "text/markdown", text }],
    };
  }
  if (uri === "muge://presets/catalog") {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(core.listPresets(), null, 2),
        },
      ],
    };
  }
  if (uri === "muge://examples/sample") {
    const samplePath = core.resolveRepoFile("examples/示例工程.json", "示例工程.json");
    if (!samplePath) {
      throw Error("找不到示例工程.json");
    }
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: fs.readFileSync(samplePath, "utf8"),
        },
      ],
    };
  }
  throw Error(`未知资源 URI：${uri}`);
}

const PROMPTS = [
  {
    name: "create_duty_video",
    description:
      "引导 AI 按「真实信源检索 → 分幕打点编排 → 合规与出处校验 → 预览截图 → 全自动导出视频」流程创作任意行业/学科题材的值班剧情与科普短片。",
    arguments: [
      {
        name: "role",
        description: "角色或职业题材，例如“感染科一线医生”“高校一线辅导员”“系统运维值班工程师”“企业法务值班”",
        required: true,
      },
      {
        name: "caseCount",
        description: "案例/事件幕数（建议 4~10 幕），默认 6",
        required: false,
      },
      {
        name: "ratio",
        description: "画幅比例（3:4 | 9:16 | 16:9 | 1:1），默认 3:4",
        required: false,
      },
    ],
  },
  {
    name: "create_medical_duty_video",
    description:
      "（医学题材兼容模板）引导 AI 按「真实文献检索 → 分幕打点编排 → 合规与出处校验 → 预览截图 → 全自动导出视频」流程创作医学值班科普短片。",
    arguments: [
      {
        name: "department",
        description: "临床科室或主题，例如“心内科”“急诊科”“神经内科”",
        required: true,
      },
      {
        name: "caseCount",
        description: "病例/事件幕数（建议 4~10 幕），默认 6",
        required: false,
      },
      {
        name: "ratio",
        description: "画幅比例（3:4 | 9:16 | 16:9 | 1:1），默认 3:4",
        required: false,
      },
    ],
  },
];

function getPrompt(name, args = {}) {
  if (name !== "create_duty_video" && name !== "create_medical_duty_video") {
    throw Error(`未知提示词模板：${name}`);
  }
  const isLegacyMedical = name === "create_medical_duty_video";
  const role = isLegacyMedical
    ? `${String(args.department || "急诊科").trim()}一线医生`
    : String(args.role || "感染科一线医生").trim();
  const caseCount = Number(args.caseCount) > 0 ? Number(args.caseCount) : 6;
  const ratio = ["3:4", "9:16", "16:9", "1:1"].includes(args.ratio)
    ? args.ratio
    : "3:4";

  const promptText = [
    `请以「${role}」为主题，创作一条共 ${caseCount} 个核心案例幕（画幅 ${ratio}）的「假如你是今天的${role}」剧情科普短片，并全自动生成幕格工程与成片。`,
    "",
    "请严格按以下步骤调用 MCP 工具：",
    "1. **读取规范与素材目录**：先调用 `get_guidelines` 和 `list_presets`，确认 01–39 号难度脸分级、音画起播点及本机 Edge/FFmpeg/预置素材状态。",
    "2. **核实真实信源**：",
    `   - 针对「${role}」挑选 ${caseCount} 个由浅入深、具有真实专业处置价值的典型情境（合理搭配 01-08 常规、09-18 警惕、19-29 疑难/高压、30-39 极高风险难度脸）。`,
    "   - 在各案例幕 `source` 或片尾幕中标明真实可查的出处（如教材/临床指南、教育部规定、行业技术文档、法律法规等），严禁编造或填写“无/待定/虚构”。",
    "   - 内容须客观、尊重当事人与一线从业者，严禁恶搞或胡编乱造。",
    "3. **编写分幕打点文案并生成工程**：",
    "   - 每幕包含 `time`、`phase`、`event`、`headline`、`score`、`body`（核心要点用 `**文字**` 标红，建议不超过 140 字）、`source`、`cells`（含对应 `face` 编号）、`fx` 与配乐 `mode`。",
    "   - 无需手动把 `source` 拼接进 `body`（默认 `embedSourceInBody: false`，画布底栏会自动渲染 `source` 与 `footerNote`）。",
    "   - 无需手动计算每幕时长时可省略 `d`，由 `create_project` 按字数自动估算打点停留秒数。",
    "   - 调用 `create_project` 生成工程 JSON 与发布简介（默认包含 `@Ryuvanha` 署名 `https://space.bilibili.com/111047096`；若传 `autoAppendCreditsScene: false` 可在 `footerNote` 标注 `@Ryuvanha`）。",
    "4. **预览与全自动导出**：",
    "   - 调用 `render_scene_preview` 抽检关键幕截图，确认文字无溢出或排版拥挤。",
    "   - 确认无误后调用 `render_video`，一次性导出 `.mp4`、`.html`、`.json` 与 `.简介.txt`。",
  ].join("\n");

  return {
    description: `${role} 剧情科普短片全自动创作工作流`,
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: promptText,
        },
      },
    ],
  };
}

// --- JSON-RPC 2.0 & Dual Stdio Framing (Newline-delimited JSON + Content-Length) ---
function createTransport(onMessage) {
  let buffer = Buffer.alloc(0);
  let lastMode = "jsonl";

  function writeMessage(obj, mode = lastMode) {
    const json = JSON.stringify(obj);
    if (mode === "lsp") {
      const body = Buffer.from(json, "utf8");
      const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
      process.stdout.write(Buffer.concat([header, body]));
    } else {
      process.stdout.write(json + "\n");
    }
  }

  function consume() {
    while (buffer.length > 0) {
      // Skip leading blank CR/LF
      let skip = 0;
      while (
        skip < buffer.length &&
        (buffer[skip] === 0x0d || buffer[skip] === 0x0a)
      ) {
        skip++;
      }
      if (skip > 0) buffer = buffer.subarray(skip);
      if (buffer.length === 0) break;

      const headSlice = buffer.subarray(0, Math.min(buffer.length, 64)).toString("ascii");
      if (/^Content-Length:/i.test(headSlice)) {
        const crlfSep = buffer.indexOf("\r\n\r\n");
        const lfSep = buffer.indexOf("\n\n");
        let headerEnd = -1;
        let sepLen = 0;
        if (crlfSep !== -1 && (lfSep === -1 || crlfSep < lfSep)) {
          headerEnd = crlfSep;
          sepLen = 4;
        } else if (lfSep !== -1) {
          headerEnd = lfSep;
          sepLen = 2;
        }
        if (headerEnd === -1) break;

        const headerText = buffer.subarray(0, headerEnd).toString("ascii");
        const lenMatch = /Content-Length:\s*(\d+)/i.exec(headerText);
        if (!lenMatch) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const contentLen = Number(lenMatch[1]);
        const msgStart = headerEnd + sepLen;
        if (buffer.length < msgStart + contentLen) break;

        const bodyBuf = buffer.subarray(msgStart, msgStart + contentLen);
        buffer = buffer.subarray(msgStart + contentLen);
        lastMode = "lsp";
        dispatchRaw(bodyBuf.toString("utf8"), "lsp");
      } else {
        const nl = buffer.indexOf(0x0a);
        if (nl === -1) break;
        const line = buffer.subarray(0, nl).toString("utf8").replace(/\r$/, "").trim();
        buffer = buffer.subarray(nl + 1);
        if (!line) continue;
        lastMode = "jsonl";
        dispatchRaw(line, "jsonl");
      }
    }
  }

  async function dispatchRaw(raw, mode) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      writeMessage(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: " + e.message },
        },
        mode,
      );
      return;
    }
    try {
      const response = await onMessage(msg);
      if (response !== undefined && response !== null) {
        writeMessage(response, mode);
      }
    } catch (e) {
      if (msg && msg.id !== undefined) {
        writeMessage(
          {
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32603, message: e.message || String(e) },
          },
          mode,
        );
      } else {
        log("Unhandled notification error:", e.stack || e.message);
      }
    }
  }

  return {
    push(chunk) {
      buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
      consume();
    },
    flushPending() {
      // Handle trailing single line without trailing newline on stdin EOF
      const rest = buffer.toString("utf8").trim();
      if (rest && !/^Content-Length:/i.test(rest)) {
        buffer = Buffer.alloc(0);
        return dispatchRaw(rest, lastMode);
      }
      return Promise.resolve();
    },
  };
}

async function handleJsonRpc(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid Request" },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const { id, method, params = {} } = msg;

  // Notifications have no id and MUST NOT receive a response
  if (!hasId) {
    if (method === "notifications/initialized") {
      log("Client initialized");
    }
    return null;
  }

  try {
    let result;
    switch (method) {
      case "initialize": {
        const clientProto =
          typeof params.protocolVersion === "string" && params.protocolVersion
            ? params.protocolVersion
            : "2024-11-05";
        result = {
          protocolVersion: clientProto,
          capabilities: {
            tools: {},
            resources: {},
            prompts: {},
          },
          serverInfo: {
            name: "zhapi-hospital-editor",
            version,
          },
          instructions:
            "幕格 · 扎啤医院剧情编辑器 MCP 服务（支持医学科普与任意行业/学科题材）。创作前可调用 get_guidelines 与 list_presets；须在片尾或各案例幕注明真实参考出处，并在简介或画面署名模板原作者 @Ryuvanha（https://space.bilibili.com/111047096）。",
        };
        break;
      }
      case "ping":
        result = {};
        break;
      case "tools/list":
        result = { tools: TOOLS };
        break;
      case "tools/call": {
        if (!params || typeof params.name !== "string") {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "Missing tool name" },
          };
        }
        try {
          result = await handleToolCall(params.name, params.arguments || {});
        } catch (err) {
          result = {
            content: [{ type: "text", text: err.message || String(err) }],
            isError: true,
          };
        }
        break;
      }
      case "resources/list":
        result = { resources: getResourcesList() };
        break;
      case "resources/read": {
        if (!params || typeof params.uri !== "string") {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "Missing resource uri" },
          };
        }
        result = readResource(params.uri);
        break;
      }
      case "prompts/list":
        result = { prompts: PROMPTS };
        break;
      case "prompts/get": {
        if (!params || typeof params.name !== "string") {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: "Missing prompt name" },
          };
        }
        result = getPrompt(params.name, params.arguments || {});
        break;
      }
      default:
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        };
    }

    return { jsonrpc: "2.0", id, result };
  } catch (e) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: e.message || String(e) },
    };
  }
}

function printHelp() {
  const serverAbs = path.join(__dirname, "mcp-server.cjs");
  console.log(
    [
      `幕格 · 扎啤医院剧情编辑器 MCP Server v${version}`,
      "",
      "用法：",
      "  node mcp-server.cjs           启动标准 MCP Stdio 服务端（兼容换行 JSON 与 Content-Length 帧）",
      "  node mcp-server.cjs --check   检查本地环境（Edge / FFmpeg / Playwright / 预置素材 / 构建产物）",
      "  node mcp-server.cjs --help    显示本帮助与客户端配置示例",
      "",
      "提供工具（tools）：",
      "  - get_guidelines        获取创作规范、四项硬性规定及 @Ryuvanha 二创声明",
      "  - list_presets          获取 01–39 号难度脸、配乐起播点与环境就绪状态",
      "  - create_project        构建合规工程 JSON、时间轴与 B站简介文案",
      "  - validate_project      校验格式合法性、参考出处、反恶搞标记与字数建议",
      "  - render_scene_preview  无头渲染单幕 PNG 预览图",
      "  - render_video          一键全自动导出 MP4 / HTML / JSON / .简介.txt",
      "",
      "MCP 客户端配置示例（Claude Desktop / Cursor / Antigravity）：",
      JSON.stringify(
        {
          mcpServers: {
            "zhapi-hospital-editor": {
              command: process.execPath,
              args: [serverAbs],
            },
          },
        },
        null,
        2,
      ),
    ].join("\n"),
  );
}

function runCheck() {
  const { environment } = core.listPresets();
  const agentFile = core.resolveRepoFile("AGENT.md", "AGENTS.md");
  const sampleFile = core.resolveRepoFile("examples/示例工程.json", "示例工程.json");
  const report = {
    server: "zhapi-hospital-editor",
    version,
    templateAuthor: core.TEMPLATE_AUTHOR,
    environment,
    files: {
      agentDoc: agentFile || null,
      sampleProject: sampleFile || null,
    },
    readyForProjectCreation: true,
    readyForHtmlPack: environment.playerBuilt && environment.styleExists,
    readyForPreviewPng:
      environment.playerBuilt &&
      environment.styleExists &&
      environment.playwrightAvailable &&
      environment.edgeAvailable,
    readyForMp4Render:
      environment.playerBuilt &&
      environment.styleExists &&
      environment.playwrightAvailable &&
      environment.edgeAvailable &&
      environment.ffmpegAvailable,
  };
  console.log(JSON.stringify(report, null, 2));
}

function startStdioServer() {
  const transport = createTransport(handleJsonRpc);
  process.stdin.on("data", (chunk) => transport.push(chunk));
  process.stdin.on("end", () => {
    void transport.flushPending();
  });
  process.stdin.resume();
  log(`v${version} stdio server ready`);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
  } else if (args.includes("--check")) {
    runCheck();
  } else {
    startStdioServer();
  }
}

module.exports = {
  TOOLS,
  PROMPTS,
  handleJsonRpc,
  handleToolCall,
  getResourcesList,
  readResource,
  getPrompt,
  createTransport,
};
