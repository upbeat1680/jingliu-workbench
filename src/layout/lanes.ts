type Junction={id:string;parent:string;row:number;target:number;maxX:number;pin:boolean};
// Reserve distinct tracks for concurrent edges. Short runs stay nearest the text.
export function routes(edges:Junction[],floor:number){
  const tracks:{lo:number;hi:number;x:number}[]=[];
  const result=new Map<string,{x:number;offset:number}>();
  const byTarget=new Map<string,{x:number;offset:number}[]>();
  for(const e of edges.slice().sort((a,b)=>Math.abs(a.target-a.row)-Math.abs(b.target-b.row)||a.row-b.row)){
    const lo=Math.min(e.row,e.target),hi=Math.max(e.row,e.target);
    const parallel=tracks.filter(t=>t.lo<hi&&t.hi>lo);
    let x=e.maxX;
    while(x-7>=floor && parallel.some(t=>Math.abs(t.x-x)<6))x-=7;
    x=Math.max(floor,x);
    tracks.push({lo,hi,x});
    const key=e.parent+(e.row<e.target?":above":":below");
    const route={x,offset:0};
    if(!e.pin){
      const group=byTarget.get(key)??[];
      group.push(route);
      byTarget.set(key,group);
    }
    // Pins must terminate at the measured word, even when several rows point to it.
    result.set(e.id,route);
  }
  // Maintain the same order at both ends so a fan of sibling edges does not cross itself.
  for(const group of byTarget.values()){
    group.sort((a,b)=>a.x-b.x);
    group.forEach((item,i)=>item.offset=Math.min(11,66/Math.max(1,group.length-1))*i);
  }
  return result;
}
