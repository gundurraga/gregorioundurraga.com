"use strict";

// ---- Reveal. The loader dissolves forward while the gallery rises into place;
// CSS owns the motion, this only flips the classes. Never leave body hidden.
// A page that is not ready at load (the 3D gallery, waiting for the paintings
// in its first view) carries data-holds-reveal and announces "page-ready".
const MIN_LOADER_MS = 400; // a floor, so a cached load doesn't flash the loader
const MAX_LOADER_MS = 2500; // fail-safe: if load never fires (cache quirks), reveal anyway
const MAX_HELD_LOADER_MS = 8000; // the same for a page that holds the reveal
const bootedAt = performance.now();
const holdsReveal = document.querySelector("[data-holds-reveal]") !== null;
let revealed = false;

function revealBody() {
  if (revealed) return;
  revealed = true;
  const loader = document.querySelector(".loader");
  if (loader) {
    loader.classList.add("is-gone");
    loader.addEventListener("transitionend", () => loader.remove(), { once: true });
    setTimeout(() => loader.remove(), 1000); // in case the transition never fires
  }
  document.body.classList.add("is-ready");
}
function revealAfterFloor() {
  setTimeout(revealBody, Math.max(0, MIN_LOADER_MS - (performance.now() - bootedAt)));
}
if (holdsReveal) document.addEventListener("page-ready", revealAfterFloor, { once: true });
else window.addEventListener("load", revealAfterFloor);
setTimeout(revealBody, holdsReveal ? MAX_HELD_LOADER_MS : MAX_LOADER_MS);

// ---- Deep-link back into the gallery (#<slug>), so leaving a painting page
// returns you to that painting instead of the top. Images stream in and shift
// the page under us, so re-anchor for a moment after load, and let go the
// instant the visitor takes over.
// While this is true the page is being positioned by us, not by the visitor, so
// the header must not read those jumps as scrolling and slide itself away.
let anchoring = false;

(function anchorToPainting() {
  if (!location.hash) return;
  anchoring = true;
  const release = () => { anchoring = false; };
  ["wheel", "touchstart", "keydown"].forEach((eventName) =>
    window.addEventListener(eventName, release, { once: true, passive: true }));

  const anchor = () => {
    if (!anchoring) return;
    const painting = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (painting) painting.scrollIntoView({ block: "start", behavior: "instant" });
  };
  anchor();
  window.addEventListener("load", () => {
    [0, 150, 400, 900].forEach((t) => setTimeout(anchor, t));
    setTimeout(release, 1000);
  });
})();

document.addEventListener("DOMContentLoaded", () => {
  // ---- Menu. Each button's aria-expanded is the open state: CSS shows what it
  // controls, and a screen reader says it.
  const header = document.querySelector("#header");
  const menuToggle = header.querySelector(".nav-toggle");
  const languageToggle = header.querySelector(".language-toggle");
  const isOpen = (toggle) => toggle.getAttribute("aria-expanded") === "true";
  const setOpen = (toggle, open) => toggle.setAttribute("aria-expanded", String(open));
  const closeMenu = () => [menuToggle, languageToggle].forEach((toggle) => setOpen(toggle, false));

  menuToggle.addEventListener("click", () => {
    const open = !isOpen(menuToggle);
    closeMenu();
    setOpen(menuToggle, open);
  });
  languageToggle.addEventListener("click", () => setOpen(languageToggle, !isOpen(languageToggle)));
  // It closes with Escape, and when a click or the keyboard goes elsewhere.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen(menuToggle)) return;
    closeMenu();
    menuToggle.focus();
  });
  document.addEventListener("click", (event) => {
    if (!header.contains(event.target)) closeMenu();
  });
  document.addEventListener("focusin", (event) => {
    if (!header.contains(event.target)) closeMenu();
  });

  // ---- Zoom on the detail image.
  const zoomImage = document.querySelector("img.zoom");
  if (zoomImage) wheelzoom(zoomImage);

  // ---- Download tracking.
  const paintingDownload = document.querySelector(".painting-download");
  if (paintingDownload) paintingDownload.addEventListener("click", () => {
    window.umami?.track("painting_download", { painting: paintingDownload.dataset.painting });
  });

  // ---- "Download all" asks first: it is one large zip.
  const downloadDialog = document.getElementById("download-all-dialog");
  document.querySelector("[data-download-all]").addEventListener("click", (event) => {
    if (!downloadDialog.showModal) return; // no <dialog> support: the link downloads directly
    event.preventDefault();
    closeMenu();
    downloadDialog.showModal();
  });
  downloadDialog.addEventListener("click", (event) => {
    if (event.target === downloadDialog) downloadDialog.close(); // a tap on the backdrop
  });
  downloadDialog.querySelector(".download-dialog-confirm").addEventListener("click", () => {
    downloadDialog.close();
    window.umami?.track("download_all");
  });

  // ---- Header hides while scrolling down, taking the menu with it, and comes
  // back when the keyboard reaches it.
  header.addEventListener("focusin", () => header.classList.remove("scrollUp"));
  // Start from wherever the page actually is: landing on a #slug anchor means we
  // open partway down, and comparing that against 0 would read as a scroll and
  // hide the header the moment you arrive.
  let lastScrollY = window.scrollY;
  window.addEventListener("scroll", () => {
    const { scrollY } = window;
    if (anchoring) { lastScrollY = scrollY; return; }
    if (lastScrollY < scrollY && scrollY > 112) {
      header.classList.add("scrollUp");
      closeMenu();
    } else if (scrollY === 0 || lastScrollY > scrollY) {
      header.classList.remove("scrollUp");
    }
    lastScrollY = scrollY;
  });

  // ---- Thumbnail strip tracking.
  document.querySelectorAll(".carousel a[href^='#']").forEach((link) => link.addEventListener("click", () => {
    window.umami?.track("carousel_click", { painting: link.hash.slice(1) });
  }));
});
