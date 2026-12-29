<script module>
  const HILL = "M-130 264 47 89q7-7 14 0l14 13L110 46q6-9 13 0L336 264z";
  const FAR = "M-20 118 17 72q5-6 10 0L62 112 92 110 142 92 170 63q5-6 10 0L240 122V264H-20z";
  // The other side of each peak, in a stronger tone.
  const SIDES = "M116.500 40 124 70 112 92 128 124 116 160 134 200 126 264H340V40zM54 82 58 100 52 112 63 124 75 102 62 86z";
</script>

<!-- An original drawing: a flat mountain with a small waving flag on the summit and fainter
     peaks behind, in shades of the text colour. It is wider than the sidebar, so
     the slopes run off both sides. In a short window the bottom is cut off,
     never the flag. -->
<svg class="mountain" viewBox="0 0 206 264" preserveAspectRatio="xMidYMin slice" aria-hidden="true" fill="currentColor">
  <defs>
    {#each [["far", 0.24], ["near", 0.34]] as [id, strength]}
      <linearGradient id="hill-{id}" x1="0" y1="42" x2="0" y2="262" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="currentColor" stop-opacity={strength} /><stop offset="1" stop-color="currentColor" stop-opacity="0" /></linearGradient>
    {/each}
    <clipPath id="hill-shape"><path d={HILL} /></clipPath>
    <mask id="hill-behind" maskUnits="userSpaceOnUse" x="-10" y="0" width="226" height="264"><path fill="#fff" d="M-10 0h226v264H-10z" /><path fill="#000" d={HILL} /></mask>
  </defs>
  <g mask="url(#hill-behind)"><path fill="url(#hill-far)" d={FAR} /></g>
  <path fill="url(#hill-near)" d={HILL} />
  <g clip-path="url(#hill-shape)"><path fill="url(#hill-near)" d={SIDES} /></g>
  <path stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M116.500 41V20c3-1.800 5.400-1.800 7.800 0s4.800 1.800 7.200.3v7.800c-2.400 1.500-4.800 1.500-7.200-.3s-4.800-1.800-7.800 0" />
</svg>
