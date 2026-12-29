# Pucca & Garu App Club

[Visit the directory](https://pucca-garu-portal.pages.dev/)

The App Club workflow builds a static directory on pushes to main, manual runs and hourly at minute 17 UTC. Schedules can be delayed. If GitHub disables a schedule after prolonged repository inactivity, re-enable it under Actions → App Club. Use **Run workflow** for an immediate refresh.

## Hosting

Cloudflare Pages serves the tested `dist` bundle at https://pucca-garu-portal.pages.dev/. Keep this project exclusive to the portal. Other repositories must publish on separate origins. The former GitHub Pages path shares an origin with independent apps and must stay unpublished.

Pull requests run App Club validation, which builds and tests the site and verifies the uploaded ZIP digest and required assets. App Club calls the same validation workflow before publishing from main. The publishing job checks the digest again before extracting the site.

The publish job uses the main-only `cloudflare-pages` environment with the `CLOUDFLARE_ACCOUNT_ID` variable and `CLOUDFLARE_API_TOKEN` secret. The token grants Pages Write across the account. Keep it out of build and pull request jobs.

## Add an app

Publish an active public repository in erritum-poc-ai and include Pucca or Garu in its name, description, topics or first 32,768 README characters. Matching ignores case and includes substrings. Add a `game` topic for the Games badge. Forks, archived or disabled repositories and the directory itself are skipped. A mention in an unrelated project can produce a false match.

The Open app button uses the first available source in this order.

1. The repository's HTTPS Website field. Explicit custom domains are linked without sending build requests to arbitrary hosts.
2. Successful GitHub deployments with a published environment or target URL. The build checks up to five non-transient deployments named production, prod, live, public or github-pages from the latest 30 records.
3. The organization's standard GitHub Pages URL when Pages is enabled.
4. A public README link labeled Open app, Play now, Live demo, Live app, Production or Play online.
5. Pucca Playroom's approved Azure URL, because its original deployment only recorded the hostname in its build log. This exception requires the original repository ID and name.

Automatic checks cover Azure Static Web Apps and App Service, AWS CloudFront, Amplify and App Runner, Cloudflare Pages and Workers, and this organization's GitHub Pages. They require HTTPS and a direct HTML response with status 200 within eight seconds. No GitHub token is sent to hosting providers. Reachability does not guarantee that an app works or that its content is safe.

The portal reads public GitHub metadata, not cloud accounts or workflow logs. To support changing URLs, publish the production URL as a GitHub deployment environment URL. Apps without a usable link keep their source button. The portal does not deploy the apps themselves. Customize specific cards in catalog.js.

## Development

With Node 26, run `npm ci --ignore-scripts`, `npx playwright install chromium`, then `npm run build` with internet access. GitHub API requests optionally use GITHUB_TOKEN. Serve dist locally with `node tests/server.js` at http://127.0.0.1:4372.

Run `npm test`, `npm run lint`, `npm audit` and `npm run e2e`. CI tests pull requests without publishing. A failed build leaves the previous site online. Only the deploy job receives Pages write access. The site uses local assets, a restrictive content security policy and escaped repository metadata. No app code or README HTML runs in the portal.

## Accessibility

Target WCAG 2.2 AA. Chromium tests cover search, sort, keyboard focus, reflow and automated axe rules at 320 and 1280 pixels. For manual review check keyboard order and visible focus, screen reader announcements after filtering, zoom to 400%, forced colors and touch targets. Automated checks alone cannot establish conformance.

Unofficial fan project. Nunito is distributed under the SIL Open Font License bundled with the site.

## Returning to App Club

Compatible apps open in a sandboxed viewer. **Back to portal** closes the viewer, removes the app and returns focus to its card. Browser Back also closes the viewer. Use **New tab** to open the standalone app if a feature needs access unavailable inside a frame.

Sunset Run blocks framing. The portal adds `?from=app-club` to activate the game's own return link. Other apps with frame restrictions or unverified custom hosts open in a new tab so the directory remains available.
