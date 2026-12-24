type Hit = { x:number; top:number; bottom:number };

// Coordinates are measured in the reading direction. The SVG layer mirrors
// the complete path for RTL after routing, keeping logical offsets untouched.
export function wordCurve(a:Hit,b:Hit,side:number,adjacent:boolean) {
  const same = Math.abs(a.top-b.top)<2;
  const down = a.top<b.top && !same;
  const sign=down?1:-1;
  const start = down?a.bottom+3:a.top-3;
  const end = same || down ? b.top-3 : b.bottom+3;
  const tipSign = same ? 1 : sign;
  const base = end-7*tipSign;
  const tip = "M "+b.x+" "+end+" l -4 "+(-8*tipSign)+" h 8 Z";
  let path="M "+a.x+" "+start;
  if (same) {
    const y=Math.min(start,base)-Math.min(10,Math.abs(a.x-b.x)*.23);
    path+=" C "+a.x+" "+y+" "+b.x+" "+y+" "+b.x+" "+base;
  } else if (adjacent && Math.abs(start-end)>10) {
    const y=(start+base)/2;
    path+=" C "+a.x+" "+y+" "+b.x+" "+y+" "+b.x+" "+base;
  } else {
    // Gap above/below each endpoint, with a vertical run outside all text.
    const gap=Math.abs(start-end);
    const leave=start+sign*Math.min(17,gap*.24), enter=base-sign*Math.min(13,gap*.18);
    const bend=Math.min(13,Math.abs(enter-leave)*.4);
    path+=" C "+a.x+" "+leave+" "+side+" "+(start+sign*6)+" "+side+" "+(leave+sign*bend)+
      " V "+(enter-sign*bend)+" C "+side+" "+enter+" "+b.x+" "+enter+" "+b.x+" "+base;
  }
  return {path,tip,point:{x:a.x,y:start}};
}
