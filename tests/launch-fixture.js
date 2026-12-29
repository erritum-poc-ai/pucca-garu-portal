export const launchModes = [
  {
    id: "new-tab",
    name: "target=_blank",
    app: {
      title: "New Tab Fixture",
      summary: "Exercises the default app launch mode.",
      category: "Apps",
      art: "default",
      name: "pucca-new-tab",
      source: "https://github.com/erritum-poc-ai/pucca-new-tab",
      live: "http://127.0.0.1:4372/launch-new-tab.html",
      updated: "2026-01-01T00:00:00Z",
    },
    destination: "http://127.0.0.1:4372/launch-new-tab.html",
    marker: "New tab launch destination",
    selector: '[data-name="pucca-new-tab"] a.primary[target="_blank"]',
  },
  {
    id: "toolbar",
    name: "toolbar",
    app: {
      title: "Toolbar Fixture",
      summary: "Exercises the toolbar app launch mode.",
      category: "Apps",
      art: "default",
      name: "garu-toolbar",
      source: "https://github.com/erritum-poc-ai/garu-toolbar",
      live: "http://127.0.0.1:4372/launch-toolbar.html",
      updated: "2026-01-02T00:00:00Z",
    },
    destination: "http://127.0.0.1:4372/launch-toolbar.html",
    marker: "Toolbar launch destination",
    selector: '[data-name="garu-toolbar"] a.primary[data-return="toolbar"]',
  },
  {
    id: "native",
    name: "native return",
    app: {
      title: "Native Return Fixture",
      summary: "Exercises the native-return app launch mode.",
      category: "Games",
      art: "default",
      name: "sunset-run",
      source: "https://github.com/erritum-poc-ai/sunset-run",
      live: "http://127.0.0.1:4372/launch-native.html",
      updated: "2026-01-03T00:00:00Z",
    },
    destination: "http://127.0.0.1:4372/launch-native.html?from=app-club",
    marker: "Native return launch destination",
    selector: '[data-name="sunset-run"] a.primary[data-return="native"]',
  },
];

export const launchFrames = new Set([
  launchModes.find((mode) => mode.id === "toolbar").app.live,
]);

export const sourceOnlyApp = {
  title: "Source Only Fixture",
  summary: "Exercises catalog behavior when discovery has no live link.",
  category: "Apps",
  art: "default",
  name: "pucca-source-only",
  source: "https://github.com/erritum-poc-ai/pucca-source-only",
  live: null,
  updated: "2026-01-04T00:00:00Z",
};
