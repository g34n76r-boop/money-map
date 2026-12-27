// Light or dark. Follows the computer until the person picks one; the choice is
// kept in the app's own web storage, outside the encrypted file, because the
// title page needs it before anything is unlocked.
const KEY = "theme";
const system = window.matchMedia("(prefers-color-scheme: dark)");

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

let choice = $state(stored()); // "light", "dark" or null to follow the computer
let systemDark = $state(system.matches);

export const theme = {
  get choice() {
    return choice;
  },
  get dark() {
    return choice ? choice === "dark" : systemDark;
  },
};

function apply() {
  document.documentElement.dataset.theme = theme.dark ? "dark" : "light";
}

export function setTheme(next) {
  choice = next;
  try {
    if (next) localStorage.setItem(KEY, next);
    else localStorage.removeItem(KEY);
  } catch {
    // The choice then lasts until the app closes.
  }
  apply();
}

system.addEventListener("change", (e) => {
  systemDark = e.matches;
  apply();
});
apply();
