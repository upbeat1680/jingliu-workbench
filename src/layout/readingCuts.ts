export type Block={top:number;bottom:number;group?:string;lines?:number[]};

// Prefer row boundaries. Keep a group together if it fits on one sheet.
// An exceptionally tall row can be cut only between its measured lines.
export function readingCuts(items:Block[],height:number,capacity:number){
  if(!Number.isFinite(capacity)||capacity<1||!Number.isFinite(height)||height<=0)throw Error("page");
  const boundaries=[0];
  let start=0;
  while(start+capacity<height){
    const limit=start+capacity;
    const fit=items.filter(r=>r.bottom>start&&r.bottom<=limit);
    let next=fit.at(-1)?.bottom??start;
    const row=items.find(r=>r.bottom>limit);
    if(row?.group){
      const same=items.filter(r=>r.group===row.group);
      const from=same[0].top;
      if(from>start&&same.at(-1)!.bottom-from<=capacity)next=from;
    }
    if(next<=start){
      const cut=row?.lines?.filter(y=>y>start&&y<=limit).at(-1);
      next=cut??limit;
    }
    boundaries.push(next);start=next;
  }
  boundaries.push(height);
  return boundaries.slice(1).map((end,i)=>({top:boundaries[i],end}));
}
