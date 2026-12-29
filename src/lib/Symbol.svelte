<script>
  // Original line symbols in the manner of the Mac's own, drawn on a 24 grid.
  // They sit beside a text label, or in a button that names itself with aria-label.
  let { name, size = 20 } = $props();
  const PATHS = {
    checking: "M3.500 9.500 12 4l8.500 5.500zM6 12.500v4.500m4-4.500v4.500m4-4.500v4.500m4-4.500v4.500M3.500 20h17",
    cash: "M3 6.500h18v11H3zM12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M6 12h.01M18 12h.01",
    savings: "M4 7c0-3.300 16-3.300 16 0s-16 3.300-16 0v10c0 3.300 16 3.300 16 0V7M4 12c0 3.300 16 3.300 16 0",
    equities: "M3.500 17 9 11l4 3.500L20.500 7m-5 0h5v5",
    investment: "M12 3.500a8.500 8.500 0 1 0 8.500 8.500H12zM15.500 3.800a8.500 8.500 0 0 1 4.700 4.700h-4.700z",
    pension: "M12 13v5.500a2 2 0 0 0 4 0M3.500 13a8.500 8.500 0 0 1 17 0zM12 4.500V3",
    bonds: "M6 3.500h8l4.500 4.500v12.500H6zM14 3.500V8h4.500M9 12.500h6M9 16h6",
    metals: "M8 5h8l2 6H6zM4 13.500h6.500l1.500 6H2.500zM13.500 13.500H20l1.500 6H12",
    crypto: "M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12 4 7.500M12 12v9",
    property: "M3.500 11.500 12 4l8.500 7.500M6 9.500V20h12V9.500M10 20v-5.500h4V20",
    other: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M8 12h.01M12 12h.01M16 12h.01",
    credit: "M5 5.500h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2M3 10h18M6.500 14.500H10",
    loan: "M18.500 5.500l-13 13M7.500 5a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M16.500 14a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5",
    income: "M12 4v13m-5.500-5.500L12 17l5.500-5.500M5 20.500h14",
    spending: "M12 17V4M6.500 9.500 12 4l5.500 5.500M5 20.500h14",
    flag: "M5.500 21V4c4-2 8 2 13 0v9.500c-5 2-9-2-13 0",
    lock: "M7.500 10.500h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5.500a2 2 0 0 1 2-2M8 10.500V7.500a4 4 0 0 1 8 0v3",
    compass: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17M15.500 8.500l-2 5-5 2 2-5z",
    pencil: "M12 5H6.500A2.500 2.500 0 0 0 4 7.500v10A2.500 2.500 0 0 0 6.500 20h10a2.500 2.500 0 0 0 2.500-2.500V12M9.500 14.500l.5-3 8.500-8.500 2.500 2.500-8.500 8.500z",
    offline: "M3 3l18 18M2.500 9.500A14 14 0 0 1 8 6.200M11.500 5.500a14 14 0 0 1 10 4M6 13a9 9 0 0 1 5-2.500M15.500 11.500A9 9 0 0 1 18 13M9.500 16.500a4 4 0 0 1 5 0M12 19.500h.01",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400",
    moon: "M20 14.200A8.500 8.500 0 1 1 9.800 4a7 7 0 0 0 10.200 10.200",
    file: "M6 3.500h8l4.500 4.500v12.500H6zM14 3.500V8h4.500",
    dashboard: "M5 13.500v6M10 9v10.500M15 12v7.500M20 5v14.500",
    flow: "M3 6c9 0 9 0 18 0M3 6c8 0 8 12 18 12M3 6c9 0 9 6 18 6",
    calendar: "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M4 10h16M8.500 3v3.500M15.500 3v3.500",
    bag: "M5.500 8h13l1 12.500h-15zM8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500",
    gear: "M4 7h9M17 7h3M15 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4M4 17h3M11 17h9M9 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4",
    save: "M12 3.500V14m-4-4 4 4 4-4M7 8.500H5.500V20h13V8.500H17",
    backup: "M4 5h16v4H4zM5.500 9v10.500h13V9M10 12.500h4",
    back: "M14.500 5 8 12l6.500 7", up: "M5.500 15 12 8.500l6.500 6.500", down: "M5.500 9l6.500 6.500L18.500 9",
  };
  // The chosen icons for the title page buttons, which are solid. Shapes in a list
  // are drawn separately, because where they overlap would be cut out of one.
  const SOLID = {
    history: ["M12 3a9 9 0 1 1-8.480 6h2.140A7 7 0 1 0 12 5z", "M.8 10.200h7.600L4.200 4.400z", "M11 7.500h2v4.700l3.400 2-1 1.700L11 13.300z"],
    map: "M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21zM4 6.400v11.600l3-1.200V5.200zM9 5v11.700l6 2.200V7.300zM17 7.200v11.700l3-1.200V6z",
    signpost: ["M11 2h2v20h-2z", "M4 4h13l3 2.500L17 9H4z", "M20 11H7l-3 2.500L7 16h13z"],
  };
</script>

{#if SOLID[name]}
  <svg class="symbol" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{#each [SOLID[name]].flat() as d}<path fill="currentColor" fill-rule="evenodd" {d} />{/each}</svg>
{:else}
  <svg class="symbol" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d={PATHS[name] ?? PATHS.other} /></svg>
{/if}
