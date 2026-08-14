# Notion Inline Math

A Chrome extension that turns `$...$` / `$$...$$` into **native Notion inline equations**, and `==...==` into **highlighted text**.

Built on [deepanshut041/notion-inline-equation](https://github.com/deepanshut041/notion-inline-equation). Same idea — convert TeX the way Notion actually does it — then extended until it could do a whole page, including highlights, without falling over.

---

## What this adds

The original extension found `$...$` / `$$...$$` and walked you through Notion’s convert-to-equation shortcut. This fork keeps that core and fixes the parts that broke on a real notes page.

**Equations**

- Works on `app.notion.com` and `notion.com`, not only `notion.so`.
- One key, **⌘⇧E** (Ctrl+Shift+E): strip the dollars, convert, confirm. No separate “start” shortcut.
- Matches complete `$$...$$` pairs, including several on one line, nested lists, and latex with `_` / `^` that Notion splits across text nodes.
- Does not treat `$$p_i = ...$$` as the broken span `$p_i$`.
- Holding E no longer dumps empty lines (key-repeat is ignored; discrete presses stay fast).
- Esc actually stops a run.

**Highlights**

- **⌘⇧H** (Ctrl+Shift+H) finds `==...==` and highlights the inner string — words, raw `$...$` / `$$...$$`, or an equation that is already formatted.
- `==$$H_{FP}|\psi\rangle = \lambda|\psi\rangle$$==` is one unit: convert the math first if needed, then highlight the result.
- `==` inside latex (`$$a == b$$`) is not treated as a highlight delimiter.
- After highlight, the `==` marks are removed. A leftover newline is not inserted, so a bullet + equation stays on the bullet.

**Whole page**

- **⌘⇧Enter** (Ctrl+Shift+Enter), the toolbar icon, or the right-click item: convert every remaining `$` / `$$`, then highlight every remaining `==...==`.
- Uses real keypresses (the same ones you would type), so Notion actually formats instead of only stripping `$`.
- Timed to the last speed that stayed reliable.

---

## Shortcuts

| Action | macOS | Windows / Linux |
|---|---|---|
| Convert next `$...$` / `$$...$$` | ⌘⇧E | Ctrl+Shift+E |
| Highlight next `==...==` | ⌘⇧H | Ctrl+Shift+H |
| Whole page (equations, then highlights) | ⌘⇧Enter | Ctrl+Shift+Enter |
| Stop | Esc | Esc |

Do **not** bind ⌘⇧E or ⌘⇧H to the extension in `chrome://extensions/shortcuts`. Those keys must reach Notion. Leave the extension command unset. Use the keys on the Notion tab.

---

## Installation

1. Clone this repository.
2. Open Chrome → `chrome://extensions/`.
3. Turn on **Developer mode**.
4. **Load unpacked** and select this folder (`manifest.json`, `background.js`, `content.js`).
5. If Chrome asks to allow the **debugger** permission, allow it. Whole-page run needs it in order to send real ⌘⇧E / ⌘⇧H.
6. Reload the extension after updates, then hard-refresh the Notion tab (⌘R / Ctrl+R).

**Permissions:** `activeTab`, `scripting`, `contextMenus`, `debugger`.

**Sites:** `notion.so`, `app.notion.com`, `notion.com`, `*.notion.site`.

Use Notion **in Chrome**. The desktop app does not load Chrome extensions.

While a whole-page run is going, Chrome may show a “debugging this browser” bar. That is expected. It goes away when the run finishes or you press Esc.

---

## Usage

Write math and marks in a Notion page, for example:

```
Eigenbasis $$|\psi_\alpha^k\rangle$$ s.t. ==$$H_{FP}|\psi^R_\alpha\rangle = \lambda_\alpha|\psi_\alpha^R\rangle$$==
```

- **⌘⇧E** — next `$` / `$$` becomes a native inline equation.
- **⌘⇧H** — next `==...==` is highlighted and the marks are removed.
- **⌘⇧Enter** — do the whole page.

A small HUD in the corner shows progress. Esc stops.

---

## Troubleshooting

- Shortcut does nothing: confirm it is **not** assigned under `chrome://extensions/shortcuts`, and that you are on `app.notion.com` / `notion.so` in Chrome (not the desktop app).
- Whole-page run will not start: allow the debugger prompt, then try again.
- After updating the files: **Reload** the extension, then hard-refresh the Notion tab.

---

## Credits

Original extension: [deepanshut041/notion-inline-equation](https://github.com/deepanshut041/notion-inline-equation).

This repository is a derivative: same conversion idea, rewritten matching, highlight support, and a whole-page runner.

MIT License (see `LICENSE`).
