const icons = {
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5 9l4 1M15 10l4-1",
  sidebar: "M3 4h18v16H3zM9 4v16",
  open: "M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z",
  save: "M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h9v8",
  print: "M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zM18 11h1",
  columns: "M3 4h18v16H3zM9 4v16M15 4v16",
  bracket: "M20 4h-7v6h7M20 14h-7v6h7M13 7H5v10h8",
  arc: "M4 4C21 4 21 20 4 20M4 4C11 4 11 10 4 10M4 14C11 14 11 20 4 20",
  both: "M9 4H4v16h5M14 4C24 4 24 20 14 20M9 9h6M9 15h6",
  down: "M6 9l6 6 6-6",
  document: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4",
  more: "M5 12h.1M12 12h.1M19 12h.1",
  minus: "M5 12h14", plus: "M5 12h14M12 5v14",
};
export function Icon({ name }: { name: keyof typeof icons }) {
  if(name==="book")return <svg className="icon brand" aria-hidden="true" viewBox="0 0 1024 1024">
    <rect x="32" y="32" width="960" height="960" rx="224" fill="#08685E"/>
  <path d="M174 302Q319 269 477 373V779Q330 691 174 715Z" fill="#f6fffa"/>
  <path d="M547 373Q705 269 850 302V715Q694 691 547 779Z" fill="#d8f5ec"/>
  <path d="M390 461Q349 431 274 426V559Q346 564 390 594M274 493H237" fill="none" stroke="#087268" strokeLinecap="round" strokeLinejoin="round" strokeWidth="38"/>
  <path d="M634 461C787 359 797 553 634 594" fill="none" stroke="#087268" strokeLinecap="round" strokeWidth="42"/>
  <path d="M512 140C509 205 490 230 429 239C490 248 509 272 512 329C517 272 535 248 595 239C535 230 517 205 512 140Z" fill="#f8d28e"/>
  </svg>;
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === "more" ? 3.5 : 1.65} strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}
