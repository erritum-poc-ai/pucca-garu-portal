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
