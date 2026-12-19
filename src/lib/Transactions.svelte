<script>
  import { api, money, centsToInput, today, errText } from "../api.js";

  let { view, onChange, onError } = $props();

  let accounts = $derived(view.data.accounts.filter((a) => !a.archived));
  let accountById = $derived(Object.fromEntries(view.data.accounts.map((a) => [a.id, a])));
  let categoryById = $derived(Object.fromEntries(view.data.categories.map((c) => [c.id, c])));

  const blank = () => ({
    id: "",
    account_id: filterAccount || accounts[0]?.id || "",
    date: today(),
    payee: "",
    memo: "",
    amount: "",
    direction: "out",
    category_id: "",
  });

  let filterAccount = $state("");
  let filterMonth = $state(today().slice(0, 7));
  let search = $state("");
  let form = $state(blank());

  let rows = $derived(
    view.data.transactions
      .filter((t) => !filterAccount || t.account_id === filterAccount)
      .filter((t) => !filterMonth || t.date.startsWith(filterMonth))
      .filter((t) => {
        if (!search) return true;
        const q = search.toLowerCase();
        return t.payee.toLowerCase().includes(q) || t.memo.toLowerCase().includes(q);
      })
      .toSorted((a, b) => b.date.localeCompare(a.date)),
  );

  // Month summary by category, in the currency of the filtered account (or
  // the default currency when all accounts are shown).
  let currency = $derived(accountById[filterAccount]?.currency ?? view.data.settings.default_currency);
  let summary = $derived.by(() => {
    let income = 0, spent = 0;
    const byCat = {};
    for (const t of rows) {
      if (accountById[t.account_id]?.currency !== currency) continue;
      if (t.amount >= 0) income += t.amount;
      else spent += -t.amount;
      if (t.amount < 0) {
        const name = categoryById[t.category_id]?.name ?? "Uncategorised";
        byCat[name] = (byCat[name] ?? 0) - t.amount;
      }
    }
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    return { income, spent, cats, max: cats[0]?.[1] ?? 1 };
  });

  function edit(t) {
    form = {
      ...t,
      amount: centsToInput(Math.abs(t.amount)),
      direction: t.amount < 0 ? "out" : "in",
      category_id: t.category_id ?? "",
    };
  }

  async function submit(e) {
    e.preventDefault();
    const raw = form.amount.trim().replace(/^[-+]/, "");
    const { direction, ...rest } = form;
    try {
      onChange(
        await api.upsertTransaction({
          ...rest,
          amount: (direction === "out" ? "-" : "") + raw,
          category_id: form.category_id || null,
        }),
      );
      form = { ...blank(), account_id: form.account_id, date: form.date };
    } catch (err) {
      onError(errText(err));
    }
  }

  async function remove(t) {
    try {
      onChange(await api.deleteTransaction(t.id));
      if (form.id === t.id) form = blank();
    } catch (err) {
      onError(errText(err));
    }
  }

  function barClass(cents) {
    // Ten width steps as classes, so no inline styles are needed under the CSP.
    return `w${Math.max(1, Math.round((cents / summary.max) * 10))}`;
  }
</script>

<section>
  {#if !accounts.length}
    <p class="muted">Add an account first, on the Accounts tab.</p>
  {:else}
    <form class="row-form" onsubmit={submit}>
      <input type="date" bind:value={form.date} required />
      <select bind:value={form.account_id} required>
        {#each accounts as a}<option value={a.id}>{a.name}</option>{/each}
      </select>
      <input placeholder="Payee" bind:value={form.payee} maxlength="120" />
      <select bind:value={form.category_id}>
        <option value="">No category</option>
        {#each view.data.categories as c}<option value={c.id}>{c.name}</option>{/each}
      </select>
      <select bind:value={form.direction} class="short">
        <option value="out">Out</option>
        <option value="in">In</option>
      </select>
      <input class="amount" placeholder="0.00" bind:value={form.amount} inputmode="decimal" required />
      <input placeholder="Memo" bind:value={form.memo} maxlength="500" />
      <button class="primary" type="submit">{form.id ? "Update" : "Add"}</button>
      {#if form.id}<button type="button" onclick={() => (form = blank())}>Cancel</button>{/if}
    </form>
  {/if}

  <div class="filters">
    <select bind:value={filterAccount}>
      <option value="">All accounts</option>
      {#each view.data.accounts as a}<option value={a.id}>{a.name}</option>{/each}
    </select>
    <input type="month" bind:value={filterMonth} />
    <button class="link" onclick={() => (filterMonth = "")}>All months</button>
    <input type="search" placeholder="Search payee or memo" bind:value={search} />
  </div>

  <div class="split">
    <table>
      <thead><tr><th>Date</th><th>Payee</th><th>Category</th><th>Account</th><th class="num">Amount</th><th></th></tr></thead>
      <tbody>
        {#each rows as t (t.id)}
          <tr>
            <td>{t.date}</td>
            <td>{t.payee}{#if t.memo}<div class="muted small">{t.memo}</div>{/if}</td>
            <td>{categoryById[t.category_id]?.name ?? ""}</td>
            <td>{accountById[t.account_id]?.name}</td>
            <td class="num" class:neg={t.amount < 0}>{money(t.amount, accountById[t.account_id]?.currency)}</td>
            <td class="row-actions">
              <button class="link" onclick={() => edit(t)}>Edit</button>
              <button class="link danger" onclick={() => remove(t)}>Delete</button>
            </td>
          </tr>
        {:else}
          <tr><td colspan="6" class="muted">No transactions match.</td></tr>
        {/each}
      </tbody>
    </table>

    <aside class="summary">
      <h3>{filterMonth || "All time"} ({currency})</h3>
      <div class="kv"><span>In</span><strong>{money(summary.income, currency)}</strong></div>
      <div class="kv"><span>Out</span><strong class="neg">{money(-summary.spent, currency)}</strong></div>
      <div class="kv"><span>Net</span><strong class:neg={summary.income - summary.spent < 0}>{money(summary.income - summary.spent, currency)}</strong></div>
      {#if summary.cats.length}
        <h4>Spending by category</h4>
        {#each summary.cats as [name, cents]}
          <div class="bar-row">
            <span>{name}</span><span class="num">{money(cents, currency)}</span>
            <div class="bar {barClass(cents)}"></div>
          </div>
        {/each}
      {/if}
    </aside>
  </div>
</section>
