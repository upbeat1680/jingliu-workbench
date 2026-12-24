// CSS viewport coordinates. The application measures the visible ink, not
// the textarea, which often extends across the entire free area.
export type Box={left:number;right:number;top:number;bottom:number};
export type Block=Box & {weight:number};
export type Size={width:number;height:number};
export function fit(x:number,y:number,size:Size,screen:Size){
  return {x:Math.max(8,Math.min(x,screen.width-size.width-8)),
          y:Math.max(8,Math.min(y,screen.height-size.height-8))};
}

export function placeMenu(size:Size,screen:Size,view:Box,at:Box,blocks:Block[],rtl:boolean){
  const {width:w,height:h}=size;
  const cx=(at.left+at.right)/2,cy=(at.top+at.bottom)/2;
  // Only borrow toolbar space if the view is too small or crowded.
  const left=Math.max(8,view.left+8),right=Math.min(screen.width-8,view.right-8);
  const top=Math.max(8,view.top+6),bottom=Math.min(screen.height-8,view.bottom-6);
  const xs=new Set([left,right-w,at.right+14,at.left-w-14,cx-w/2]);
  const ys=new Set([top,bottom-h,cy-h/2,cy-24,at.top-h-12,at.bottom+12,8,screen.height-h-8]);
  for(const b of blocks){
    if(b.bottom<top||b.top>bottom)continue;
    xs.add(b.right+14);xs.add(b.left-w-14);
  }
  let best=Infinity,chosen=fit(cx-w/2,cy-h/2,size,screen);
  for(const v of ys)for(const u of xs){
    const {x,y}=fit(u,v,size,screen);
    if(right-left>=w&&(x<left||x+w>right))continue;
    const dx=Math.max(0,at.left-x-w,x-at.right);
    const dy=Math.max(0,at.top-y-h,y-at.bottom);
    let score=Math.hypot(dx,dy)+.22*Math.abs(y+24-cy)+.08*Math.abs(x+w/2-cx);
    if((rtl?x>cx:x<cx))score+=20;
    if(y<top||y+h>bottom)score+=480+4*(Math.max(0,top-y)+Math.max(0,y+h-bottom));
    if(dx<6&&dy<6)score+=1000000;
    for(const b of blocks){
      if(score>=best)break;
      const a=Math.min(x+w,b.right+6)-Math.max(x,b.left-6);
      const d=Math.min(y+h,b.bottom+5)-Math.max(y,b.top-5);
      if(a>0&&d>0)score+=b.weight*(120+Math.min(a*d,7000)/6);
    }
    if(score<best){best=score;chosen={x,y};}
  }
  return chosen;
}
