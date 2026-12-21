import React from "react";
export type Face = {
  trimDb?: number;
  id: string;
  image: string;
  music: string;
  cue: number;
  name: string;
};
export type Cell = {
  face?: string;
  title?: string;
  badge?: string;
  color?: string;
  textColor?: string;
  numberColor?: string;
  num?: string;
  bg?: string;
};
export type Scene = {
  musicId?: string;
  id: string;
  d: number;
  time: string;
  phase: string;
  event: string;
  headline: string;
  score: string;
  body: string;
  photo: string;
  photoName?: string;
  source?: string;
  fx: string;
  cells: Record<string, Cell>;
  focus: string[];
  mode: string;
  pick: string;
  vol: Record<string, number>;
};
export type Project = {
  colors?: Record<string, string>;
  keepFocus?: boolean;
  footerNote?: string;
  music?: { id: string; name: string; music: string; cue: number }[];
  fonts?: Record<string, number>;
  faceSize?: number;
  cues?: Record<string, number>;
  version: number;
  title: string;
  kicker: string;
  sub: string;
  labels: string[];
  cols: number;
  rows: number;
  wide: number;
  ratio: string;
  paper: string;
  zoom: number;
  badge: number;
  scenes: Scene[];
  custom: Face[];
};
export function slots(p: Project) {
  return p.labels.flatMap((_, g) =>
    Array.from({ length: p.cols * p.rows }, (_, i) => g + "-" + i),
  );
}
export const dims = {
  "3:4": [1080, 1440],
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
  "1:1": [1080, 1080],
};
export const independent = "@music";
export type AudioSource = Omit<Face, "image">;
export function tracks(p: Project, faces: AudioSource[]) {
  let t = 0;
  const clips: {
    id: string;
    key: string;
    start: number;
    end: number;
    cue: number;
    gain: number;
  }[] = [];
  for (const s of p.scenes) {
    const active = s.focus.filter(
      (k) => s.cells[k]?.face && slots(p).includes(k),
    );
    const sources = s.musicId ? [independent, ...active] : active;
    const keys =
      s.mode === "静音"
        ? []
        : s.mode === "叠加"
          ? sources
          : s.mode === "指定" && sources.includes(s.pick)
            ? [s.pick]
            : active.slice(-1);
    for (const k of keys) {
      const id = k === independent ? s.musicId : s.cells[k].face;
      const f = faces.find((x) => x.id === id);
      if (!f) continue;
      const key = k + ":" + f.id,
        gain = (s.vol[k] ?? 1) * 10 ** ((f.trimDb ?? 0) / 20),
        prev = clips.find((c) => c.key === key && c.end === t);
      if (prev && prev.gain === gain) prev.end = t + s.d;
      else
        clips.push({
          id: f.id,
          key,
          start: t,
          end: t + s.d,
          cue: prev ? prev.cue + t - prev.start : f.cue,
          gain,
        });
    }
    t += s.d;
  }
  return clips;
}
let context: AudioContext | undefined;
export function sound(faces: AudioSource[]) {
  const aud = new Map<string, { audio: HTMLAudioElement; gain: GainNode }>();
  return (clips: ReturnType<typeof tracks>, t: number, speed = 1) => {
    const active = clips.filter((c) => c.start <= t && t < c.end);
    for (const [k, { audio, gain }] of aud)
      if (!active.some((c) => c.key === k)) {
        audio.pause();
        gain.disconnect();
        aud.delete(k);
      }
    for (const c of active) {
      let channel = aud.get(c.key);
      if (!channel) {
        context ??= new AudioContext();
        if (context.state === "suspended") void context.resume();
        const audio = new Audio(faces.find((f) => f.id === c.id)!.music);
        const gain = context.createGain();
        context.createMediaElementSource(audio).connect(gain).connect(context.destination);
        channel = { audio, gain };
        aud.set(c.key, channel);
        audio.loop = true;
        audio.play().catch(() => {});
      }
      const { audio: a, gain } = channel;
      gain.gain.value = c.gain;
      a.playbackRate = speed;
      const pos = (c.cue + t - c.start) % (a.duration || Infinity);
      if (Math.abs(a.currentTime - pos) > 0.12) a.currentTime = pos;
    }
  };
}
export function locate(p: Project, t: number) {
  let i = 0;
  while (i < p.scenes.length - 1 && t >= p.scenes[i].d) {
    t -= p.scenes[i++].d;
  }
  return [i, t];
}
export function Stage({
  p,
  s,
  faces,
  t,
  sel = [],
  choose,
  drop,
  face,
  rename,
}: any) {
  const [w, h] = dims[p.ratio];
  const faceScale = (p.faceSize ?? 100) / 100;
  const fx = s.fx,
    phase = Math.floor(t * 10),
    shake = fx === "震动" && t < 0.6;
  const font = (key: string, wideScale = 0.68) => ({
    color: p.colors?.[key] || (key === "source" ? "#4a5a5c" : "#101f22"),
    fontSize: p.fonts?.[key] ? p.fonts[key] * (w > h ? wideScale : 1) + "cqw" : undefined,
  });
  const text = (k: string, v: string) => (
    <span
      style={font(
        k,
        k === "title"
          ? 2.35 / 4.4
          : k === "kicker" || k === "phase"
            ? 1.3 / 2.25
            : 0.68,
      )}
      onDoubleClick={() => rename?.(k)}
    >
      {v}
    </span>
  );
  return (
    <div
      className="stage"
      style={{ background: p.paper, aspectRatio: `${w}/${h}` }}
    >
      <div
        className="sheet"
        style={{
          transform: shake
            ? `translate(${phase % 2 ? 1 : -1}%,${(phase % 3) - 1}%)`
            : "",
        }}
      >
        <header>
          <div>
            {text("kicker", p.kicker)}
            <b>{text("title", p.title)}</b>
          </div>
          <div>
            {text("phase", s.phase)}
            <b>{text("time", s.time)}</b>
          </div>
        </header>
        <section className="story" style={{ fontSize: p.zoom + "cqw" }}>
          <article>
            {text("sub", p.sub)}
            <small>{text("event", s.event)}</small>
            <strong>{text("headline", s.headline)}</strong>
            <b>{text("score", s.score)}</b>
            <p style={font("body")}>
              {s.body
                .split("**")
                .map((a, i) => (i % 2 ? <em style={font("emphasis")} key={i}>{a}</em> : a))}
            </p>
            {s.photo && <img src={s.photo} />}
          </article>
          <main
            style={{
              gridTemplateColumns: `repeat(${p.wide},1fr)`,
              gridTemplateRows: `repeat(${Math.ceil(p.labels.length / p.wide)},1fr)`,
            }}
          >
            {p.labels.map((label, g) => (
              <div className="block" key={g}>
                <b
                  style={font("group", 1.2 / 1.98)}
                  onDoubleClick={() => rename?.("group" + g)}
                >
                  {label}
                </b>
                <div
                  className="matrix"
                  style={{
                    gridTemplateColumns: `repeat(${p.cols},1fr)`,
                    gridTemplateRows: `repeat(${p.rows},1fr)`,
                  }}
                >
                  {Array.from({ length: p.cols * p.rows }, (_, i) => {
                    const k = g + "-" + i,
                      c = s.cells[k] || {},
                      f = faces.find((x) => x.id === c.face),
                      focus = s.focus.includes(k);
                    return (
                      <div
                        key={k}
                        data-key={k}
                        className={
                          "cell " +
                          (focus ? "lit " : "") +
                          (sel.includes(k) ? "selected" : "")
                        }
                        onClick={(e) => choose?.(k, e.ctrlKey || e.shiftKey)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          drop?.(k, e.dataTransfer.getData("text/plain"));
                        }}
                        style={{
                          background: c.bg || (f ? "#dde3f5" : "#f7fcfb"),
                          opacity:
                            fx === "闪烁" && focus && t < 1 && phase % 2
                              ? 0.32
                              : 1,
                        }}
                      >
                        <div>
                          <b style={{ ...font("number", 0.9 / 1.45), color: c.numberColor || p.colors?.number || "#101f22" }}>
                            {c.num ?? String(i + 1).padStart(2, "0") + "号"}
                          </b>
                          <b
                            style={{
                              color: c.color || p.colors?.badge || "#ba3639",
                              fontSize:
                                p.badge * (w > h ? 0.9 / 1.45 : 1) + "cqw",
                            }}
                          >
                            {c.badge}
                          </b>
                        </div>
                        <strong style={{ ...font("cellTitle", 1.15 / 1.72), color: c.textColor || p.colors?.cellTitle || "#101f22" }}>
                          {c.title}
                        </strong>
                        {f ? (
                          <img
                            style={{
                              height: `${52 * faceScale}%`,
                              width: `${Math.min(100, 85 * faceScale)}%`,
                              transform:
                                fx === "弹出" && focus && t < 0.16
                                  ? `scale(${1 - 0.65 * (1 - Math.max(0, t) / 0.16) ** 2})`
                                  : "",
                            }}
                            src={f.image}
                          />
                        ) : (
                          <i style={font("empty")}>?</i>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </main>
        </section>
        <footer>
          {faces
            .filter((f) => f.image && f.show !== false)
            .map((f) => (
              <img
                key={f.id}
                title={f.name}
                draggable={!!face}
                onDragStart={(e) => e.dataTransfer.setData("text/plain", f.id)}
                onClick={() => face?.(f.id)}
                src={f.image}
              />
            ))}
        </footer>
        {(p.footerNote?.trim() || s.source?.trim()) && (
          <div className="sheet-caption">
            <span
              className="footer-note"
              style={font("source", 0.68)}
              onDoubleClick={() => rename?.("footerNote")}
            >
              {p.footerNote?.trim() || ""}
            </span>
            <span
              className="case-source"
              style={font("source", 0.68)}
              onDoubleClick={() => rename?.("source")}
            >
              {s.source?.trim() || ""}
            </span>
          </div>
        )}
      </div>
      {fx === "黑屏" && <div className="veil" />}
      {fx === "警报" && (
        <div
          className="veil"
          style={{ background: phase % 2 ? "#ff001138" : "#ff001110" }}
        />
      )}
    </div>
  );
}
