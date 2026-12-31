// The picture under the tabs, one for each tab. All are original drawings in shades of the
// text colour, 206 by 264. TabPicture.svelte draws them.
//
// A scene is a list of layers from back to front, and each layer hides what is behind it.
//   on, cut  shapes to paint, and to leave out: a filled path, or { l: path, w: width } for a line,
//            with dash for a dashed one
//   a, b     how strong the colour is at y1 and at y2, with an even fade between them
//   over     a second tone on the layers behind, which hides nothing
//   clip     paint only inside this path
const flat = (a) => ({ a, b: a });
const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const point = (x, y, r, degrees) => `${(x + r * Math.cos(degrees * Math.PI / 180)).toFixed(1)} ${(y + r * Math.sin(degrees * Math.PI / 180)).toFixed(1)}`;

const cog = (x, y, r, teeth) => {
  const step = 360 / teeth;
  const tooth = (i) => [[1, -.3], [1.2, -.17], [1.2, .17], [1, .3]].map(([k, part]) => point(x, y, r * k, (i + part) * step)).join("L");
  return `M${Array.from({ length: teeth }, (_, i) => tooth(i)).join("L")}z`;
};

const pine = (x, y, h) => {
  const w = h * .34, n = (v) => +v.toFixed(2);
  return `M${x} ${y}l${n(w * .62)} ${n(h * .36)}h${n(-w * .24)}l${n(w * .44)} ${n(h * .3)}h${n(-w * .26)}l${n(w * .44)} ${n(h * .26)}H${x + 1.6}v${n(h * .08)}h-3.2v${n(-h * .08)}H${n(x - w)}`
    + `l${n(w * .44)} ${n(-h * .26)}h${n(-w * .26)}l${n(w * .44)} ${n(-h * .3)}h${n(-w * .24)}z`;
};

const HILL = "M-130 264 47 89q7-7 14 0l14 13L110 46q6-9 13 0L336 264z";
const peaks = { on: ["M-20 118 17 72q5-6 10 0L62 112 92 110 142 92 170 63q5-6 10 0L240 122V264H-20z"], a: .24 };
const hills = { on: ["M-10 112C18 84 44 82 74 100S142 78 170 82 206 98 216 104V264H-10z"], a: .24, y1: 70 };

const mountain = [
  peaks,
  { on: [HILL], a: .34 },
  { on: ["M116.5 40 124 70 112 92 128 124 116 160 134 200 126 264H340V40zM54 82 58 100 52 112 63 124 75 102 62 86z"], over: true, clip: HILL, a: .34 },
  { on: [{ l: "M116.5 41V20", w: 1.5 }, "M115.75 20c3.5-2.7 6.2-2.7 8.550-.6s4.8 1.8 7.2.3l.75.4v7.8c-2.8 1.950-5.5 1.950-8.4 0s-4.350-1.8-7.350 0z"], ...flat(1) },
];

const LAND = "M-10 154C30 122 70 130 106 146S176 124 216 138V264H-10z";
const sun = [
  { on: [203, 219, 235, 251, 267, 283, 304, 325].map((at, i) => dot(...point(103, 122, 94, at).split(" ").map(Number), i === 6 ? 14 : 3.4)), ...flat(.9) },
  hills,
  { on: [LAND], a: .4, y1: 126 },
  { on: ["M46 120 66 150 52 172 78 204 70 264H140C150 210 116 170 106 146z"], over: true, clip: LAND, a: .24, y1: 126 },
];

const BAG = "M44 88H128L138 226H34z";
const bags = [
  hills,
  { on: [BAG], a: .5, b: .2, y1: 88, y2: 226 },
  { on: ["M92 80 100 114 86 138 102 172 92 230H150V80z"], over: true, clip: BAG, a: .3, b: .1, y1: 88, y2: 226 },
  { on: [{ l: "M66 104V74a20 20 0 0 1 40 0V104", w: 4 }, dot(66, 104, 3.5), dot(106, 104, 3.5)], ...flat(.95) },
  { on: ["M112 140H172L180 232H104z"], a: .75, b: .35, y1: 140, y2: 232 },
  { on: [{ l: "M128 153V132a14 14 0 0 1 28 0V153", w: 3.5 }, dot(128, 153, 3), dot(156, 153, 3)], ...flat(1) },
  { on: ["M-10 210C50 198 150 198 216 210V264H-10z"], a: .42, y1: 196 },
];

const RIDGE = "M-20 112 30 58q5-6 10 0L74 92 118 30q6-8 12 0L230 140V264H-20z";
const cabin = [
  { on: [RIDGE], a: .24, y1: 28 },
  { on: ["M124 26 134 56 120 74 138 104 130 160H230V26z"], over: true, clip: RIDGE, a: .16, y1: 28 },
  { on: [pine(8, 96, 90), pine(36, 112, 72), pine(62, 104, 80), pine(146, 106, 78), pine(172, 96, 90), pine(200, 108, 80), "M-10 178H216V216H-10z"], a: .44, b: .3, y1: 90, y2: 190 },
  { on: [{ l: "M116 122c-8-10 10-16 2-26s10-16 4-26", w: 4 }], a: .12, b: .6, y1: 70, y2: 122 },
  { on: ["M112 122h8v18h-8z"], ...flat(.8) },
  { on: ["M82 148 104 128 126 148V190H82z"], cut: ["M88 154h10v10H88zM106 182v-24h11v24z"], ...flat(.65) },
  { on: [{ l: "M75 153 104 125 133 153", w: 4.5 }], ...flat(1) },
  { on: [pine(24, 144, 74), pine(184, 140, 78)], a: .7, b: .45, y1: 140, y2: 214 },
  { on: ["M-10 200C40 182 76 176 108 176S180 188 216 204V264H-10z"], a: .42, y1: 166 },
];

const BIG = cog(74, 104, 44, 12), GROUND = "M-10 150C30 122 70 130 106 146S176 118 216 134V264H-10z";
const cogs = [
  { on: [BIG], cut: [dot(74, 104, 17)], ...flat(.6) },
  { on: ["M74 40 88 74 74 87a17 17 0 0 1 0 34L88 170H150V40z"], over: true, clip: BIG, ...flat(.18) },
  { on: [cog(150, 72, 27, 9)], cut: [dot(150, 72, 10)], ...flat(.9) },
  { on: [GROUND], a: .42, y1: 124 },
  { on: ["M106 130 98 170 116 200 104 264H216V110z"], over: true, clip: GROUND, a: .28, y1: 124 },
];

const ISLAND = "M-10 214C24 206 44 182 72 176S130 172 146 186 190 212 216 216V264H-10z";
const lighthouse = [
  { on: ["M92 62L-10 34V92zM114 62L216 34V92z"], ...flat(.16) },
  { on: ["M-10 150H216V264H-10z"], a: .28, y1: 150 },
  { on: [{ l: "M14 164h28M30 178h18M170 160h24M176 176h16", w: 2 }], over: true, ...flat(.4) },
  { on: ["M88 78H118L126 184H80z"], a: .5, b: .45, y1: 78, y2: 184 },
  { on: ["M86.5 98H119.5L121.5 122H84.5zM83 146H123L125 170H81z"], over: true, ...flat(.55) },
  { on: ["M103 78H118L126 184H103z"], over: true, ...flat(.22) },
  { on: ["M92 52H114V74H92z"], cut: ["M97 56h12v13H97z"], ...flat(.8) },
  { on: ["M82 73H124V79H82zM88 53L103 38 118 53z", { l: "M103 38V30", w: 2 }], ...flat(1) },
  { on: [ISLAND], a: .5, y1: 170 },
  { on: ["M110 166 120 190 106 206 122 226 112 264H216V166z"], over: true, clip: ISLAND, a: .28, y1: 170 },
];

const ropeBridge = [
  peaks,
  { on: ["M-10 170C50 156 150 156 216 170V264H-10z"], a: .2, y1: 156 },
  { on: ["M-10 96 22 88 56 94 52 130 62 160 48 200 56 264H-10zM216 88 184 82 150 94 156 126 144 158 158 198 150 264H216z"], a: .5, y1: 80 },
  { on: ["M36 84 56 94 52 130 62 160 48 200 56 264H30L36 200 26 160 40 126zM190 76 216 88V264H180L190 198 176 160 188 124z"], over: true, a: .26, y1: 80 },
  { on: [{ l: "M54 72C80 92 126 92 152 72", w: 2 }, { l: "M66 80V104M80 85V110M94 88V112M108 88V112M122 86V110M138 80V104", w: 1.6 }], ...flat(.75) },
  { on: [{ l: "M54 96C80 116 126 116 152 96", w: 5, dash: "5 3" }, { l: "M54 98V68M152 98V68", w: 4 }], ...flat(1) },
  { on: [{ l: "M176 86V65", w: 1.8 }, "M176 65c3-1.8 5.4-1.8 7.8 0s4.8 1.8 7.2.3v7.8c-2.4 1.5-4.8 1.5-7.2-.3s-4.8-1.8-7.8 0z"], ...flat(1) },
];

const river = [
  peaks,
  { on: ["M-10 88C30 78 78 88 112 98 150 88 180 84 216 92V264H-10z"], a: .36, y1: 78 },
  { on: ["M-10 150C30 140 60 150 84 176S96 236 90 264H-10z"], over: true, a: .22, y1: 140 },
  { on: ["M216 112C180 116 140 140 128 166S160 214 164 264H216z"], over: true, a: .3, y1: 112 },
  { on: ["M108 98C140 105 148 115 108 129 56 147 22 166 66 192 96 210 96 236 60 264H172C176 226 150 204 120 188 84 168 96 156 136 139 176 121 164 103 112 98z"], a: .85, b: .08, y1: 98 },
  { on: [pine(28, 74, 34), pine(44, 80, 26), pine(186, 72, 36), pine(170, 80, 26), pine(198, 82, 30)], a: .5, b: .4, y1: 70, y2: 112 },
  { on: [pine(18, 114, 60), pine(188, 128, 70)], a: .6, b: .4, y1: 114, y2: 200 },
  { on: [pine(30, 168, 76), pine(196, 178, 70)], a: .85, b: .4, y1: 168, y2: 250 },
];

// Moves a path drawn around 0,0 to x, y and turns it. For M, L, C, Q and z only.
const place = (path, x, y, degrees) => path.replace(/(-?[\d.]+)[ ,](-?[\d.]+)/g, (_, px, py) => point(x, y, Math.hypot(px, py), Math.atan2(py, px) * 180 / Math.PI + degrees));

const rounded = (x0, y0, x1, y1, r) => `M${x0 + r} ${y0}L${x1 - r} ${y0}Q${x1} ${y0} ${x1} ${y0 + r}L${x1} ${y1 - r}Q${x1} ${y1} ${x1 - r} ${y1}L${x0 + r} ${y1}Q${x0} ${y1} ${x0} ${y1 - r}L${x0} ${y0 + r}Q${x0} ${y0} ${x0 + r} ${y0}z`;

// A notebook, pen and compass on a table, from straight above. The table fades in at the
// top and out at the bottom, so it is in two halves.
const TOP = "M-10 0H216V130H-10z", BOTTOM = "M-10 130H216V264H-10z";
const boards = [{ l: "M-10 62H216M-10 112H216M-10 162H216M-10 212H216M58 62V112M150 112V162M40 162V212M168 212V264M120 14V62", w: 1.6 }];
const book = (path) => place(path, 103, 104, -7), pen = (path, x = 150, y = 126) => place(path, x, y, 38), needle = (path) => place(path, 58, 196, 38);
const lines = [[-68, -36, -22], [-68, -22, -26], [-68, -8, -20], [-68, 6, -34], [-68, 20, -22], [-68, 34, -44], [16, -36, 66], [16, -22, 58], [16, -8, 42]];
const shadow = (path) => ({ on: [path], over: true, ...flat(.22) });
const notebook = [
  { on: [TOP], a: 0, b: .3, y1: 14, y2: 110 },
  { on: [BOTTOM], a: .3, y1: 160 },
  { on: boards, over: true, clip: TOP, a: 0, b: .32, y1: 14, y2: 90 },
  { on: boards, over: true, clip: BOTTOM, a: .32, y1: 150, y2: 258 },
  shadow(place(rounded(-82, -56, 82, 56, 5), 107, 110, -7)),
  { on: [book(rounded(-84, -58, 84, 58, 6))], ...flat(.8) },
  { on: [book("M-79 -54L79 -54L79 54L-79 54z")], ...flat(.42) },
  { on: [book("M-14 -54L6 -54L6 54L-14 54z")], over: true, ...flat(.2) },
  { on: [{ l: book(lines.map(([x0, y, x1]) => `M${x0} ${y}L${x1} ${y}`).join("")), w: 2.6 }], over: true, ...flat(.45) },
  shadow(pen("M0 61C-3 53 -6 49 -5 40L-7 36L-8 -13L-8 -57C-7 -63 7 -63 8 -57L8 -13L7 36L5 40C6 49 3 53 0 61z", 153, 130)),
  { on: [pen("M-7 36L7 36L8 -11L-8 -11z")], ...flat(.72) },
  { on: [pen("M-8 -15L8 -15L8 -57C7 -63 -7 -63 -8 -57z")], ...flat(.88) },
  { on: [pen("M0 36L7 36L8 -11L0 -11zM0 -15L8 -15L8 -57C7 -61 4 -61.5 0 -61.5z")], over: true, ...flat(.25) },
  { on: [pen("M0 61C-3 53 -6 49 -5 40L5 40C6 49 3 53 0 61z"), { l: pen("M0 -53L0 -25"), w: 2.5 }], cut: [{ l: pen("M0 58L0 49"), w: 1 }, pen("M-1.8 48L0 45.5L1.8 48L0 50.5z")], ...flat(1) },
  shadow(dot(61, 200, 34)),
  { on: [dot(58, 196, 34)], ...flat(.22) },
  { on: [dot(58, 196, 34)], cut: [dot(58, 196, 27)], ...flat(.9) },
  { on: [{ l: "M58 173V176M58 216V219M35 196H38M78 196H81", w: 2.4 }], over: true, ...flat(.7) },
  { on: [needle("M0 -21L6.5 0L-6.5 0z")], ...flat(1) },
  { on: [needle("M0 21L6.5 0L-6.5 0z")], ...flat(.6) },
];

export const SCENES = { graphics: mountain, cashflow: river, schedule: sun, spending: bags, pension: lighthouse, mortgage: cabin, loans: ropeBridge, settings: cogs, entry: notebook };
