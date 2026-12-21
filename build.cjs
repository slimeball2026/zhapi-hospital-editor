const es = require("./tools/node_modules/esbuild"),
  fs = require("fs");
const opts = {
  bundle: true,
  minify: true,
  outdir: "dist",
  nodePaths: [require("path").resolve("tools/node_modules")],
};
es.buildSync({ ...opts, entryPoints: ["src/player.tsx"] });
es.buildSync({
  ...opts,
  entryPoints: ["src/editor.tsx"],
  define: {
    REACTIONS: JSON.stringify(
      ["Fire-in-the-hole-1", "Fire-in-the-hole-2", "OMG音效"].map((name) => {
        const file = `彩蛋音效/${name}.mp3`;
        return fs.existsSync(file)
          ? "data:audio/mpeg;base64," + fs.readFileSync(file, "base64")
          : "";
      }),
    ),
    PLAYER: JSON.stringify(fs.readFileSync("dist/player.js", "utf8")),
    STYLE: JSON.stringify(fs.readFileSync("src/style.css", "utf8")),
  },
});
