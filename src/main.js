import { mount } from "svelte";
import "@fontsource/cabin/latin-400.css";
import "@fontsource/cabin/latin-600.css";
import "@fontsource/cabin/latin-700.css";
import "@fontsource/cabin/latin-400-italic.css";
import "@fontsource/cabin/latin-ext-400.css";
import "@fontsource/cabin/latin-ext-600.css";
import "./app.css";
import "./lib/theme.svelte.js";
import App from "./App.svelte";

// Block the browser context menu and drag-and-drop of files onto the window:
// neither is needed, and both are ways for outside content to get in.
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

export default mount(App, { target: document.getElementById("app") });
