<script>
  import { untrack } from "svelte";
  import { api, attempt, money, centsToInput, errText, niceDate, plural, today, tone } from "../api.js";
  import { checkInStatus, entriesFor, isDebt, parseAmount, returns, settle, trackedAccounts, typeLabel, valueAt } from "./finance.js";
  import AccountNote from "./AccountNote.svelte";
  import PastMonths from "./PastMonths.svelte";
  import Symbol from "./Symbol.svelte";
  import TabPicture from "./TabPicture.svelte";

  let { view, banners, onChange, onError, onClose } = $props();

  const now = today();
  const data = $derived(view.data);
  const accounts = $derived(trackedAccounts(data));
  const status = $derived(checkInStatus(data, now));
  const pending = $derived(new Set(status.pending));

  let currentId = $state(untrack(() => status.pending[0] ?? accounts[0]?.id));
  const account = $derived(accounts.find((a) => a.id === currentId) ?? accounts[0]);
  const debt = $derived(account && isDebt(account));
  const invests = $derived(account?.track_returns && !debt);
  const entries = $derived(account ? entriesFor(data, account.id) : []);
  const period = $derived({ weekly: "week", monthly: "month", quarterly: "quarter" }[data.settings.check_in_every]);

  // What has been typed but not saved, per account, so changing tabs is safe.
  let drafts = $state({});
  let finished = $state(false);
  // Filling in past months: what is typed there, per account.
  let past = $state(false);
  let sheets = $state({});
  let leaving = $state(false);
  const inSheet = (a) => Object.keys(sheets[a.id]?.cells ?? {}).length > 0;
  const inDraft = (a) => {
    const d = drafts[a.id], was = d && draftFor(a, d.date);
    return !!d && ["invested", "withdrawn", "value"].some((k) => d[k] !== was[k]);
  };
  const unsaved = $derived(accounts.filter((a) => inDraft(a) || inSheet(a)));
  const close = () => (unsaved.length ? (leaving = true) : onClose());
  let busy = $state(false);

  function draftFor(a, date) {
    const saved = data.entries.find((e) => e.account_id === a.id && e.date === date);
    // The first entry holds everything put in until then.
    const first = !entriesFor(data, a.id).some((e) => e.date < date);
    const total = saved ? saved.invested_total != null : first;
    return {
      date,
      mode: total ? "total" : "period",
      invested: saved ? centsToInput(saved.invested_total ?? saved.paid_in) : "",
      withdrawn: saved?.withdrawn ? centsToInput(saved.withdrawn) : "",
      value: saved ? centsToInput(isDebt(a) ? -saved.value : saved.value) : "",
    };
  }
  const fresh = $derived(account ? draftFor(account, now) : null);
  const draft = $derived(account ? (drafts[account.id] ?? fresh) : null);
  const set = (changes) => (drafts[account.id] = { ...draft, ...changes });
  const load = (date) => (drafts[account.id] = draftFor(account, date));

  const earlier = $derived(draft ? entries.filter((e) => e.date < draft.date) : []);
  const paidBefore = $derived(earlier.reduce((s, e) => s + e.paid_in, 0));
  const replacing = $derived(entries.find((e) => e.date === draft?.date));

  function setMode(mode) {
    if (mode === draft.mode) return;
    // Keep the same meaning when switching between the two.
    const v = parseAmount(draft.invested);
    const invested = v === null ? "" : centsToInput(mode === "total" ? v + paidBefore : Math.max(0, v - paidBefore));
    set({ mode, invested });
  }

  // The figures as they will be saved, or null while something is missing.
  const typed = $derived.by(() => {
    if (!draft) return null;
    const value = parseAmount(draft.value);
    if (value === null) return null;
    if (!invests) return { value: debt ? -value : value, paid_in: 0, withdrawn: 0, invested_total: null };
    const invested = draft.invested.trim() === "" && draft.mode === "period" ? 0 : parseAmount(draft.invested);
    const withdrawn = draft.withdrawn.trim() === "" ? 0 : parseAmount(draft.withdrawn);
    if (invested === null || withdrawn === null) return null;
    return { value, paid_in: draft.mode === "total" ? invested - paidBefore : invested, withdrawn, invested_total: draft.mode === "total" ? invested : null };
  });
  const problem = $derived.by(() => {
    if (!typed) return "";
    if (typed.paid_in < 0 && draft.mode === "total")
      return `You have already recorded ${money(paidBefore, account.currency)} invested. If you took money out, enter it as withdrawn.`;
    // An entry for an earlier date can also clash with a later total.
    const later = settle([...entries.filter((e) => e !== replacing), { ...typed, date: draft.date }]).find((e) => e.date > draft.date && e.paid_in < 0);
    return later ? `You recorded ${money(later.invested_total, account.currency)} invested in total by ${niceDate(later.date)}. Enter less than that, or change that entry first.` : "";
  });
  const result = $derived(invests && typed && !problem ? returns([...earlier, typed]) : null);
  const previous = $derived(earlier.at(-1)?.value ?? (account && !entries.length ? valueAt(data, account) : null));

  async function save(e) {
    e.preventDefault();
    if (!typed || problem || busy) return;
    busy = true;
    try {
      const id = account.id;
      const v = await api.saveEntries([{
        id: replacing?.id ?? "",
        account_id: id,
        date: draft.date,
        ...typed,
      }]);
      onChange(v);
      delete drafts[id];
      const left = checkInStatus(v.data, now).pending;
      const at = accounts.findIndex((a) => a.id === id);
      const next = [...accounts.slice(at + 1), ...accounts.slice(0, at)].find((a) => left.includes(a.id));
      if (next) currentId = next.id;
      else finished = true;
    } catch (err) {
      onError(errText(err));
    } finally {
      busy = false;
    }
  }

  async function remove(e) {
    if ((await attempt(() => api.saveEntries([], [e.id]), onChange, onError)) && draft.date === e.date) delete drafts[account.id];
  }

  function open(id) {
    currentId = id;
    finished = false;
  }

  async function shift(by) {
    const shown = accounts.map((a) => a.id);
    const i = shown.indexOf(account.id), j = i + by;
    if (j < 0 || j >= shown.length) return;
    [shown[i], shown[j]] = [shown[j], shown[i]];
    // Untracked and archived accounts go after the ones on the tabs.
    const rest = data.accounts.map((a) => a.id).filter((id) => !shown.includes(id));
    await attempt(() => api.reorderAccounts([...shown, ...rest]), onChange, onError);
  }
  const signed = (v) => `${v > 0 ? "+" : ""}${money(v, account.currency)}`;
</script>

<aside class="sidebar">
  <nav aria-label="Accounts">
    <h2>Accounts</h2>
    {#each accounts as a (a.id)}
      <button class:active={!finished && a.id === account.id} aria-current={!finished && a.id === account.id ? "page" : undefined} onclick={() => open(a.id)}>
        <Symbol name={a.kind} size={18} /><span class="name">{a.name}</span>
        <span class="mark" class:ok={!pending.has(a.id)} title={pending.has(a.id) ? "To do" : "Up to date"}>{pending.has(a.id) ? "•" : "✓"}</span>
      </button>
    {/each}
  </nav>
  <div class="picture-room"><TabPicture tab="entry" /></div>
  <div class="order">
    <button onclick={() => shift(-1)} disabled={accounts[0]?.id === account?.id} title="Move this account up" aria-label="Move this account up"><Symbol name="up" size={16} /></button>
    <button onclick={() => shift(1)} disabled={accounts.at(-1)?.id === account?.id} title="Move this account down" aria-label="Move this account down"><Symbol name="down" size={16} /></button>
  </div>
</aside>
<div class="pane entry">
  <header class="toolbar">
    <div class="glass"><button onclick={close} title="Back to dashboard" aria-label="Back to dashboard"><Symbol name="back" size={18} /></button></div>
    <div class="heading"><strong>Data entry</strong><small>{pending.size ? `${plural(pending.size, "account")} to do` : `Up to date. Next entry ${niceDate(status.due)}.`}</small></div>
    <div class="glass"><button onclick={() => ((past = !past), (finished = leaving = false))}>{past ? "Back to today's entry" : "Fill in past months"}</button></div>
  </header>
  {@render banners()}
  {#if leaving && unsaved.length}
    <div class="banner error" role="alert">
      You haven't saved what you typed for {unsaved.map((a) => a.name).join(", ")}.
      <button class="link" onclick={() => ((past = !inDraft(unsaved[0])), (currentId = unsaved[0].id), (finished = leaving = false))}>Go back to it</button>
      <button class="link danger" onclick={onClose}>Leave without saving</button>
    </div>
  {/if}

  {#if past && account}
    <div class="entry-body wide-body">{#key account.id}<PastMonths {view} {account} bind:sheet={sheets[account.id]} {onChange} {onError} />{/key}</div>
  {:else if finished}
    <div class="entry-body"><section class="card all-done">
      <Symbol name="flag" size={40} />
      <h2>All done</h2>
      <p>Your next entry is due on {niceDate(status.due)}.</p>
      <button class="primary" onclick={onClose}>Open the dashboard</button>
    </section></div>
  {:else if account}
    <div class="entry-body">
      <form class="card" onsubmit={save} autocomplete="off">
        <h2 class="with-symbol"><Symbol name={account.kind} size={26} /> {account.name} {#if typeLabel(data, account) !== account.name}<span class="tag">{typeLabel(data, account)}</span>{/if}</h2>
        {#key account.id}<AccountNote {account} {onChange} {onError} />{/key}

        <label>Date
          <input type="date" value={draft.date} max={now} onchange={(e) => e.currentTarget.value && load(e.currentTarget.value)} required />
        </label>
        {#if replacing}<p class="muted small">You already have an entry for this date. Saving replaces it.</p>{/if}

        {#if invests}
          <div class="field">
            <span id="invested-label">Money invested</span>
            <div class="segmented small" role="group" aria-label="How to enter money invested">
              <button type="button" class:active={draft.mode === "period"} onclick={() => setMode("period")}>This {period}</button>
              <button type="button" class:active={draft.mode === "total"} onclick={() => setMode("total")}>Total so far</button>
            </div>
            <input aria-labelledby="invested-label" inputmode="decimal" placeholder="0.00" value={draft.invested} oninput={(e) => set({ invested: e.currentTarget.value })} required={draft.mode === "total"} />
          </div>
          <label>Money withdrawn since the last entry <span class="muted">(optional)</span>
            <input inputmode="decimal" placeholder="0.00" value={draft.withdrawn} oninput={(e) => set({ withdrawn: e.currentTarget.value })} />
          </label>
        {/if}

        <label>{debt ? "Amount owed now" : invests ? "Total value now" : "Balance now"}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="big" inputmode="decimal" placeholder="0.00" value={draft.value} oninput={(e) => set({ value: e.currentTarget.value })} required autofocus={!invests} />
        </label>
        {#if previous !== null}
          <p class="muted small">Last time: {money(debt ? -previous : previous, account.currency)}{#if typed && !invests}, a change of <span class:neg={(debt ? previous - typed.value : typed.value - previous) < 0}>{signed(debt ? previous - typed.value : typed.value - previous)}</span>{/if}</p>
        {/if}
        {#if problem}<p class="error" role="alert">{problem}</p>{/if}

        <button class="primary wide" type="submit" disabled={!typed || !!problem || busy}>Save{pending.size > 1 || (pending.size === 1 && !pending.has(account.id)) ? " and go to the next account" : ""}</button>
      </form>

      <div>
        {#if invests}
          <section class="card result" aria-live="polite">
            <h3>Return</h3>
            {#if result}
              <p class="hero {tone(result.gain)}">{signed(result.gain)}</p>
              <p class="hero-sub {result.pct === null ? "" : tone(result.gain)}">{result.pct === null ? "Enter money invested to see a percentage" : `${result.pct > 0 ? "+" : ""}${result.pct.toFixed(2)}%`}</p>
              <dl>
                <dt>Value now</dt><dd>{money(typed.value, account.currency)}</dd>
                <dt>Plus withdrawn</dt><dd>{money(result.withdrawn, account.currency)}</dd>
                <dt>Less invested</dt><dd>{money(result.paidIn, account.currency)}</dd>
              </dl>
            {:else}<p class="muted">Fill in the figures to see your return.</p>{/if}
          </section>
        {/if}
        {#if entries.length}
          <section class="card">
            <h3>Earlier entries</h3>
            <table class="plain">
              <tbody>
                {#each entries.toReversed().slice(0, 12) as e (e.id)}
                  <tr class:editing={e.date === draft.date}>
                    <td class="nowrap">{niceDate(e.date)}</td>
                    <td class="num" class:neg={!debt && e.value < 0}>{money(debt ? -e.value : e.value, account.currency)}</td>
                    <td class="row-actions"><button class="link" onclick={() => load(e.date)}>Edit</button><button class="link danger" onclick={() => remove(e)}>Delete</button></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </section>
        {/if}
      </div>
    </div>
  {/if}
</div>
