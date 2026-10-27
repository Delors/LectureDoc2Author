import assert from "node:assert/strict";
import { test } from "node:test";

import { VFile } from "vfile";

import { checkFootnoteDefinitions } from "../src/footnotes.js";
import { createParseOptions, parse } from "../src/parse.js";

function findings(markdown) {
    const vfile = new VFile();
    const options = createParseOptions({});
    const tree = parse(markdown, { ...options, vfile });
    checkFootnoteDefinitions(markdown, tree, options, vfile);
    return vfile.messages.filter((m) => m.ruleId === "ld-footnotes");
}

test("a footnote label defined twice is reported at the second definition", () => {
    const messages = findings(
        "# A\n\nx[^2]\n\n[^2]: first\n\n# B\n\ny[^2]\n\n[^2]: second\n",
    );
    assert.equal(messages.length, 1);
    assert.equal(messages[0].line, 11);
    assert.match(messages[0].reason, /\[\^2\].*first at line 5/);
});

test("labels are compared across directive bodies", () => {
    const messages = findings(
        "x[^a] z[^c]\n\n[^a]: top\n\n:::{supplemental}\n:embed-in-document-flow:\n\n" +
            "[^a]: inner\n[^c]: c1\n[^c]: c2\n:::\n",
    );
    assert.deepEqual(
        messages.map((m) => m.line),
        [8, 10],
    );
});

test("distinct labels are not reported", () => {
    assert.equal(findings("x[^1] y[^2]\n\n[^1]: a\n[^2]: b\n").length, 0);
});

test("a reference used twice is not a duplicate definition", () => {
    assert.equal(findings("x[^1] y[^1]\n\n[^1]: a\n").length, 0);
});
