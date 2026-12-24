// Run in a fresh offline M5.11 tab with the companion Ephesians project open.
// No access to disk, storage, clipboard or network. All checks use rendered DOM.
export async function checkStudyView() {
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const host=document.querySelector(".phrases");
  const paper=host?.dataset.paper==="true";
  const rows=Array.from(host?.querySelectorAll(paper?".paper-row":".phrase-row")??[]);
  const requireMatch=(ok,msg)=>{if(!ok)throw Error(msg);};
  requireMatch(rows.length===6,"Use the supplied 6-row Ephesians layout");
  requireMatch(rows.map(row=>row.dataset.bundle||"-").join("")==="--1122","Unexpected groups");
  const marks=host.querySelectorAll(".phrase-ink b");
  requireMatch(marks.length>=3,"Missing underlines");
  for(const m of marks){
    const r=m.getBoundingClientRect();
    requireMatch(r.width>0&&r.height>=1,"Empty underline");
  }
  const groups=Array.from(host.querySelectorAll(".bundle-tag"));
  requireMatch(groups.length===2,"Missing group labels");
  if(paper){
    const paths=Array.from(host.querySelectorAll(".dependency-lines .route"));
    requireMatch(paths.length>=5,"Expected independent arrows");
    for(const tag of groups){
      const a=tag.getBoundingClientRect();
      for(const p of paths){
        const b=p.getBoundingClientRect();
        requireMatch(b.left>=a.right||b.right<=a.left||b.top>=a.bottom||b.bottom<=a.top,"Arrow enters group label bounds");
      }
    }
  }else{
    for(const row of rows){
      const grip=row.querySelector("button.grip"),r=grip.getBoundingClientRect();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      if(x>0&&x<innerWidth&&y>130&&y<innerHeight-32)
        requireMatch(grip.contains(document.elementFromPoint(x,y)),"Handle obscured");
    }
  }
  return {paper,groups:groups.length,underlines:marks.length};
}
