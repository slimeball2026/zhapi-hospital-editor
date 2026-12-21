# 幕格 · 扎啤医院剧情编辑器

用一幕一幕的静态画面、难度脸和配乐制作剧情短片。默认模板是医院，标题、栏目、分组和槽位文字都可以改成其他题材。编辑器在 Windows 本机运行，支持导出 MP4、独立 HTML 和可继续编辑的 JSON 工程。

**[使用说明](docs/使用说明.md)** · [示例工程](examples/示例工程.json) · [预置素材说明](预置素材/说明.md) · [AI 创作规范](AGENT.md) · [开发与测试](#开发与测试)

![幕格编辑器示例](docs/编辑器预览.png)

## 第一次运行

需要 Windows、Node.js（含 npm）、Microsoft Edge。导出 MP4 还需要带 `libx264` 和 AAC 编码器的 FFmpeg，且能在终端运行 `ffmpeg -version`。当前启动器按 Edge 的常见 Windows 安装路径打开窗口。

在仓库根目录用 PowerShell 执行：

```powershell
npm.cmd ci --prefix tools
node build.cjs
node server.cjs
```

首次安装依赖需要联网。构建后，日常使用直接双击 **启动幕格.cmd**。如果窗口没有自动弹出，在 Edge 打开 `http://127.0.0.1:17843`。保留终端窗口，结束使用时按 `Ctrl+C` 停止服务。多个副本共用端口，切换版本前请先关闭旧服务。

## 做一条短片

1. 点击「打开工程」，选择 [示例工程.json](examples/示例工程.json)，按播放查看三幕示例。打开其他工程前先导出当前 JSON 备份。
2. 在「布局」改标题、画幅、矩阵、字号和难度脸大小。点击槽位后选脸，或把脸直接拖入；按住 Ctrl 可多选。橙色虚线表示编辑选区，绿色边框表示成片焦点。
3. 在「剧情」改文字、插图、特效和时长。「＋ 下一幕」会复制当前幕；拖动幕卡片到绿色插入线调整顺序。
4. 在「配乐」试听音量。自动模式跟随最后加入的有脸焦点；空幕可导入音乐或借用已有难度脸的配乐。只有手动选「叠加」才会同时播放多个音源。
5. 导出 JSON 留作工程，HTML 用于离线演示，MP4 用于发布。HTML 中按空格播放或暂停，单击或按左右键切幕。浏览器只自动保存最近一份草稿；预置素材按编号引用，自定义素材随工程保存。

更多操作见 [使用说明](docs/使用说明.md)。剧情面板左下角的表情是三轮循环彩蛋，仅供编辑时互动，不进入成片。

## MCP 支持与二创说明

仓库内置本地 stdio MCP 服务 `mcp-server.cjs`，供支持 MCP 的 AI 客户端按真实信源自动编排分幕打点、预览单幕排版并导出 MP4、HTML、JSON 与简介文案：

```json
{
  "mcpServers": {
    "zhapi-hospital-editor": {
      "command": "node",
      "args": ["/path/to/zhapi-hospital-editor/mcp-server.cjs"]
    }
  }
}
```

提供 `get_guidelines`、`list_presets`、`create_project`、`validate_project`、`render_scene_preview`、`render_video` 六个工具。AI 创作与二创规范详见 [AGENT.md](AGENT.md)（标明实际出处、文本真实有据、标注模板原作者 [@Ryuvanha](https://space.bilibili.com/111047096) 并遵守原作者二创声明）。

## v1.1.0 更新

- 新增本地 MCP 服务（`mcp-server.cjs`、`mcp-core.cjs`），支持 AI 按真实信源自动编排分幕打点、校验工程、预览单幕与导出 MP4、HTML、JSON 和简介文案。
- 画布底栏新增出处标注与二创声明展示，顶栏可查看原作者二创要求、复制简介署名模板或插入片尾致谢与出处幕。
- 附带 AI 创作规范 [AGENT.md](AGENT.md) 与 MCP 协议/多题材测试。

## 仓库结构

| 文件 | 用途 |
| --- | --- |
| [src/](src/) | 编辑器 `editor.tsx`、画布和音轨 `core.tsx`、播放器 `player.tsx`、页面与样式 |
| [tests/](tests/) | 编辑交互、配乐、彩蛋和端到端测试 |
| [docs/](docs/) 和 [examples/](examples/) | 使用说明、预览图和示例工程 |
| `启动幕格.cmd`、`launcher.cjs`、`server.cjs` | 启动、自检、本地服务与 MP4 编码 |
| `mcp-server.cjs`、`mcp-core.cjs` | MCP 服务端、工具定义与 AI 全自动工程/渲染逻辑 |
| [AGENT.md](AGENT.md) | AI 创作四项核心规定与打点文案编排建议 |
| `launcher/`、`assets/` | 快捷方式、图标脚本与应用图标 |
| `预置素材/`、`彩蛋音效/` | 预置图音绑定表、素材和三段互动音效 |
| `tools/`、`build.cjs`、`tsconfig.json` | 依赖、构建与类型检查 |
| `version.json`、`pack-release.cjs`、`release-test.cjs` | 版本号、打包与发布验证 |
| `dist/`、`out/` | 本地生成的网页程序、测试输出与发布包，不提交到 Git |

## 开发与测试

修改源码、样式或彩蛋音效后重新运行 `node build.cjs`，再刷新页面。修改服务端后还需重启本地服务。请保留音效文件名的大小写。提交源码时不需要包含 `dist/`、`node_modules/` 或原始参考视频。

在仓库根目录执行。`tests/` 下的脚本默认使用端口 `17843`，请先关闭旧服务，或在 PowerShell 中指定空闲端口，例如 `$env:MUGE_PORT = '17845'`。

```powershell
node tools/node_modules/typescript/bin/tsc
node tests/interaction-test.cjs  # 编辑、拖动、缩放、撤销与试听
node tests/music-test.cjs        # 独立配乐、工程往返和三种导出
node tests/reaction-test.cjs     # 彩蛋音效、切脸和循环
node tests/mcp-test.cjs          # MCP 协议、多题材校验与无头渲染导出
node tests/smoke.cjs             # 预览图和成片写入 out/smoke/
node release-test.cjs --source   # 验证本地构建，自动分配端口
```

发布时运行 `node pack-release.cjs`，再用 `node release-test.cjs` 验证 `out/` 中的当前版本。打包会重建同版本的目录和压缩包。发布包保留原来的扁平布局，使用说明和示例工程仍在启动文件旁边。

[预置素材说明](预置素材/说明.md) 记录了素材来源、切分和起播点。项目中的图片、音乐和音效来自提供的素材，公开分发前请核对相应授权。

## 协议

除 `预置素材/` 和 `彩蛋音效/` 中的素材外，本仓库所有自有组件（源码、样式、构建脚本和文档等）均采用 MIT 协议，详见 [LICENSE](LICENSE)。完整的协议分层、第三方依赖许可以及仓库与发布包的区别见 [NOTICE.md](NOTICE.md)。

- **预置素材与彩蛋音效**：`预置素材/` 与 `彩蛋音效/` 中的图片、音乐和音效来自提供的素材，来源复杂且部分未知，难以逐一获取授权，不在 MIT 授权范围内；项目采取“若侵权则删除”的处理方式。**用户在获取和使用这些素材时，需自行承担全部合规责任**；在取得权利人授权前，请勿将其用于商业用途，更多说明见 [NOTICE.md](NOTICE.md)。
- **`tools/`**：仓库只跟踪 `tools/package.json` 与 `tools/package-lock.json`（这两份文件属于自有组件，适用 MIT）；`tools/node_modules/` 不纳入仓库，由 `npm ci --prefix tools` 安装，各依赖按其自身许可分发（当前锁文件中 playwright-core、typescript 为 Apache-2.0，其余 react、react-dom、esbuild、prettier 等为 MIT），不适用本项目的 MIT 声明。
- **`dist/`**：`dist/editor.js`、`dist/player.js` 是 `node build.cjs` 生成的构建产物，已被 `.gitignore` 忽略、不纳入仓库；它们由本仓库 MIT 源码与 MIT 许可的 React 等运行时依赖打包而成，随发布包分发时其中的第三方部分仍受其原始许可约束，`dist/editor.js` 内嵌的彩蛋音效也不在 MIT 授权范围内。
- **发布包**：GitHub Release 发布包额外附带 Node.js（MIT）、FFmpeg（GPL v3，仅用于导出 MP4）、playwright-core（Apache-2.0）及 `第三方许可/` 目录，这些内置组件遵循各自的许可协议，不因打包而改变，也不受本项目 MIT 声明覆盖。
