import assert from "node:assert/strict";
import { test } from "node:test";

import { VFile } from "vfile";

import { createParseOptions, parse } from "../src/parse.js";
import { createRenderer } from "../src/render/index.js";
import { runTransforms } from "../src/transforms/index.js";

function render(markdown) {
    const vfile = new VFile();
    const tree = parse(markdown, { ...createParseOptions({}), vfile });
    runTransforms(tree, { frontmatter: {}, vfile });
    return {
        html: createRenderer({ lang: "de" }).render(tree),
        messages: vfile.messages,
    };
}

test("target=_blank opens an external link in a new tab", () => {
    const { html, messages } = render(
        'Siehe [NVD](https://nvd.nist.gov/){target="_blank"}.',
    );
    assert.match(
        html,
        /<a class="reference external" href="https:\/\/nvd\.nist\.gov\/" target="_blank">NVD<\/a>\./,
    );
    assert.doesNotMatch(html, /\{target/);
    assert.deepEqual(messages, []);
});

test("classes, an id, rel and title are taken over; quotes are optional", () => {
    const { html } = render(
        "[a](https://x.org){.extern .klein #ref-1 target=_blank rel='noopener' title=\"T\"}",
    );
    assert.match(html, /class="reference external extern klein"/);
    assert.match(html, /id="ref-1"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener"/);
    assert.match(html, /title="T"/);
});

test("autolinks take attributes as well", () => {
    const { html } = render("<https://x.org>{target=_blank}");
    assert.match(html, /href="https:\/\/x\.org" target="_blank">/);
});

test("in a heading, link attributes stay on the link", () => {
    const { html } = render(
        '# [NVD Dashboard](https://nvd.nist.gov/){target="_blank"} - 6. Juni 2026\n\nx',
    );
    assert.match(html, /target="_blank">NVD Dashboard<\/a> - 6\. Juni 2026/);
});

test("header attributes are not mistaken for link attributes", () => {
    const { html } = render("# Titel [x](https://x.org) {#fazit}\n\nx");
    assert.match(html, /id="fazit"/);
    assert.doesNotMatch(html, /<a [^>]*id="fazit"/);
    assert.doesNotMatch(html, /\{#fazit\}/);
});

test("internal links keep their classes and attributes", () => {
    const { html } = render("# Eins {#eins}\n\n[zurück](#eins){.minor}");
    assert.match(
        html,
        /<a class="reference internal minor" href="#eins">zurück<\/a>/,
    );
});

test("text that is not an attribute list is left alone", () => {
    for (const md of [
        "[a](https://x.org) {target=_blank}",
        "[a](https://x.org){1, 2}",
        "[a](https://x.org){x}",
        "`[a](https://x.org){target=_blank}`",
    ]) {
        const { html } = render(md);
        assert.doesNotMatch(html, /target=['"]_blank['"]/, md);
    }
});

test("an unsupported key warns and is dropped", () => {
    const { html, messages } = render("[a](https://x.org){onclick=evil}");
    assert.doesNotMatch(html, /onclick/);
    assert.equal(messages.length, 1);
    assert.match(messages[0].reason, /unsupported link attribute "onclick"/);
});
