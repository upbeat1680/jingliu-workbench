# 数据模型与本地数据库

## 1. 项目格式（草案）
M0 的 [可读写子集](M0.md) 由 `src/core/project.ts` 校验。下方完整接口包含未来工作，暂不接受未实现的分析类型、对齐方式及未知字段。

扩展名 `.sflow`（UTF-8 JSON），含 `schemaVersion`。读写时验证，未知新版本拒绝写回；迁移先备份。项目保留分析所需的经文快照（受许可约束）及版本来源，避免数据库更新改变既有分析。对于受限译本，提示分享前核查授权，可提供仅含引用/分析的导出模式。

```ts
type Id = string;
type Ref = { book: string; chapter: number; verse: number; part?: string };
type Source = { id: Id; editionId: string; editionVersion: string;
  verses: { ref: Ref; text: string }[]; direction: 'ltr' | 'rtl' };
type Span = { sourceId: Id; verseIndex: number; start: number; end: number };
type Unit = { id: Id; spans: Span[]; note?: string };
type LogicNode = { id: Id; kind: 'unit'; unitId: Id } |
  { id: Id; kind: 'group'; relationId: string | null;
    children: { nodeId: Id; role: 'nucleus' | 'dependent' | 'peer' | 'unassigned' }[];
    note?: string };
type LogicAnalysis = { id: Id; kind: 'logic'; baseSourceId: Id; units: Unit[];
  roots: Id[]; nodes: LogicNode[]; summary?: string; alignments: Alignment[] };
type PhraseAnalysis = { id: Id; kind: 'phrase'; baseSourceId: Id; units: Unit[];
  links: { childId: Id; parentId: Id; relationId?: string }[];
  alignments: Alignment[] };
type Alignment = { unitIds: Id[]; targetSourceId: Id; spans: Span[]; confirmed: boolean };
type Project = { schemaVersion: 1; id: Id; title: string; sources: Source[];
  analyses: (LogicAnalysis | PhraseAnalysis)[]; updatedAt: string };
```

偏移用 JS UTF-16 code unit，存储原始字符串不静默规范化，切分必须落在 Unicode grapheme 边界；使用 `Intl.Segmenter` 或经过测试的替代实现。希伯来语元音、重音不得与基字拆开。视觉行号是派生值，不是稳定引用 ID。译本映射可一对多、多对一或空；重叠及逆序根据工作流明确提示，不自动修正语序差异。上面是接口草案，需实现运行时 schema 验证和迁移。

## 2. SQLite 概念表
- editions(id PK, name, language, direction, versification_id, version, license_id, source_url, sha256)
- verses(edition_id FK, book_id, chapter, verse, part, text; composite PK)
- verse_mappings(from_edition_id, from_ref, to_edition_id, to_ref) 多对多，允许缺映射；禁止假设所有版本节号相同。
- license_records(id PK, license_name, attribution, license_text, source_url)
- project_index(id PK, path, title, updated_at) 仅作缓存。
数据库迁移版本与项目 schemaVersion 分开管理；数据库由明确版本的源数据生成，保留生成脚本及校验值。项目保存不用数据库同步提交。

## 3. 数据授权清单（候选，非完整审计）
|数据|来源|当前核实情况|
|---|---|---|
|简体新标点和合本|https://ebible.org/details.php?id=cmn-cu89s|该来源标注 Public Domain|
|繁体新标点和合本|https://ebible.org/cmn-cu89t/copyright.htm|该来源标注 Public Domain|
|希腊文 SBLGNT|https://github.com/Faithlife/SBLGNT|官方仓库 CC BY 4.0，需署名|
|OSHB|https://github.com/openscriptures/morphhb|词形/标注许可及署名见仓库 LICENSE，文本与标注分开追踪|
|WEB、MACULA、STEPBible、字体|后续选择具体版本|尚未逐项核验，暂不打包|
|ESV、BHS、NA28|用户依法获取及使用|不随开源软件分发，不能假定购买即可再分发|

本候选版软件采用 GPL-3.0-only；数据、字体、依赖独立保留各自授权。发布前生成 NOTICE、依赖及数据许可证清单；不采用 Biblearc 私有资源或提取其接口数据。名称、商标及服务条款需审查。

## M1.3 独立词间指代

单文本短语分析增加可选 references 数组，每条有 from 和 to 两个端点。端点只保存 verseIndex、start、end。方向以 from 指向 to，始末偏移对应原文节内的 UTF-16 半开区间。分析的 baseSourceId 唯一确定原文快照。程序验证端点在同一单位内、非空白、落在完整字素边界，拒绝同向重复、两端重叠及未知字段。原有 links 树和行号不变。切分或合并时根据原文范围重新定位两端，拒绝拆开端点。多选只存于当前界面，移动后各单位仍使用已有 indent 字段。

## M1.4 短语标注和独立样式

仅扩展单文本 v1 子集。单位可有 marks 对象，包含 relation、category、memo 可选文本。短语关系是用户标记，不改变父子关系或逻辑树。links 与 references 的每条连线可以各自保存 style，可用六位十六进制 color、虚线或点线 pattern、细或粗 weight。实线和中等粗细省略字段。只有 references 可带 caption。空值删除字段，旧项目无需迁移，未知字段和越界值拒绝写入。未放宽 M0 的验证。导入的注释只作为纯文本渲染。


## M2 单文本项目

沿用 schemaVersion 1 的 analyses 数组。保留第一项 phrase，首次有效逻辑编辑时追加一项 logic。共享 sources[0]，每项分析的 units 独立引用同一份完整原文。logic 的分组引用本分析的节点 ID，单元节点 ID 与其 unitId 相同。组可带 note，整段可带 summary。旧的单分析项目可直接打开，旧版应用无法打开新增了逻辑分析的单文本文件。原 M0 三栏样例保留独立的读取规则。

按 roots 和 children 的顺序遍历，叶节点必须与命题逐个对应。禁止重复、循环、孤立、错序和部分交叉。未定组的所有角色为 unassigned，并列类为 peer，双向依据固定为 nucleus、dependent、nucleus，其他关系限一主一次。编辑先验证候选快照，成功后才计入历史。详见 [M2](M2.md)。

## M3 多译本项目

继续使用 schemaVersion 1，沿用原有 Source 和 Alignment。sources[0] 是主文本，后面最多两个不同的内置译本。首项分析仍是 phrase，第二项为 logic。对照记录只存于逻辑分析的 alignments。在读取 v1 项目时以首项分析的 kind 区分 M0 固定三栏和 M1 至 M3 可编辑项目。

对照记录先按来源顺序，再按主栏命题顺序排列。每列的 unitIds 必须按顺序完整覆盖主栏且无重复。每个记录至少关联一个主栏命题，可有多个连续命题。spans 指向本列对应的来源快照，按字素边界切分，保证全列不丢字、不重复、不错序。空数组表示本处留空。confirmed 是单条对应记录的核对状态，人工改变分界或主栏切分后，所涉记录恢复为 false。算法和使用限制详见 [M3](M3.md)。

## M5.10 短语排版

经项目负责人确认，schemaVersion 1 的 phrase 单元支持可选 decoration。仅在使用相关功能时序列化。该字段限定为非空对象，接受 heading、gap、box、tabs、washes。逻辑单元和 M0 样例不接受该字段。

tabs 是升序且唯一的原文位置。washes 是互不重叠的半开区间，含 start、end 和 tone。位置使用 sliceUnit 原文的 UTF-16 偏移，必须为字素簇边界。布局层插入的留白不进入 sources 和箭头锚点。解析约束与切分合并规则见 src/core/decoration.ts。旧解析器严格拒绝未知字段，请保留旧版原件。

## M5.11 短语排版扩展

沿用 schemaVersion 1。短语单元的可选 decoration 新增四个键。hidden 仅可取 true。group 为 1 至 128 的整数，每个组号只可占一段连续的至少两个单元。tint 使用与高亮相同的五个预设色名。underlines 存放按起点升序排列的非空、不重叠区间，最多 2048 段。端点按短语原文的 UTF-16 偏移量表示，左闭右开，遵守字素边界，不计显示缩进。

空字段在清除操作后移除。自由箭头复用 references，端点仍用原节位置，改变方向不改变语法依附。隐藏保留原文和标记。旧版按既有规则拒绝未知字段，保存时保留旧文件副本。
