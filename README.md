# 经流 · ScriptureFlow

**An offline workbench for tracing how clauses fit together across Chinese, Hebrew, Greek and English.**  
**离线经文结构分析工具** · M5.13 · 0.5.13 · Source preview · [GPL-3.0-only](LICENSE)

A short clause can move to a different position in translation. ScriptureFlow lets you divide the text, show what depends on what and review how other editions line up. It keeps the source text apart from your interpretation. You can reopen the analysis as a local file and revise it later. No account or hosted Bible API is required for study.

![Ephesians 2:8–9 in the Chinese phrase editor with grouping, inline highlights and dependency arrows](docs/phrasing.png)

## 用三分钟试一段经文

1. 按下方步骤启动，点「查看缩进示例」。在以弗所书 2:8–9 中，沿着箭头看「也因着信」修饰哪一句。点一支箭头改变线型，按撤销比较结果。
2. 按 F7，拖选几个字做标记。按 Esc 收笔。进入「阅读」，点「按版面打印」，比较 A4 横向与纵向。
3. 返回选经，打开「三栏对照示例」。在以赛亚书 49 章对照中文、希伯来文和英文，核对短语顺序及合节差异。示例只展示一种分析。

[操作指南](docs/GUIDE.md) · [多译本对齐](docs/M3.md) · [导出与本机项目](docs/M4.md) · [最新排版与打印](docs/M5.13.md)

## Run locally

Use Node.js 24.x with npm in a fresh checkout. Dependency installation can use the network. The editor loads its four text datasets locally. Open the loopback URL printed by Vite for development. Do not expose the development server to the internet.

~~~sh
npm ci --include=dev --include=optional --ignore-scripts --no-audit --no-fund
npm run dev
~~~

Try the built-in Ephesians example to edit a dependency, or open the Isaiah example to inspect alignment across scripts. Save a copy before switching computers. Local drafts belong to the current browser or desktop profile. A project file can contain passages, titles, notes and annotations. Keep personal projects outside the repository.

## What to test

| Area | A useful check |
|---|---|
| Phrasing | Split and rejoin without losing a combining mark. Reattach a phrase and undo it. |
| Logic | Switch between brackets and arcs and check the same relationship tree. |
| Alignment | Review each proposed match, including empty cells and verses that span multiple numbers. |
| Portability | Save a local .sflow copy and reopen it. Compare text, links and notes. |
| Print | Inspect the preview for clipped Hebrew accents and arrows that cross page boundaries. |

## Build and verify

~~~sh
npm run lint
npm run typecheck
npm test
npm run build
~~~

The web build writes to dist. The Node suite uses local data and synthetic fixtures. The separate browser harness is for supervised Windows development. It opens a browser and uses a local debugging endpoint. It is outside the default checks.

For the Windows x64 preview, see [build prerequisites and checks](docs/M5.md) before running Build-Windows.cmd. This source snapshot does not include an installer. The native build and physical printing still need verification for this version.

## Development

React and TypeScript render the workbench. Pure TypeScript modules handle source ranges, undo history and diagram geometry. The Tauri 2 desktop shell uses Rust for local file dialogs and bounded project I/O. [Architecture](docs/ARCHITECTURE.md) and [design notes](docs/README.md) include historical plans. See [changes](CHANGELOG.md) for the implemented scope.

Start with [contributing](CONTRIBUTING.md) or [security reporting](SECURITY.md). Useful contributions include reduced examples of mixed-direction text defects, tests for verse boundaries and reproducible print-layout failures. This is an early project. We do not track readers or collect usage statistics in the app.

## License and attribution

Copyright © 2026 ScriptureFlow contributors. Original project code is licensed under the GNU General Public License, version 3 only, without warranty. See [LICENSE](LICENSE). Scripture texts and outside dependencies retain their own terms. Read [NOTICE](public/NOTICE.txt), [text sources and hashes](docs/SCRIPTURE_SOURCES.md) and [dependency inventory](docs/DEPENDENCIES.md).

经流为独立开发项目。ScriptureFlow 是本项目的工作名称，与其他同名产品及各经文提供方无隶属或背书关系。
