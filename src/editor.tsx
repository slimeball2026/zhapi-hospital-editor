import React, { useState, useMemo, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ColorField } from "./ColorField";
import { version } from "../version.json";
import {
  Stage,
  independent,
  Scene,
  Project,
  Face,
  Cell,
  dims,
  tracks,
  locate,
  sound,
  slots,
} from "./core";
declare const PLAYER: string, STYLE: string;
declare const REACTIONS: string[];

document.title += ` v${version}`;

// Seconds in OMG音效.mp3. Follow the media clock even when rendering stalls.
const breaths = [
  0.27, 0.46, 1.73, 2.09, 2.51, 2.87, 3.16, 3.33, 3.49, 3.65, 3.8, 3.96, 4.14,
  4.34, 4.58, 5.07, 5.48, 5.89, 6.28, 6.66, 7.05, 7.39, 7.75, 8.02, 8.29, 8.57,
  8.86,
];
function reactionFace(t: number) {
  if (t >= 10.36) return 1;
  const next = breaths.findIndex((time) => time > t);
  return 12 + (next < 0 ? breaths.length : next);
}
function StoryFace({ visible, base }: { visible: boolean; base: Face[] }) {
  const [face, setFace] = useState(8);
  const [playing, setPlaying] = useState(false);
  const round = useRef(0);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!visible) {
      audio.current?.pause();
      setPlaying(false);
      setFace(8);
      return;
    }
    if (!playing || round.current !== 2) return;
    let frame: number;
    function tick() {
      setFace(reactionFace(audio.current!.currentTime));
      frame = requestAnimationFrame(tick);
    }
    tick();
    return () => cancelAnimationFrame(frame);
  }, [visible, playing]);
  function startReaction() {
    if (playing || !REACTIONS[round.current]) return;
    const player = audio.current!;
    player.src = REACTIONS[round.current];
    setFace(round.current === 2 ? 12 : 11);
    setPlaying(true);
    player.play().catch(() => {
      setPlaying(false);
      setFace(8);
    });
  }
  return (
    <>
      <audio
        ref={audio}
        onEnded={() => {
          setPlaying(false);
          setFace(8);
          round.current = (round.current + 1) % 3;
        }}
      />
      {visible && (
        <button
          className="story-face"
          aria-label="戳一下"
          aria-disabled={playing}
          onClick={startReaction}
        >
          <img
            draggable={false}
            alt=""
            src={base.find((f) => Number(f.id) === face)?.image}
          />
        </button>
      )}
    </>
  );
}
const uid = () => crypto.randomUUID(),
  fmt = (t: number) =>
    `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
const initial: Project = {
  version: 1,
  title: "精神科一线医生",
  kicker: "假如你是今天的",
  sub: "门诊  /  病房  /  会诊",
  labels: ["门诊", "病房"],
  cols: 3,
  rows: 2,
  wide: 1,
  ratio: "3:4",
  paper: "#e1f7f9",
  zoom: 2.55,
  badge: 1.45,
  custom: [],
  scenes: [
    {
      id: uid(),
      d: 5,
      time: "08:00",
      phase: "开始上班",
      event: "",
      headline: "上午出门诊，\n下午接病房。",
      score: "",
      body: "第一位患者坐下，递来一叠检查报告。",
      cells: {},
      focus: [],
      mode: "自动",
      pick: "",
      vol: {},
      photo: "",
      fx: "无",
    },
  ],
};
const read = (f: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = no;
    r.readAsDataURL(f);
  });
function save(data: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function pack(p: Project, list: any[]) {
  const used = tracks(p, [...list, ...(p.music ?? [])]);
  const faces = await Promise.all(
    list.map(async (f) => ({
      ...f,
      image: await read(await (await fetch(f.image)).blob()),
      music: used.some((c) => c.id === f.id)
        ? await read(await (await fetch(f.music)).blob())
        : "",
    })),
  );
  return `<!doctype html><meta charset=utf-8><title>幕格 · 放映（空格播放，点击翻幕）</title><style>${STYLE}</style><body class="player"><div id="root"></div><script id="data" type="application/json">${JSON.stringify({ p, faces }).replaceAll("<", "\\u003c")}</script><script>${PLAYER.replace(/<\/script/gi, "<\\/script")}</script></body>`;
}
function validate(p: Project) {
  if (
    p.version !== 1 ||
    (p.footerNote !== undefined && typeof p.footerNote !== "string") ||
    (p.music !== undefined &&
      (!Array.isArray(p.music) ||
        !p.music.every(
          (m) =>
            m.music.startsWith("data:audio/") &&
            Number.isFinite(m.cue) &&
            m.cue >= 0,
        ))) ||
    !Object.hasOwn(dims, p.ratio) ||
    !Array.isArray(p.scenes) ||
    !p.scenes.length ||
    ![p.rows, p.cols, p.wide, p.labels.length].every(
      (x) => Number.isInteger(x) && x > 0 && x <= 10,
    ) ||
    !p.custom.every(
      (f) =>
        f.image.startsWith("data:image/") && f.music.startsWith("data:audio/"),
    ) ||
    p.scenes.some(
      (s) =>
        !Array.isArray(s.focus) ||
        !s.cells ||
        !s.vol ||
        typeof s.body !== "string" ||
        !(s.d >= 0.1 && s.d <= 3600) ||
        !Number.isFinite(s.d) ||
        (s.photo && !s.photo.startsWith("data:image/")) ||
        (s.source !== undefined && typeof s.source !== "string"),
    )
  )
    throw Error("工程格式有误");
  return p;
}
const db = new Promise<IDBDatabase>((ok, no) => {
  let r = indexedDB.open("muge", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("docs");
  r.onsuccess = () => ok(r.result);
  r.onerror = no;
});
async function boot() {
  const raw = await (await fetch("预置素材/presets.json")).json(),
    base = raw.presets.map((x) => ({
      id: x.id,
      name: "难度脸 " + x.id,
      image: "预置素材/" + x.image,
      music: "预置素材/" + x.audio.file,
      cue: x.audio.startAt,
      trimDb: ({"01":-7.5,"02":1.4,"03":-7.7,"04":-5.6,"05":-7.4,"06":2.0,"07":-3.8,"08":-4.1,"09":3.0,"10":-3.9,"11":-7.2,"12":10.0,"13":2.0,"14":5.8,"15":-3.6,"16":6.0,"17":3.6,"18":-0.6,"19":-1.4,"20":-5.9,"21":10.4,"22":-8.8,"23":9.9,"24":-1.0,"25":2.7,"26":-0.4,"27":3.2,"28":3.6,"29":5.9,"30":2.5,"31":-4.0,"32":1.2,"33":9.6,"34":3.0,"35":-2.0,"36":8.1,"37":9.4,"38":-2.3,"39":-5.9} as Record<string, number>)[x.id],
      show: !!x.referenceSlot,
    }));
  let doc = initial;
  try {
    const r = (await db).transaction("docs").objectStore("docs").get("last");
    doc = await new Promise((ok) => {
      r.onsuccess = () => ok(r.result || initial);
      r.onerror = () => ok(initial);
    });
  } catch {}
  createRoot(document.getElementById("root")!).render(
    <App base={base} doc={doc} />,
  );
}
function App({ base, doc }: { base: any[]; doc: Project }) {
  const [insertAt, mark] = useState(-1);
  function gap(e: React.DragEvent<HTMLDivElement>) {
    const cards = Array.from(e.currentTarget.querySelectorAll(".scene"));
    const i = cards.findIndex((card) => {
      const box = card.getBoundingClientRect();
      return e.clientY < box.top + box.height / 2;
    });
    return i < 0 ? cards.length : i;
  }
  const [p, set] = useState(doc),
    [colorPreview, previewColor] = useState<Project | null>(null),
    [idx, at] = useState(0),
    [sel, select] = useState<string[]>([]),
    [checked, check] = useState<string[]>([]),
    [tab, page] = useState("剧情"),
    [pos, seek] = useState(0),
    [run, play] = useState(false),
    [listening, listen] = useState(false),
    [rate, speed] = useState(1),
    [status, msg] = useState("本地草稿"),
    [busy, lock] = useState(false),
    [editName, rename] = useState(""),
    [asset, assetSet] = useState("01"),
    [noticeOpen, setNoticeOpen] = useState(false),
    [copied, setCopied] = useState(false);
  const previewAudio = useRef<HTMLAudioElement>(null);
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    up = useRef<HTMLInputElement>(null),
    pic = useRef<HTMLInputElement>(null),
    audio = useRef<HTMLInputElement>(null);
  const s = p.scenes[idx],
    keys = slots(p),
    k = sel[0] || keys[0],
    cell = s.cells[k] || {},
    faces = useMemo(
      () =>
        [...base, ...p.custom].map((f) => ({
          ...f,
          cue: p.cues?.[f.id] ?? f.cue,
        })),
      [p.custom, p.cues],
    ),
    sources = useMemo(() => [...faces, ...(p.music ?? [])], [faces, p.music]),
    clips = useMemo(() => tracks(p, sources), [p, sources]),
    mix = useMemo(() => sound(sources), [sources]),
    start = (i: number) => p.scenes.slice(0, i).reduce((a, b) => a + b.d, 0),
    total = start(p.scenes.length),
    [w, h] = dims[p.ratio],
    chosen = faces.find((f) => f.id === asset) || faces[0];
  const audition = useMemo(() => sound(sources), [sources]);
  const musicFile = useRef<HTMLInputElement>(null);
  const latestEdit = useRef({ p, idx });
  latestEdit.current = { p, idx };
  const currentMix = useRef(clips);
  const from = start(idx);
  const audible = clips.some((c) => c.start <= from && from < c.end);
  useEffect(() => {
    currentMix.current = clips;
  }, [clips]);
  useEffect(() => {
    if (!listening) return;
    if (run || tab !== "配乐" || !audible) {
      listen(false);
      return;
    }
    const zero = performance.now();
    const tick = () =>
      audition(
        currentMix.current,
        from + (((performance.now() - zero) / 1000) % s.d),
      );
    tick();
    const timer = window.setInterval(tick, 50);
    return () => {
      clearInterval(timer);
      audition([], 0);
    };
  }, [listening, run, tab, audible, from, s.id, s.d, audition]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === "Escape" && noticeOpen) {
        setNoticeOpen(false);
        e.preventDefault();
        return;
      }
      const el = e.target as HTMLElement;
      if (
        e.isComposing ||
        e.altKey ||
        el.isContentEditable ||
        el.closest('textarea,select,input:not([type="color"]),audio')
      )
        return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && (e.code === "KeyZ" || e.code === "KeyY"))
        history(e.code === "KeyZ" && !e.shiftKey);
      else if (el.closest('input[type="color"], .color-picker')) return;
      else if (!ctrl && e.key === "Delete" && sel.length && !run)
        clearFaces(sel);
      else if (!ctrl && e.key === "Escape") {
        listen(false);
        play(false);
        select([]);
      } else if (!ctrl && e.code === "Space" && !el.closest("button"))
        play(!run);
      else if (!ctrl && e.key === "PageDown" && idx + 1 < p.scenes.length)
        go(idx + 1);
      else if (!ctrl && e.key === "PageUp" && idx > 0) go(idx - 1);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  });
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const tr = (await db).transaction("docs", "readwrite");
        tr.objectStore("docs").put(p, "last");
        tr.oncomplete = () => msg("已自动保存");
        tr.onabort = () => msg("请导出 JSON 备份");
      } catch {
        msg("请导出 JSON 备份");
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [p]);
  useEffect(() => {
    if (!run) return;
    let id = 0;
    const zero = performance.now() - (pos * 1000) / rate;
    function tick() {
      const t = ((performance.now() - zero) * rate) / 1000;
      if (t >= total) {
        go(0);
        return;
      }
      seek(t);
      at(locate(p, t)[0]);
      mix(clips, t, rate);
      id = requestAnimationFrame(tick);
    }
    tick();
    return () => {
      cancelAnimationFrame(id);
      mix([], 0);
    };
  }, [run, rate, p]);
  function go(i: number, t = start(i)) {
    previewColor(null);
    listen(false);
    play(false);
    at(i);
    seek(t);
    select([]);
  }
  function commit(q: Project, i = idx) {
    previewColor(null);
    if (q.music?.some((m) => !q.scenes.some((v) => v.musicId === m.id)))
      q = {
        ...q,
        music: q.music.filter((m) => q.scenes.some((v) => v.musicId === m.id)),
      };
    if (i !== idx) select([]);
    past.current.push(p);
    past.current = past.current.slice(-80);
    future.current = [];
    set(q);
    play(false);
    at(i);
    seek(q.scenes.slice(0, i).reduce((a, b) => a + b.d, 0));
    msg("保存中…");
  }
  function history(undo: boolean) {
    const a = undo ? past : future,
      b = undo ? future : past,
      q = a.current.pop();
    if (q) {
      b.current.push(p);
      set(q);
      const i = Math.max(
        0,
        q.scenes.findIndex((v) => v.id === s.id),
      );
      go(
        i,
        q.scenes.slice(0, i).reduce((sum, v) => sum + v.d, 0),
      );
      if (q.scenes[i].id === s.id)
        select(sel.filter((x) => slots(q).includes(x)));
      check([]);
    }
  }
  function assignMusic(
    musicId: string,
    imported?: NonNullable<Project["music"]>[number],
  ) {
    const next = {
      ...s,
      musicId,
      pick: musicId ? independent : "",
      mode: musicId ? "指定" : "自动",
    };
    commit({
      ...p,
      music: imported ? [...(p.music ?? []), imported] : p.music,
      scenes: p.scenes.map((v, i) => (i === idx ? next : v)),
    });
  }
  async function importMusic(file: File) {
    try {
      const music = await read(file);
      if (!music.startsWith("data:audio/")) throw Error();
      const probe = new Audio();
      await new Promise<void>((ok, no) => {
        probe.onloadedmetadata = () => ok();
        probe.onerror = no;
        probe.src = music;
      });
      if (!Number.isFinite(probe.duration) || probe.duration <= 0)
        throw Error();
      if (latestEdit.current.p !== p || latestEdit.current.idx !== idx) {
        alert("导入期间工程或当前幕已变化，请在目标幕重新选择音乐。");
        return;
      }
      const id = uid();
      assignMusic(id, { id, name: file.name, music, cue: 0 });
    } catch {
      alert("无法读取这首音乐，请选择可播放的音频文件。");
    }
  }
  function withScene(ch: Partial<Scene>) {
    return {
      ...p,
      scenes: p.scenes.map((v, i) => (i === idx ? { ...s, ...ch } : v)),
    };
  }
  function scene(ch: Partial<Scene>) {
    commit(withScene(ch));
  }
  function updatedCells(ch: Cell, targets = sel.length ? sel : [k]) {
    const cells = { ...s.cells };
    for (const key of targets) cells[key] = { ...cells[key], ...ch };
    return cells;
  }
  function setcell(
    ch: Cell,
    targets = sel.length ? sel : [k],
    focus = s.focus,
  ) {
    scene({
      cells: updatedCells(ch, targets),
      focus,
      mode:
        s.mode === "指定" && s.pick !== independent && !focus.includes(s.pick)
          ? "自动"
          : s.mode,
    });
  }
  function clearFaces(targets: string[]) {
    const filled = targets.filter((x) => s.cells[x]?.face);
    if (filled.length)
      setcell(
        { face: undefined },
        filled,
        s.focus.filter((x) => !filled.includes(x)),
      );
  }
  function removeCustom(id: string) {
    if (!p.custom.some((f) => f.id === id)) return;
    let count = 0;
    const scenes = p.scenes.map((v) => {
      const removed = Object.keys(v.cells).filter(
        (k) => v.cells[k].face === id,
      );
      const borrowed = v.musicId === id;
      if (!removed.length && !borrowed) return v;
      count += removed.length + Number(borrowed);
      const cells = { ...v.cells },
        vol = { ...v.vol };
      for (const k of removed) {
        cells[k] = { ...cells[k], face: undefined };
        delete vol[k];
      }
      const reset =
        removed.includes(v.pick) || (borrowed && v.pick === independent);
      return {
        ...v,
        musicId: borrowed ? undefined : v.musicId,
        cells,
        vol,
        focus: v.focus.filter((k) => !removed.includes(k)),
        pick: reset ? "" : v.pick,
        mode: reset && v.mode === "指定" ? "自动" : v.mode,
      };
    });
    if (
      count &&
      !confirm(
        `从工程移除「${chosen.name}」？将清除 ${count} 处引用和对应配乐，保留文字与角标。可撤销。`,
      )
    )
      return;
    previewAudio.current?.pause();
    const cues = { ...p.cues };
    delete cues[id];
    commit({ ...p, cues, scenes, custom: p.custom.filter((f) => f.id !== id) });
    assetSet("01");
  }
  function fill(id: string, targets = sel.length ? sel : [k]) {
    if (!faces.some((f) => f.id === id)) return;
    setcell({ face: id }, targets, [
      ...s.focus.filter((x) => !targets.includes(x)),
      ...targets,
    ]);
    select(targets);
  }
  function layout(ch: Partial<Project>) {
    const q = { ...p, ...ch };
    if (q.wide > q.labels.length) q.wide = q.labels.length;
    const visible = slots(q);
    q.scenes = p.scenes.map((x) => ({
      ...x,
      focus: x.focus.filter((k) => visible.includes(k)),
      mode:
        x.mode === "指定" && x.pick !== independent && !visible.includes(x.pick)
          ? "自动"
          : x.mode,
    }));
    select([]);
    commit(q);
  }
  function add() {
    const scenes = [...p.scenes];
    scenes.splice(idx + 1, 0, {
      ...s,
      id: uid(),
      focus: p.keepFocus ? [...s.focus] : [],
      vol: p.keepFocus ? { ...s.vol } : {},
    });
    commit({ ...p, scenes }, idx + 1);
    check([]);
  }
  function remove() {
    const scenes = p.scenes.filter((x) => !checked.includes(x.id));
    if (!scenes.length) return alert("至少保留一幕");
    commit({ ...p, scenes }, Math.min(idx, scenes.length - 1));
    check([]);
  }
  function collectSources(scenes: Scene[]) {
    const list: string[] = [];
    const seen = new Set<string>();
    for (const sc of scenes) {
      if (sc.id === "credits-scene") continue;
      const raw = sc.source?.trim();
      if (!raw) continue;
      const clean = raw.replace(/^出处[：:]\s*/, "");
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    return list;
  }
  function isMedicalProject(proj: Project) {
    const sample = [proj.kicker, proj.title, proj.sub, ...proj.labels].join(" ");
    return /[医科院诊病药护]/.test(sample);
  }
  function buildBriefTemplate(proj: Project) {
    const list = collectSources(proj.scenes);
    const note = isMedicalProject(proj)
      ? "【科普提示】本视频仅供医学科普参考，如有不适请及时线下就医。"
      : "【说明】内容基于公开参考资料整理，仅供科普与交流参考。";
    return [
      "模板来源：@Ryuvanha (https://space.bilibili.com/111047096)",
      "",
      note,
      "",
      "【参考出处】",
      ...(list.length
        ? list.map((item, i) => `${i + 1}. ${item}`)
        : ["（请补充各案例实际参考的资料、书籍或文献出处）"]),
    ].join("\n");
  }
  async function copyBriefTemplate() {
    const text = buildBriefTemplate(p);
    try {
      if (!navigator.clipboard?.writeText) throw Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      prompt("请复制以下简介署名与出处模板：", text);
    }
  }
  function upsertCreditsScene() {
    const list = collectSources(p.scenes);
    const medical = isMedicalProject(p);
    const disclaimer = medical
      ? "本视频仅供医学科普参考，如有不适请及时线下就医。"
      : "内容基于公开参考资料整理，仅供科普与交流参考。";
    const body = [
      "模板原作者：@Ryuvanha（B站 https://space.bilibili.com/111047096 ）",
      "",
      "**参考出处：**",
      ...(list.length
        ? list.map((item, i) => `${i + 1}. ${item}`)
        : ["（暂未填写案例出处，请在各幕「本幕出处」栏补充参考资料或信源）"]),
      "",
      disclaimer,
    ].join("\n");
    const existingIdx = p.scenes.findIndex((v) => v.id === "credits-scene");
    const existing = existingIdx >= 0 ? p.scenes[existingIdx] : undefined;
    const credits: Scene = {
      id: "credits-scene",
      d: existing?.d ?? 6,
      time: "END",
      phase: "片尾致谢",
      event: "参考出处与二创署名",
      headline: "参考资料与模板致谢",
      score: medical ? "医学科普 · 严谨求实" : "模板致谢 · 参考资料",
      body,
      photo: existing?.photo ?? "",
      photoName: existing?.photoName ?? "",
      source: "",
      fx: existing?.fx ?? "无",
      cells: existing?.cells ?? {},
      focus: existing?.focus ?? [],
      mode: existing?.mode ?? "静音",
      pick: existing?.pick ?? "",
      vol: existing?.vol ?? {},
      musicId: existing?.musicId,
    };
    const scenes =
      existingIdx >= 0
        ? p.scenes.map((v, i) => (i === existingIdx ? credits : v))
        : [...p.scenes, credits];
    const targetIdx = existingIdx >= 0 ? existingIdx : scenes.length - 1;
    commit({ ...p, scenes }, targetIdx);
    check([]);
  }
  function textEdit(key: string) {
    const global = ["kicker", "title", "sub", "footerNote"].includes(key),
      group = key.startsWith("group") ? Number(key.slice(5)) : -1;
    const old = group >= 0 ? p.labels[group] : global ? p[key] : s[key];
    const value = prompt("修改文字", old);
    if (value === null) return;
    if (group >= 0)
      layout({ labels: p.labels.map((a, i) => (i === group ? value : a)) });
    else if (global) layout({ [key]: value });
    else scene({ [key]: value });
  }
  function colorField(label: string, value: string, apply: (color: string) => Project) {
    return (
      <ColorField
        label={label}
        value={value}
        onPreview={(color) => {
          play(false);
          previewColor(color && color !== value.toLowerCase() ? apply(color) : null);
        }}
        onCommit={(color) => {
          if (color === value.toLowerCase()) previewColor(null);
          else commit(apply(color));
        }}
      />
    );
  }
  function cellColor(label: string, key: keyof Cell, fallback: string) {
    return colorField(label, cell[key] || fallback, (color) =>
      withScene({ cells: updatedCells({ [key]: color }) }),
    );
  }
  function field(
    label: string,
    v: any,
    fn: (v: any) => void,
    type = "text",
    min = 0.1,
    max = 3600,
  ) {
    return (
      <label>
        {label}
        {type === "area" ? (
          <textarea rows={4} value={v} onChange={(e) => fn(e.target.value)} />
        ) : type === "number" ? (
          <input
            type="number"
            key={String(v) + s.id}
            min={min}
            max={max}
            step={min === 1 ? 1 : 0.1}
            defaultValue={v}
            onBlur={(e) => {
              const x = Math.min(max, Math.max(min, +e.target.value));
              e.target.value = String(x);
              if (x !== v) fn(min === 1 ? Math.round(x) : x);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        ) : (
          <input
            type={type}
            value={v ?? ""}
            onChange={(e) => fn(e.target.value)}
          />
        )}
      </label>
    );
  }
  const pick = (v: string, arr: string[], fn: (x: string) => void) => (
    <select value={v} onChange={(e) => fn(e.target.value)}>
      {arr.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
  async function output(type: string) {
    lock(true);
    play(false);
    try {
      if (type === "JSON")
        save(
          new Blob([JSON.stringify(p)], { type: "application/json" }),
          p.title + ".json",
        );
      else if (type === "HTML")
        save(
          new Blob([await pack(p, faces)], { type: "text/html" }),
          p.title + ".html",
        );
      else {
        const res = await fetch("/render", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            p: { ...p, music: undefined },
            clips,
            w,
            h,
            faces: sources.map((f) => ({
              ...f,
              music: clips.some((c) => c.id === f.id) ? f.music : "",
            })),
          }),
        });
        if (!res.ok) throw Error(await res.text());
        save(await res.blob(), p.title + ".mp4");
      }
    } catch (e) {
      alert(String(e));
    } finally {
      lock(false);
    }
  }
  async function custom() {
    const a = pic.current?.files?.[0],
      b = audio.current?.files?.[0];
    if (!a || !b) return alert("请同时选择图片和音乐");
    const f = {
      id: uid(),
      image: await read(a),
      music: await read(b),
      cue: 0,
      name: editName || a.name,
    };
    commit({ ...p, custom: [...p.custom, f] });
    assetSet(f.id);
    rename("");
    pic.current!.value = audio.current!.value = "";
  }
  return (
    <>
      <nav>
        <b className="brand">
          <span className="logo">
            <i />
            <i />
            <i />
            <i />
          </span>
          幕格
        </b>
        <button
          onClick={() => {
            if (confirm("新建空白工程？当前草稿将被替换。")) {
              commit(initial, 0);
              select([]);
              check([]);
            }
          }}
        >
          新建
        </button>
        <button onClick={() => up.current?.click()}>打开工程</button>
        <input
          hidden
          ref={up}
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f)
              try {
                commit(validate(JSON.parse(await f.text())), 0);
                select([]);
                check([]);
              } catch {
                alert("请检查 JSON 工程");
              }
          }}
        />
        <button title="Ctrl+Z" onClick={() => history(true)}>
          ↶ 撤销
        </button>
        <button title="Ctrl+Y" onClick={() => history(false)}>
          ↷ 重做
        </button>
        <button onClick={() => setNoticeOpen(true)}>二创声明</button>
        <span className="space" />
        <small>{busy ? "正在导出，请稍候…" : status}</small>
        {["JSON", "HTML", "MP4"].map((x) => (
          <button
            disabled={busy}
            className={x === "MP4" ? "primary" : ""}
            key={x}
            onClick={() => output(x)}
          >
            导出 {x}
          </button>
        ))}
      </nav>
      <div className="workspace">
        <aside>
          <div className="line">
            <b>幕列表</b>
            <small>{p.scenes.length} 幕</small>
          </div>
          <div
            className="scroll scene-list"
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("scene")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              mark(gap(e));
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) mark(-1);
            }}
            onDrop={(e) => {
              mark(-1);
              const id = e.dataTransfer.getData("scene");
              const source = p.scenes.findIndex((v) => v.id === id);
              if (source < 0) return;
              e.preventDefault();
              const boundary = gap(e),
                dest = boundary - (source < boundary ? 1 : 0);
              if (dest === source) return;
              const scenes = [...p.scenes];
              const [moved] = scenes.splice(source, 1);
              scenes.splice(dest, 0, moved);
              commit({ ...p, scenes }, dest);
            }}
          >
            {p.scenes.map((v, i) => (
              <div
                key={v.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("scene", v.id);
                }}
                onDragEnd={() => mark(-1)}
                data-gap={
                  insertAt === i
                    ? "before"
                    : insertAt === p.scenes.length && i === insertAt - 1
                      ? "after"
                      : undefined
                }
                onClick={() => go(i)}
                className={"scene " + (i === idx ? "active" : "")}
              >
                <input
                  type="checkbox"
                  checked={checked.includes(v.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() =>
                    check(
                      checked.includes(v.id)
                        ? checked.filter((x) => x !== v.id)
                        : [...checked, v.id],
                    )
                  }
                />
                <div>
                  <b>{String(i + 1).padStart(2, "0")}</b>　
                  <small>{fmt(start(i))}</small>
                  <span>{v.headline || "未命名"}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="line">
            <button className="primary" onClick={add}>
              ＋ 下一幕
            </button>
            <button disabled={!checked.length} onClick={remove}>
              删 {checked.length}
            </button>
          </div>
        </aside>
        <div className="panel">
          <div className="tabs">
            {["剧情", "槽位", "配乐", "布局", "素材"].map((x) => (
              <button
                key={x}
                className={tab === x ? "active" : ""}
                onClick={() => page(x)}
              >
                {x}
              </button>
            ))}
          </div>
          <div className="scroll" key={tab}>
            {tab === "剧情" && (
              <>
                <h4>第 {idx + 1} 幕</h4>
                {idx > 0 &&
                  field(
                    "起始时间（秒 · 调整上一幕时长）",
                    Number(start(idx).toFixed(3)),
                    (v) =>
                      commit({
                        ...p,
                        scenes: p.scenes.map((a, i) =>
                          i === idx - 1
                            ? {
                                ...a,
                                d: Math.max(
                                  0.1,
                                  Math.min(
                                    3600,
                                    +(v - start(idx - 1)).toFixed(3),
                                  ),
                                ),
                              }
                            : a,
                        ),
                      }),
                    "number",
                    0.1,
                    86400,
                  )}
                <div className="row">
                  {field("持续秒数", s.d, (d) => scene({ d }), "number")}
                  <label>
                    特效
                    {pick(
                      s.fx,
                      ["无", "震动", "闪烁", "弹出", "警报", "黑屏"],
                      (fx) => scene({ fx }),
                    )}
                  </label>
                </div>
                <div className="row">
                  {field("时段", s.phase, (phase) => scene({ phase }))}
                  {field("剧情时间", s.time, (time) => scene({ time }))}
                </div>
                {field("事件编号", s.event, (event) => scene({ event }))}
                {field(
                  "剧情标题",
                  s.headline,
                  (headline) => scene({ headline }),
                  "area",
                )}
                {field("数值 / 说明", s.score, (score) => scene({ score }))}
                {field(
                  "正文 · 用 **文字** 标红",
                  s.body,
                  (body) => scene({ body }),
                  "area",
                )}
                {field(
                  "本幕出处 · 显示于底栏右下（或于片尾标注）",
                  s.source,
                  (source) => scene({ source }),
                )}
                <label>
                  插图
                  {s.photo && (
                    <span className="photo-file">
                      更换插图 · {s.photoName || "已添加"}
                    </span>
                  )}
                  <input
                    hidden={!!s.photo}
                    key={s.id + Boolean(s.photo)}
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) scene({ photo: await read(f), photoName: f.name });
                    }}
                  />
                </label>
                {s.photo && (
                  <button onClick={() => scene({ photo: "", photoName: "" })}>
                    移除插图
                  </button>
                )}
                <div className="creator-tip">
                  <p>
                    二创提示：支持医学及各行业题材创作。请确保文本内容真实有据，在每幕底部或视频结尾标明实际出处，并在发布时注明模板原作者{" "}
                    <b>@Ryuvanha</b>（涉及医学题材请严守医学严谨性，勿戏谑恶搞）。
                  </p>
                  <div className="row">
                    <button onClick={() => setNoticeOpen(true)}>
                      查看二创声明
                    </button>
                    <button onClick={upsertCreditsScene}>
                      ＋ 片尾致谢与出处幕
                    </button>
                  </div>
                </div>
              </>
            )}
            {tab === "槽位" && (
              <>
                <h4>
                  {p.labels[+k.split("-")[0]]} · {+k.split("-")[1] + 1} 号　
                  {sel.length > 1 ? `已选 ${sel.length} 个` : ""}
                </h4>
                <small>Ctrl 点选多个槽位，再点击下方难度脸。</small>
                {field(
                  "左上编号",
                  cell.num ??
                    String(+k.split("-")[1] + 1).padStart(2, "0") + "号",
                  (num) => setcell({ num }),
                )}
                {field("主文字", cell.title, (title) => setcell({ title }))}
                {field("右上角标", cell.badge, (badge) => setcell({ badge }))}
                <div className="row">
                  {cellColor("编号色", "numberColor", p.colors?.number || "#101f22")}
                  {cellColor("角标色", "color", "#ba3639")}
                  {cellColor("底色", "bg", "#dde3f5")}
                  {cellColor("主文字色", "textColor", p.colors?.cellTitle || "#101f22")}
                </div>
                <div className="row">
                  <button
                    onClick={() =>
                      setcell(
                        {},
                        [],
                        [
                          ...s.focus.filter(
                            (x) => !(sel.length ? sel : [k]).includes(x),
                          ),
                          ...(sel.length ? sel : [k]),
                        ],
                      )
                    }
                  >
                    加入焦点
                  </button>
                  <button
                    onClick={() =>
                      setcell(
                        {},
                        [],
                        s.focus.filter(
                          (x) => !(sel.length ? sel : [k]).includes(x),
                        ),
                      )
                    }
                  >
                    取消焦点
                  </button>
                  <button
                    title="Delete"
                    onClick={() => clearFaces(sel.length ? sel : [k])}
                  >
                    移除脸
                  </button>
                </div>
                <label className="keep-focus">
                  <input
                    type="checkbox"
                    checked={!!p.keepFocus}
                    onChange={(event) => layout({ keepFocus: event.target.checked })}
                  />
                  <span>新建一幕时保留当前焦点</span>
                </label>
              </>
            )}
            {tab === "配乐" && (
              <>
                <h4>本幕配乐</h4>
                <div className="row">
                  {["自动", "指定", "叠加", "静音"].map((mode) => (
                    <button
                      key={mode}
                      disabled={
                        mode === "指定" &&
                        !s.musicId &&
                        !s.focus.some((k) => s.cells[k]?.face)
                      }
                      className={s.mode === mode ? "active" : ""}
                      onClick={() =>
                        scene({
                          mode,
                          pick:
                            (s.musicId
                              ? independent
                              : s.focus
                                  .filter((k) => s.cells[k]?.face)
                                  .at(-1)) || "",
                        })
                      }
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <small>
                  {
                    {
                      自动: "播放最后加入焦点的难度脸",
                      指定: "只播放选中的音源",
                      叠加: "同时播放独立配乐和所有有脸的焦点",
                      静音: "本幕不播放音乐",
                    }[s.mode]
                  }
                </small>
                <div className="row">
                  <button
                    className="primary"
                    disabled={!audible}
                    onClick={() => {
                      play(false);
                      listen(!listening);
                    }}
                  >
                    {listening ? "停止试听" : "试听本幕"}
                  </button>
                  <small>
                    {audible ? "循环本幕 · 音量实时生效" : "当前无可试听配乐"}
                  </small>
                </div>
                <h4>独立配乐</h4>
                <div className="row">
                  <button onClick={() => musicFile.current?.click()}>
                    导入音乐
                  </button>
                  <input
                    hidden
                    ref={musicFile}
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) void importMusic(file);
                    }}
                  />
                  <select
                    aria-label="选择独立配乐"
                    style={{ flex: 1 }}
                    value={s.musicId || ""}
                    onChange={(e) => assignMusic(e.target.value)}
                  >
                    <option disabled value="">
                      选择已有配乐
                    </option>
                    {!!p.music?.length && (
                      <optgroup label="工程音乐">
                        {p.music.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="难度脸配乐">
                      {faces.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} · {f.cue}s
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                {s.musicId ? (
                  <>
                    <div className="row">
                      {s.mode === "指定" && (
                        <input
                          type="radio"
                          aria-label="使用独立配乐"
                          checked={s.pick === independent}
                          onChange={() => scene({ pick: independent })}
                        />
                      )}
                      {faces.find((f) => f.id === s.musicId) && (
                        <img
                          width="28"
                          src={faces.find((f) => f.id === s.musicId).image}
                        />
                      )}
                      <span style={{ flex: 1, overflowWrap: "anywhere" }}>
                        {sources.find((f) => f.id === s.musicId)?.name}
                      </span>
                      <button
                        onClick={() =>
                          scene({
                            musicId: undefined,
                            ...(s.pick === independent
                              ? { mode: "自动", pick: "" }
                              : {}),
                          })
                        }
                      >
                        移除配乐
                      </button>
                    </div>
                    <input
                      aria-label="独立配乐音量"
                      type="range"
                      min={0}
                    max={200}
                      value={(s.vol[independent] ?? 1) * 100}
                      onChange={(e) =>
                        scene({
                          vol: {
                            ...s.vol,
                            [independent]: +e.target.value / 100,
                          },
                        })
                      }
                    />{" "}
                    {Math.round((s.vol[independent] ?? 1) * 100)}%
                  </>
                ) : (
                  <small>无需填入难度脸。添加后切换为指定播放。</small>
                )}
                <h4>焦点槽位 · {s.focus.length}</h4>
                {s.focus.map((x) => (
                  <div key={x}>
                    <div className="row">
                      {s.mode === "指定" && (
                        <input
                          type="radio"
                          checked={s.pick === x}
                          disabled={!s.cells[x]?.face}
                          onChange={() => scene({ pick: x })}
                        />
                      )}
                      {p.labels[+x.split("-")[0]]} {+x.split("-")[1] + 1} 号 ·{" "}
                      {s.cells[x]?.face
                        ? faces.find((f) => f.id === s.cells[x].face)?.name
                        : "未填入"}
                      <button
                        onClick={() =>
                          setcell(
                            {},
                            [],
                            s.focus.filter((y) => y !== x),
                          )
                        }
                      >
                        ×
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                    max={200}
                      value={(s.vol[x] ?? 1) * 100}
                      onChange={(e) =>
                        scene({ vol: { ...s.vol, [x]: +e.target.value / 100 } })
                      }
                    />{" "}
                    {Math.round((s.vol[x] ?? 1) * 100)}%
                  </div>
                ))}
              </>
            )}
            {tab === "布局" && (
              <>
                <h4>全局画布</h4>
                <div className="row">
                  {pick(p.ratio, Object.keys(dims), (ratio) =>
                    layout({ ratio }),
                  )}
                  {colorField("背景", p.paper || initial.paper, (paper) => ({ ...p, paper }))}
                </div>
                {field("引题", p.kicker, (kicker) => layout({ kicker }))}
                {field("主标题", p.title, (title) => layout({ title }))}
                {field("栏目文字", p.sub, (sub) => layout({ sub }))}
                {field(
                  "底栏左注 · 可选（如：科普改编 · 模板 @Ryuvanha）",
                  p.footerNote,
                  (footerNote) => layout({ footerNote }),
                )}
                <h4>槽位内难度脸大小</h4>
                <div className="row">
                  <input
                    aria-label="槽位内难度脸大小"
                    type="range"
                    min={25}
                    max={175}
                    step={1}
                    style={{ flex: 1 }}
                    value={p.faceSize ?? 100}
                    onChange={(e) =>
                      commit({ ...p, faceSize: e.target.valueAsNumber })
                    }
                  />
                  <output>{p.faceSize ?? 100}%</output>
                  <button
                    disabled={(p.faceSize ?? 100) === 100}
                    onClick={() => commit({ ...p, faceSize: 100 })}
                  >
                    重置
                  </button>
                </div>
                <small>应用到所有幕，放大时自动适应槽位剩余空间。</small>
                <div className="layout-pair">
                <section>
                <h4>文字颜色</h4>
                <div className="font-grid">
                  {Object.entries({ body: "正文", emphasis: "强调", number: "槽位编号", cellTitle: "槽位主文字", badge: "槽位角标", group: "分组名称", empty: "空槽问号", kicker: "引题", title: "主标题", phase: "时段", time: "剧情时间", sub: "栏目文字", event: "事件编号", headline: "剧情标题", score: "数值说明" }).map(([key, name]) => (
                    <div key={key}>{colorField(name, p.colors?.[key] ?? "#101f22", (value) => ({ ...p, colors: { ...p.colors, [key]: value } }))}</div>
                  ))}
                </div>
                </section>
                <section>
                <h4>文字大小</h4>
                <div className="row">
                  {field(
                    "正文字号",
                    p.zoom,
                    (zoom) => layout({ zoom }),
                    "number",
                    0.5,
                    6,
                  )}
                  {field(
                    "角标字号",
                    p.badge,
                    (badge) => layout({ badge }),
                    "number",
                    0.5,
                    5,
                  )}
                </div>
                <div className="font-grid">
                  {Object.entries({
                    number: ["槽位编号", 1.45],
                    cellTitle: ["槽位主文字", 1.72],
                    group: ["分组名称", 1.98],
                    empty: ["空槽问号", 5],
                    kicker: ["引题", 2.25],
                    title: ["主标题", 4.4],
                    phase: ["时段", 2.25],
                    time: ["剧情时间", 3.5],
                    sub: ["栏目文字", p.zoom],
                    event: ["事件编号", p.zoom * 0.93],
                    headline: ["剧情标题", p.zoom * 1.39],
                    score: ["数值说明", p.zoom],
                  }).map(([key, [name, size]]) => (
                    <div key={key}>
                      {field(
                        name + "字号",
                        p.fonts?.[key] ?? Number(Number(size).toFixed(2)),
                        (value) =>
                          layout({ fonts: { ...p.fonts, [key]: value } }),
                        "number",
                        0.5,
                        10,
                      )}
                    </div>
                  ))}
                </div>
                </section>
                </div>
                <h4>矩阵布局</h4>
                <div className="row">
                  {field(
                    "大矩阵列",
                    p.wide,
                    (wide) => layout({ wide }),
                    "number",
                    1,
                    6,
                  )}
                  {field(
                    "子矩阵列",
                    p.cols,
                    (cols) => layout({ cols }),
                    "number",
                    1,
                    8,
                  )}
                  {field(
                    "子矩阵行",
                    p.rows,
                    (rows) => layout({ rows }),
                    "number",
                    1,
                    8,
                  )}
                </div>
                {p.labels.map((v, i) => (
                  <div className="row" key={i}>
                    {field("分组 " + (i + 1), v, (x) =>
                      layout({
                        labels: p.labels.map((a, j) => (i === j ? x : a)),
                      }),
                    )}
                    <button
                      disabled={
                        p.labels.length === 1 || i !== p.labels.length - 1
                      }
                      onClick={() => layout({ labels: p.labels.slice(0, -1) })}
                    >
                      −
                    </button>
                  </div>
                ))}
                <button
                  disabled={p.labels.length >= 8}
                  onClick={() => layout({ labels: [...p.labels, "新分组"] })}
                >
                  ＋ 添加分组
                </button>
              </>
            )}
            {["槽位", "素材"].includes(tab) && (
              <>
                <h4>难度脸 · {faces.length}</h4>
                <div className="faces">
                  {faces.map((f) => (
                    <img
                      key={f.id}
                      className={
                        tab === "素材" && chosen.id === f.id ? "active" : ""
                      }
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", f.id)
                      }
                      src={f.image}
                      title={f.name}
                      onClick={() =>
                        tab === "素材" ? assetSet(f.id) : fill(f.id)
                      }
                    />
                  ))}
                </div>
              </>
            )}
            {tab === "素材" && (
              <>
                <h4>
                  {chosen.name} · 起点 {chosen.cue}s
                </h4>
                {field(
                  "默认播放起点（秒）",
                  chosen.cue,
                  (v) => {
                    const cue = Math.min(
                      v,
                      Math.max(
                        0,
                        (previewAudio.current?.duration || 3600) - 0.1,
                      ),
                    );
                    commit({ ...p, cues: { ...p.cues, [chosen.id]: cue } });
                    if (previewAudio.current)
                      previewAudio.current.currentTime = cue;
                  },
                  "number",
                  0,
                )}
                <audio
                  ref={previewAudio}
                  style={{ width: "100%" }}
                  controls
                  key={chosen.id}
                  src={chosen.music}
                  preload="metadata"
                  onLoadedMetadata={(e) =>
                    (e.currentTarget.currentTime = chosen.cue)
                  }
                />
                <button onClick={() => fill(chosen.id)}>填入槽位</button>
                {p.custom.some((f) => f.id === chosen.id) && (
                  <button onClick={() => removeCustom(chosen.id)}>
                    从工程移除
                  </button>
                )}
                <h4>新建难度脸</h4>
                {field("名称", editName, rename)}
                <label>
                  图片
                  <input type="file" accept="image/*" ref={pic} />
                </label>
                <label>
                  音乐
                  <input type="file" accept="audio/*" ref={audio} />
                </label>
                <button className="primary" onClick={custom}>
                  ＋ 添加到工程
                </button>
              </>
            )}
          </div>
          <StoryFace visible={tab === "剧情"} base={base} />
        </div>
        <div className="preview">
          <div className="line">
            <b>
              画布　
              <small>
                {p.ratio}　{w} × {h}
              </small>
            </b>
            <small>点击槽位后选脸，或直接拖入　·　{s.mode}配乐</small>
          </div>
          <div className="canvas">
            <div
              className="frame"
              style={{ width: `min(100cqw,${(100 * w) / h}cqh)` }}
            >
              <Stage
                p={colorPreview ?? p}
                s={colorPreview?.scenes[idx] ?? s}
                faces={faces}
                t={pos - start(idx)}
                sel={run ? [] : sel}
                choose={(x, multi) => {
                  play(false);
                  select(
                    multi
                      ? sel.includes(x)
                        ? sel.filter((y) => y !== x)
                        : [...sel, x]
                      : [x],
                  );
                  page("槽位");
                }}
                drop={(x, id) => fill(id, [x])}
                face={(id) => fill(id)}
                rename={textEdit}
              />
            </div>
          </div>
          <div className="bar">
            <button disabled={!idx} onClick={() => go(idx - 1)}>
              ◀
            </button>
            <button className="primary" onClick={() => play(!run)}>
              {run ? "暂停" : "播放"}
            </button>
            <button
              disabled={idx === p.scenes.length - 1}
              onClick={() => go(idx + 1)}
            >
              ▶
            </button>
            <input
              type="range"
              min={0}
              max={total}
              step={0.01}
              value={pos}
              onChange={(e) => {
                const t = +e.target.value;
                go(locate(p, t)[0], t);
              }}
            />
            <small>
              {fmt(pos)} / {fmt(total)}
            </small>
            {pick(rate + "×", ["0.5×", "1×", "1.5×", "2×"], (x) =>
              speed(parseFloat(x)),
            )}
          </div>
        </div>
      </div>
      {noticeOpen && (
        <div
          className="notice-backdrop"
          onClick={() => setNoticeOpen(false)}
        >
          <div
            className="notice-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notice-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="notice-header">
              <h3 id="notice-title">
                《假如你今天在......值班》二创声明与规范
              </h3>
              <button
                className="notice-close"
                aria-label="关闭"
                onClick={() => setNoticeOpen(false)}
              >
                ×
              </button>
            </header>
            <div className="notice-body">
              <div className="notice-summary">
                <div className="notice-author">
                  <span>模板原作者：</span>
                  <a
                    href="https://space.bilibili.com/111047096"
                    target="_blank"
                    rel="noreferrer"
                  >
                    @Ryuvanha
                  </a>
                  <small>（欢迎医学各科室及各行各业题材二创）</small>
                </div>
                <ul className="notice-rules">
                  <li>
                    ① 文本须真实有据（查阅可靠信源或专业书籍）；
                  </li>
                  <li>
                    ② 视频结尾或每个案例底部须标出实际出处；
                  </li>
                  <li>
                    ③ 请注明模板原作者{" "}
                    <a
                      href="https://space.bilibili.com/111047096"
                      target="_blank"
                      rel="noreferrer"
                    >
                      @Ryuvanha
                    </a>
                    ；
                  </li>
                  <li>
                    ④ 遵守原作者二创声明（涉及医学内容须保持医学严谨性与疾病严肃性，严禁戏谑恶搞误导观众）。
                  </li>
                </ul>
              </div>
              <div className="notice-actions">
                <button onClick={copyBriefTemplate}>
                  {copied ? "✓ 已复制到剪贴板" : "复制简介署名与出处模板"}
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    upsertCreditsScene();
                    setNoticeOpen(false);
                  }}
                >
                  插入片尾致谢与出处幕
                </button>
              </div>
              <article className="notice-text">
                <h4>《假如你今天在......值班》二创声明</h4>
                <p>首先，非常感谢大家对这个系列的喜欢和支持！</p>
                <p>
                  最近刷到了很多朋友用我的模板制作的二创视频，没想到我这边内科各个科室还没做完，分院倒是已经开了不少了[笑哭]
                </p>
                <p>
                  其实我非常欢迎大家进行二创。医学涉及的领域太多了，光靠我一个人肯定讲不完。也希望更多朋友能参与进来，为医学科普贡献一份力量，让医学知识更加通俗、有趣，更贴近咱们普通人的生活[喜欢]。
                </p>
                <p>不过，我在这里有一个要求。</p>
                <p>
                  请各位二创作者注意医学的严谨性和疾病的严肃性，请不要以戏谑、恶搞的内容利用我的模板来发布内容，如果是非医学专业的作者，请核查AI生成的内容是否准确，不要误导观众！希望各位作者二创的出发点是为了医学科普[跪了]。
                </p>
                <p>
                  如果你的视频使用了我的模板，尤其是直接套用原版布局，甚至连难度表情都没有更改的朋友们，希望大家能在视频简介或评论区注明模板来源，或者直接 @我 一下。
                </p>
                <p>
                  从最初的创意、画面布局，到病例的呈现方式，再到几个原创表情的设计，都是我利用下班后的时间一点点琢磨出来的。也希望大家能够尊重这份创意，谢谢大家的理解！
                </p>
                <p>
                  其实，做这个系列以来，有很多瞬间让我特别开心。老年科那期，有观众留言说，看完视频后帮助家人避免了潜在的药物不良反应；精神科那期，大家在评论区互相倾诉、排解情绪，也让更多人科学地认识了精神疾病。还有每次我埋下的彩蛋，总能被你们准确猜中。
                </p>
                <p>
                  这些都让我真切地感受到，我做的内容确实在帮助大家。这让我非常兴奋，我会继续为大家产出优质内容的！😘😘。
                </p>
                <p>
                  也跟新来的观众介绍一下自己。虽然大家都叫我「扎啤医院院长」或者「胡闹病房院长」，但我目前还是一名规培生，白天要上临床，有时还要值班。只有晚上才有时间制作视频，所以更新会稍微慢一些。我会尽量保持两到三天更新一期。
                </p>
                <p>今晚就会有新的一期和大家见面！</p>
                <p>
                  无论是在我这里，还是在其他二创作者那里，都希望大家看得开心，也能有所收获。
                </p>
                <p>
                  最后，大家去各个分院串门的时候，也别忘了回来看看我啊，毕竟这里还在持续营业！[大笑]
                </p>
              </article>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
boot();
