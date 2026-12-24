# ScriptureFlow M1.1 的经文来源

离线内置的是 eBible.org 发布的 VPL 正文。按书卷索引和压缩，不含脚注、形态标签、词典、图片、外部链接资源或原始排版。界面与项目均保留对应来源。不同版本的经节编号可能不同。

- [新标点和合本（简体）](https://ebible.org/details.php?id=cmn-cu89s) · Public Domain。66 卷，结合该版 USFM 明示的 70 处合节显示首尾节号。
- [Westminster Leningrad Codex](https://ebible.org/details.php?id=hboWLC) · Public Domain。希伯来文旧约 39 卷。感谢 Open Scriptures Hebrew Bible Project。仅经文，不使用词根或形态数据。
- [The Greek New Testament: SBL Edition](https://ebible.org/details.php?id=grcsbl) · Michael W. Holmes, editor. Copyright © 2010 Society of Biblical Literature and Logos Bible Software. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Original source](https://github.com/Faithlife/SBLGNT). eBible.org identifies the source as 2023-07-10. Greek New Testament, 27 books. Reformatted by verse from the VPL text, without apparatus. Selections, segmentation and dependency links are user or example annotations. No endorsement is implied. Retain attribution and license when sharing.
- [World English Bible, Protestant Edition](https://ebible.org/details.php?id=engwebp) · Public Domain。66 卷。World English Bible is a trademark of eBible.org. 使用原文，单独记录用户的分析。保留原始编号，5 条空白记录不提供虚构正文。

## 数据制作与复核

每个版本使用 https://ebible.org/Scriptures/ 下对应的 ID_vpl.zip 与 ID_usfm.zip。以 ID_vpl.txt 的 UTF-8 行为准，用 USFM 书卷编号替换 BibleWorks 缩写，合节尾号取自同版 USFM。依照原版顺序存储每一章的 [首节，末节，文本]，不调整附加符号顺序。每卷压缩成 gzip，再转成 Base64 保存到 src/scripture/data.json。解码只使用本地数据。版本标识为 VPL 文件 SHA-256 前 16 位。

- cmn-cu89s · 31021 条正文 · 1189 章 · VPL 文本 SHA-256 `f9264d61e7abc7cda2e74ed465b0f99fa64038bcdc7e9af1d4dcc9e80e2db705`
- hboWLC · 23213 条正文 · 929 章 · VPL 文本 SHA-256 `29288bf1dc07127f32c79b2f610cf7d7b562b671a1a26c54308aeb59e69bf3fd`
- grcsbl · 7939 条正文 · 260 章 · VPL 文本 SHA-256 `c988cf06edc1478675684fee865d5416c7a9983c33febe82e03772079d71c562`
- engwebp · 31098 条正文 · 1189 章 · VPL 文本 SHA-256 `a6df38da0fa7f92b7a5d249b14799dcfd583986db3fca0a3ab4c26857ca7d3f8`
