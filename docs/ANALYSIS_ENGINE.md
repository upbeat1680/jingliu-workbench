# 经文分析引擎规范

## 1. 关系和不变量
逻辑分析是有序森林：未完成时允许多个根；完成时一般为单根。每一叶引用一个有效命题；所有叶按文本顺序且各出现一次；组至少两个子节点、同一父级的连续范围、无循环、无交叉嵌套。每组具有关系及适用的角色，不强迫所有关系二元化；关系词表定义 arity、允许的角色及独立撰写的解释。
短语分析独立：每单位至多一个语法父节点，允许无父节点和双向文本顺序依附，无环；缩进由依附深度派生。若语法依附不适合通过缩进呈现，可显示独立连接线。

## 2. 操作 API（建议）
- splitUnit(id, spanIndex, offset)：验证边界；保留左单位 ID、右单位新 ID；原叶变为未指定关系的连续子组，或按用户确认采用其他策略；短语新单位暂不推断语法关系。对齐需要人工复核，不能凭比例分割译文。
- mergeUnits(leftId, rightId)：仅相邻；若跨不同关系组或存在外部依附，要求先解除/明确重挂接，禁止静默丢失关系；合并合法跨度并保留左 ID。
- group(nodeIds, relationId)：连续同级节点组成新组。
- ungroup(groupId)：用子节点替换原组并提示关系删除；保留经文及子组。
- setRelation(groupId, relationId, roles)：按词表约束验证；未完成允许显式 unassigned。
- reparentPhrase(childId, parentId|null)：验证引用及无环；不自动移动原文顺序。
- setAlignment(unitIds, sourceId, spans)：验证原文位置；结构改变后受影响映射标为待复核。

所有操作为事务：先验证、再生成新状态与历史；失败不改状态；撤销重做恢复关系、文本跨度、映射及 ID。历史可先存有限状态快照，长项目性能不足后换 patch。自动保存不改变历史语义。

## 3. 关系词表（草案，尚需释经审核）
并列（series）、递进（progression）、选择（alternative）、解释（explanation）、依据（ground）、推论（inference）、目的（purpose）、结果（result）、条件（condition）、让步（concession）、转折（contrast）、时间（temporal）、方式（manner）、比较（comparison）、情境/回应（situation-response）。先实现可扩展词表和未分类状态，具体分组、缩写与定义由释经审阅决定，不声称与 Biblearc 官方18种关系一一等同。

## 4. 布局
输入：按顺序排列的行盒 (top,bottom,anchorY) 与逻辑树。后序遍历计算每节点起止叶范围及深度；按深度和标签宽度分配水平 lane，组连接在子节点锚点之间；括号视图使用直线路径，弧线使用曲线路径，节点范围与标签共用。多译本行高取该对齐行各列实际高度最大值，跨行单元保留范围。字体载入、窗口尺寸、列宽或文本改变时重新测量。打印和屏幕用相同布局模型但各自的行盒。

## 5. 测试矩阵
- 切分后合并原始经文不变；撤销/重做恢复同一 ID；随机合法操作序列维持不变量。
- 中文 IME、希伯来语附加符号、希腊语重音、换行、空格、RTL 与 LTR 混合。
- 多根、3 个并列子节点、深层嵌套、非法交叉、循环、跨组删除失败。
- 多译本空对齐、多对一、跨节；切分后复核标志。
- 固定行盒输入的布局快照；不同字体、缩放、A4 分页与真实 WebView 视觉验收。
- 损坏 JSON、未知 schemaVersion、重复 ID、超大文件、磁盘写失败。

参考方法（仅用于理解，不复制课程）：https://equip.biblearc.com/course/bible-logic/121621 和 https://equip.biblearc.com/course/phrasing/118089 。
