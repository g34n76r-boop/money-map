<script>
  import { money, niceDate, today, tone } from "../api.js";
  import { activeAccounts, addDays, entriesFor, isDebt, returns, typeLabel, valueAt } from "./finance.js";
  import Diversification from "./Diversification.svelte";
  import SpendingLine from "./SpendingLine.svelte";
  import SpendingPie from "./SpendingPie.svelte";
  import Symbol from "./Symbol.svelte";

  let { view } = $props();

  const data = $derived(view.data);
  const cur = $derived(data.settings.default_currency);
  const now = today();
  // The day before this month began.
  const lastMonth = addDays(`${now.slice(0, 7)}-01`, -1);

  const rows = $derived(
    activeAccounts(data)
      .map((a) => {
        const entries = entriesFor(data, a.id);
        return { a, value: valueAt(data, a), before: valueAt(data, a, lastMonth), ret: a.track_returns ? returns(entries) : null, on: entries.at(-1)?.date };
      })
      .filter((r) => r.value !== null),
  );
  const mine = $derived(rows.filter((r) => r.a.currency === cur));
  const others = $derived([...new Set(rows.filter((r) => r.a.currency !== cur).map((r) => r.a.currency))]);
  const worth = $derived(mine.reduce((s, r) => s + r.value, 0));
  const hadBefore = $derived(mine.some((r) => r.before !== null));
  const change = $derived(worth - mine.reduce((s, r) => s + (r.before ?? 0), 0));
  const total = $derived.by(() => {
    const rs = mine.map((r) => r.ret).filter(Boolean);
    const paidIn = rs.reduce((s, r) => s + r.paidIn, 0);
    const gain = rs.reduce((s, r) => s + r.gain, 0);
    return rs.length ? { gain, pct: paidIn ? (gain / paidIn) * 100 : null } : null;
  });
  const signed = (v, c) => `${v > 0 ? "+" : ""}${money(v, c)}`;
  const percent = (p) => (p === null ? "" : `${p > 0 ? "+" : ""}${p.toFixed(1)}%`);
</script>

{#if mine.length}
  <div class="tiles">
    <div class="tile"><span>Net worth</span><strong class:neg={worth < 0}>{money(worth, cur)}</strong></div>
    {#if hadBefore}<div class="tile"><span>Since the end of last month</span><strong class={tone(change)}>{signed(change, cur)}</strong></div>{/if}
    {#if total}<div class="tile"><span>Investment return</span><strong class={tone(total.gain)}>{signed(total.gain, cur)}</strong><em class={tone(total.gain)}>{percent(total.pct)}</em></div>{/if}
  </div>
{/if}

<section class="card"><Diversification {data} today={now} /></section>

{#if data.settings.spending_tab}
  <div class="two">
    <section class="card"><SpendingPie {data} today={now} /></section>
    <section class="card"><SpendingLine {data} today={now} /></section>
  </div>
{/if}

{#if rows.length}
  <section class="card scroll">
    <h3>Accounts</h3>
    <table class="plain">
      <thead><tr><th>Account</th><th class="num">Invested</th><th class="num">Withdrawn</th><th class="num">Value</th><th class="num">Return</th><th class="num">%</th><th>Last entry</th></tr></thead>
      <tbody>
        {#each rows as r (r.a.id)}
          <tr>
            <td><span class="with-symbol"><Symbol name={r.a.kind} /><span>{r.a.name}{#if typeLabel(data, r.a) !== r.a.name}<small class="muted">{typeLabel(data, r.a)}</small>{/if}</span></span></td>
            <td class="num">{r.ret ? money(r.ret.paidIn, r.a.currency) : ""}</td>
            <td class="num">{r.ret?.withdrawn ? money(r.ret.withdrawn, r.a.currency) : ""}</td>
            <td class="num" class:neg={r.value < 0}><strong>{money(r.value, r.a.currency)}</strong></td>
            <td class="num {tone(r.ret?.gain)}">{r.ret ? signed(r.ret.gain, r.a.currency) : ""}</td>
            <td class="num {tone(r.ret?.gain)}">{r.ret ? percent(r.ret.pct) : ""}</td>
            <td class="nowrap muted">{r.on ? niceDate(r.on) : ""}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if rows.some((r) => isDebt(r.a))}<p class="muted small">Money owed counts towards net worth but not the chart above.</p>{/if}
    {#if others.length}<p class="muted small">Accounts in {others.join(", ")} are listed but left out of the totals and chart.</p>{/if}
  </section>
{/if}
