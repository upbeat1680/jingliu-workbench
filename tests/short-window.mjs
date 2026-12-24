// Browser fixture for a fresh, offline Chinese "Indentation example" tab.
// Called by a test harness after the 6 rows have loaded. No project writes.
export async function checkShortWindow() {
  const requireValue=(ok,message)=>{if(!ok)throw Error(message);};
  const field=document.querySelector(".show-lines");
  const rows=[...document.querySelectorAll(".phrase-row")];
  const view=document.querySelector(".phrase-view");
  const panel=document.querySelector(".mark-panel");
  requireValue(field&&rows.length===6&&panel?.clientWidth&&view,"Open the six-row fixture with the marker panel");
  requireValue(getComputedStyle(rows[0].querySelector("textarea")).fontSize==="18px","Default font size expected");
  const settle=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const select=async mode=>{
    field.value=mode;
    field.dispatchEvent(new Event("change",{bubbles:true}));
    await settle();
  };
  const initial=field.value;
  let baseline;
  let minGap=Infinity;
  const modes=["individual","tree","references","all","linked","none"];
  try {
    for(const mode of modes){
      await select(mode);
      requireValue(field.value===mode,"Missing view "+mode);
      const boxes=rows.map(el=>el.getBoundingClientRect());
      const top=view.getBoundingClientRect().top;
      const end=document.querySelector("footer").getBoundingClientRect().top;
      const gap=end-boxes[5].bottom;
      minGap=Math.min(minGap,gap);
      requireValue(boxes[0].top>=top&&gap>=0,"Clipped example in "+mode);
      requireValue(view.scrollWidth<=view.clientWidth+1,"Horizontal overflow in "+mode);
      requireValue(rows.every(row=>{
        const text=row.querySelector("textarea");
        return text.scrollHeight<=text.clientHeight+2;
      }),"Text clipped in "+mode);
      baseline??=boxes;
      requireValue(boxes.every((box,i)=>Math.abs(box.top-baseline[i].top)<1),"Position changed in "+mode);
    }
  } finally {await select(initial);}
  return {views:modes.length,rows:rows.length,minGap};
}
