import { mount } from "svelte";
import "@fontsource-variable/inter/wght.css";
import "./app.css";
import "./mac.css";
import "./lib/theme.svelte.js";
import App from "./App.svelte";

// On a Mac the sidebar leaves room for the window buttons.
document.documentElement.classList.toggle("mac", navigator.userAgent.includes("Macintosh"));

// Block the browser context menu and drag-and-drop of files onto the window:
// neither is needed, and both are ways for outside content to get in.
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

export default mount(App, { target: document.getElementById("app") });
