# NOTICE · 协议与授权说明

本文件用于说明 [LICENSE](LICENSE)（MIT）的适用范围、仓库与发布包中各层的协议关系，以及用户使用素材时的责任。若本文件与 [LICENSE](LICENSE) 正文有冲突，以 [LICENSE](LICENSE) 正文为准。

## 1. 分层授权清单

| 层级 | 范围 / 路径 | 授权状态 | 说明 |
| --- | --- | --- | --- |
| A. 自有组件 | `core.tsx`、`editor.tsx`、`player.tsx`、`style.css`、`index.html`、`build.cjs`、`server.cjs` 及各 `*.cjs` 脚本、`tsconfig.json`、`tools/package.json`、`tools/package-lock.json`、`*.md`、`启动幕格.cmd`、`示例工程.json`、`编辑器预览.png` 等自写内容 | **MIT** | 由项目作者 Slimeball 拥有版权，适用 [LICENSE](LICENSE)。 |
| B. 预置素材 | `预置素材/` 全部内容（`faces/`、`music/`、`review/`、`variants/`、`presets.json`、`说明.md`、`预览.png`） | **不适用 MIT，授权状态未确认** | 来源复杂且部分未知，详见 [预置素材说明](预置素材/说明.md)。 |
| C. 彩蛋音效 | `彩蛋音效/` 全部内容（`Fire-in-the-hole-1.mp3`、`Fire-in-the-hole-2.mp3`、`OMG音效.mp3`） | **不适用 MIT，授权状态未确认** | 来自提供的素材，授权需自行核对。 |
| D. 第三方开发依赖 | `tools/package.json` 所列依赖及 `npm ci --prefix tools` 安装的 `tools/node_modules/`（不入库） | **各自原有许可** | 主要为 MIT 与 Apache-2.0，详见第 3 节。 |
| E. 打包产物 | `dist/editor.js`、`dist/player.js`（由 `node build.cjs` 生成，已被 `.gitignore` 忽略） | **自有代码 MIT + 第三方依赖原许可；内嵌彩蛋音效除外** | 是源码与依赖的编译/打包产物，不是独立授权的文件；详见第 3 节。 |
| F. 发布包内置的运行时与工具 | 发布包中的 `runtime/`（Node.js、FFmpeg）、`tools/node_modules/playwright-core`、`第三方许可/` 许可文件 | **各自原有许可** | Node.js 为 MIT；FFmpeg 为 GPL v3（www.gyan.dev 静态构建）；playwright-core 为 Apache-2.0。 |

## 2. 仓库与发布包

- **README 描述的是本仓库**：仓库仅跟踪源码、文档、素材与锁文件，不跟踪 `dist/`、`node_modules/`、`*.mp4`、`*.zip`（见 `.gitignore`）。
- **GitHub Release 发布包**是在仓库基础上额外附带可运行文件的分发物：内置 Node.js（`runtime/node.exe`）、FFmpeg（`runtime/ffmpeg.exe`）、`tools/node_modules/playwright-core`、构建产物 `dist/`、`assets/`、`launcher/`、`第三方许可/` 目录等。发布包内的每个文件都按上表对应层级的许可处理。
- 发布包中的 `prebuilt` 第三方组件（Node.js、FFmpeg、playwright-core）不因被本仓库打包而改变其许可，也不受本仓库 MIT 声明覆盖。

## 3. tools/ 与 dist/ 的具体声明

### `tools/`

- 仓库**只跟踪** `tools/package.json` 与 `tools/package-lock.json`（依赖清单与锁文件），这两份文件和仓库其他自写文件一样适用 MIT。
- `tools/node_modules/` **不纳入仓库**（被 `.gitignore` 忽略），仅通过 `npm ci --prefix tools` 从 npm 公共仓库重新获取；其中的包按其自身许可分发，本项目不对其重新授权。
- 当前锁文件中的依赖许可如下（依据 `tools/package-lock.json` 的 `license` 字段）：

| 依赖 | 版本 | 许可 |
| --- | --- | --- |
| playwright-core | 1.56.1 | Apache-2.0 |
| typescript | 5.9.3 | Apache-2.0 |
| react、react-dom、scheduler | 19.2.3 / 0.27.0 | MIT |
| esbuild（含各平台可选包） | 0.25.12 | MIT |
| prettier | 3.7.4 | MIT |
| @types/react、@types/react-dom、csstype | 19.3.4 / 19.3.0 / 3.2.4 | MIT |

- 除锁文件中声明的许可外，各包自身的 `LICENSE` / `NOTICE` 文件（安装后位于 `tools/node_modules/<包名>/`）同样适用，应随依赖一同保留。

### `dist/`

- `dist/editor.js`、`dist/player.js` 是 `node build.cjs` 用 esbuild 打包压缩后的**构建产物**，不纳入 Git 仓库（被 `.gitignore` 忽略），只在发布包和本地构建中出现。
- 产物由本仓库的 MIT 源码（`editor.tsx`、`player.tsx`、`core.tsx`、`style.css` 及内嵌的 `彩蛋音效`）与第三方运行时库（React、ReactDOM、scheduler，均为 MIT）合并生成；可读源码以仓库中的 `.tsx` / `.css` 为准。
- 因此 `dist/` **不是纯粹的 MIT 文件**：其中的自有代码部分仍为 MIT，但其中捆绑的第三方代码同时受其原始许可（MIT）约束，发布或再分发时应保留相应版权与许可声明。
- 构建时，`彩蛋音效/` 的 3 段 MP3（`Fire-in-the-hole-1`、`Fire-in-the-hole-2`、`OMG音效`）会以 base64 data URL 形式内嵌进 `dist/editor.js`。这些音频的授权状态未确认（见第 4 节），因此 `dist/editor.js` 中内嵌的音频部分不在本项目 MIT 授权范围内，随发布包分发时同样受此限制；`dist/player.js` 不含音频。

## 4. 预置素材与彩蛋音效

- `预置素材/` 与 `彩蛋音效/` 中的图片、音乐和音效来自提供的素材，来源复杂且部分未知，难以逐一获取授权。本仓库不以 MIT 或其他方式对这些素材作出授权，也不保证其可合法用于任何特定用途。
- 本项目对这些素材采取“若权利人提出异议则删除”的处理方式；这仅是项目方的处理意愿，**不构成对素材合法性的保证**。
- **用户在获取和使用这些素材时，需要自行承担全部合规责任**，包括但不限于确认著作权、邻接权、商标权、肖像权等权利状态，以及取得必要的授权、许可或遵守合理使用等法定例外。因使用、复制、修改、分发或商业化这些素材而产生的任何法律责任由用户自行承担，项目作者不承担任何责任。
- 在取得权利人授权之前，不建议将这些素材用于商业用途、公开传播或其他可能构成侵权的场景。

## 5. 免责与建议

- 本仓库及发布包按“现状”提供，不附带任何明示或默示担保（详见 [LICENSE](LICENSE)）。
- 如需公开分发、商业使用或二次发布，建议：保留 [LICENSE](LICENSE) 与本 NOTICE；随发布包保留 `第三方许可/` 中的许可文本；对预置素材与彩蛋音效另行取得授权或替换为自有/可商用素材。
- 本文件仅用于梳理协议层级，不构成法律意见；有疑问时请咨询专业人士。
