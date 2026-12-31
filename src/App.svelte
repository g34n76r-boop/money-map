<script>
  import { onMount, setContext, tick } from "svelte";
  import { api, attempt, when, errText, plural, today } from "./api.js";
  import { withColour, withoutColours } from "./lib/colours.js";
  import { checkInStatus } from "./lib/finance.js";
  import Brand from "./lib/Brand.svelte";
  import CashflowEditor from "./lib/CashflowEditor.svelte";
  import ChartEditor from "./lib/ChartEditor.svelte";
  import DataEntry from "./lib/DataEntry.svelte";
  import Graphics from "./lib/Graphics.svelte";
  import Intro from "./lib/Intro.svelte";
  import Loans from "./lib/Loans.svelte";
  import Mortgage from "./lib/Mortgage.svelte";
  import Pension from "./lib/Pension.svelte";
  import Sankey from "./lib/Sankey.svelte";
  import ScheduleEditor from "./lib/ScheduleEditor.svelte";
  import Settings from "./lib/Settings.svelte";
  import Setup from "./lib/Setup.svelte";
  import Spending from "./lib/Spending.svelte";
  import Symbol from "./lib/Symbol.svelte";
  import TabPicture from "./lib/TabPicture.svelte";
  import ThemeToggle from "./lib/ThemeToggle.svelte";
  import Title from "./lib/Title.svelte";

  let view = $state(null); // VaultView from the backend, or null when locked
  let intro = $state(false); // Getting Started, before a file exists
  let tab = $state("graphics");
  const CHART_HEIGHT = 440;
  const TITLES = {
    graphics: "Dashboard", cashflow: "Monthly cashflow plan", schedule: "Schedule", spending: "Non-essential spending",
    pension: "Pension calculator", mortgage: "Mortgage calculator", loans: "Loans calculator", settings: "Settings",
  };
  let cashflowMode = $state("view"); // or "plan" or "chart" while changing them
  let now = $state(today());
  let notice = $state("");
  let error = $state("");
  let saving = $state(false);
  let saveTimer;

  const AUTOSAVE_MS = 4000;

  // `chosen` is the file that was picked. A backup opens as a new file.
  function unlocked(v, chosen) {
    view = v;
    intro = false;
    tab = "graphics";
    notice = chosen && chosen.path !== v.path
      ? `Restored ${chosen.name} as ${v.file_name}, as it was ${when(v.saved_at_on_unlock)}. The backup hasn't changed.`
      : v.saved_at_on_unlock
      ? `Unlocked ${v.file_name}. Last saved ${when(v.saved_at_on_unlock)}.`
      : `Created ${v.file_name}.`;
    error = "";
  }

  const extras = $derived([["pension", "Pension"], ["mortgage", "Mortgage"], ["loans", "Loans"]].filter(([id]) => view?.data.settings[`${id}_tab`]));
  const setup = $derived(view && !view.data.settings.setup_completed_on);
  const status = $derived(view ? checkInStatus(view.data, now) : null);
  const entryNote = $derived.by(() => {
    if (!status || status.state === "none") return "No accounts to update";
    if (!view.data.entries.length) return "Ready for your first entry";
    if (status.state === "overdue") return `Overdue by ${plural(status.days, "day")}`;
    if (status.state === "today") return "Due today";
    return `Next entry in ${plural(status.days, "day")}`;
  });

  function open(id) {
    tab = id;
    cashflowMode = "view";
    notice = "";
    window.scrollTo(0, 0);
  }

  async function manageCategories() {
    open("settings");
    await tick();
    document.getElementById("categories")?.scrollIntoView();
  }

  // Every change comes back as the new view; save a few seconds later.
  function changed(v) {
    view = v;
    error = "";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, AUTOSAVE_MS);
  }

  async function save() {
    clearTimeout(saveTimer);
    if (!view?.dirty) return;
    saving = true;
    try {
      // Changes made while it was saving are still to be saved.
      const { saved_at, dirty } = await api.save();
      if (view) view = { ...view, dirty, data: { ...view.data, saved_at } };
    } catch (e) {
      if (view) error = `Save failed: ${errText(e)}`;
    } finally {
      saving = false;
    }
  }

  async function lock() {
    clearTimeout(saveTimer);
    try {
      await api.lock();
      wipe("Locked.");
    } catch (e) {
      error = `Could not save before locking: ${errText(e)}`;
    }
  }

  function wipe(msg) {
    view = null;
    trying = null;
    notice = msg;
    error = "";
  }

  async function backup() {
    try {
      const dest = await api.backup();
      if (dest) notice = `Encrypted backup saved to ${dest}`;
    } catch (e) {
      error = errText(e);
    }
  }

  // Colours chosen from the charts' keys. `trying` is the one showing in an open
  // colour picker, before it is saved.
  let trying = $state(null);
  const chosen = $derived(view?.data.settings.chart_colours ?? []);
  const chosenColours = $derived(new Map(chosen.map((c) => [c.key, c.colour])));
  async function saveColours(chart_colours) {
    const settled = trying;
    await attempt(() => api.updateSettings({ ...view.data.settings, chart_colours }), changed, (e) => (error = e));
    if (trying === settled) trying = null; // unless the slider has moved again
  }
  setContext("colours", {
    get chosen() {
      return chosenColours;
    },
    preview: (key, colour) => (trying = { key, colour }),
    save: (key, colour) => saveColours(withColour(chosen, key, colour)),
    reset: (keys) => saveColours(withoutColours(chosen, keys)),
  });

  // They go when the file is locked.
  $effect(() => {
    const root = document.documentElement.style;
    const list = !view ? [] : trying ? withColour(chosen, trying.key, trying.colour) : chosen;
    for (const c of list) root.setProperty(`--c-${c.key}`, c.colour);
    return () => list.forEach((c) => root.removeProperty(`--c-${c.key}`));
  });

  onMount(() => {
    // Tell the backend about activity at most every 20 s, to postpone auto-lock.
    let last = 0;
    const activity = () => {
      if (!view) return;
      const now = Date.now();
      if (now - last > 20000) {
        last = now;
        api.heartbeat().then((stillOpen) => {
          if (!stillOpen && view) wipe("Locked after inactivity.");
        });
      }
    };
    const events = ["keydown", "pointerdown", "wheel"];
    events.forEach((e) => window.addEventListener(e, activity, { passive: true }));

    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s" && view) {
        e.preventDefault();
        save();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "l" && view) {
        e.preventDefault();
        lock();
      }
    };
    window.addEventListener("keydown", keys);

    // Keep the countdown right if the app is left open past midnight.
    const clock = setInterval(() => (now = today()), 60000);

    const unsubs = [
      api.onLocked(() => wipe("Locked after inactivity.")),
      api.onSaveFailed((msg) => (error = `Save failed: ${msg}`)),
    ];
    return () => {
      events.forEach((e) => window.removeEventListener(e, activity));
      window.removeEventListener("keydown", keys);
      clearInterval(clock);
      unsubs.forEach((p) => p.then((f) => f()));
    };
  });
</script>

{#snippet banners()}
  {#if error}<div class="banner error" role="alert">{error}<button class="link" onclick={() => (error = "")}>Dismiss</button></div>{/if}
  {#if notice}<div class="banner" role="status">{notice}<button class="link" onclick={() => (notice = "")}>Dismiss</button></div>{/if}
{/snippet}

{#snippet fileButtons()}
  <div class="glass">
    <button onclick={save} disabled={!view.dirty || saving} title="Save (Ctrl+S)" aria-label="Save"><Symbol name="save" size={18} /></button>
    <button onclick={backup} title="Back up…" aria-label="Back up"><Symbol name="backup" size={18} /></button>
    <ThemeToggle />
    <button onclick={lock} title="Lock (Ctrl+L)" aria-label="Lock"><Symbol name="lock" size={18} /></button>
  </div>
{/snippet}

{#snippet place(id, label, icon)}
  <button class:active={tab === id} aria-current={tab === id ? "page" : undefined} onclick={() => open(id)}><Symbol name={icon} size={18} /><span class="name">{label}</span></button>
{/snippet}

{#if !view}
  <div class="corner"><ThemeToggle label /></div>
  {#if intro}
    <Intro onCreated={unlocked} onBack={() => (intro = false)} />
  {:else}
    <Title onUnlocked={unlocked} onGetStarted={() => ((intro = true), (notice = ""))} {notice} />
  {/if}
{:else if setup}
  <div class="shell plain"><div class="pane">
    <header class="toolbar"><div class="heading"><strong>Getting started</strong><small>{view.file_name}</small></div>{@render fileButtons()}</header>
    {@render banners()}
    <main><Setup {view} onChange={changed} onError={(e) => (error = e)} onDone={() => ((notice = ""), open("graphics"))} /></main>
  </div></div>
{:else if tab === "entry"}
  <div class="shell">
    <DataEntry {view} {banners} onChange={changed} onError={(e) => (error = e)} onClose={() => open("graphics")} />
  </div>
{:else}
  <div class="shell">
    <aside class="sidebar">
      <nav aria-label="Main">
        <h2>Money</h2>
        {@render place("graphics", "Dashboard", "dashboard")}
        {@render place("cashflow", "Cashflow", "flow")}
        {@render place("schedule", "Schedule", "calendar")}
        {#if view.data.settings.spending_tab}{@render place("spending", "Spending", "bag")}{/if}
        {#if extras.length}<h2>Calculators</h2>{/if}
        {#each extras as [id, label]}{@render place(id, label, { pension: "pension", mortgage: "property", loans: "loan" }[id])}{/each}
      </nav>
      <TabPicture {tab} />
      <div class="side-foot">
        {@render place("settings", "Settings", "gear")}
        <div class="side-file" title={view.path}><Brand name="logo" /><span><strong>{view.file_name}</strong><small>{#if saving}Saving…{:else if view.dirty}Unsaved changes{:else}Saved {when(view.data.saved_at)}{/if}</small></span></div>
      </div>
    </aside>
    <div class="pane">
    <header class="toolbar">
      <div class="heading"><strong>{TITLES[tab]}</strong><small>{entryNote}</small></div>
      {#if tab === "cashflow"}
        <div class="glass">
          {#if cashflowMode === "view"}
            <button disabled={!view.data.flows.length} onclick={() => (cashflowMode = "chart")}>Adjust chart</button>
            <button onclick={() => (cashflowMode = "plan")}>Edit plan</button>
          {:else}
            <button onclick={() => (cashflowMode = "view")}>Done</button>
          {/if}
        </div>
      {/if}
      {@render fileButtons()}
      <div class="glass" class:prominent={status.state !== "overdue"} class:overdue={status.state === "overdue"}>
        <button disabled={status.state === "none"} onclick={() => open("entry")}><Symbol name="pencil" size={17} /><span class="words">Enter data</span></button>
      </div>
    </header>
    {@render banners()}
    <main>
      <div class="page">
        {#if tab === "graphics"}
          <Graphics {view} />
        {:else if tab === "cashflow"}
          <h1>Monthly cashflow plan</h1>
          {#if cashflowMode === "plan"}
            <CashflowEditor {view} onChange={changed} onError={(e) => (error = e)} />
          {:else if cashflowMode === "chart"}
            <ChartEditor {view} minHeight={CHART_HEIGHT} onChange={changed} onError={(e) => (error = e)} />
          {:else}
            <section class="card"><Sankey data={view.data} minHeight={view.data.cashflow_chart.height || CHART_HEIGHT} /></section>
          {/if}
        {:else if tab === "schedule"}
          <ScheduleEditor {view} onChange={changed} onError={(e) => (error = e)} />
        {:else if tab === "spending"}
          <Spending {view} onChange={changed} onError={(e) => (error = e)} onManage={manageCategories} />
        {:else if tab === "pension"}
          <Pension {view} onChange={changed} onError={(e) => (error = e)} />
        {:else if tab === "mortgage"}
          <Mortgage {view} onChange={changed} onError={(e) => (error = e)} />
        {:else if tab === "loans"}
          <Loans {view} onChange={changed} onError={(e) => (error = e)} />
        {:else}
          <Settings {view} onChange={changed} onError={(e) => (error = e)} onNotice={(n) => (notice = n)} />
        {/if}
      </div>
    </main>
    </div>
  </div>
{/if}
