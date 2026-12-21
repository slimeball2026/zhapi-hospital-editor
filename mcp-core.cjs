const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { spawn } = require("child_process");
const zlib = require("zlib");
const {
  edgePath,
  ffmpegPath,
  findEdge,
  findFfmpeg,
  ff,
  chromium: serverChromium,
} = require("./server.cjs");
const { version } = require("./version.json");

const ROOT_DIR = __dirname;
const INDEPENDENT = "@music";

const TEMPLATE_AUTHOR = Object.freeze({
  name: "@Ryuvanha",
  aliases: ["扎啤医院院长", "胡闹病房院长"],
  url: "https://space.bilibili.com/111047096",
});

const DIMS = Object.freeze({
  "3:4": [1080, 1440],
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "1:1": [1080, 1080],
});

const VALID_MODES = ["自动", "指定", "叠加", "静音"];
const VALID_FX = ["无", "震动", "闪烁", "弹出", "警报", "黑屏"];

const TRIM_DB = Object.freeze({
  "01": -7.5, "02": 1.4, "03": -7.7, "04": -5.6, "05": -7.4,
  "06": 2.0, "07": -3.8, "08": -4.1, "09": 3.0, "10": -3.9,
  "11": -7.2, "12": 10.0, "13": 2.0, "14": 5.8, "15": -3.6,
  "16": 6.0, "17": 3.6, "18": -0.6, "19": -1.4, "20": -5.9,
  "21": 10.4, "22": -8.8, "23": 9.9, "24": -1.0, "25": 2.7,
  "26": -0.4, "27": 3.2, "28": 3.6, "29": 5.9, "30": 2.5,
  "31": -4.0, "32": 1.2, "33": 9.6, "34": 3.0, "35": -2.0,
  "36": 8.1, "37": 9.4, "38": -2.3, "39": -5.9,
});

const INVALID_SOURCE_REGEX =
  /^(?:无|暂无|待定|待补充|待完善|待查|编造|虚构|未知|测试|随便|略|none|null|undefined|tbd|todo|n\/?a)$/i;
const FABRICATED_SOURCE_REGEX = /(?:编造|虚构|胡编|待定|暂缺|待补充|随便写)/i;
const SPOOF_CONTENT_REGEX =
  /(?:恶搞|胡编乱造|瞎编|编造病例|编造案例|戏谑患者|拿病人开涮|地狱笑话|纯属虚构搞笑)/;
const MEDICAL_DOMAIN_REGEX =
  /(?:医|诊|病|药|护|急诊|门诊|病房|住院|临床|患者|护理|内科|外科|儿科|妇科|产科|眼科|耳鼻喉|口腔科|皮肤科|精神科|感染科|肿瘤科|骨科|神经科|心内科|呼吸科|消化科|泌尿科|内分泌科|风湿科|血液科|全科|重症|检验科|影像科|病理科|麻醉科)/;

function detectDomain(obj = {}) {
  if (obj && typeof obj.domain === "string" && obj.domain.trim()) {
    return obj.domain.trim().toLowerCase() === "medical" ? "medical" : "general";
  }
  const parts = [
    obj?.title,
    obj?.sub,
    obj?.kicker,
    ...(Array.isArray(obj?.labels) ? obj.labels : []),
  ]
    .filter(Boolean)
    .join(" ");
  if (!parts.trim()) return "medical";
  return MEDICAL_DOMAIN_REGEX.test(parts) ? "medical" : "general";
}

function resolveRepoFile(...candidates) {
  for (const rel of candidates) {
    const abs = path.join(ROOT_DIR, rel);
    if (fs.existsSync(abs)) return abs;
  }
  return "";
}

function getChromium() {
  if (serverChromium) return serverChromium;
  for (const candidate of [
    path.join(ROOT_DIR, "tools", "node_modules", "playwright-core"),
    "playwright-core",
  ]) {
    try {
      const mod = require(candidate);
      if (mod && mod.chromium) return mod.chromium;
    } catch {}
  }
  return null;
}

function getTierInfo(idNum) {
  if (idNum >= 1 && idNum <= 8) {
    return {
      tier: "routine",
      clinicalLevel: "常规 / 轻松（普通门诊、轻症、基础随访、平静或微吐槽节奏）",
    };
  }
  if (idNum >= 9 && idNum <= 18) {
    return {
      tier: "alert",
      clinicalLevel: "专科常见 / 需警惕（典型急症初筛、指标异常、病情转折、节奏加快）",
    };
  }
  if (idNum >= 19 && idNum <= 29) {
    return {
      tier: "severe",
      clinicalLevel: "疑难 / 急重症（多系统受累、高危预警、紧张压迫、复杂鉴别诊断）",
    };
  }
  return {
    tier: "critical",
    clinicalLevel: "极危重 / 抢救（多器官衰竭、休克/心搏骤停/极高死亡风险、极限压迫感）",
  };
}

function readAgentDoc() {
  const file = resolveRepoFile("AGENT.md", "AGENTS.md");
  if (!file) return { path: null, content: "" };
  return {
    path: path.relative(ROOT_DIR, file).replace(/\\/g, "/"),
    content: fs.readFileSync(file, "utf8"),
  };
}

const GUIDELINES = Object.freeze({
  templateAuthor: TEMPLATE_AUTHOR,
  attributionStatement:
    `本作品基于 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.aliases.join(" / ")}）创作的「扎啤医院 / 胡闹病房」分格难度脸模板二创制作，原作者主页：${TEMPLATE_AUTHOR.url}`,
  disclaimer:
    "本内容仅供医学科普参考，不能替代线下正规诊疗，如有不适请及时就医。",
  medicalDisclaimer:
    "本内容仅供医学科普参考，不能替代线下正规诊疗，如有不适请及时就医。",
  generalDisclaimer:
    "本内容基于公开法规、制度或行业规范改编科普，仅供交流参考；具体事务请以最新官方文件及所在单位规范为准。",
  mandatoryRules: [
    "【指出实际出处】视频结尾（片尾幕）或者每一个案例的底部（单幕 source 字段）须指出实际参考出处（二选一或同时具备均合法）；严禁填写“无/待定/编造/暂无/虚构”等虚假占位词。",
    "【文本真实可靠】创作者与 AI 须核实所引用资料真实可靠；不再强制要求显式传入 medicalAccuracyConfirmed: true，但若传入 sourceVerified: false 或 medicalAccuracyConfirmed: false 则会拦截。",
    `【标注模板原作者】作品发布简介与 .简介.txt 自动包含原作者 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.url}）署名链接；若画面 footerNote 与片尾幕均未出现 @Ryuvanha，仅给出友好提醒（建议在视频简介或评论区注明模板来源），不作错误拦截。`,
    "【遵守二创声明】严禁恶搞疾病、戏谑当事人或胡编乱造；其余关于字数（140字）、标题长度、单幕时长、难度脸分级与免责声明均为编排建议，仅作 warnings 提示而不作为拦截错误。",
  ],
  writingGuide: {
    recommendedRatios: {
      "3:4": "1080x1440（默认竖屏图文卡片，B站/小红书/抖音图文短视频常用）",
      "9:16": "1080x1920（全屏竖屏短视频）",
      "16:9": "1920x1080（横屏 B站/YouTube 科普视频）",
      "1:1": "1080x1080（方形卡片）",
    },
    durationFormula:
      "未显式指定秒数 d 时，按 headline + score + body + source 有效字数估算：clamp(3.0, 12.0, round1(有效字数 / 5.5 + 1.8))",
    bodyLengthLimit: "单幕 body 建议不超过 140 字，支持用 **重点词** 标红；画布底栏会自动渲染 scene.source 与 project.footerNote，无需手动拼接出处到正文中。",
    fxOptions: VALID_FX,
    musicModeOptions: VALID_MODES,
  },
});

function getGuidelines() {
  const agentDoc = readAgentDoc();
  return {
    ...GUIDELINES,
    version,
    agentDocPath: agentDoc.path,
    agentDocContent: agentDoc.content,
  };
}

function readPresetsFile() {
  const presetsPath = path.join(ROOT_DIR, "预置素材", "presets.json");
  return JSON.parse(fs.readFileSync(presetsPath, "utf8"));
}

function listPresets() {
  const raw = readPresetsFile();
  const currentEdge = findEdge();
  const currentFfmpeg = findFfmpeg();
  const chromium = getChromium();
  const playerBuilt = Boolean(resolveRepoFile("dist/player.js"));
  const styleExists = Boolean(resolveRepoFile("src/style.css", "style.css"));

  let existingImagesCount = 0;
  let existingAudioCount = 0;

  const presets = (raw.presets || []).map((x) => {
    const idNum = Number(x.id);
    const tierInfo = getTierInfo(idNum);
    const imageRel = "预置素材/" + x.image;
    const audioRel = "预置素材/" + x.audio.file;
    const imageExists = fs.existsSync(path.join(ROOT_DIR, imageRel));
    const audioExists = fs.existsSync(path.join(ROOT_DIR, audioRel));
    if (imageExists) existingImagesCount++;
    if (audioExists) existingAudioCount++;

    const duration = Number(x.audio?.duration || 0);
    const cue = Number(x.audio?.startAt || 0);
    const playableFromCue = Number(Math.max(0, duration - cue).toFixed(3));
    const note = [x.imageNote, x.audio?.note].filter(Boolean).join("；");

    return {
      id: x.id,
      name: "难度脸 " + x.id,
      image: imageRel,
      audioFile: audioRel,
      cue,
      duration,
      playableFromCue,
      trimDb: TRIM_DB[x.id] ?? 0,
      background: x.background,
      inDefaultPalette: Boolean(x.referenceSlot),
      referenceSlot: x.referenceSlot ?? null,
      note,
      tier: tierInfo.tier,
      clinicalLevel: tierInfo.clinicalLevel,
      variant: x.variant
        ? {
            image: "预置素材/" + x.variant.image,
            background: x.variant.background,
          }
        : null,
      imageExists,
      audioExists,
      edgeAvailable: Boolean(currentEdge),
      ffmpegAvailable: Boolean(currentFfmpeg),
    };
  });

  return {
    environment: {
      rootDir: ROOT_DIR,
      version,
      edgeAvailable: Boolean(currentEdge),
      edgePath: currentEdge,
      ffmpegAvailable: Boolean(currentFfmpeg),
      ffmpegPath: currentFfmpeg,
      playwrightAvailable: Boolean(chromium),
      playerBuilt,
      styleExists,
      existingImagesCount,
      existingAudioCount,
      totalPresets: presets.length,
      presetsAssetsReady:
        existingImagesCount === presets.length &&
        existingAudioCount === presets.length,
    },
    tiers: [
      { range: "01-08", ...getTierInfo(1) },
      { range: "09-18", ...getTierInfo(9) },
      { range: "19-29", ...getTierInfo(19) },
      { range: "30-39", ...getTierInfo(30) },
    ],
    presets,
  };
}

function estimateDuration(scene = {}) {
  const fields = [scene.headline, scene.score, scene.body, scene.source];
  const chars = fields
    .map((v) =>
      String(v ?? "")
        .replace(/\*\*/g, "")
        .replace(/\s+/g, ""),
    )
    .join("").length;
  const raw = chars / 5.5 + 1.8;
  const clamped = Math.min(12.0, Math.max(3.0, raw));
  return Number(clamped.toFixed(1));
}

function isCreditsScene(scene) {
  if (!scene || typeof scene !== "object") return false;
  if (scene.id === "credits-scene" || scene.kind === "credits") return true;
  const text = `${scene.phase || ""}\n${scene.event || ""}\n${scene.headline || ""}`;
  return /参考文献|参考资料与出处|模板致谢|片尾致谢|二创声明/.test(text);
}

function isTransitionScene(scene) {
  if (!scene || typeof scene !== "object") return false;
  return (
    scene.isTransition === true ||
    scene.kind === "transition" ||
    scene.sceneType === "transition"
  );
}

function isInvalidSource(src) {
  const s = String(src ?? "").trim();
  if (!s) return true;
  if (INVALID_SOURCE_REGEX.test(s)) return true;
  if (FABRICATED_SOURCE_REGEX.test(s)) return true;
  return false;
}

function extractSceneSource(scene) {
  if (!scene || typeof scene !== "object") return "";
  if (typeof scene.source === "string" && scene.source.trim()) {
    return scene.source.trim();
  }
  const body = String(scene.body || "");
  const match = /(?:^|\n)\s*(?:参考)?(?:出处|来源)[：:]\s*([^\n]+)\s*$/.exec(body);
  return match ? match[1].trim() : "";
}

function extractCreditsLiteratureLines(creditsScene) {
  if (!creditsScene) return [];
  const lines = [];
  if (typeof creditsScene.source === "string" && creditsScene.source.trim()) {
    for (const part of creditsScene.source.split(/[；;\n]+/)) {
      const t = part.trim();
      if (
        t &&
        !/@ryuvanha|111047096|模板原作者|仅供医学科普/i.test(t) &&
        !isInvalidSource(t)
      ) {
        lines.push(t);
      }
    }
  }
  const bodyLines = String(creditsScene.body || "").split(/\r?\n/);
  for (const raw of bodyLines) {
    const line = raw.replace(/^\d+[.)、]\s*/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    if (/^(?:医学参考出处|参考文献|参考资料|参考资料与出处)[：:]?$/i.test(line)) continue;
    if (/模板原作者|@ryuvanha|111047096|免责声明|科普声明|科普提示|内容说明|仅供医学科普|线下就医|不能替代线下|基于公开法规/i.test(line))
      continue;
    if (/^\d+[.)、]/.test(raw.trim()) && !isInvalidSource(line)) {
      lines.push(line);
    }
  }
  return Array.from(new Set(lines));
}

function collectProjectSources(project, extraSources = []) {
  const seen = new Set();
  const list = [];
  const push = (val) => {
    const s = String(val || "").trim();
    if (!s || isInvalidSource(s) || seen.has(s)) return;
    seen.add(s);
    list.push(s);
  };
  for (const scene of project?.scenes || []) {
    if (isCreditsScene(scene)) continue;
    push(extractSceneSource(scene));
  }
  for (const scene of project?.scenes || []) {
    if (!isCreditsScene(scene)) continue;
    for (const s of extractCreditsLiteratureLines(scene)) push(s);
  }
  for (const s of extraSources || []) push(s);
  return list;
}

function buildCreditsScene(project, options = {}) {
  const domain = options.domain
    ? (String(options.domain).trim().toLowerCase() === "medical" ? "medical" : "general")
    : detectDomain(project);
  const isMedical = domain === "medical";
  const sources = collectProjectSources(project, options.sources || options.extraSources);
  const sourceLines = sources.length
    ? sources.map((s, i) => `${i + 1}. ${s}`).join("\n")
    : isMedical
      ? "（请补充本视频引用的真实医学指南、教材或文献出处）"
      : "（请补充本视频引用的真实法规、标准、教材或权威资料出处）";

  const disclaimerText =
    typeof options.disclaimer === "string" && options.disclaimer.trim()
      ? options.disclaimer.trim()
      : typeof project?.disclaimer === "string" && project.disclaimer.trim()
        ? project.disclaimer.trim()
        : isMedical
          ? GUIDELINES.medicalDisclaimer
          : GUIDELINES.generalDisclaimer;

  const headline = options.headline || "参考资料与模板致谢";
  const score =
    options.score ||
    `模板原作者：${TEMPLATE_AUTHOR.name}（B站 UID 111047096）`;
  const body = [
    "**参考资料与出处**",
    sourceLines,
    "",
    `**模板致谢**：本模板原作 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.aliases.join(" / ")}，${TEMPLATE_AUTHOR.url}）`,
    `**${isMedical ? "科普提示" : "内容说明"}**：${disclaimerText}`,
  ].join("\n");

  const source = sources.length
    ? `${sources.join("；")}；模板原作者 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.url}）`
    : `模板原作者 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.url}）`;

  const scene = {
    id: "credits-scene",
    d: 5,
    time: options.time || "END",
    phase: options.phase || "片尾致谢",
    event: options.event || "参考文献与二创声明",
    headline,
    score,
    body,
    source,
    cells: options.cells && typeof options.cells === "object" ? options.cells : {},
    focus: Array.isArray(options.focus) ? options.focus : [],
    mode: options.mode || (options.musicId ? "指定" : "静音"),
    pick: options.pick ?? (options.musicId ? INDEPENDENT : ""),
    vol: options.vol && typeof options.vol === "object" ? options.vol : {},
    photo: options.photo || "",
    fx: options.fx || "无",
  };
  if (options.musicId) scene.musicId = options.musicId;
  scene.d =
    options.d !== undefined && options.d !== null
      ? Number(options.d)
      : estimateDuration(scene);
  return scene;
}

function getSlots(project) {
  const labels = Array.isArray(project?.labels) ? project.labels : [];
  const cols = Number(project?.cols || 0);
  const rows = Number(project?.rows || 0);
  return labels.flatMap((_, g) =>
    Array.from({ length: cols * rows }, (_, i) => `${g}-${i}`),
  );
}

function buildAudioSources(project, overrides = {}) {
  const raw = readPresetsFile();
  const base = (raw.presets || []).map((x) => {
    const cue = project?.cues?.[x.id] ?? x.audio?.startAt ?? 0;
    return {
      id: x.id,
      name: "难度脸 " + x.id,
      image: "预置素材/" + x.image,
      music: overrides[x.id]?.music ?? "预置素材/" + x.audio.file,
      cue: overrides[x.id]?.cue ?? cue,
      trimDb: TRIM_DB[x.id] ?? 0,
      show: Boolean(x.referenceSlot),
    };
  });
  const custom = (project?.custom || []).map((f) => ({
    ...f,
    cue: project?.cues?.[f.id] ?? f.cue ?? 0,
  }));
  const faces = [...base, ...custom];
  const sources = [...faces, ...(project?.music || [])];
  return { base, faces, sources };
}

function tracks(project, audioSources) {
  let t = 0;
  const clips = [];
  const validSlots = new Set(getSlots(project));
  for (const s of project.scenes || []) {
    const active = (s.focus || []).filter(
      (k) => s.cells?.[k]?.face && validSlots.has(k),
    );
    const sources = s.musicId ? [INDEPENDENT, ...active] : active;
    const keys =
      s.mode === "静音"
        ? []
        : s.mode === "叠加"
          ? sources
          : s.mode === "指定" && sources.includes(s.pick)
            ? [s.pick]
            : active.slice(-1);

    for (const k of keys) {
      const id = k === INDEPENDENT ? s.musicId : s.cells[k].face;
      const f = audioSources.find((x) => x.id === id);
      if (!f) continue;
      const key = k + ":" + f.id;
      const gain = (s.vol?.[k] ?? 1) * 10 ** ((f.trimDb ?? 0) / 20);
      const prev = clips.find((c) => c.key === key && Math.abs(c.end - t) < 1e-9);
      if (prev && prev.gain === gain) {
        prev.end = t + s.d;
      } else {
        clips.push({
          id: f.id,
          key,
          start: t,
          end: t + s.d,
          cue: prev ? prev.cue + t - prev.start : f.cue || 0,
          gain,
        });
      }
    }
    t += s.d;
  }
  return clips;
}

function validateProject(project, options = {}) {
  const strictCompliance = options?.strictCompliance !== false;
  const technicalErrors = [];
  const complianceErrors = [];
  const warnings = [];

  if (!project || typeof project !== "object") {
    return {
      valid: false,
      technicalValid: false,
      complianceValid: false,
      errors: ["工程必须是一个有效的 JSON 对象"],
      technicalErrors: ["工程必须是一个有效的 JSON 对象"],
      complianceErrors: [],
      warnings: [],
      stats: null,
    };
  }

  const rawPresets = readPresetsFile();
  const presetIds = new Set((rawPresets.presets || []).map((x) => x.id));
  const customIds = new Set(
    Array.isArray(project.custom) ? project.custom.map((f) => f && f.id).filter(Boolean) : [],
  );
  const musicIds = new Set(
    Array.isArray(project.music) ? project.music.map((m) => m && m.id).filter(Boolean) : [],
  );

  // 1. Technical format checks (matching src/editor.tsx validate())
  if (project.version !== 1) technicalErrors.push("project.version 必须为 1");
  if (project.music !== undefined) {
    if (!Array.isArray(project.music)) {
      technicalErrors.push("project.music 必须为数组");
    } else {
      project.music.forEach((m, i) => {
        if (
          !m ||
          typeof m.music !== "string" ||
          !m.music.startsWith("data:audio/") ||
          !Number.isFinite(m.cue) ||
          m.cue < 0
        ) {
          technicalErrors.push(`project.music[${i}] 格式无效（需 data:audio/ 及非负 cue）`);
        }
      });
    }
  }
  if (!Object.prototype.hasOwnProperty.call(DIMS, project.ratio)) {
    technicalErrors.push(
      `project.ratio "${project.ratio}" 无效，必须为 ${Object.keys(DIMS).join(" / ")} 之一`,
    );
  }
  if (!Array.isArray(project.scenes) || !project.scenes.length) {
    technicalErrors.push("project.scenes 必须为非空数组");
  }
  if (!Array.isArray(project.labels)) {
    technicalErrors.push("project.labels 必须为字符串数组");
  } else {
    const counts = [project.rows, project.cols, project.wide, project.labels.length];
    if (!counts.every((x) => Number.isInteger(x) && x > 0 && x <= 10)) {
      technicalErrors.push("rows、cols、wide 与 labels.length 必须为 1～10 的整数");
    }
    if (project.wide > project.labels.length) {
      warnings.push("wide 大于 labels.length，部分布局列将留空");
    }
  }
  if (project.footerNote !== undefined && typeof project.footerNote !== "string") {
    technicalErrors.push("project.footerNote 必须为字符串");
  }
  if (!Array.isArray(project.custom)) {
    technicalErrors.push("project.custom 必须为数组");
  } else {
    project.custom.forEach((f, i) => {
      if (
        !f ||
        typeof f.image !== "string" ||
        !f.image.startsWith("data:image/") ||
        typeof f.music !== "string" ||
        !f.music.startsWith("data:audio/")
      ) {
        technicalErrors.push(`project.custom[${i}] 图片或音频必须为有效 data URI`);
      }
    });
  }

  let totalDuration = 0;
  if (Array.isArray(project.scenes)) {
    project.scenes.forEach((s, idx) => {
      const label = `第 ${idx + 1} 幕`;
      if (!s || typeof s !== "object") {
        technicalErrors.push(`${label} 必须是对象`);
        return;
      }
      if (!Array.isArray(s.focus)) technicalErrors.push(`${label}.focus 必须为数组`);
      if (!s.cells || typeof s.cells !== "object")
        technicalErrors.push(`${label}.cells 必须为对象`);
      if (!s.vol || typeof s.vol !== "object")
        technicalErrors.push(`${label}.vol 必须为对象`);
      if (typeof s.body !== "string")
        technicalErrors.push(`${label}.body 必须为字符串`);
      if (!Number.isFinite(s.d) || s.d < 0.1 || s.d > 3600) {
        technicalErrors.push(`${label}.d 必须在 0.1～3600 秒之间`);
      } else {
        totalDuration += s.d;
      }
      if (s.photo && (typeof s.photo !== "string" || !s.photo.startsWith("data:image/"))) {
        technicalErrors.push(`${label}.photo 必须为空或 data:image/`);
      }
      if (s.source !== undefined && typeof s.source !== "string") {
        technicalErrors.push(`${label}.source 必须为字符串`);
      }
      if (s.mode !== undefined && !VALID_MODES.includes(s.mode)) {
        technicalErrors.push(`${label}.mode "${s.mode}" 无效，必须为 ${VALID_MODES.join("/")}`);
      }
      if (s.fx !== undefined && !VALID_FX.includes(s.fx)) {
        technicalErrors.push(`${label}.fx "${s.fx}" 无效，必须为 ${VALID_FX.join("/")}`);
      }
      if (s.cells && typeof s.cells === "object") {
        for (const [cellKey, cell] of Object.entries(s.cells)) {
          if (cell && cell.face && !presetIds.has(cell.face) && !customIds.has(cell.face)) {
            technicalErrors.push(`${label}.cells["${cellKey}"].face="${cell.face}" 不存在于预置或自定义难度脸中`);
          }
        }
      }
      if (
        s.musicId &&
        !presetIds.has(s.musicId) &&
        !customIds.has(s.musicId) &&
        !musicIds.has(s.musicId)
      ) {
        technicalErrors.push(`${label}.musicId="${s.musicId}" 未找到对应配乐资源`);
      }
    });
  }
  if (totalDuration > 14400) {
    technicalErrors.push(`工程总时长 ${totalDuration.toFixed(1)}s 超过 14400s 上限`);
  }

  // 2. Compliance & editorial checks
  const scenes = Array.isArray(project.scenes) ? project.scenes : [];
  const creditsScenes = scenes.filter(isCreditsScene);
  const hasCreditsScene = creditsScenes.length > 0;
  const creditsSources = creditsScenes.flatMap(extractCreditsLiteratureLines);
  const domain = detectDomain(project);
  const isMedical = domain === "medical";

  const allTextBlob = [
    project.title,
    project.kicker,
    project.sub,
    project.credits,
    project.footerNote,
    project.disclaimer,
    ...scenes.flatMap((s) => [
      s?.phase,
      s?.event,
      s?.headline,
      s?.score,
      s?.body,
      s?.source,
    ]),
  ]
    .filter(Boolean)
    .join("\n");

  const hasAuthorAttribution =
    /@ryuvanha/i.test(allTextBlob) || /111047096/.test(allTextBlob);
  const hasDisclaimer = isMedical
    ? /仅供医学科普|线下就医|不能替代线下/.test(allTextBlob)
    : Boolean(typeof project.disclaimer === "string" && project.disclaimer.trim()) ||
      /基于公开|仅供参考|内容说明|科普声明|免责声明/.test(allTextBlob);

  if (SPOOF_CONTENT_REGEX.test(allTextBlob)) {
    complianceErrors.push("检测到戏谑恶搞或编造案例违规字样，本模板严禁恶搞与虚假科普。");
  }

  if (options?.sourceVerified === false || options?.medicalAccuracyConfirmed === false) {
    complianceErrors.push("内容真实性确认未通过（sourceVerified / medicalAccuracyConfirmed 为 false），禁止创建或导出。");
  }

  if (!hasAuthorAttribution) {
    warnings.push(
      `请记得在发布视频简介或评论区标注模板原作者 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.url}）。`,
    );
  }

  if (!hasDisclaimer) {
    warnings.push(
      isMedical
        ? "建议在片尾幕或简介中添加医学科普提示（仅供医学科普参考，不能替代线下正规诊疗，如有不适请及时就医）。"
        : "建议在片尾幕或简介中添加通用内容说明或免责声明。",
    );
  }

  let validCaseSourcesCount = 0;
  const missingSourceSceneLabels = [];
  scenes.forEach((s, idx) => {
    if (!s || typeof s !== "object") return;
    const label = `第 ${idx + 1} 幕`;

    if (typeof s.body === "string" && s.body.length > 140) {
      warnings.push(`${label}正文 ${s.body.length} 字（超过 140 字），可能超出画布区域，建议拆分为多幕打点。`);
    }
    if (typeof s.headline === "string" && s.headline.length > 36) {
      warnings.push(`${label}剧情标题 ${s.headline.length} 字（超过 36 字），可能折行过多影响排版。`);
    }

    if (isCreditsScene(s) || isTransitionScene(s)) {
      if (typeof s.source === "string" && s.source.trim() && isInvalidSource(s.source.trim())) {
        complianceErrors.push(`${label}的 source "${s.source}" 为无效占位词。`);
      }
      return;
    }

    const rawSource = typeof s.source === "string" ? s.source.trim() : "";
    const effectiveSource = extractSceneSource(s);

    if (rawSource && isInvalidSource(rawSource)) {
      complianceErrors.push(`${label}的 source "${rawSource}" 为无效占位词，禁止填写“无/待定/编造/暂无/虚构”等词。`);
      return;
    }
    if (!effectiveSource) {
      if (creditsSources.length > 0) {
        warnings.push(`${label}未单独填写 source（已由片尾参考文献幕统一汇总）。`);
      } else {
        missingSourceSceneLabels.push(label);
      }
    } else if (isInvalidSource(effectiveSource)) {
      complianceErrors.push(`${label}的出处 "${effectiveSource}" 为无效占位词。`);
    } else {
      validCaseSourcesCount++;
    }
  });

  if (validCaseSourcesCount === 0 && creditsSources.length === 0) {
    complianceErrors.push("工程中没有任何有效的真实参考出处：请在片尾幕汇总出处或在各案例幕填写实际 source。");
  } else if (missingSourceSceneLabels.length > 0) {
    warnings.push(
      `${missingSourceSceneLabels.join("、")}未单独填写 source（若为过渡/开场幕建议标记 isTransition: true，或补充真实出处）。`,
    );
  }

  const errors = strictCompliance
    ? [...technicalErrors, ...complianceErrors]
    : [...technicalErrors];

  return {
    valid: errors.length === 0,
    technicalValid: technicalErrors.length === 0,
    complianceValid: complianceErrors.length === 0,
    errors,
    technicalErrors,
    complianceErrors,
    warnings,
    stats: {
      sceneCount: scenes.length,
      totalDuration: Number(totalDuration.toFixed(2)),
      hasCreditsScene,
      hasAuthorAttribution,
      hasDisclaimer,
      sourcesCount: collectProjectSources(project).length || creditsSources.length,
    },
  };
}

function normalizeFaceId(face) {
  if (face === undefined || face === null || face === "") return undefined;
  const str = String(face).trim();
  if (/^\d$/.test(str)) return "0" + str;
  return str;
}

function normalizeCells(cells) {
  if (!cells || typeof cells !== "object") return {};
  const out = {};
  for (const [k, raw] of Object.entries(cells)) {
    if (!raw || typeof raw !== "object") continue;
    const cell = {};
    if (raw.face !== undefined) cell.face = normalizeFaceId(raw.face);
    for (const key of [
      "title",
      "badge",
      "color",
      "textColor",
      "numberColor",
      "num",
      "bg",
    ]) {
      if (raw[key] !== undefined) cell[key] = raw[key];
    }
    out[k] = cell;
  }
  return out;
}

function formatMMSS(sec) {
  const s = Math.max(0, Math.round(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function buildTimeline(project) {
  const { sources } = buildAudioSources(project);
  const clips = tracks(project, sources);
  let cursor = 0;
  return (project.scenes || []).map((s, index) => {
    const start = Number(cursor.toFixed(3));
    const duration = Number(Number(s.d || 0).toFixed(3));
    const end = Number((cursor + duration).toFixed(3));
    cursor += duration;
    const activeClips = clips.filter(
      (c) => c.start < end - 1e-6 && c.end > start + 1e-6,
    );
    const activeMusic = activeClips.map((c) => {
      const src = sources.find((x) => x.id === c.id);
      return {
        id: c.id,
        key: c.key,
        name: src ? src.name : c.id,
        cue: c.cue,
        gain: Number(c.gain.toFixed(3)),
      };
    });
    return {
      index,
      sceneNumber: index + 1,
      id: s.id,
      start,
      end,
      timestamp: formatMMSS(start),
      duration,
      time: s.time || "",
      phase: s.phase || "",
      event: s.event || "",
      headline: s.headline || "",
      focus: Array.isArray(s.focus) ? s.focus : [],
      mode: s.mode || "自动",
      activeMusic,
      source: extractSceneSource(s),
    };
  });
}

function buildPublishDescription(project, timeline) {
  const domain = detectDomain(project);
  const isMedical = domain === "medical";
  const sources = collectProjectSources(project);
  const tl = timeline || buildTimeline(project);
  const chapterLines = tl.map((item) => {
    const title = [item.phase, item.event, item.headline.replace(/\s+/g, " ").trim()]
      .filter(Boolean)
      .join(" · ");
    return `${item.timestamp} ${title || `第 ${item.sceneNumber} 幕`}`;
  });
  const sourceLines = sources.length
    ? sources.map((s, i) => `${i + 1}. ${s}`)
    : ["（请在各幕或片尾补充具体参考出处）"];
  const disclaimerText =
    typeof project.disclaimer === "string" && project.disclaimer.trim()
      ? project.disclaimer.trim()
      : isMedical
        ? GUIDELINES.medicalDisclaimer
        : GUIDELINES.generalDisclaimer;

  return [
    `${project.kicker ? project.kicker + " " : ""}${project.title || (isMedical ? "幕格医学科普" : "幕格情景科普")}`,
    "",
    "【模板致谢与二创声明】",
    `本视频基于 ${TEMPLATE_AUTHOR.name}（${TEMPLATE_AUTHOR.aliases.join(" / ")}）的「扎啤医院 / 胡闹病房」分格模板二创制作。`,
    `原作者主页：${TEMPLATE_AUTHOR.url}`,
    "",
    "【分幕打点时间轴】",
    ...chapterLines,
    "",
    "【参考资料与出处】",
    ...sourceLines,
    "",
    isMedical ? "【医学科普提示】" : "【内容说明】",
    disclaimerText,
  ].join("\n");
}

function createProject(input) {
  if (!input || typeof input !== "object") {
    throw Error("createProject 参数必须为对象");
  }
  if (!Array.isArray(input.scenes) || !input.scenes.length) {
    throw Error("createProject 需要至少 1 幕 scenes");
  }
  const strictCompliance = input.strictCompliance !== false;
  if (input.sourceVerified === false || input.medicalAccuracyConfirmed === false) {
    throw Error(
      "合规校验失败：sourceVerified / medicalAccuracyConfirmed 为 false，未确认内容真实可靠前禁止创建工程。",
    );
  }

  const domain = detectDomain(input);
  const isMedical = domain === "medical";

  const labels =
    Array.isArray(input.labels) && input.labels.length
      ? input.labels.map(String)
      : isMedical
        ? ["门诊", "病房"]
        : ["常规", "突发"];
  const cols = Number.isInteger(input.cols) ? input.cols : 3;
  const rows = Number.isInteger(input.rows) ? input.rows : 2;
  const wide = Math.min(
    labels.length,
    Number.isInteger(input.wide) ? input.wide : 1,
  );

  const project = {
    version: 1,
    title: String(input.title || (isMedical ? "临床一线医生" : "值班一线日常")),
    kicker: input.kicker !== undefined ? String(input.kicker) : "假如你是今天的",
    sub:
      input.sub !== undefined
        ? String(input.sub)
        : isMedical
          ? "门诊  /  病房  /  会诊"
          : "日常  /  应急  /  复盘",
    labels,
    cols,
    rows,
    wide,
    ratio: input.ratio || "3:4",
    paper: input.paper || "#e1f7f9",
    zoom: Number.isFinite(input.zoom) ? input.zoom : 2.55,
    badge: Number.isFinite(input.badge) ? input.badge : 1.45,
    custom: Array.isArray(input.custom) ? input.custom : [],
    scenes: [],
  };

  if (input.footerNote !== undefined) {
    project.footerNote = String(input.footerNote);
  }
  if (typeof input.domain === "string" && input.domain.trim()) {
    project.domain = input.domain.trim();
  }
  if (typeof input.disclaimer === "string" && input.disclaimer.trim()) {
    project.disclaimer = input.disclaimer.trim();
  }

  for (const optKey of ["colors", "keepFocus", "music", "fonts", "faceSize", "cues"]) {
    if (input[optKey] !== undefined) project[optKey] = input[optKey];
  }

  const embedSourceInBody = input.embedSourceInBody === true;

  project.scenes = input.scenes.map((rawScene) => {
    const s = rawScene || {};
    const cells = normalizeCells(s.cells);
    const defaultFocus = Object.keys(cells).filter((k) => cells[k] && cells[k].face);
    const focus = Array.isArray(s.focus) ? [...s.focus] : defaultFocus;
    const source = s.source !== undefined ? String(s.source).trim() : "";
    let body = s.body !== undefined ? String(s.body) : "";
    const creditOrTransition = isCreditsScene(s) || isTransitionScene(s);

    if (
      embedSourceInBody &&
      source &&
      !creditOrTransition &&
      !body.includes(source) &&
      !/(?:^|\n)\s*(?:参考)?(?:出处|来源)[：:]/.test(body)
    ) {
      body = (body ? body + "\n\n" : "") + "出处：" + source;
    }

    const mode = s.mode || (s.musicId ? "指定" : "自动");
    const pick =
      s.pick !== undefined
        ? String(s.pick)
        : s.musicId && mode === "指定"
          ? INDEPENDENT
          : "";

    const sceneObj = {
      id: s.id || crypto.randomUUID(),
      d:
        s.d !== undefined && s.d !== null
          ? Number(s.d)
          : estimateDuration({
              headline: s.headline,
              score: s.score,
              body,
              source,
            }),
      time: String(s.time ?? ""),
      phase: String(s.phase ?? ""),
      event: String(s.event ?? ""),
      headline: String(s.headline ?? ""),
      score: String(s.score ?? ""),
      body,
      cells,
      focus,
      mode,
      pick,
      vol: s.vol && typeof s.vol === "object" ? { ...s.vol } : {},
      photo: s.photo ? String(s.photo) : "",
      fx: s.fx || "无",
    };
    if (source) sceneObj.source = source;
    if (s.photoName) sceneObj.photoName = String(s.photoName);
    if (s.musicId) sceneObj.musicId = String(s.musicId);
    if (s.isTransition) sceneObj.isTransition = true;
    if (s.kind) sceneObj.kind = String(s.kind);
    return sceneObj;
  });

  if (
    input.autoAppendCreditsScene !== false &&
    !project.scenes.some(isCreditsScene)
  ) {
    project.scenes.push(
      buildCreditsScene(project, {
        ...(input.creditsOptions || {}),
        domain,
        disclaimer: project.disclaimer,
      }),
    );
  }

  const validation = validateProject(project, {
    strictCompliance,
    sourceVerified: input.sourceVerified,
    medicalAccuracyConfirmed: input.medicalAccuracyConfirmed,
  });

  if (!validation.valid) {
    throw Error("工程校验失败：\n- " + validation.errors.join("\n- "));
  }

  const timeline = buildTimeline(project);
  const publishDescription = buildPublishDescription(project, timeline);

  let savedPath = null;
  if (input.outputPath) {
    savedPath = path.resolve(input.outputPath);
    fs.mkdirSync(path.dirname(savedPath), { recursive: true });
    fs.writeFileSync(savedPath, JSON.stringify(project, null, 2), "utf8");
  }

  return {
    project,
    timeline,
    publishDescription,
    warnings: validation.warnings,
    outputPath: savedPath,
    validation,
  };
}

// --- Pure Node PNG placeholder generator (RGBA PNG with colored badge + digit) ---
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function parseHexColor(hex) {
  const clean = String(hex || "#4485f4").replace("#", "");
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [68, 133, 244];
}

const DIGIT_BITMAP = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "001", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
};

function createPlaceholderPngBuffer(id = "01", bgHex = "#4485f4") {
  const size = 96;
  const [r, g, b] = parseHexColor(bgHex);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const fg = lum > 150 ? [16, 24, 32] : [255, 255, 255];
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.44;
  const inner = radius - 4;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= inner) {
        raw[idx] = r;
        raw[idx + 1] = g;
        raw[idx + 2] = b;
        raw[idx + 3] = 255;
      } else if (dist <= radius) {
        raw[idx] = 24;
        raw[idx + 1] = 30;
        raw[idx + 2] = 38;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      }
    }
  }

  const label = String(id).padStart(2, "0").slice(-2);
  const scale = 5;
  const ox = Math.floor(cx - (7 * scale) / 2);
  const oy = Math.floor(cy - (5 * scale) / 2);
  for (let dIdx = 0; dIdx < 2; dIdx++) {
    const glyph = DIGIT_BITMAP[label[dIdx]] || DIGIT_BITMAP["0"];
    const baseX = ox + dIdx * 4 * scale;
    for (let gy = 0; gy < 5; gy++) {
      for (let gx = 0; gx < 3; gx++) {
        if (glyph[gy][gx] !== "1") continue;
        for (let py = 0; py < scale; py++) {
          for (let px = 0; px < scale; px++) {
            const x = baseX + gx * scale + px;
            const y = oy + gy * scale + py;
            if (x >= 0 && x < size && y >= 0 && y < size) {
              const idx = y * (1 + size * 4) + 1 + x * 4;
              raw[idx] = fg[0];
              raw[idx + 1] = fg[1];
              raw[idx + 2] = fg[2];
              raw[idx + 3] = 255;
            }
          }
        }
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function createSilentM4a(targetPath, durationSec = 3) {
  const currentFfmpeg = findFfmpeg() || ffmpegPath;
  if (!currentFfmpeg) {
    throw Error("找不到 FFmpeg，无法生成静音占位音轨或编码 MP4。");
  }
  await new Promise((ok, no) => {
    const proc = spawn(
      currentFfmpeg,
      [
        "-y",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=44100:cl=stereo",
        "-t",
        String(durationSec),
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        targetPath,
      ],
      { windowsHide: true },
    );
    let log = "";
    proc.stderr.on("data", (d) => (log += d));
    proc.on("error", (e) => no(Error("FFmpeg 启动失败：" + e.message)));
    proc.on("close", (code) =>
      code ? no(Error(log.slice(-800) || "生成静音音轨失败")) : ok(),
    );
  });
  return targetPath;
}

function collectMissingAssets(project, needAudio = true) {
  const raw = readPresetsFile();
  const presetMap = new Map((raw.presets || []).map((x) => [x.id, x]));
  const missingImages = [];
  const missingAudio = [];

  for (const x of raw.presets || []) {
    if (x.referenceSlot) {
      const imgRel = "预置素材/" + x.image;
      if (!fs.existsSync(path.join(ROOT_DIR, imgRel))) {
        missingImages.push(imgRel);
      }
    }
  }
  for (const s of project.scenes || []) {
    for (const cell of Object.values(s.cells || {})) {
      if (cell?.face && presetMap.has(cell.face)) {
        const imgRel = "预置素材/" + presetMap.get(cell.face).image;
        if (
          !fs.existsSync(path.join(ROOT_DIR, imgRel)) &&
          !missingImages.includes(imgRel)
        ) {
          missingImages.push(imgRel);
        }
      }
    }
  }
  if (needAudio) {
    const { sources } = buildAudioSources(project);
    const clips = tracks(project, sources);
    for (const c of clips) {
      if (presetMap.has(c.id)) {
        const audRel = "预置素材/" + presetMap.get(c.id).audio.file;
        if (
          !fs.existsSync(path.join(ROOT_DIR, audRel)) &&
          !missingAudio.includes(audRel)
        ) {
          missingAudio.push(audRel);
        }
      }
    }
  }
  return { missingImages, missingAudio };
}

function assertAssetsOrPlaceholder(project, allowPlaceholderAssets, needAudio = true) {
  const { missingImages, missingAudio } = collectMissingAssets(project, needAudio);
  const hasMissing = missingImages.length > 0 || missingAudio.length > 0;
  if (hasMissing && !allowPlaceholderAssets) {
    const sample = [...missingImages.slice(0, 4), ...missingAudio.slice(0, 4)].join("、");
    throw Error(
      `缺少预置素材文件（例如：${sample}，共缺 ${missingImages.length} 张图片 / ${missingAudio.length} 段音频）。\n` +
        "处理方式：\n" +
        "1. 从 Release 发布包将完整的 预置素材/faces/ 与 预置素材/music/ 放入项目目录；\n" +
        "2. 或在纯源码测试/预览时传入 allowPlaceholderAssets: true 自动生成占位图与静音轨。",
    );
  }
  return {
    usedPlaceholderAssets: hasMissing,
    missingImages,
    missingAudio,
  };
}

function resolvePlayerAndStyle() {
  const playerPath = resolveRepoFile("dist/player.js");
  const stylePath = resolveRepoFile("src/style.css", "style.css");
  if (!playerPath) {
    throw Error(
      "找不到 dist/player.js。请先在仓库目录运行 npm ci --prefix tools && node build.cjs，或使用已构建的 Release 发布包。",
    );
  }
  if (!stylePath) {
    throw Error("找不到 style.css（src/style.css 或 style.css）。");
  }
  return {
    playerPath,
    stylePath,
    playerJs: fs.readFileSync(playerPath, "utf8"),
    styleCss: fs.readFileSync(stylePath, "utf8"),
  };
}

async function packHtml(project, options = {}) {
  const allowPlaceholderAssets = Boolean(options.allowPlaceholderAssets);
  const validation = validateProject(project, { strictCompliance: false });
  if (!validation.technicalValid) {
    throw Error("工程格式有误：\n- " + validation.technicalErrors.join("\n- "));
  }
  const { usedPlaceholderAssets } = assertAssetsOrPlaceholder(
    project,
    allowPlaceholderAssets,
    true,
  );
  const { playerJs, styleCss } = resolvePlayerAndStyle();

  const raw = readPresetsFile();
  const presetBg = new Map((raw.presets || []).map((x) => [x.id, x.background]));
  const { faces, sources } = buildAudioSources(project);
  const clips = tracks(project, sources);
  const usedIds = new Set(clips.map((c) => c.id));

  let silentAudioDataUri = "";
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "muge-html-"));
  try {
    const packedFaces = [];
    for (const f of faces) {
      let imageUri = f.image;
      if (!imageUri.startsWith("data:")) {
        const imgAbs = path.join(ROOT_DIR, f.image);
        const buf = fs.existsSync(imgAbs)
          ? fs.readFileSync(imgAbs)
          : createPlaceholderPngBuffer(f.id, presetBg.get(f.id));
        imageUri = "data:image/png;base64," + buf.toString("base64");
      }

      let musicUri = "";
      if (usedIds.has(f.id)) {
        if (f.music.startsWith("data:")) {
          musicUri = f.music;
        } else {
          const audAbs = path.join(ROOT_DIR, f.music);
          if (fs.existsSync(audAbs)) {
            musicUri = "data:audio/mp4;base64," + fs.readFileSync(audAbs).toString("base64");
          } else {
            if (!silentAudioDataUri) {
              const silentFile = path.join(tempDir, "silent.m4a");
              await createSilentM4a(silentFile, 2);
              silentAudioDataUri =
                "data:audio/mp4;base64," + fs.readFileSync(silentFile).toString("base64");
            }
            musicUri = silentAudioDataUri;
          }
        }
      }

      packedFaces.push({
        ...f,
        image: imageUri,
        music: musicUri,
      });
    }

    const html = `<!doctype html><meta charset=utf-8><title>幕格 · 放映（空格播放，点击翻幕）</title><style>${styleCss}</style><body class="player"><div id="root"></div><script id="data" type="application/json">${JSON.stringify({ p: project, faces: packedFaces }).replaceAll("<", "\\u003c")}</script><script>${playerJs.replace(/<\/script/gi, "<\\/script")}</script></body>`;
    return { html, usedPlaceholderAssets };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function startTempCaptureServer({ allowPlaceholderAssets }) {
  const { playerPath, stylePath } = resolvePlayerAndStyle();
  const raw = readPresetsFile();
  const presetByRel = new Map();
  for (const x of raw.presets || []) {
    presetByRel.set("预置素材/" + x.image, { id: x.id, bg: x.background });
    if (x.variant?.image) {
      presetByRel.set("预置素材/" + x.variant.image, {
        id: x.id,
        bg: x.variant.background || x.background,
      });
    }
  }

  const srv = http.createServer((req, res) => {
    try {
      const reqPath = decodeURIComponent((req.url || "/").split("?")[0].slice(1));
      res.setHeader("Cache-Control", "no-store");
      if (reqPath === "capture") {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(
          '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><body class="player"><div id="root"></div><script id="data" type="application/json"></script>',
        );
      }
      if (reqPath === "style.css") {
        res.setHeader("Content-Type", "text/css; charset=utf-8");
        return fs.createReadStream(stylePath).pipe(res);
      }
      if (reqPath === "dist/player.js") {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        return fs.createReadStream(playerPath).pipe(res);
      }
      if (reqPath.startsWith("预置素材/")) {
        const local = path.resolve(ROOT_DIR, reqPath);
        if (!local.startsWith(path.resolve(ROOT_DIR, "预置素材"))) {
          res.writeHead(403);
          return res.end();
        }
        if (fs.existsSync(local) && fs.statSync(local).isFile()) {
          const ext = path.extname(local);
          res.setHeader(
            "Content-Type",
            ext === ".png" ? "image/png" : ext === ".json" ? "application/json" : "application/octet-stream",
          );
          return fs.createReadStream(local).pipe(res);
        }
        if (allowPlaceholderAssets && presetByRel.has(reqPath)) {
          const info = presetByRel.get(reqPath);
          const png = createPlaceholderPngBuffer(info.id, info.bg);
          res.setHeader("Content-Type", "image/png");
          res.setHeader("Content-Length", png.length);
          return res.end(png);
        }
      }
      res.writeHead(404);
      res.end();
    } catch (e) {
      res.writeHead(500);
      res.end(String(e));
    }
  });

  await new Promise((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", resolve);
  });
  const addr = srv.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    server: srv,
    baseUrl,
    playerPath,
    close: () =>
      new Promise((resolve) => {
        if (typeof srv.closeAllConnections === "function") srv.closeAllConnections();
        srv.close(() => resolve());
      }),
  };
}

async function launchEdgeBrowser() {
  const chromium = getChromium();
  if (!chromium) {
    throw Error(
      "找不到 playwright-core，请先运行 npm ci --prefix tools 或使用完整 Release 发布包。",
    );
  }
  const currentEdge = findEdge();
  return chromium.launch({
    ...(currentEdge ? { executablePath: currentEdge } : { channel: "msedge" }),
    headless: true,
  });
}

async function renderScenePreview({
  project,
  sceneIndex = 0,
  elapsedInScene,
  outputPngPath,
  allowPlaceholderAssets = false,
}) {
  const validation = validateProject(project, { strictCompliance: false });
  if (!validation.technicalValid) {
    throw Error("工程格式有误：\n- " + validation.technicalErrors.join("\n- "));
  }
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex >= project.scenes.length) {
    throw Error(`sceneIndex=${sceneIndex} 超出范围（0～${project.scenes.length - 1}）`);
  }
  const { usedPlaceholderAssets } = assertAssetsOrPlaceholder(
    project,
    allowPlaceholderAssets,
    false,
  );

  const [w, h] = DIMS[project.ratio];
  const scene = project.scenes[sceneIndex];
  const prevDuration = project.scenes
    .slice(0, sceneIndex)
    .reduce((sum, s) => sum + s.d, 0);
  const localElapsed =
    elapsedInScene === undefined || elapsedInScene === null
      ? Math.min(0.2, Math.max(0.0001, scene.d / 2))
      : Math.max(0, Math.min(Math.max(0, scene.d - 0.001), Number(elapsedInScene)));
  const globalT = prevDuration + localElapsed + 0.000001;

  const outPath = path.resolve(
    outputPngPath ||
      path.join(ROOT_DIR, "out", "mcp", `preview-scene-${sceneIndex + 1}.png`),
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const { faces } = buildAudioSources(project);
  const capture = await startTempCaptureServer({ allowPlaceholderAssets });
  let browser;
  try {
    browser = await launchEdgeBrowser();
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.route("**/*", (r) =>
      r.request().url().startsWith(capture.baseUrl + "/") ? r.continue() : r.abort(),
    );
    await page.goto(capture.baseUrl + "/capture");
    await page.evaluate(
      (data) => (document.querySelector("#data").textContent = data),
      JSON.stringify({
        p: { ...project, music: undefined },
        faces: faces.map((f) => ({ ...f, music: "" })),
      }),
    );
    await page.addScriptTag({ path: capture.playerPath });
    await page.evaluate((t) => window.seekFrame(t), globalT);
    await page.screenshot({ path: outPath });
  } finally {
    await browser?.close();
    await capture.close();
  }

  return {
    outputPngPath: outPath,
    sceneIndex,
    timestamp: Number(globalT.toFixed(4)),
    width: w,
    height: h,
    usedPlaceholderAssets,
  };
}

async function renderMp4File({
  project,
  outputMp4Path,
  allowPlaceholderAssets = false,
}) {
  const currentFfmpeg = findFfmpeg();
  if (!currentFfmpeg) {
    throw Error("找不到 FFmpeg，无法导出 MP4。");
  }
  const [w, h] = DIMS[project.ratio];
  const { faces, sources } = buildAudioSources(project);
  const clips = tracks(project, sources);

  const capture = await startTempCaptureServer({ allowPlaceholderAssets });
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "muge-mcp-render-"));
  let browser;
  let time = 0;
  let n = 0;
  let list = "";
  let last = "";

  try {
    browser = await launchEdgeBrowser();
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.route("**/*", (r) =>
      r.request().url().startsWith(capture.baseUrl + "/") ? r.continue() : r.abort(),
    );
    await page.goto(capture.baseUrl + "/capture");
    await page.evaluate(
      (data) => (document.querySelector("#data").textContent = data),
      JSON.stringify({
        p: { ...project, music: undefined },
        faces: faces.map((f) => ({ ...f, music: "" })),
      }),
    );
    await page.addScriptTag({ path: capture.playerPath });

    for (const s of project.scenes) {
      const end = time + s.d;
      if (end > 14400) throw Error("工程过长");
      let frame = Math.round(time * 30);
      const stop = Math.round(end * 30);
      while (frame < stop) {
        const elapsed = Math.max(0, frame / 30 - time);
        let step = stop - frame;
        if (
          s.fx === "警报" ||
          (s.fx === "闪烁" && elapsed < 1) ||
          (s.fx === "震动" && elapsed < 0.6)
        ) {
          step = Math.min(3, step);
        }
        if (s.fx === "弹出" && elapsed < 0.16) step = 1;
        await page.evaluate((t) => window.seekFrame(t), time + elapsed + 0.000001);
        last = `f${n++}.png`;
        await page.screenshot({ path: path.join(tempDir, last) });
        list += `file ${last}\noption framerate 30\nduration ${step / 30}\n`;
        frame += step;
      }
      time = end;
    }

    await browser.close();
    browser = null;

    fs.writeFileSync(
      path.join(tempDir, "frames.txt"),
      list + `file ${last}\noption framerate 30\n`,
    );

    const args = ["-f", "concat", "-safe", "0", "-i", "frames.txt"];
    const filters = [];
    let labels = "";
    let silentAudioFile = "";

    for (const [i, c] of clips.entries()) {
      const f = sources.find((x) => x.id === c.id);
      if (!f) throw Error(`找不到音频来源 ${c.id}`);
      let file = f.music;
      let cue = c.cue;
      if (file.endsWith(".m4a") && !file.startsWith("data:")) {
        const abs = path.resolve(ROOT_DIR, file);
        if (fs.existsSync(abs)) {
          file = abs;
        } else if (allowPlaceholderAssets) {
          if (!silentAudioFile) {
            silentAudioFile = path.join(tempDir, "silent.m4a");
            await createSilentM4a(silentAudioFile, 2);
          }
          file = silentAudioFile;
          cue = 0;
        } else {
          throw Error(`找不到音频文件：${file}`);
        }
      } else if (/^data:audio\/[\w.+-]+;base64,/.test(file)) {
        const localBin = `a${i}.bin`;
        fs.writeFileSync(
          path.join(tempDir, localBin),
          Buffer.from(file.split(",")[1], "base64"),
        );
        file = localBin;
      } else {
        throw Error("音频格式无效");
      }
      args.push("-stream_loop", "-1", "-i", file);
      const ms = Math.round(c.start * 1000);
      filters.push(
        `[${i + 1}:a]aresample=44100,atrim=start=${cue}:duration=${c.end - c.start},asetpts=PTS-STARTPTS,volume=${c.gain},adelay=${ms}:all=1[a${i}]`,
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
      tempDir,
    );

    fs.mkdirSync(path.dirname(outputMp4Path), { recursive: true });
    fs.copyFileSync(path.join(tempDir, "out.mp4"), outputMp4Path);
    return outputMp4Path;
  } finally {
    await browser?.close();
    await capture.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function sanitizeBaseName(name) {
  return String(name || "幕格作品")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim() || "幕格作品";
}

async function renderVideo({
  project,
  outputDir,
  baseName,
  formats = ["mp4", "html", "json", "txt"],
  sourceVerified,
  medicalAccuracyConfirmed,
  allowPlaceholderAssets = false,
  strictCompliance = true,
}) {
  if (sourceVerified === false || medicalAccuracyConfirmed === false) {
    throw Error(
      "渲染拦截：sourceVerified / medicalAccuracyConfirmed 为 false，未确认内容真实可靠前禁止导出。",
    );
  }
  const validation = validateProject(project, {
    strictCompliance,
    sourceVerified,
    medicalAccuracyConfirmed,
  });
  if (!validation.valid) {
    throw Error("渲染拦截（校验未通过）：\n- " + validation.errors.join("\n- "));
  }

  const normalizedFormats = new Set(
    (Array.isArray(formats) && formats.length ? formats : ["mp4", "html", "json", "txt"]).map(
      (f) => String(f).toLowerCase().trim(),
    ),
  );
  const wantMp4 = normalizedFormats.has("mp4");
  const wantHtml = normalizedFormats.has("html");
  const wantJson = normalizedFormats.has("json");
  const wantTxt =
    normalizedFormats.has("txt") ||
    normalizedFormats.has("description") ||
    normalizedFormats.has("简介");

  const assetCheck = assertAssetsOrPlaceholder(
    project,
    allowPlaceholderAssets,
    wantMp4 || wantHtml,
  );

  const safeName = sanitizeBaseName(baseName || project.title);
  const targetDir = path.resolve(outputDir || path.join(ROOT_DIR, "out", "mcp"));
  fs.mkdirSync(targetDir, { recursive: true });

  const timeline = buildTimeline(project);
  const publishDescription = buildPublishDescription(project, timeline);
  const files = {};

  if (wantJson) {
    const jsonPath = path.join(targetDir, `${safeName}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(project, null, 2), "utf8");
    files.json = jsonPath;
  }

  if (wantTxt) {
    const txtPath = path.join(targetDir, `${safeName}.简介.txt`);
    fs.writeFileSync(txtPath, publishDescription, "utf8");
    files.description = txtPath;
  }

  if (wantHtml) {
    const htmlPath = path.join(targetDir, `${safeName}.html`);
    const { html } = await packHtml(project, { allowPlaceholderAssets });
    fs.writeFileSync(htmlPath, html, "utf8");
    files.html = htmlPath;
  }

  if (wantMp4) {
    const mp4Path = path.join(targetDir, `${safeName}.mp4`);
    await renderMp4File({
      project,
      outputMp4Path: mp4Path,
      allowPlaceholderAssets,
    });
    files.mp4 = mp4Path;
  }

  return {
    outputDir: targetDir,
    baseName: safeName,
    files,
    timeline,
    publishDescription,
    warnings: validation.warnings,
    usedPlaceholderAssets: assetCheck.usedPlaceholderAssets,
  };
}

module.exports = {
  TEMPLATE_AUTHOR,
  GUIDELINES,
  DIMS,
  VALID_MODES,
  VALID_FX,
  TRIM_DB,
  INDEPENDENT,
  detectDomain,
  getGuidelines,
  listPresets,
  estimateDuration,
  buildCreditsScene,
  validateProject,
  createProject,
  packHtml,
  renderScenePreview,
  renderVideo,
  tracks,
  buildTimeline,
  buildPublishDescription,
  createPlaceholderPngBuffer,
  createSilentM4a,
  resolveRepoFile,
  findEdge,
  findFfmpeg,
  getChromium,
};
