# 软件架构与技术选型

## ADR-001：Tauri 2（暂定）
选择 Tauri 2 + React + TypeScript + Vite；Rust 只承接必要的系统边界。Windows 使用 WebView2；macOS/Linux 使用系统 WebKit 系列引擎。Electron 的优势是统一 Chromium 渲染、Node 生态、直接 PDF API；若跨平台复杂排版/打印实测不可接受，再重新评估。两者均可离线，性能和内存需实际测量。

## 模块边界
下面是目标目录。M0 的 [已实现边界与取舍](M0.md) 使用 React 内置状态、Node 测试运行器、本机 Edge 和 WebView2，尚未建立数据库或独立导出模块。

```
src/
  core/             # 纯 TS，分析模型、操作、验证、历史
  layout/           # 纯几何计算，输入行盒与树，输出 SVG path
  bible/            # 经文仓储接口、节号映射、导入
  ui/               # React 组件、焦点和选择、语言与主题
  persistence/      # 项目存储抽象及 Tauri adapter
  export/           # 独立导出布局与平台适配
  i18n/             # zh-Hans、en；繁体后续补齐
src-tauri/          # Rust、本地文件读写、权限、安装配置
tests/              # 单元、浏览器集成、真实桌面验收
fixtures/           # 明确许可的少量样本及预期结构
```
依赖方向：UI → core/layout/接口；core 不导入 React、Tauri、DOM 或 SQLite。应用状态可先用 Zustand；Vitest 测核心、Playwright 测浏览器 UI（不能替代真实 Tauri WebView 测试）。SVG 优先，避免引入大型通用图编辑库。

## 持久化策略
原型使用可迁移 JSON 项目；SQLite 用于本地圣经数据库及可重建项目索引，项目内容以 JSON 文件为权威数据源，避免双写冲突。自动保存使用防抖、临时文件、同目录原子替换（按 OS 验证）、备份及错误提示；崩溃恢复不能默默覆盖手动文件。并发打开同一文件时先限制为单写者。

## 离线与安全
不使用 CDN、远程字体、远程脚本、分析遥测或强制更新。所有资源本地化。CSP 限制脚本和网络；Tauri capabilities 按实际操作最小授权，不开放任意 shell、全磁盘读写；项目导入验证大小、结构、引用及路径，不执行内容，不解析外部链接。SQLite 查询参数化。
Windows 发布提供常规包和包含 WebView2 离线安装程序的离线包（具体体积实测）；更新可从外部下载签名安装包后本地安装。签名、证书费用及 macOS 公证另行决策。

## 渲染和导出
每行测量实际字体与换行高度，用 ResizeObserver/字体就绪事件刷新；SVG 与经文行坐标共用。文本用 HTML 显示，导出优先使用经过测试的文本/字体嵌入或路径化方案，不能假定 foreignObject 在所有查看器都可用。SVG 保留可编辑性优先；PNG 依赖可靠的本地渲染。PDF 先做打印样式和系统打印，测试选字、RTL、分页；后续评估原生打印桥接或专用生成器。

## 技术参考
- Tauri prerequisites: https://v2.tauri.app/start/prerequisites/
- Tauri webviews: https://v2.tauri.app/reference/webview-versions/
- Offline installer: https://v2.tauri.app/distribute/windows-installer/
- Capabilities: https://v2.tauri.app/security/capabilities/
- Electron introduction: https://www.electronjs.org/docs/latest/
- Electron PDF: https://www.electronjs.org/docs/latest/api/web-contents/

## M4 试用版的本机草稿

正式文件仍为手动导出的 .sflow。浏览器使用独立 IndexedDB 草稿库，记录键与项目 ID 分离，单事务比较版本再写入，保留上一快照。冲突另存，恢复为副本。本阶段没有原生文件后台写入或云同步。自动保存并非备份。详情见 [M4](M4.md)。

短语与逻辑报告共用分页和文字测量，SVG 内容由文本节点和简单图形构成，PNG 在 Canvas 上绘制相同的图元。分页使用命题实际换行高度和树结构，不依赖屏幕上的滚动位置。
