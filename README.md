# 幕格 · 扎啤医院剧情编辑器

用一幕一幕的静态画面、难度脸和配乐制作剧情短片。默认模板是医院，标题、栏目、分组和槽位文字都可以改成其他题材。编辑器在 Windows 本机运行，支持导出 MP4、独立 HTML 和可继续编辑的 JSON 工程。

![幕格编辑器示例](编辑器预览.png)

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

1. 点击「打开工程」，选择 [示例工程.json](示例工程.json)，按播放查看三幕示例。打开其他工程前先导出当前 JSON 备份。
2. 在「布局」改标题、画幅、矩阵、字号和难度脸大小。点击槽位后选脸，或把脸直接拖入；按住 Ctrl 可多选。橙色虚线表示编辑选区，绿色边框表示成片焦点。
3. 在「剧情」改文字、插图、特效和时长。「＋ 下一幕」会复制当前幕；拖动幕卡片到绿色插入线调整顺序。
4. 在「配乐」试听音量。自动模式跟随最后加入的有脸焦点；空幕可导入音乐或借用已有难度脸的配乐。只有手动选「叠加」才会同时播放多个音源。
5. 导出 JSON 留作工程，HTML 用于离线演示，MP4 用于发布。HTML 中按空格播放或暂停，单击或按左右键切幕。浏览器只自动保存最近一份草稿；预置素材按编号引用，自定义素材随工程保存。

更多操作见 [使用说明](使用说明.md)。剧情面板左下角的表情是三轮循环彩蛋，仅供编辑时互动，不进入成片。

## 维护与验证

| 文件 | 用途 |
| --- | --- |
| `editor.tsx`、`style.css` | 编辑器界面、交互和工程管理 |
| `core.tsx` | 画布、时间轴与音轨规则 |
| `player.tsx` | 独立 HTML 播放与逐帧定位 |
| `server.cjs` | 本地服务、Edge 截图及 FFmpeg 编码 |
| `预置素材/`、`彩蛋音效/` | 预置图音绑定表、素材和三段互动音效 |
| `tools/`、`build.cjs` | 依赖锁文件与构建入口 |

修改源码、样式或彩蛋音效后重新运行 `node build.cjs`，再刷新页面。修改服务端后还需重启本地服务。请保留音效文件名的大小写。提交源码时不需要包含 `dist/`、`node_modules/` 或原始参考视频。

测试前先关闭正在运行的编辑器服务。以下命令在仓库根目录执行：

```powershell
node tools/node_modules/typescript/bin/tsc
node interaction-test.cjs  # 编辑、拖动、缩放、撤销与试听
node music-test.cjs        # 独立配乐、工程往返和三种导出
node reaction-test.cjs     # 彩蛋音效、切脸和循环
node smoke.cjs             # 端到端测试，会覆盖编辑器预览.png 和示例成片.mp4
```

[预置素材说明](预置素材/说明.md) 记录了素材来源、切分和起播点。项目中的图片、音乐和音效来自提供的素材，公开分发前请核对相应授权。

## 协议

除 `预置素材/` 和 `彩蛋音效/` 中的素材外，本仓库所有自有组件（源码、样式、构建脚本和文档等）均采用 MIT 协议，详见 [LICENSE](LICENSE)。完整的协议分层、第三方依赖许可以及仓库与发布包的区别见 [NOTICE.md](NOTICE.md)。

- **预置素材与彩蛋音效**：`预置素材/` 与 `彩蛋音效/` 中的图片、音乐和音效来自提供的素材，来源复杂且部分未知，难以逐一获取授权，不在 MIT 授权范围内；项目采取“若侵权则删除”的处理方式。**用户在获取和使用这些素材时，需自行承担全部合规责任**；在取得权利人授权前，请勿将其用于商业用途，更多说明见 [NOTICE.md](NOTICE.md)。
- **`tools/`**：仓库只跟踪 `tools/package.json` 与 `tools/package-lock.json`（这两份文件属于自有组件，适用 MIT）；`tools/node_modules/` 不纳入仓库，由 `npm ci --prefix tools` 安装，各依赖按其自身许可分发（当前锁文件中 playwright-core、typescript 为 Apache-2.0，其余 react、react-dom、esbuild、prettier 等为 MIT），不适用本项目的 MIT 声明。
- **`dist/`**：`dist/editor.js`、`dist/player.js` 是 `node build.cjs` 生成的构建产物，已被 `.gitignore` 忽略、不纳入仓库；它们由本仓库 MIT 源码与 MIT 许可的 React 等运行时依赖打包而成，随发布包分发时其中的第三方部分仍受其原始许可约束，`dist/editor.js` 内嵌的彩蛋音效也不在 MIT 授权范围内。
- **发布包**：GitHub Release 发布包额外附带 Node.js（MIT）、FFmpeg（GPL v3，仅用于导出 MP4）、playwright-core（Apache-2.0）及 `第三方许可/` 目录，这些内置组件遵循各自的许可协议，不因打包而改变，也不受本项目 MIT 声明覆盖。
