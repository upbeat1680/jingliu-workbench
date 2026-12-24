type Lane={lo:number;hi:number;x:number};

// Prefer a clear route near the text. Reuse a column on disjoint vertical
// intervals. For cramped margins choose the widest available separation.
export function penLane(lo:number,hi:number,floor:number,cap:number,rails:Lane[]){
  const start=Math.min(floor,cap);
  const used=rails.filter(r=>r.hi>lo&&r.lo<hi).map(r=>r.x).sort((a,b)=>b-a);
  let x=cap;
  for(const value of used)if(Math.abs(value-x)<11)x=value-11;
  if(x>=start)return x;
  const options=[cap,start];
  for(let i=1;i<used.length;i++){
    const middle=(used[i]+used[i-1])/2;
    if(middle>start&&middle<cap)options.push(middle);
  }
  let best=cap,space=-1;
  for(const option of options){
    const distance=Math.min(...used.map(value=>Math.abs(value-option)));
    if(distance>space){best=option;space=distance;}
  }
  return best;
}
