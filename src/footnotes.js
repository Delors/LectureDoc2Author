/* Footnote labels that are defined more than once.
 *
 * markdown-it-footnote keeps one definition per label: a second
 *
 *     [^2]: ...
 *
 * silently replaces the first, so every reference to the label - including
 * the one on a slide far away from the second definition - shows the second
 * text, and the first one is gone from the deck. By the time the tree exists
 * the first definition is no longer in it, therefore the check works on the
 * tokens: the document's text and the body of every directive that holds a
 * footnote are tokenized once more with the same tokenizer, and each
 * `footnote_reference_open` (markdown-it's name for a *definition*) is
 * recorded before `footnote_tail` merges them.
 *
 * Labels are checked across the whole document, not per directive body: the
 * rendered ids (`footnote-2`) are document-global as well.
 */

import { createTokenizer } from "myst-parser";

import { fileWarn } from "myst-common";

/** The definitions in one piece of text: `[{label, line}]`, line 0-based. */
function definitionsIn(text, parseOptions) {
    const tokenizer = createTokenizer(parseOptions);
    const found = [];
    tokenizer.core.ruler.before(
        "footnote_tail",
        "ld_footnote_labels",
        (state) => {
            const tokens = state.tokens;
            tokens.forEach((token, i) => {
                if (token.type !== "footnote_reference_open") return;
                // The definition token has no map; its first block does.
                const mapped = tokens.slice(i + 1).find((next) => next.map);
                found.push({ label: token.meta.label, line: mapped?.map?.[0] });
            });
        },
    );
    tokenizer.parse(text, {});
    return found;
}

function containsFootnoteDefinition(node) {
    if (node.type === "footnoteDefinition") return true;
    return (node.children ?? []).some(containsFootnoteDefinition);
}

/** The 1-based line the body of `directive` starts on in `lines`. */
function bodyStartLine(directive, lines) {
    const start = directive.position?.start?.line ?? 1;
    const first = String(directive.value ?? "")
        .split("\n")[0]
        .trim();
    for (let i = start; i < lines.length; i++) {
        if (lines[i].trim() === first) return i + 1;
    }
    return start;
}

/**
 * Reports every footnote definition whose label was already defined earlier
 * in the document.
 *
 * @param {string} text the document's body, as it was parsed
 * @param {object} tree the parsed tree, *before* `liftDirectives`
 * @param {object} parseOptions what the tree was parsed with
 * @param {import("vfile").VFile} vfile where the warnings go
 * @param {number} frontmatterOffset lines removed before parsing; only for
 *   the line named in the message, the position itself is adjusted later
 */
export function checkFootnoteDefinitions(
    text,
    tree,
    parseOptions,
    vfile,
    frontmatterOffset = 0,
) {
    const lines = text.split("\n");
    const definitions = definitionsIn(text, parseOptions).map((d) => ({
        label: d.label,
        line: d.line === undefined ? undefined : d.line + 1,
    }));

    const visitDirectives = (node) => {
        for (const child of node.children ?? []) {
            if (child.type !== "mystDirective") {
                visitDirectives(child);
                continue;
            }
            // An included file's lines are not this document's.
            if (child.name === "include") continue;
            if (!containsFootnoteDefinition(child)) continue;
            const offset = bodyStartLine(child, lines);
            for (const d of definitionsIn(
                String(child.value ?? ""),
                parseOptions,
            )) {
                definitions.push({
                    label: d.label,
                    line: d.line === undefined ? offset : offset + d.line,
                });
            }
            visitDirectives(child);
        }
    };
    visitDirectives(tree);

    definitions.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    const first = new Map();
    for (const definition of definitions) {
        const earlier = first.get(definition.label);
        if (earlier === undefined) {
            first.set(definition.label, definition);
            continue;
        }
        const position = {
            start: { line: definition.line, column: 1 },
            end: { line: definition.line, column: 1 },
        };
        fileWarn(
            vfile,
            `the footnote [^${definition.label}] is defined more than once ` +
                `(first at line ${earlier.line + frontmatterOffset}); this definition replaces ` +
                "the earlier one for every reference to the label",
            {
                node: { type: "footnoteDefinition", position },
                note: "Give each footnote its own label, e.g. a descriptive one like [^tor-isps].",
                ruleId: "ld-footnotes",
            },
        );
    }
}
