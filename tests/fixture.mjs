// Purpose-written workshop narrative. Groups are for geometric stress testing only.
const lines = [
  ["晨光照进书房。", "אוֹר הַבֹּקֶר בַּחֶדֶר", "Morning light fills the study."],
  ["我推开窗户，", "אֲנִי פּוֹתֵחַ אֶת הַחַלּוֹן", "I open the window,"],
  ["风吹动了书页。", "הָרוּחַ מְנִיעָה אֶת הַדַּפִּים", "and a breeze turns the pages."],
  ["桌上放着一本蓝色的笔记本。", "מַחְבֶּרֶת כְּחֻלָּה עַל הַשֻּׁלְחָן", "A blue notebook lies on the desk."],
  ["我拿起铅笔，", "אֲנִי לוֹקֵחַ עִפָּרוֹן", "I pick up a pencil,"],
  ["记下今天的日期。", "אֲנִי כּוֹתֵב אֶת הַתַּאֲרִיךְ", "and write down the date."],
  ["虽然街上很吵，", "אַף שֶׁיֵּשׁ רַעַשׁ בָּרְחוֹב", "Although the street is noisy,"],
  ["这里却很安静。", "כָּאן שָׁקֵט", "it is quiet here."],
  ["朋友来到门口，", "חָבֵר בָּא אֶל הַדֶּלֶת", "A friend comes to the door,"],
  ["手里拿着一封信。", "מִכְתָּב בְּיָדוֹ", "a letter in his hand."],
  ["我们一起坐下，", "אֲנַחְנוּ יוֹשְׁבִים יַחַד", "We sit together,"],
  ["慢慢读完第一段。", "קוֹרְאִים לְאַט אֶת הַפִּסְקָה הָרִאשׁוֹנָה", "reading the opening paragraph slowly."],
  ["他问了一个问题。", "הוּא שׁוֹאֵל שְׁאֵלָה", "He asks a question."],
  ["我找出旧地图，", "אֲנִי מוֹצֵא מַפָּה יְשָׁנָה", "I find an old map,"],
  ["为了确认村庄的位置。", "כְּדֵי לִמְצֹא אֶת הַכְּפָר", "to locate the village."],
  ["河流穿过山谷。", "הַנָּהָר עוֹבֵר בָּעֵמֶק", "The river runs through the valley."],
  ["村庄就在小桥旁。", "הַכְּפָר לְיַד הַגֶּשֶׁר הַקָּטָן", "The village stands by the little bridge."],
  ["我圈出了地名，", "אֲנִי מַקִּיף אֶת הַשֵּׁם", "I circle the name,"],
  ["他画下了路线。", "הוּא מְצַיֵּר אֶת הַדֶּרֶךְ", "and he draws the route."],
  ["傍晚，我们合上书。", "בָּעֶרֶב אֲנַחְנוּ סוֹגְרִים אֶת הַסֵּפֶר", "At dusk we close the book."],
];

export function workshop() {
  const sources = ["zh", "he", "en"].map((id, col) => ({
    id, editionId: "workshop-" + id, editionVersion: "1", direction: id === "he" ? "rtl" : "ltr",
    verses: lines.map((row, i) => ({ ref: { book: "Workshop", chapter: 1, verse: i + 1 }, text: row[col] })),
  }));
  // Synthetic cantillation stress case paired with the final text.
  sources[1].verses[19].text += " א\u05b8\u0591";
  const spans = (source, i) => [{ sourceId: source.id, verseIndex: i, start: 0, end: source.verses[i].text.length }];
  const units = lines.map((_, i) => ({ id: "u" + i, spans: spans(sources[0], i) }));
  const nodes = units.map((unit, i) => ({ kind: "unit", id: "n" + i, unitId: unit.id }));
  function group(ids, relationId) {
    const id = "g" + nodes.length;
    nodes.push({ id, kind: "group", relationId, children: ids.map((nodeId, i) =>
      ({ nodeId, role: relationId === "series" ? "peer" : i ? "dependent" : "nucleus" })) });
    return id;
  }
  const pairs = Array.from({ length: 10 }, (_, i) =>
    group(["n" + (2 * i), "n" + (2 * i + 1)], ["series", "concession", "purpose"][i % 3]));
  const blocks = Array.from({ length: 5 }, (_, i) => group(pairs.slice(i * 2, i * 2 + 2), "series"));
  const root = group([group(blocks.slice(0, 2), "series"), group(blocks.slice(2), "series")], "series");
  return {
    id: "workshop", title: "书房的一天 · 结构排版测试", schemaVersion: 1, updatedAt: "2026-12-12T00:00:00Z", sources,
    analyses: [{ kind: "logic", id: "logic", baseSourceId: "zh", units, nodes, roots: [root],
      alignments: sources.slice(1).flatMap(source => units.map(({ id }, i) =>
        ({ unitIds: [id], targetSourceId: source.id, confirmed: true, spans: spans(source, i) }))) }],
  };
}
