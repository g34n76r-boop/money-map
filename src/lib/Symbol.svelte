<script>
  // Original symbols in the spirit of a walking map's key: small, solid and
  // readable at 16 px. They sit beside a text label,
  // or in a button that names itself with aria-label.
  let { name, size = 20 } = $props();
  const PATHS = {
    checking: "M12 2 3 7v2h18V7zM5 11h3v7H5zm5.5 0h3v7h-3zM16 11h3v7h-3zM3 20h18v2H3z",
    cash: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 2.5a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    savings: "M4 21V9l2-1V5h2v2h2V5h4v2h2V5h2v3l2 1v12h-6v-5a2 2 0 0 0-4 0v5z",
    equities: "M12 3 22 21H2zm0 5L6 18.500h12zm0 5.500a1.800 1.800 0 1 1 0 3.600 1.800 1.800 0 0 1 0-3.600",
    investment: "M2 20 9 7l4 7 2.500-4L22 20zM9 11l-2 4h4z",
    pension: "M12 2 6 10h3l-5 7h7v5h2v-5h7l-5-7h3z",
    bonds: "M5 3h14v18H5zm2.500 3v1.800h9V6zm0 4v1.800h9V10zm0 4v1.800h5V14zM16 13.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4",
    metals: "M4 5c5-3 11-3 16 0l-1.200 1.800A13 13 0 0 0 13.200 5V21h-2.400V5a13 13 0 0 0-5.600 1.800z",
    crypto: "m11 9-4 13h2.400l.9-3h3.400l.9 3H17L13 9zm1 3.500 1 4h-2zM12 4a2.200 2.200 0 1 0 0 4.400A2.200 2.200 0 0 0 12 4M6.500 2A7 7 0 0 0 6.500 10.500L8 9.200A5 5 0 0 1 8 3.300zM17.500 2 16 3.300a5 5 0 0 1 0 5.900l1.500 1.300A7 7 0 0 0 17.500 2",
    property: "M12 3 2 11h3v10h5v-6h4v6h5V11h3z",
    other: "M12 3 21 12 12 21 3 12zm0 4-5 5 5 5 5-5z",
    credit: "M2 5h20v14H2zm2 4h16V7H4zm0 3v5h16v-5zm2 2h5v1.500H6z",
    loan: "M3 4h18v2H3zm2 4h14v2H5zm2 4h10v2H7zm2 4h6v2H9zm2 4h2v2h-2z",
    income: "M12 21 4 12h5V3h6v9h5z",
    spending: "M12 3 4 12h5v9h6v-9h5z",
    flag: "M5 2h2v20H5zM8 3h12l-4 4.500L20 12H8z",
    lock: "M12 2a5 5 0 0 0-5 5v3H5v12h14V10h-2V7a5 5 0 0 0-5-5m0 2a3 3 0 0 1 3 3v3H9V7a3 3 0 0 1 3-3",
    compass: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16m4.500 3.500-6 3-3 6 6-3z",
    pencil: "M4 16.500V20h3.500L18 9.500 14.500 6zM19.500 8 21 6.500 17.500 3 16 4.500z",
    offline: "M12 5C7.500 5 4 7 1.500 9.500L3.500 11.500C6 9 9 8 12 8s6 1 8.500 3.500l2-2C20 7 16.500 5 12 5M12 11c-2.500 0-4.500 1-6 2.500l2 2c1-1 2.500-1.500 4-1.500s3 .5 4 1.500l2-2C16.500 12 14.500 11 12 11m0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4M4 2 2.500 3.500l18 18L22 20z",
    sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.900 3.500l2.900 2.900-1.400 1.400-2.900-2.900zM19.100 3.500l1.400 1.400-2.900 2.900-1.400-1.400zM6.400 16.200l1.400 1.400-2.900 2.900-1.400-1.400zM17.600 16.200l2.900 2.900-1.400 1.400-2.900-2.900z",
    moon: "M10 2.500A9.800 9.800 0 1 0 21.500 14 8 8 0 0 1 10 2.500",
    // Lists are drawn as separate shapes, because where they overlap would be cut out of one.
    history: ["M12 3a9 9 0 1 1-8.480 6h2.140A7 7 0 1 0 12 5z", "M.8 10.200h7.600L4.200 4.400z", "M11 7.500h2v4.700l3.400 2-1 1.700L11 13.300z"],
    map: "M2 5l6-2.500 8 3L22 3v16l-6 2.500-8-3L2 21zM4 6.400v11.600l3-1.200V5.200zM9 5v11.700l6 2.200V7.300zM17 7.200v11.700l3-1.200V6z",
    signpost: ["M11 2h2v20h-2z", "M4 4h13l3 2.500L17 9H4z", "M20 11H7l-3 2.500L7 16h13z"],
    file: "M6 2h8l5 5v15H6zm7 2v4h4z",
  };
</script>

<svg class="symbol" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{#each [PATHS[name] ?? PATHS.other].flat() as d}<path fill="currentColor" fill-rule="evenodd" {d} />{/each}</svg>
