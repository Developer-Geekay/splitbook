# SplitBook design system

The reference for every screen. `styles.css` holds the code (the block at the end, "DESIGN SYSTEM"); this file says how to use it.
A living page that shows every part on the real stylesheet is `design-system.html` (open it through any static server, for example `node tests/serve.js`).

Rule of thumb: **reuse a part before making one.** A new screen is a page title, groups of rows, a form in a sheet, and the six buttons. If something is missing, add it here first, then to `styles.css`.

## Foundations

| | |
|---|---|
| Font | **Firjar** (variable, weights 100–800, bundled in `fonts/`), then Inter, then the system fonts. Indic scripts use the system font; Firjar has no glyphs for them |
| Weights | 500 body · 650 row titles and labels · 700 buttons, titles · 800 numbers and group labels |
| Radius | 10 chip and tag · **14 control** (button, input, segmented, callout) · **16 group and card** · 20 fold (a section) · 28 sheet |
| Space | 4 · 8 · 12 · **18 gutter** · 24. Rows are at least 56 high, controls 48 (small 36) |
| Surface | `--bg` page → `--card` card → `--fill` for controls (the card on a page, a faint ink tint, `--ov`, inside a fold) |
| Colour | `--brand` primary and selected · `--pos` done, money in · `--neg` danger, overdue · `--warn` warning · `--info` info. Tint = the colour at 12–14% with the colour as text. Nothing else uses these colours |
| Theme | Light, Dark or System (`data-theme` on `<html>`; none means System). Never write a colour that only works in one theme: use the variables |
| Icons | The line set in `src/icons.js` (`icon('name')`): 2px stroke, round ends, 24 grid. 18px in buttons, 20px in tiles, 22px alone. Never emoji for UI (emoji are for categories and book icons only) |

## Buttons

Six kinds. Use the same kind for the same meaning on every screen.

| Class | Kind | Use it for |
|---|---|---|
| `bt p` | Primary | The one thing to do on a screen: Save, Match, Update, Sync now |
| `bt s` | Secondary | A quieter yes: Edit, Add member ID, Export |
| `bt` | Default | Neutral: Snooze, Import, Cancel, Save beside a field |
| `bt w` | Warning | Pause, Skip, Stop |
| `bt dg` | Danger | Delete, Sign out, Erase all data |
| `bt i` | Info | Remind me, Check for updates, Turn on push |

Sizes: `sm` (36), default (48), `lg` (54). Modifiers: `block` (full width), `sq` (icon only, give it an `aria-label`), `load` (spinner), `disabled`. Pairs go in `<div class="br">` (two columns) or `<div class="br one">`.
The older `.btn`, `.btn.primary`, `.btn.danger` and `.cta` still exist and look the same as default, primary, danger and primary-block; new code uses `bt`.

## Inputs and forms

`<label class="field"><span>Label</span><input></label>`: label above in sentence case, 48 high, radius 14, a quiet border that turns brand-coloured on focus. Two short fields side by side in `.row2`. Help under a field is `.fhint`; an error is `.field.bad` with `<span class="msg">`. An amount with a currency sign is `.pre` with an `<i>₹</i>`. Inside a fold use `.fl` the same way. A form ends with one primary button.

Choices: `.seg2` for two to four short options (add `full` to fill the width), `.pcs > .pc` chips for a set that can grow, `.tog` (a `<button role="switch" aria-checked>`) for on/off.

**Dates.** Every date field is a normal `<input type="date">` (its value stays `YYYY-MM-DD`), but tapping it opens the app's own picker (`pickDate` in `src/datepicker.js`), never the device's. Do not build another calendar: give the input `min`/`max` if the range is limited. The picker is a bottom sheet layer: the month's days, the chosen day in the brand colour, today ringed, the heading opens months then years, and Today and Done below (tapping a day selects it, Done takes it). On touch screens the field is turned into a read-only text box whose `value` still reads `YYYY-MM-DD`, so the device's wheel cannot open.

## Groups

A small caps label (`.gl`), then one card of rows: `.gcard` on a page or in a sheet, `.il` inside a fold. A row is `.ir`: an optional `.tile` icon, `.t` with `<b>` title and `<small>` line, and one control at the end (chevron icon, `.tog`, or `.end` with an amount and a tag). Dividers are hairlines, never borders on each row. A destructive row adds `danger`.
Explanations that are not controls go in `.callout`; something that needs the person goes in `.banner`.

## Folds (Settings)

`.fold` with `.fold-h` (icon tile `.aico`, title, one-line summary, chevron) and `.fold-b`. One open at a time. About and Privacy are not in a fold: they are two small links at the bottom (`.foot`).

## Menus

List sheets (More, Add an asset, Snooze) use `.clist > .cur-row`, the same rows as groups. A menu for actions on one thing (a row, a reminder) is a `.pop` with icon + word rows, a hairline `<hr>` before the destructive one, and that one in `.dg`.

## Sheets and pages

On a phone a form opens in a bottom sheet (grabber, then `.sh-head` with the title and a close button); on a wide screen it is a centred dialog. A screen is a `topBar` (title, then the bell with its count), then `<main>`, then the nav. The bell is on every screen; Settings and Notifications are pages, not sheets.

## Words

Sentence case everywhere ("Add a reminder", not "Add A Reminder"). Say what the button does ("Match the bank entry", "Save reminder"). Money is shown with `fmt()`, dates with the helpers in `format.js`. Every visible string goes through `T()`/`eT()` and has its five translations in `i18n.js` (`tests/i18n.test.js` fails otherwise).

## Contact details and sending
- A person's WhatsApp and email show as small `.reach` icons on the list and as `.cchip` chips on their card. A person with none shows a dashed "Add contact details" chip.
- A reminder or closure statement opens `sendSheet` (a bottom layer): the message is editable text, then one row per number or email (WhatsApp via wa.me, email via mailto), then Share and Copy. SplitBook never sends anything itself.

## Budget
- A limit per spending category per month, kept as a setting (`budget:<currency>:<category>`). The bar is `pos` under 80%, `warn` from 80%, `neg` over the limit (`.bar i.warn`).
- Insights leads with the check-up, then the budget card, then where the money goes. A category row there, and "See entries" on a budget, open Transactions filtered to that category and month.
