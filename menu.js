// The menu that slides in from the right on phones. On wide screens the links sit in the header instead.
// It is a <dialog>, so the browser keeps focus inside it, closes it on Escape and makes the page behind it inert.
import { avatar, act } from "./buddy.js";

export function mountMenu({ button, dialog, links, account, header, wide }) {
  const guy = avatar("happy"); dialog.querySelector(".m-guy").append(guy);
  let closing = 0;
  function open() {
    clearTimeout(closing); dialog.showModal(); button.setAttribute("aria-expanded", "true");
    void dialog.offsetWidth; dialog.classList.add("on"); act(guy, "wave"); // off screen first, so there's something to slide from
    (links.querySelector("[aria-current]") || links.firstElementChild).focus({ preventScroll: true });
    dialog.scrollLeft = 0; // for Safari versions without overflow:clip
  }
  function close() {
    if (!dialog.open) return;
    dialog.classList.remove("on"); button.setAttribute("aria-expanded", "false");
    clearTimeout(closing); closing = setTimeout(() => dialog.close(), matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 200);
  }
  button.onclick = open;
  dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
  dialog.addEventListener("close", () => { dialog.classList.remove("on"); button.setAttribute("aria-expanded", "false"); });
  // The dialog fills the screen: a tap beside the panel lands on the dialog itself. Any choice closes it too, even the page you're on.
  dialog.addEventListener("click", e => { if (e.target === dialog || e.target.closest("a, .m-close")) close(); });
  // Changing player moves on to the username box, which can only take the focus once the menu is gone.
  dialog.addEventListener("click", e => { if (e.target.closest("#who")) dialog.close(); }, true);
  // Flick it back to the right to close it.
  let x = null, y = 0;
  dialog.addEventListener("touchstart", e => { x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, { passive: true });
  dialog.addEventListener("touchend", e => { const t = e.changedTouches[0]; if (x !== null && t.clientX - x > 50 && Math.abs(t.clientY - y) < 60) close(); x = null; }, { passive: true });

  function place() {
    if (wide.matches) { if (dialog.open) dialog.close(); header.append(links, account); }
    else dialog.querySelector(".m-panel").append(links, account);
  }
  wide.addEventListener("change", place); place();
}
