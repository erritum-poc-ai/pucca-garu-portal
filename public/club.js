const grid = document.querySelector("#grid");
const cards = [...grid.children];
const search = document.querySelector("input");
const sort = document.querySelector("select");
function update() {
  const q = search.value.trim().toLowerCase();
  let count = 0;
  for (const card of cards) {
    card.hidden = !(card.dataset.name + " " + card.textContent)
      .toLowerCase()
      .includes(q);
    if (!card.hidden) count++;
  }
  document.querySelector("[role=status]").textContent =
    count + (count === 1 ? " app" : " apps");
  document.querySelector("#empty").hidden = count > 0;
  document.querySelector("button").hidden = !q;
}
search.addEventListener("input", update);
sort.addEventListener("change", () => {
  const ordered =
    sort.value === "date"
      ? [...cards].sort((a, b) =>
          b.dataset.updated.localeCompare(a.dataset.updated),
        )
      : cards;
  grid.replaceChildren(...ordered);
});
document.querySelector("button").addEventListener("click", () => {
  search.value = "";
  update();
  search.focus();
});
update();

const viewer = document.querySelector("#viewer");
const exit = viewer.querySelector("button");
let openerLink;
function showApp(link) {
  openerLink = link;
  const name = link.closest("article").querySelector("h3").textContent;
  viewer.querySelector("b").textContent = name;
  viewer.querySelector("a").href = link.href;
  const frame = document.createElement("iframe");
  frame.title = name;
  frame.setAttribute(
    "sandbox",
    link.origin === location.origin
      ? "allow-scripts allow-downloads"
      : "allow-scripts allow-same-origin allow-downloads",
  );
  frame.referrerPolicy = "no-referrer";
  frame.src = link.href;
  viewer.append(frame);
  viewer.showModal();
  exit.focus();
  // Keyboard-driven apps should receive input without requiring a pointer.
  frame.addEventListener(
    "load",
    () => {
      if (document.activeElement === exit && viewer.open) frame.focus();
    },
    { once: true },
  );
}
function hideApp() {
  viewer.querySelector("iframe")?.remove();
  viewer.close();
  openerLink?.focus({ preventScroll: true });
}
grid.addEventListener("click", (event) => {
  const link = event.target.closest('a[data-return="toolbar"]');
  if (
    !link ||
    event.button ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.metaKey
  )
    return;
  event.preventDefault();
  const app = link.closest("article").dataset.name;
  history.pushState({ app }, "", "#app-" + app);
  showApp(link);
});
function leave() {
  hideApp();
  if (history.state?.app) history.back();
}
exit.addEventListener("click", leave);
viewer.addEventListener("cancel", (event) => {
  event.preventDefault();
  leave();
});
function navigate() {
  if (viewer.open) hideApp();
  const card = cards.find((card) => card.dataset.name === history.state?.app);
  const link = card?.querySelector('a[data-return="toolbar"]');
  if (link) showApp(link);
}
window.addEventListener("popstate", navigate);
navigate();
