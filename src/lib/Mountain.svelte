<script module>
  // The footpath from the bottom right to the summit, as points where it turns.
  // It is drawn dash by dash, because the dashes get wider and longer nearer the
  // viewer, which a dashed stroke can't do.
  const TURNS = [[214, 244], [36, 207], [174, 172], [60, 142], [149, 116], [88, 95], [133, 76], [116.5, 52]];
  const line = [];
  for (let i = 0; i + 1 < TURNS.length; i++) {
    const [ax, ay] = TURNS[i], [bx, by] = TURNS[i + 1];
    // A cubic that leaves and arrives going straight up, except at the start.
    const my = (ay + by) / 2, cy = i ? my : ay - 8;
    for (let k = 0; k < 120; k++) {
      const t = k / 120, u = 1 - t;
      line.push([u ** 3 * ax + 3 * u * u * t * (i ? ax : 150) + 3 * u * t * t * bx + t ** 3 * bx, u ** 3 * ay + 3 * u * u * t * cy + 3 * u * t * t * my + t ** 3 * by]);
    }
  }
  // Nearness, from 0 at the summit to 1 at the bottom.
  const near = (y) => Math.max(0, (y - 52) / 192) ** 1.25;
  function dash(points) {
    const sides = [1, -1].map((side) => points.map(([x, y], i) => {
      const [px, py] = points[Math.max(0, i - 1)], [qx, qy] = points[Math.min(points.length - 1, i + 1)];
      const long = Math.hypot(qx - px, qy - py) || 1, half = (side * (1.7 + 7.5 * near(y))) / 2;
      return `${(x - ((qy - py) / long) * half).toFixed(1)} ${(y + ((qx - px) / long) * half).toFixed(1)}`;
    }));
    return `M${[...sides[0], ...sides[1].reverse()].join("L")}Z`;
  }
  let dashes = "", piece = [], gone = 0, drawing = true;
  line.forEach((p, i) => {
    if (i) gone += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]);
    if (drawing) piece.push(p);
    if (gone < (drawing ? 4 + 11 * near(p[1]) : 3.6 + 6 * near(p[1]))) return;
    if (drawing && piece.length > 1) dashes += dash(piece);
    [piece, gone, drawing] = [[], 0, !drawing];
  });
</script>

<!-- An original drawing: a flat mountain with a footpath, dashed as on a
     walking map, up to a flag on the summit. It takes the text colour. It is
     wider than the sidebar, so the slopes run off both sides and only the peaks
     show whole. In a short window the bottom is cut off, never the flag. -->
<svg class="mountain" viewBox="0 0 206 264" preserveAspectRatio="xMidYMin slice" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <defs><linearGradient id="hill-shade" x1="0" y1="42" x2="0" y2="262" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="currentColor" stop-opacity=".2" /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient></defs>
  <path class="hill" fill="url(#hill-shade)" d="M-130 264 47 89q7-7 14 0l14 13L110 46q6-9 13 0L336 264" />
  <path class="footpath" d={dashes} />
  <path stroke-width="2" d="M116.500 41V6" /><path class="pennant" d="M116.500 6l20 7-20 7z" />
</svg>
