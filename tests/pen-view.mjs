// With the Ephesians demo open, enter pen mode and wait for its toolbar.
export async function checkPenView(){
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const requireMatch=(value,msg)=>{if(!value)throw Error(msg);};
  const bar=document.querySelector(".pen-bar");
  requireMatch(bar&&bar.querySelectorAll(".pen-color").length===5,"Missing pen colors");
  requireMatch(bar.querySelectorAll("[aria-pressed=true]").length===1,"Select one tool");
  requireMatch(!document.querySelector(".mark-panel,.phrase-popup"),"Distracting panel");
  const nodes=[...document.querySelectorAll(".pen-bar button,.phrase-tools .map-history")];
  const rects=nodes.map(el=>el.getBoundingClientRect());
  for(const [index,a] of rects.entries()){
    requireMatch(a.width>0&&a.height>0&&a.left>=0&&a.right<=innerWidth,"Unreachable control");
    for(const b of rects.slice(index+1)){
      requireMatch(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,"Overlapping controls");
    }
  }
  for(const history of document.querySelectorAll(".map-history svg"))
    requireMatch(history.getBoundingClientRect().width>0,"Missing history icon");
  requireMatch(document.documentElement.scrollWidth<=innerWidth,"Horizontal page overflow");
  requireMatch(!document.querySelector(".ref-origin,.ref-pick,.pick-line"),"Pen must not move arrows");
  return {width:innerWidth,controls:rects.length};
}
