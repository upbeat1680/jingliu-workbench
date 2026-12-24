import { relations, type RelationId } from "../core/relations.ts";
const zh = {
  newPassage: "选择经文", exported: "已请求下载，请核对下载的副本。", segmenter: "当前环境不支持字素切分，请使用新版浏览器。",
  settings: "设置", density: "显示密度", compact: "紧凑", standard: "标准", comfortable: "舒适",
  resetAll: "恢复默认设置", resetFont: "恢复默认字号", smaller: "减小字号", larger: "增大字号",
  resize: "调整项目导航宽度", temporary: "当前设置仅在本次会话有效", local: "本地项目",
  tools: "分析工具", canvas: "经文分析区", structure: "逻辑关系结构", more: "更多操作",
  concessionLong: "让步", purposeLong: "目的", offlineLabel: "本地运行",
  file: "文件", view: "视图", open: "打开项目", save: "另存为", print: "打印 / PDF（实验）",
  columns: "显示列", font: "字号", spacing: "行距", theme: "主题", language: "界面语言",
  light: "浅色", dark: "深色", system: "跟随系统", sidebar: "项目导航",
  projects: "本地项目", demos: "演示项目", analysis: "逻辑分析",
  both: "综合", bracket: "括号", arc: "弧线", width: "相对列宽", reset: "重置排版",
  zh: "中文", he: "希伯来语", el: "希腊语", en: "英语", part: "编号",
  hebrew: "希伯来语排版样例", greek: "希腊语排版样例", legend: "关系图例",
  series: "并列", concession: "让步", purpose: "目的", unknown: "未定",
  demo: "演示数据", note: "原创测试句与示例关系，仅用于排版验证，未经释经审阅。",
  units: "个命题", groups: "组关系", ready: "就绪", saved: "项目已保存", opened: "项目已打开",
  cancelled: "已取消", busy: "等待文件选择", failed: "文件操作失败，请检查路径和权限。",
  unsupported: "请在 Windows 桌面应用中打开或保存项目。", size: "项目超过 1 MiB。",
  invalid: "项目格式、引用或关系树无效，或超出 支持范围。", version: "不支持此项目版本。",
  path: "请选择本地 .sflow 或 .json 文件。", encoding: "文件必须使用 UTF-8 编码。",
};
const en: typeof zh = {
  newPassage: "Select passage", exported: "Download requested. Check the downloaded copy.", segmenter: "A browser with grapheme segmentation is required.",
  settings: "Settings", density: "Density", compact: "Compact", standard: "Standard", comfortable: "Comfortable",
  resetAll: "Restore defaults", resetFont: "Reset font size", smaller: "Decrease font size", larger: "Increase font size",
  resize: "Resize project navigation", temporary: "Settings apply to this session only", local: "Local project",
  tools: "Analysis tools", canvas: "Passage analysis", structure: "Logical structure", more: "More actions",
  concessionLong: "Concession", purposeLong: "Purpose", offlineLabel: "Local mode",
  file: "File", view: "View", open: "Open project", save: "Save as", print: "Print / PDF (experimental)",
  columns: "Columns", font: "Font size", spacing: "Line height", theme: "Theme", language: "Language",
  light: "Light", dark: "Dark", system: "System", sidebar: "Project navigation",
  projects: "Local projects", demos: "Demo projects", analysis: "Logic analysis",
  both: "Both", bracket: "Brackets", arc: "Arcs", width: "Relative width", reset: "Reset layout",
  zh: "Chinese", he: "Hebrew", el: "Greek", en: "English", part: "No.",
  hebrew: "Hebrew typesetting", greek: "Greek typesetting", legend: "Relations",
  series: "Series", concession: "Conc.", purpose: "Goal", unknown: "TBD",
  demo: "Demo data", note: "Original test sentences and sample relations for layout testing only.",
  units: "units", groups: "groups", ready: "Ready", saved: "Project saved", opened: "Project opened",
  cancelled: "Cancelled", busy: "Waiting for selection", failed: "File operation failed. Check the path and permissions.",
  unsupported: "Open or save projects in the Windows desktop app.", size: "Project exceeds 1 MiB.",
  invalid: "Invalid project, reference or tree, or unsupported structure.", version: "Unsupported project version.",
  path: "Choose a local .sflow or .json file.", encoding: "File must be UTF-8.",
};
export const messages = { zh, en };
export type Labels = typeof zh;
export function relationName(t: Labels, key: RelationId | "unknown") {
  return key === "purpose" ? t.purposeLong : key === "concession" ? t.concessionLong : key==="series"||key==="unknown"?t[key]:relations[key][t===zh?0:1];
}
