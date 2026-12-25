# Kalem

Local-first quote, cost and delivery planner for freelancers and small businesses. No account, no
server: quotes stay in your browser.

**[Try the live demo](https://gorkemedizozpekmezci-del.github.io/kalem/)** · [Türkçe](README.tr.md)

_Kalem_ is Turkish for both "pen" and "line item".

![The editor: line items with internal costs on the left, the client's A4 page on the right](docs/editor.png)

- **Quotes from start to finish:** templates, line items, optional lines, discounts, mixed VAT rates,
  withholding, delivery schedule, payment plan, signature block.
- **Live A4 preview** that matches the PDF page by page.
- **Your margin, for your eyes only.** Internal costs never reach the client's document.
- **Turkish and English,** separately for the interface and for each quote.
- **Revisions, statuses and backups,** all without an account.

| Every quote at a glance                                                 | Sharing your screen: no trace of costs or margin                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![Quote list with statuses and the details of one quote](docs/list.png) | ![A sent quote in the Turkish interface with the margin hidden](docs/hidden-margin-tr.png) |

The people and companies in the pictures are invented.

## Getting started

Requires Node.js 22.13 or newer.

```sh
npm install
npm run dev
```

| Command                 | Purpose                                       |
| ----------------------- | --------------------------------------------- |
| `npm run dev`           | Development server                            |
| `npm run build`         | Static production build in `dist/`            |
| `npm test`              | Unit and property-based tests                 |
| `npm run test:coverage` | Tests with the 95% domain coverage threshold  |
| `npm run test:e2e`      | Browser tests; need Chrome and Edge installed |
| `npm run typecheck`     | TypeScript, strict                            |
| `npm run screenshots`   | Renews the pictures in `docs/`                |
| `npm run lint`          | ESLint, including the layer boundaries below  |
| `npm run format`        | Prettier                                      |

## How totals are calculated

```
line net    = unit price × quantity − line discount
subtotal    = sum of line nets
net total   = subtotal − quote discount
payable     = net total + VAT − withholding
```

- **Integers only.** Money is stored in minor units (kuruş, cents), quantities in thousandths and
  rates in basis points. Rounding is half-up and happens at defined steps only.
- **Mixed VAT rates.** The quote discount is spread over the lines in proportion to their net, so
  each VAT rate is applied to its own discounted base. VAT is rounded once per rate.
- **Withholding** (_stopaj_) is optional, off by default and based on the net total, VAT excluded.
- **Optional lines** count only when selected; otherwise they are listed separately.
- **Payment stages** that add up to 100% add up to the payable amount exactly.
- **Fixed discounts** larger than their base are capped, so totals never go negative.

VAT withholding (_KDV tevkifatı_) and currency conversion are out of scope. Kalem does not give tax
advice: check rates with your accountant.

## Internal costs stay internal

Costs and margins are visible only to the author. The client-facing document does not hide them, it
never receives them: it renders a separate `ClientQuote` type that has no cost fields
([`client-quote.ts`](src/domain/client-quote.ts)). Tests check this against random quotes, and a
lint rule stops the document layer from importing the internal model.

In the editor, "Hide margin" also removes all cost and margin fields from the screen, for working next
to a client or sharing your screen.

JSON backups are different: they are meant for the author and include costs. The app says so before
every download.

## Templates

A new quote starts blank or from a template for web development, UI/UX design or consulting, in Turkish
or English. Templates bring sections, optional lines, milestones, a payment plan and short terms.
Quantities are examples and prices are left at 0: Kalem does not guess market prices, and points out
every line without a price before a quote is sent. Read the sample terms before you use them; they are
not legal advice.

## Editing

- **Autosave.** Changes are saved after a short pause in typing, and immediately when you leave the
  editor or the page. Undo and redo (`Ctrl+Z`, `Ctrl+Shift+Z`) cover every edit since opening.
- **Numbers** can be typed with a comma or a dot as the decimal separator.
- **Sender profile.** Contact details, logo, accent color, currency, VAT rate and terms are kept in the
  settings and copied into new quotes. Later profile changes never touch existing quotes, but a draft
  can take them over with one click.
- **Logos** are downscaled in the browser before they are stored.
- **Before sending**, a quote needs at least one line that counts, and payment stages, if any, that
  add up to 100%. Missing details, a past validity date and capped discounts are shown as warnings.

## Preview and PDF

The editor shows the finished A4 pages next to the form. "PDF / Print", or the browser's own print
command, prints exactly those pages; choose "Save as PDF" there to get a file.

- **What you see is what is printed.** Kalem measures the document and divides it into pages itself,
  and reuses the line breaks of long texts on paper. A test compares the preview with the PDFs that
  Chrome and Edge produce: same pages, same characters, same positions.
- **Page breaks** never cut a line item, milestone or signature block. Long texts may continue on the
  next page, headings stay with what follows, and table headers are repeated.
- **The document has its own language**, independent of the interface.
- **Drafts** carry a mark on every page. Empty sections are left out.
- **The accent color** is darkened for text if it would be hard to read on white. Nothing relies on
  background graphics being printed.

For the right result, leave paper size (A4), margins and scale in the print dialog at their defaults.

## Accessibility

The target is WCAG 2.2 AA. Browser tests scan every screen and dialog with [axe](https://github.com/dequelabs/axe-core)
on desktop and phone sizes, and take a quote from template to approval with the keyboard alone.
Automated scans find only part of all problems; tests with screen readers are still missing. The
exported PDF is made by the browser and has not been checked for accessibility.

## Quotes, revisions and backups

- **Drafts are editable, everything else is locked.** Once a quote is marked as sent, changes need a
  new revision (`TKL-2026-001-R2`). Earlier revisions stay as read-only history.
- **Statuses:** draft, sent, approved, rejected. "Expired" is derived from the validity date of sent
  quotes, not stored.
- **Numbers** restart at 001 every year and are never reused, even after a quote is deleted.
- **Backups** are versioned JSON files that hold the whole workspace or a single quote. An import is
  validated and previewed first, and saved completely or not at all. Conflicting quotes are skipped
  unless you choose to copy or replace them.

Quotes live in the IndexedDB of one browser profile. Clearing site data deletes them, so keep
backups.

## Project structure

```
src/
  domain/    Pure TypeScript: data model, pricing, margin, schedule, revisions, templates, backups
  storage/   IndexedDB repository; every change is one transaction
  document/  The A4 document: content, page breaks, preview and print
  features/  Workspace state and the screens: quotes, editor, profile, backup, settings
  ui/        Shared components
  i18n/      Turkish and English messages; a missing key is a type error
  app/       Application shell
e2e/         Browser tests against the production build
```

`domain` must not import from any other layer.

## Roadmap

- [x] Data model and calculation engine
- [x] Quote management: storage, statuses, revisions, JSON backup
- [x] Editor with autosave, undo, sender profile and private margin panel
- [x] A4 preview and PDF output
- [x] Templates, accessibility checks, end-to-end tests

Ideas for later: saving your own templates, electronic signatures, more than one document design.

## License

[MIT](LICENSE)
