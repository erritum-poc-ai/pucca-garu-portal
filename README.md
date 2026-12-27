# Pucca & Garu App Club

[Visit the directory](https://erritum-poc-ai.github.io/pucca-garu-portal/)

The App Club workflow builds a static directory on pushes to main, manual runs and hourly at minute 17 UTC. Schedules can be delayed. If GitHub disables a schedule after prolonged repository inactivity, re-enable it under Actions → App Club. Use **Run workflow** for an immediate refresh.

## Add an app

Publish an active public repository in erritum-poc-ai and include Pucca or Garu in its name, description, topics or first 32,768 README characters. Matching ignores case and includes substrings. Add a `game` topic for the Games badge. Forks, archived or disabled repositories and the directory itself are skipped. A mention in an unrelated project can produce a false match.

Set the repository Website field to the public HTTPS app URL for an Open app button. Only use trusted destinations. Links are external and the directory does not verify their content or deploy those apps. New entries use the repository name, description and a default illustration. Customize specific cards in catalog.js.

## Development

With Node 26, run `npm ci --ignore-scripts`, `npx playwright install chromium`, then `npm run build` with internet access. GitHub API requests optionally use GITHUB_TOKEN. Serve dist locally with `node tests/server.js` at http://127.0.0.1:4372.

Run `npm test`, `npm run lint`, `npm audit` and `npm run e2e`. CI tests pull requests without publishing. A failed build leaves the previous site online. Only the deploy job receives Pages write access. The site uses local assets, a restrictive content security policy and escaped repository metadata. No app code or README HTML runs in the portal.

## Accessibility

Target WCAG 2.2 AA. Chromium tests cover search, sort, keyboard focus, reflow and automated axe rules at 320 and 1280 pixels. For manual review check keyboard order and visible focus, screen reader announcements after filtering, zoom to 400%, forced colors and touch targets. Automated checks alone cannot establish conformance.

Unofficial fan project. Nunito is distributed under the SIL Open Font License bundled with the site.
