import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("index.html loads the mobile sheet after every other stylesheet", () => {
    const links = [...read("index.html").matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(
        (match) => match[1]
    );

    assert.equal(links.at(-1), "css/mobile.css");
});

test("service worker precaches the mobile sheet and the current version", () => {
    const sw = read("sw.js");
    const version = read("js/core/config.js").match(/export const VERSION = "([^"]+)"/)[1];

    assert.equal(version, JSON.parse(read("package.json")).version);
    assert.ok(sw.includes(`const VERSION = "${version}"`), "cache version follows config");
    assert.ok(sw.includes('"css/mobile.css"'), "mobile sheet is precached");
});
