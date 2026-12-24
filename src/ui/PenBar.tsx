import type {Pen} from "../core/pen.ts";
import {tones} from "../core/decoration.ts";
import "../styles/pen.css";

export function PenGlyph(){
  return <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="m6 9 8-7 4 4-7 8-5-5Zm1 1-4 4 3 1 3-3M2 18h11"/>
  </svg>;
}

export function PenBar({value,change,zh,finish}:{value:Pen;change:(v:Pen)=>void;zh:boolean;finish:()=>void}){
  const labels=zh?["金黄","青绿","天蓝","玫红","紫罗兰"]:["Gold","Green","Blue","Rose","Violet"];
  return <div className="pen-bar" role="group" aria-label={zh?"连续标记":"Mark text"}>
    <button className="pen-finish" onClick={finish} title={zh?"退出标记笔 (Esc)":"Exit pen (Esc)"}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8"><path d="M2 8l4 4 8-9"/></svg>
      {zh?"完成":"Done"}</button>
    <div className="pen-colors">
      {tones.map((tone,i)=><button key={tone} className="pen-color" data-tone={tone}
        aria-pressed={value===tone} aria-label={labels[i]} title={labels[i]} onClick={()=>change(tone)}>
        <i>{value===tone?"✓":""}</i></button>)}
    </div>
    <button className="pen-line" aria-pressed={value==="line"} onClick={()=>change("line")}>
      <u aria-hidden="true">U</u>{zh?"下划线":"Underline"}</button>
    <button className="pen-clear" aria-pressed={value==="clear"} onClick={()=>change("clear")}
      title={zh?"擦除所选字词的高亮和下划线":"Erase highlights and underlines"}>
      <svg width="17" height="17" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
        <path d="m2 11 9-9 5 5-9 9H6zM6 7l5 5m-5 4h10" strokeLinejoin="round"/></svg>
      {zh?"橡皮擦":"Erase"}</button>
    <span>{zh?"点词或跨行拖选 · Esc 退出":"Click or drag across lines · Esc to exit"}</span>
  </div>;
}
