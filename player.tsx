import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Stage, locate, sound, tracks, dims } from "./core";
const { p, faces } = JSON.parse(document.getElementById("data")!.textContent!),
  root = createRoot(document.getElementById("root")!),
  sources = [...faces, ...(p.music ?? [])],
  mix = sound(sources),
  clips = tracks(p, sources),
  total = p.scenes.reduce((a, s) => a + s.d, 0);
let t = 0,
  run = false,
  last = 0,
  manual = false;
const [w, h] = dims[p.ratio];
document.getElementById("root")!.style.width = `min(100vw,${(100 * w) / h}vh)`;
function draw() {
  const [i, u] = locate(p, t);
  flushSync(() =>
    root.render(<Stage p={p} faces={faces} s={p.scenes[i]} t={u} />),
  );
}
(window as any).seekFrame = async (v: number) => {
  t = v;
  draw();
  await Promise.all(Array.from(document.images, (a) => a.decode()));
  await document.fonts.ready;
};
function tick(now) {
  if (!run) return;
  t += (now - last) / 1000;
  last = now;
  if (t >= total) {
    run = false;
    t = 0;
  }
  draw();
  mix(run ? clips : [], t);
  if (run) requestAnimationFrame(tick);
}
function toggle() {
  if (manual) {
    manual = false;
    mix([], 0);
    return;
  }
  run = !run;
  last = performance.now();
  if (run) tick(last);
  else mix([], 0);
}
function step(n) {
  run = false;
  manual = true;
  const i = (locate(p, t)[0] + n + p.scenes.length) % p.scenes.length;
  t = p.scenes.slice(0, i).reduce((a, s) => a + s.d, 0) + 0.00001;
  draw();
  mix(clips, t);
}
document.onclick = () => step(1);
document.onkeydown = (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    if (manual) manual = false;
    toggle();
  } else if (e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowLeft") step(-1);
};
draw();
