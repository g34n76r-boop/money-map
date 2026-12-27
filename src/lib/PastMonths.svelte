<script>
  // A table of months for one account, to type in a year of figures at once.
  import { api, money, centsToInput, errText, niceDate, plural, today, tone } from "../api.js";
  import { entriesFor, isDebt, MONTHS, parseAmount, pastRows, returns, settle } from "./finance.js";

  // `sheet` is what has been typed for this account and not saved. The parent
  // keeps it, so that changing tabs is safe.
  let { view, account, sheet = $bindable(), onChange, onError } = $props();

  const now = today();
  const cur = $derived(account.currency);
  const debt = $derived(isDebt(account));
  const invests = $derived(account.track_returns && !debt);
  const entries = $derived(settle(entriesFor(view.data, account.id)));
  const mode = $derived(sheet?.mode ?? "total");
  const months = $derived(sheet?.months ?? 13);
  const cells = $derived(sheet?.cells ?? {});
  const update = (changes) => (sheet = { mode, months, cells, ...changes });
  let busy = $state(false);
  let saved = $state("");

  const investedText = (e) => centsToInput(mode === "total" ? e.invested : e.paid_in);
  const original = (e) => ({
    invested: e && invests ? investedText(e) : "",
    withdrawn: e?.withdrawn ? centsToInput(e.withdrawn) : "",
    value: e ? centsToInput(debt ? -e.value : e.value) : "",
  });

  // Each month with what is typed in it: `next` is the entry to save, `remove`
  // means an emptied one, and `problem` says what is missing.
  const drafts = $derived(
    pastRows(entries, now, months).map((r) => {
      const was = original(r.entry);
      const cell = cells[r.month] ?? was;
      const same = (k) => cell[k].trim() === was[k];
      const row = { ...r, cell, next: null, remove: false, problem: "" };
      if (same("invested") && same("withdrawn") && same("value")) return row;
      if (!cell.invested.trim() && !cell.withdrawn.trim() && !cell.value.trim()) return { ...row, remove: !!r.entry };
      const value = parseAmount(cell.value);
      const invested = cell.invested.trim() ? parseAmount(cell.invested) : 0;
      const withdrawn = cell.withdrawn.trim() ? parseAmount(cell.withdrawn) : 0;
      if (value === null) return { ...row, problem: cell.value.trim() ? "Check the amount" : debt ? "Enter the amount owed" : "Enter the value" };
      if (invested === null || withdrawn === null || invested < 0 || withdrawn < 0) return { ...row, problem: "Check the amount" };
      const next = { id: r.entry?.id ?? "", account_id: account.id, date: r.date, value: debt ? -value : value, withdrawn, paid_in: 0, invested_total: null };
      if (invests) {
        // An untouched figure keeps the way it was first given.
        if (r.entry && same("invested")) Object.assign(next, { paid_in: r.entry.paid_in, invested_total: r.entry.invested_total });
        // An empty total means nothing more was put in.
        else if (mode === "total" && cell.invested.trim()) next.invested_total = invested;
        else next.paid_in = invested;
      }
      return { ...row, next };
    }),
  );
  const changed = $derived(drafts.filter((r) => r.next || r.remove));

  // The account as it will be once saved, to show returns while typing.
  const after = $derived.by(() => {
    const gone = new Set(changed.filter((r) => r.entry).map((r) => r.entry.id));
    return settle([...entries.filter((e) => !gone.has(e.id)), ...changed.filter((r) => r.next).map((r) => r.next)]);
  });
  const rows = $derived(
    drafts.map((r) => {
      const i = r.remove || (!r.entry && !r.next) ? -1 : after.findIndex((e) => e.date === r.date);
      if (i < 0) return { ...r, result: null, change: null };
      const e = after[i];
      let problem = r.problem;
      if (!problem && e.paid_in < 0) problem = `Less than the ${money(after[i - 1].invested, cur)} invested before this`;
      else if (!problem && invests && r.next && i === 0 && !r.cell.invested.trim()) problem = "Enter the money invested by then";
      return { ...r, problem, result: invests ? returns(after.slice(0, i + 1)) : null, change: i ? e.value - after[i - 1].value : null };
    }),
  );
  // A total can also clash with an entry that isn't one of the rows.
  const clash = $derived(after.find((e) => e.paid_in < 0 && !rows.some((r) => r.date === e.date)));
  const blocked = $derived(rows.some((r) => r.problem) || !!clash);

  function type(row, key, text) {
    saved = "";
    update({ cells: { ...cells, [row.month]: { ...row.cell, [key]: text } } });
  }

  function setMode(to) {
    if (to === mode) return;
    // Rewrite what has been typed so that it keeps its meaning.
    const next = {};
    for (const r of rows) {
      if (!cells[r.month]) continue;
      const e = r.next && after.find((x) => x.date === r.date);
      next[r.month] = e && r.cell.invested.trim() ? { ...r.cell, invested: centsToInput(to === "total" ? e.invested : Math.max(0, e.paid_in)) } : r.cell;
    }
    update({ mode: to, cells: next });
  }

  // Enter moves down the column, as in a spreadsheet.
  function down(e) {
    if (e.key !== "Enter" || !e.target.dataset.col) return;
    e.preventDefault();
    const col = [...e.currentTarget.querySelectorAll(`[data-col="${e.target.dataset.col}"]`)];
    (col[col.indexOf(e.target) + 1] ?? e.currentTarget.querySelector("[type=submit]")).focus();
  }

  async function save(e) {
    e.preventDefault();
    if (busy || blocked || !changed.length) return;
    busy = true;
    try {
      const n = changed.length;
      const list = changed.filter((r) => r.next).map(({ next }) => ({
        ...next,
        value: centsToInput(next.value),
        paid_in: centsToInput(next.paid_in),
        withdrawn: centsToInput(next.withdrawn),
        invested_total: next.invested_total === null ? null : centsToInput(next.invested_total),
      }));
      const v = await api.saveEntries(list, changed.filter((r) => r.remove).map((r) => r.entry.id));
      update({ cells: {} });
      onChange(v);
      saved = `Saved ${plural(n, "month")}.`;
    } catch (err) {
      onError(errText(err));
    } finally {
      busy = false;
    }
  }

  const name = (month) => `${MONTHS[+month.slice(5) - 1]} ${month.slice(0, 4)}`;
  const signed = (v) => `${v > 0 ? "+" : ""}${money(v, cur)}`;
</script>

{#snippet cell(r, key, label, placeholder = "")}
  <td><input class="amount" data-col={key} aria-label="{label}, {name(r.month)}" inputmode="decimal" autocomplete="off" {placeholder} value={r.cell[key]} oninput={(e) => type(r, key, e.currentTarget.value)} /></td>
{/snippet}

<form class="card past" onsubmit={save} onkeydown={down}>
  <div class="card-head">
    <h2>Past months: {account.name}</h2>
    <button type="button" onclick={() => update({ months: months + 12 })}>Show an earlier year</button>
  </div>
  <p class="muted">
    Type the figures for the end of each month and leave out any you don't know. Press Enter to move down. To delete a month's entry, empty its boxes.
  </p>
  {#if invests}
    <div class="field">
      <span id="past-mode">Money invested</span>
      <div class="segmented small" role="group" aria-labelledby="past-mode">
        <button type="button" class:active={mode === "total"} aria-pressed={mode === "total"} onclick={() => setMode("total")}>Total so far</button>
        <button type="button" class:active={mode === "period"} aria-pressed={mode === "period"} onclick={() => setMode("period")}>Since the entry before</button>
      </div>
    </div>
  {/if}
  <div class="scroll">
    <table class="plain">
      <thead>
        <tr>
          <th>Month</th>
          {#if invests}<th>Invested</th><th>Withdrawn</th>{/if}
          <th>{debt ? "Amount owed" : invests ? "Value" : "Balance"}</th>
          {#if invests}<th class="num">Return</th><th class="num">%</th>{:else}<th class="num">Change</th>{/if}
          <th class="note-col"></th>
        </tr>
      </thead>
      <tbody>
        {#each rows as r (r.month)}
          <tr class:editing={r.next || r.remove || r.problem}>
            <td class="nowrap">{name(r.month)}<small class="muted">{niceDate(r.date)}</small></td>
            {#if invests}
              {@render cell(r, "invested", "Money invested", mode === "total" && after.some((x) => x.date < r.date) ? "no change" : "0.00")}
              {@render cell(r, "withdrawn", "Money withdrawn", "0.00")}
            {/if}
            {@render cell(r, "value", debt ? "Amount owed" : invests ? "Value" : "Balance")}
            {#if invests}
              <td class="num {r.problem ? '' : tone(r.result?.gain)}">{r.result && !r.problem ? signed(r.result.gain) : ""}</td>
              <td class="num {r.problem ? '' : tone(r.result?.gain)}">{r.result && !r.problem && r.result.pct !== null ? `${r.result.pct > 0 ? "+" : ""}${r.result.pct.toFixed(1)}%` : ""}</td>
            {:else}
              <td class="num" class:neg={r.change < 0}>{r.change === null || r.problem ? "" : signed(r.change)}</td>
            {/if}
            <td class="note-col small">{#if r.problem}<span class="error">{r.problem}</span>{:else if r.remove}<span class="error">Will be deleted</span>{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if clash}<p class="error" role="alert">You recorded {money(clash.invested_total, cur)} invested by {niceDate(clash.date)}, which is less than the figures before it.</p>{/if}
  <div class="step-nav">
    <span class="muted" role="status">{saved || (changed.length ? `${plural(changed.length, "month")} to save` : "")}</span>
    <button class="primary" type="submit" disabled={busy || blocked || !changed.length}>Save</button>
  </div>
</form>
