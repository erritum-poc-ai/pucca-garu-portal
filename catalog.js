export const org = "erritum-poc-ai";
const known = {
  "pucca-avatar-studio": [
    "Pucca Playroom",
    "Create an avatar with outfits, accessories and colorful backgrounds.",
    "Creative",
    "playroom",
  ],
  "noodle-dojo-pucca-garu": [
    "Noodle Dojo",
    "Battle the computer or a friend in a two-player noodle showdown.",
    "Games",
    "dojo",
  ],
  "sunset-run": [
    "Sunset Run",
    "Explore Sol Bay as a courier or street racer in a 3D driving adventure.",
    "Games",
    "sunset",
  ],
};
export function eligible(r) {
  return (
    r.visibility === "public" &&
    !r.private &&
    !r.archived &&
    !r.disabled &&
    !r.fork &&
    r.owner.login === org &&
    r.name !== "pucca-garu-portal" &&
    /^[a-z0-9_.-]+$/i.test(r.name) &&
    ![".", ".."].includes(r.name)
  );
}
export function safeUrl(value) {
  try {
    const u = new URL(value);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.hostname.includes(".") &&
      !u.hostname.endsWith(".local")
    )
      return u.href;
  } catch {
    return null;
  }
  return null;
}
export function app(r, readme = "", { preserveKnown = false } = {}) {
  const knownApp = Object.hasOwn(known, r.name);
  if (
    !eligible(r) ||
    ((!knownApp || !preserveKnown) &&
      !/(pucca|garu)/i.test(
        [r.name, r.description, ...(r.topics || []), readme].join(" "),
      ))
  )
    return null;
  const [title, summary, category, art] = knownApp
    ? known[r.name]
    : [
        r.name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        r.description ||
          "View the project on GitHub for details and setup instructions.",
        r.topics?.includes("game") ? "Games" : "Apps",
        "default",
      ];
  return {
    title,
    summary,
    category,
    art,
    name: r.name,
    source: "https://github.com/" + org + "/" + r.name,
    live: safeUrl(r.homepage),
    updated: r.pushed_at,
  };
}
export function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
}
