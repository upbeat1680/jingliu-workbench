export type Id = string;
export type Ref = { book: string; chapter: number; verse: number; part?: string };
export type Source = {
  id: Id;
  editionId: string;
  editionVersion: string;
  credit?: string;
  direction: "ltr" | "rtl";
  verses: { ref: Ref; text: string }[];
};

export type Span = { sourceId: Id; verseIndex: number; start: number; end: number };
export type Marks = { relation?:string; category?:string; memo?:string };
export type LineStyle = { color?:string; pattern?:"dash"|"dot"; weight?:"thin"|"bold" };
export type Unit = { id: Id; decoration?:import("./decoration.ts").Decoration; marks?:Marks; indent?: number; spans: Span[]; note?: string };
export type Alignment = {
  unitIds: Id[];
  targetSourceId: Id;
  spans: Span[];
  confirmed: boolean;
};
type Analysis = { id: Id; baseSourceId: Id; units: Unit[]; alignments: Alignment[] };

export type ArrowKind = "phrase" | "word" | "relative";
export type Anchor = { start:number; end:number };
export type WordPin = Anchor & { verseIndex: number };
export type WordReference = { from: WordPin; to: WordPin; style?:LineStyle; caption?:string };
export type PhraseAnalysis = Analysis & {
  references?: WordReference[];
  kind: "phrase";
  links: { childId: Id; parentId: Id; relationId?: string; arrow?: ArrowKind; anchor?: Anchor; style?:LineStyle }[];
};

export type Relation = import("./relations.ts").RelationId;
export type Role = "nucleus" | "dependent" | "peer" | "unassigned";
export type LogicNode =
  | { id: Id; kind: "unit"; unitId: Id }
  | {
      id: Id;
      kind: "group";
      relationId: Relation | null;
      children: { nodeId: Id; role: Role }[];
      note?: string;
    };
export type LogicAnalysis = Analysis & { kind: "logic"; summary?: string; roots: Id[]; nodes: LogicNode[] };
export type Project = {
  schemaVersion: 1;
  id: Id;
  title: string;
  sources: Source[];
  analyses: (LogicAnalysis | PhraseAnalysis)[];
  updatedAt: string;
};

// M0 accepts a single aligned three-column analysis. Keep the full v1 shape.
export type Sample = Project & { analyses: [LogicAnalysis] };
export type Problem = "range" | "arity" | "grouped" | "conflict" | "overlap" | "duplicate" | "size" | "format" | "version" | "reference" | "tree" | "geometry" | "segmenter" | "boundary" | "pin" | "linked" | "limit" | "encoding";
export class ProjectError extends Error {
  readonly code: Problem;
  constructor(code: Problem) {
    super(code);
    this.code = code;
  }
}

export function check(condition: unknown, code: Problem = "format"): asserts condition {
  if (!condition) throw new ProjectError(code);
}
