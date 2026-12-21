# Project workflow

- Treat the Obsidian requirement document as the source of requested changes.
- Run `node build.cjs` after changing `core.tsx`, `editor.tsx`, `player.tsx`, or `style.css`.
- Copy the changed source files, `dist`, and required assets to `C:\Users\slimeball\Documents\GitHub\zhapi-hospital-editor`.
- Run `node pack-release.cjs` to create the versioned package under `out`; the pack script should preserve the previous release as its base when possible.
- Run `node release-test.cjs` after packaging.
- See `AGENT.md` for fan-work rules, source citation requirements, template author attribution, and MCP guidelines.
