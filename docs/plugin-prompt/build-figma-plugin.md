# Prompt: build the Aemora JSON export plugin for Figma

Copy everything below the line into a fresh Claude Code session, in an empty directory for the plugin.

---

Build a Figma plugin called **Aemora Export**. It reads components from the open Figma file and outputs JSON in the exact format that Aemora imports. Aemora turns component definitions into Adobe Experience Manager (AEM) component dialogs, so the output must be precise. Anything Aemora cannot map must be handled as described below, never silently dropped.

## Goal

The designer selects components (or chooses "all components in this file"), clicks **Export**, and gets a JSON payload they can copy to the clipboard, download as a file, or send straight to Aemora in a new window.

## Tech and structure

- TypeScript, Figma Plugin API, `manifest.json` with `editorType: ["figma"]` and `networkAccess` set to `none` (the plugin never makes network calls).
- Build with esbuild. Scripts: `build`, `watch`, `test`, `lint`, `typecheck`.
- UI in a plain HTML/TS iframe (no framework needed). Keep it small: a scope toggle (Selection / Whole file), a component list with checkboxes, a warnings panel, a JSON preview, and the buttons Copy, Download, Open in Aemora.
- Keep the conversion logic in pure functions in `src/convert/`, separate from Figma API calls in `src/figma/`, so conversion is unit-testable with plain fixture objects. Use Vitest.
- Do not send access tokens, file content, images or anything beyond what the format below needs.

## Output format (must match exactly)

Emit this envelope (`aemora.plugin/v1`). It wraps the component list with file metadata:

```json
{
  "schema": "aemora.plugin/v1",
  "pluginVersion": "0.1.0",
  "fileKey": "AbC123",
  "fileName": "Design System",
  "components": [
    {
      "name": "Button",
      "type": "button",
      "description": "Primary call to action.",
      "properties": [
        { "name": "Label", "type": "string", "required": true, "default": "Learn more", "group": "Content" },
        { "name": "Size", "type": "enum", "values": ["small", "medium", "large"], "default": "medium" },
        { "name": "Show icon", "type": "boolean", "default": false }
      ],
      "children": [
        { "name": "Icon", "approach": "expose-properties", "expose": ["iconReference"] }
      ],
      "meta": {}
    }
  ]
}
```

Also offer a "components only" export using `"schema": "aemora.components/v1"` with just `components` (no `pluginVersion`, `fileKey`, `fileName`). Use a setting to switch between the two; the default is `aemora.plugin/v1`.

### Envelope fields (`aemora.plugin/v1`)
| Field | Required | Limit |
|---|---|---|
| `schema` | yes | exactly `"aemora.plugin/v1"` |
| `pluginVersion` | no | string, max 40 chars |
| `fileKey` | no | string, max 80 chars |
| `fileName` | no | string, max 200 chars |
| `components` | yes | array, 1 to 100 items |

### Component fields
| Field | Required | Limit and rules |
|---|---|---|
| `name` | yes | string, 1 to 120 chars |
| `type` | no | one of `button`, `card`, `text`, `image`, `container`, `custom`. Any other value makes Aemora warn and guess. Only emit these six, or omit it. |
| `description` | no | string, max 2000 |
| `properties` | no | array, max 300 |
| `children` | no | array, max 100 |
| `meta` | no | free object, carried through untouched. Put any extra data here. |

### Property fields
| Field | Required | Limit and rules |
|---|---|---|
| `name` | yes | string, 1 to 120 chars. Aemora derives the key from it: "Icon position" becomes `iconPosition`. Strip Figma's `#12:0` suffix. |
| `type` | no | canonical value only: `string`, `text`, `richtext`, `number`, `boolean`, `enum`, `image`, `link`, `color`, `date`, `list`, `tags`, `hidden`. |
| `label` | no | max 120. Authoring label. Defaults to `name`. |
| `required` | no | boolean, default false |
| `default` | no | string, number, boolean or `null`. Never an object or array. |
| `values` | no | string array, max 200 items, each max 200 chars. For `enum`. |
| `description` | no | max 1000 |
| `group` | no | max 80. The dialog tab or section. |

### Child fields
| Field | Required | Rules |
|---|---|---|
| `name` | yes | 1 to 120 chars |
| `approach` | no | `expose-properties` (default) or `reference-component` |
| `expose` | no | string array, max 100. These are the child's **derived camelCase property keys**, not display names. |

### Hard rules
- Total output at most 2 MB. Max 100 components, max 300 properties per component. If a limit is hit, stop adding, show a clear warning in the UI and do not emit invalid JSON. Offer to split the export across files.
- Keep property names unique within a component. Aemora de-duplicates keys by appending `2`, `3`, ..., which would break `expose` references.
- Valid UTF-8 JSON. No comments, no trailing commas, no `undefined` (omit the key instead).
- Never emit the keys `__proto__`, `constructor` or `prototype`.
- Extra unknown fields are not rejected by Aemora, but it flags each as unsupported with a warning. Do not emit extras outside `meta`.
- Output must be deterministic: stable key order (as in the examples above) and stable component and property order, so exports diff cleanly. Use 2-space indentation.

## Mapping from Figma

Read `ComponentNode` and `ComponentSetNode` (use `componentPropertyDefinitions` on the set, or on the component when it is standalone). Skip `INSTANCE` nodes as top-level exports.

| Figma | Aemora property |
|---|---|
| `TEXT` property | `string`. Use `text` if the name suggests long copy (description, body, message, summary, paragraph), `richtext` if it suggests rich text, `link` if it suggests a URL. `default` is the Figma default value. |
| `BOOLEAN` property | `boolean`, `default` from Figma |
| `INSTANCE_SWAP` property | `string`, a field for the icon name or path. Add `"description": "Instance swap"` |
| `VARIANT` property | `enum`, `values` from `variantOptions`, `default` from Figma |
| Variant property named like an interaction state (`State`, `Hover`, `Focus`, `Pressed`, `Disabled`) | **not a property.** Aemora treats these as CSS. List the dropped property in `meta.skippedProperties` and show a UI note |
| Text layer with no bound property | Optional toggle, off by default. `string` property named after the layer, with `"description": "Suggested from layer"`. |

Component `type`: infer from the component name (button/btn/cta, card/teaser/tile, image/img/picture/media/photo, text/title/heading/paragraph/copy/headline, container/section/grid/layout/stack/wrapper). Use `custom` when nothing matches.

`description`: the component's Figma description, trimmed to 2000 chars.

`group`: if the component set organises properties with a prefix like `Content / Label` or `Style/Size`, use the prefix as `group` and remove it from `name`. Otherwise omit.

`children`: for each nested component instance directly inside the component, emit `{ "name": <main component name>, "approach": "reference-component" }` if that main component is also being exported, otherwise `expose-properties` with `expose` listing the derived camelCase keys of its exposed properties. Implement the key derivation exactly as follows so keys match Aemora:
1. Remove a trailing `#<word/colon chars>` suffix.
2. Split camelCase boundaries, then split on any non-alphanumeric run.
3. First word lowercased, following words capitalised (first letter upper, rest lower), joined.
4. If the result is empty use `property`. If it does not start with a letter, prefix `p` and capitalise the first character.

`meta`: you may add `{ "figmaNodeId": "...", "figmaKey": "..." }` and `skippedProperties`. Nothing else.

## Delivery

1. **Copy to clipboard** and **Download** as `aemora-components.json`.
2. **Open in Aemora**: `window.open(<Aemora URL>)`, then `postMessage({ "type": "aemora:components", "payload": <envelope object> }, <Aemora origin>)` to the opened window once it loads. Make the Aemora URL a setting (default empty, button disabled until set). Always pass an explicit target origin, never `"*"`.
3. Nothing is imported until the user reviews it in Aemora, so the plugin should still show its own warnings.

## UI behaviour

- Show a count of components and properties, and a live byte size against the 2 MB limit.
- Warnings panel (not blocking): skipped state variants, type guesses, duplicate property names, truncated names or descriptions, hit limits.
- Truncate over-long strings to the limits above and warn. Never produce output that fails validation.
- Errors (for example nothing selected) must say what to do next.
- Accessible UI: labelled controls, keyboard operable, visible focus, respects light and dark theme using Figma's theme classes.

## Validation and tests

- Validate the final object in the plugin with Zod, mirroring the tables above, before enabling Copy, Download and Open.
- In tests, also validate against Aemora's published JSON Schema (`public/schemas/aemora-components-v1.json` in the Aemora repo, vendored into `fixtures/`). It is draft 2020-12, so use `ajv/dist/2020`. That schema describes the `aemora.components/v1` envelope, so validate the `components` array inside the plugin envelope by wrapping it with `"schema": "aemora.components/v1"`.
- Unit tests for: key derivation (`Icon position` -> `iconPosition`, `Label#12:0` -> `label`, `3d` -> `p3d`), each property mapping, state-variant skipping, limit truncation, deterministic ordering, `children.expose` keys, empty selection.
- Provide fixture inputs (plain objects shaped like Figma nodes) and golden JSON outputs.
- A test that the sample output above passes validation and that `schema` is the exact constant.

## Deliverables

1. The working plugin source, `manifest.json`, build config and README (install via Plugins > Development > Import plugin from manifest, usage, the output format, the limits).
2. Tests passing with `npm test`, `npm run typecheck` and `npm run lint` clean.
3. A short `CHANGELOG.md`.

Ask me before adding anything beyond this scope (no network calls, no auth, no image export, no layout or style extraction). Layout and token data belong to the separate DesignMD export, not this plugin.
