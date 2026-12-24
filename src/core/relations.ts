// id -> Chinese name, English name, compact marker, guidance in both languages.
// This vocabulary describes the reader's analysis, never a computed interpretation.
export const relations = {
  series:["并列","Series","S","几项陈述平行展开，彼此同等。","Statements stand alongside each other."],
  progression:["递进","Progression","P","后一项将前一项的意思推进一步。","Each item develops the preceding one."],
  alternative:["选择","Alternative","Alt","列出不同的可能或选择。","The units present alternatives."],
  manner:["方式","Manner","Mn","次项说明主要动作怎样进行。","The support explains how an action happens."],
  comparison:["比较","Comparison","Cf","借一个情形说明另一个情形。","One case illuminates another."],
  contrast:["对照","Contrast","Ct","用对照面凸显主要陈述。","A contrasting case highlights the main statement."],
  answer:["问答","Question–answer","QA","用问题引出回应，标出重心所在。","A question sets up a response."],
  explanation:["解释","Explanation","Ex","次项展开或重述主项的意思。","The support restates or develops an idea."],
  ground:["依据","Ground","G","次项回答主项为什么成立。","The support gives a reason to accept the main claim."],
  inference:["推论","Inference","Inf","主项是从另一项得出的结论。","The main claim follows from the other unit."],
  bilateral:["双向依据","Shared ground","Bi","中间一项为前后两项提供依据，需三项。","A middle ground supports both neighboring claims."],
  result:["结果","Result","Res","区分行动与实际发生的后果。","Distinguish an action from its actual consequence."],
  purpose:["目的","Purpose","Pur","区分行动与它要达到的目标。","Distinguish an action from its intended outcome."],
  condition:["条件","Condition","If","次项指出主项成立所需的条件。","The support sets a condition for the main statement."],
  time:["时间","Time","T","次项交代主要事件发生的时间。","The support specifies when the main event takes place."],
  place:["地点","Place","Loc","次项交代主要事件发生的场所。","The support identifies where the event takes place."],
  concession:["让步","Concession","Csv","标出在不利情形下依然成立的陈述。","The main claim holds despite a contrary circumstance."],
  response:["情境回应","Response","Rsp","把处境与人对处境的回应联系起来。","Link a situation to the response it prompts."],
} as const;
export type RelationId = keyof typeof relations;
export const keys=Object.keys(relations) as RelationId[];
export function coordinate(id:RelationId|null) {
  return id==="series" || id==="alternative" || id==="progression";
}
export function fits(id:RelationId|null,count:number) {
  return count>=2 && (id===null || coordinate(id) || (id==="bilateral"?count===3:count===2));
}
