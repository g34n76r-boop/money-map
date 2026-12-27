<script>
  // An input for money, a percentage or a whole number, kept as an integer:
  // pence, hundredths of a percent, or the number itself.
  import { parseAmount } from "./finance.js";

  let { value = $bindable(), unit = "£", label, signed = false, onError, ...rest } = $props();

  const whole = $derived(unit !== "£" && unit !== "%");
  const show = (v) => (whole || v % 100 === 0 ? String(whole ? v : v / 100) : unit === "£" ? (v / 100).toFixed(2) : String(v / 100));

  // Runs before the form's own change handler, which then saves the new value.
  function change(e) {
    const input = e.currentTarget;
    const text = input.value.replace(/[£%]/g, "").trim();
    const v = text === "" ? 0 : whole ? (/^\d{1,3}$/.test(text) ? +text : null) : parseAmount(text);
    if (v === null || (v < 0 && !signed)) {
      e.stopPropagation();
      onError(`${label}: enter a number${signed ? "" : " that isn't negative"}, such as ${whole ? "25" : unit === "%" ? "4.5" : "1200"}`);
    } else {
      value = v;
    }
    input.value = show(value);
  }
</script>

<span class="unit">{#if unit === "£"}£{/if}<input inputmode="decimal" aria-label={label} value={show(value)} onchange={change} {...rest} />{#if unit !== "£"}{unit}{/if}</span>
