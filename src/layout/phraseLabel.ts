// All x values use the same reading edge as the arrow router.
// A long, wrapped, or obstructed label stays in the annotation column.
export type LabelSlot={grip:number;floor:number;width:number;shaft?:number;word:boolean;
  rails:number[];after?:number;limit:number};
export function labelSpot({grip,floor,width,shaft,word,rails,after,limit}:LabelSlot){
  if(!Number.isFinite(width)||width<=0)return;
  const edge=grip-11;
  const x=edge-width;
  if(shaft!==undefined&&width<=60&&x>=Math.max(floor,shaft+(word?5:4))
    &&rails.every(r=>r<x-4||r>edge+4)){
    return {x,position:word?"word":"arm"};
  }
  if(after!==undefined&&after+width+15<=limit)return {x:after+12,position:"text"};
}
