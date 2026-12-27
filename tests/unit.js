import test from "node:test";
import assert from "node:assert/strict";
import { app, org, escape, safeUrl } from "../catalog.js";
const r = { name: "new-app", owner: { login: org }, visibility: "public" };
test("discovers across metadata and README", () => {
  assert.equal(app(r), null);
  for (const props of [
    { name: "pucca-world" },
    { topics: ["garu"] },
    { description: "PUCCA" },
  ])
    assert.ok(app({ ...r, ...props }));
  assert.ok(app(r, "Play as Garu"));
});
test("excludes private, unrelated and inactive projects", () => {
  for (const props of [
    { private: true },
    { visibility: "internal" },
    { visibility: undefined },
    { owner: { login: "other" } },
    { fork: true },
    { archived: true },
    { disabled: true },
    { name: "pucca-garu-portal" },
    { name: "../pucca" },
  ])
    assert.equal(app({ ...r, ...props }, "Pucca"), null);
});
test("untrusted metadata cannot inject markup or executable links", () => {
  assert.equal(escape('<script>"&'), "&#60;script&#62;&#34;&#38;");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "http://example.com",
    "https://user@evil.com",
    "//evil.com",
  ])
    assert.equal(safeUrl(url), null);
  assert.equal(safeUrl("https://example.com"), "https://example.com/");
});
