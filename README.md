# Kalem

Local-first quote, cost and delivery planner for freelancers and small businesses. No account, no
server: quotes stay in your browser.

**[Try the live demo](https://gorkemedizozpekmezci-del.github.io/kalem/)** · [Türkçe](README.tr.md)

New here? **Explore with sample data** fills the demo with five invented quotes, and one click clears
them again.

_Kalem_ is Turkish for both "pen" and "line item".

![The editor: line items with internal costs on the left, the client's A4 page on the right](docs/editor.png)

- **Quotes from start to finish:** templates, line items, optional lines, discounts, mixed VAT rates,
  withholding, delivery schedule, payment plan, signature block.
- **Live A4 preview** that matches the PDF page by page, in three designs.
- **An interactive HTML file for the client:** one file, no network needed, in which they choose optional
  lines and see the new total. A reply code brings their answer back into Kalem.
- **Your margin, for your eyes only.** Internal costs never reach the client's document.
- **Turkish and English,** separately for the interface and for each quote.
- **A library of clients, catalog items and your own templates** to pick from, instead of typing them again.
- **Revisions side by side,** to see what changed since the last offer.
- **An overview** of open amounts, acceptance rate and quotes to follow up on.
- **A negotiation desk** that shows what a discount or a smaller scope leaves you, before you agree to it.
- **Follow-ups:** ready-made messages in three tones, and a calendar file with the dates that matter.
- **A presentation** for meetings: full screen, free of costs, with options you tick together.
- **A project calendar** that shows which weeks a pending quote would share with approved projects.
- **Packages:** offer two or three scopes of the same work in one quote, and let the client choose.
- **Payments:** note what was paid, see what is left, and send a payment summary with your bank details.
- **Client pages** with everything you quoted to one client, and what they still have to pay.
- **Reports for a spreadsheet:** quotes, payments, and the profit of your projects as CSV files.
- **Your signature or stamp** in the document, drawn or uploaded, and only where you add it.
- **One field for everything:** `Ctrl+K` finds quotes, clients, prices and commands.
- **A project scorecard** that compares your estimate with the time and money the work really took.
- **An hourly rate calculator,** from the income you need to a price in your catalog.
- **A quote coach:** short tips from fixed rules, such as "everything is paid at the end". It never stops you
  from sending.
- **Statuses and backups,** all without an account.

![The first page of the same quote in the Classic, Minimal and Corporate design](docs/designs.png)

_One quote, three designs: Classic, Minimal and Corporate._

| Every quote at a glance                                                 | Sharing your screen: no trace of costs or margin                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![Quote list with statuses and the details of one quote](docs/list.png) | ![A sent quote in the Turkish interface with the margin hidden](docs/hidden-margin-tr.png) |

| What changed since the last offer                                                             | What to follow up on, and when projects overlap                                                      |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ![Two revisions of a quote with their totals and the lines that changed](docs/comparison.png) | ![The overview with a quote to follow up on, the project calendar and the counts](docs/overview.png) |

| Prices you use again and again                                         | The client chooses the optional lines                                                                                        |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| ![The catalog with units, prices and internal costs](docs/library.png) | <img src="docs/client-file.png" width="300" alt="The HTML file on a phone, with one optional line ticked and the new total"> |

| What a discount or a smaller scope leaves you                                                             | Presenting a quote: options are ticked together, costs stay hidden                              |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| ![The negotiation desk with a discount, the profit left and lines to make optional](docs/negotiation.png) | ![The full-screen presentation with one option ticked and the new total](docs/presentation.png) |

| Packages, chosen together in the presentation                                         | Did the estimate hold? Only you can see it                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![Three packages with their totals; the recommended one is chosen](docs/packages.png) | ![The project scorecard with estimated and real time, cost and profit](docs/scorecard.png) |

| From the income you need to an hourly rate                                                    | Tips before you send, each one can be turned off               |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ![The hourly rate calculator with the base cost and the suggested rate](docs/hourly-rate.png) | ![The editor with two tips of the quote coach](docs/coach.png) |

| Everything with one client, and what is left to pay                                  | `Ctrl+K`: quotes, clients, prices and commands in one field                             |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| ![The page of a client with the account, quoted amounts and quotes](docs/client.png) | ![The command palette with a client and quotes that match the search](docs/palette.png) |

| Reports for Excel and other spreadsheets                         | Draw a signature once, add it where you want              |
| ---------------------------------------------------------------- | --------------------------------------------------------- |
| ![Choosing a report, a year and a file format](docs/reports.png) | ![Drawing a signature with the mouse](docs/signature.png) |

The people and companies in the pictures are invented.

## Getting started

Requires Node.js 22.13 or newer.

```sh
npm install
npm run dev
```

| Command                 | Purpose                                      |
| ----------------------- | -------------------------------------------- |
| `npm run dev`           | Development server                           |
| `npm run build`         | Static production build in `dist/`           |
| `npm test`              | Unit and property-based tests                |
| `npm run test:coverage` | Tests with the 95% domain coverage threshold |
| `npm run test:e2e`      | Browser tests in four browsers, see below    |
| `npm run typecheck`     | TypeScript, strict                           |
| `npm run screenshots`   | Renews the pictures in `docs/`               |
| `npm run lint`          | ESLint, including the layer boundaries below |
| `npm run format`        | Prettier                                     |

The browser tests use the installed Chrome and Edge, and Playwright's own Firefox and WebKit, the engine
of Safari: `npx playwright install firefox webkit`. Add `-- --project=chrome` to run them in one browser.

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
never receives them: both the A4 page and the HTML file are made from a separate `ClientQuote` type that has no cost fields
([`client-quote.ts`](src/domain/client-quote.ts)). Tests check this against random quotes, and a
lint rule stops both from importing the internal model.

"Hide costs" also removes all cost and margin fields from the screen, for working next
to a client or sharing your screen.

The time and money a project really took, your hourly rate, the tips of the coach and the reports are as
internal as costs, and the same lint rule keeps them out of everything a client gets. Payments reach a
client only in the payment summary, which you make yourself; they stay on the screen while costs are hidden,
unlike the scorecard, the calculator and all tips about costs.

JSON backups are different: they are meant for the author and include costs, payments and your bank
details. The app warns about costs before every download.

## Templates

A new quote starts blank or from a template for web development, UI/UX design or consulting, in Turkish
or English. Templates bring sections, optional lines, milestones, a payment plan and short terms.
Quantities are examples and prices are left at 0: Kalem does not guess market prices, and points out
every line without a price before a quote is sent. Read the sample terms before you use them; they are
not legal advice.

Any quote can also be saved as a template of your own, with its prices and costs or without them. Client,
sender, logo, signature, number and dates are left out, and fixed payment dates become days after the issue
date. Your templates are listed in the **Library** and offered for every new quote.

## Editing

- **The bar at the top** names the parts of the quote, leads to them and says what is still missing
  before it can be sent.
- **Only what you need.** Discount and withholding, delivery schedule, payment plan, and notes and terms
  are one line each until you add them. The sender is one line, too, once your profile fills it in.
- **Lines are compact:** title, quantity, price, amount and margin. VAT, discount, cost and the rest
  are under "Details"; a closed line shows a tag for everything that is not as usual.
- **Made for the keyboard:** `Tab` goes from title to quantity to price, and `Enter` in the price of the
  last line starts the next one.
- **Autosave.** Changes are saved after a short pause in typing, and immediately when you leave the
  editor or the page. Undo and redo (`Ctrl+Z`, `Ctrl+Shift+Z`) cover every edit since opening.
- **Numbers** can be typed with a comma or a dot as the decimal separator.
- **Sender profile.** Contact details, logo, accent color, currency, VAT rate and terms are kept in the
  settings and copied into new quotes. Later profile changes never touch existing quotes, but a draft
  can take them over with one click.
- **Logos** are downscaled in the browser before they are stored.
- **Your signature or stamp** is kept in the settings: draw it with a finger, a pen or the mouse, or upload
  a picture. It is never added on its own. "Add my signature" puts it into one draft, new revisions and
  copies start without it, and later changes in the settings do not touch it. It is only a picture and
  **does not replace a qualified electronic signature**. The background of an uploaded photo is not removed.
- **Kalem does not send email.** "Mark as sent" locks the quote and removes the word "DRAFT" from its
  pages; you then get the PDF or HTML file and pass it on.
- **Before sending**, a quote needs at least one line that counts, and payment stages, if any, that
  add up to 100%. Missing details, a past validity date and capped discounts are shown as warnings.

## Preview and PDF

The editor shows the finished A4 pages next to the form. "Export / Share", then "Save as PDF / Print", or the browser's own print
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

- **A signature** stands on the line of the sender in the A4 document and the PDF. The HTML file and the
  presentation do not have it, because anyone could copy it from there.

There are three designs: **Classic**, **Minimal** (large light title, few lines, very little color) and
**Corporate** (serif headings, framed details). Choose design and accent color right above the preview; that changes only this quote. The
defaults for new quotes are in the settings. All
three pass the same tests.

For the right result, leave paper size (A4), margins and scale in the print dialog at their defaults.

## HTML file for the client

"Export / Share", then "Download interactive HTML" in the editor downloads the quote as a single file that
opens in the browser (tested in Chrome, Edge, Firefox and WebKit), also without a network. The client ticks optional lines
and sees the new total, VAT, withholding and payment plan at once.

- **The same calculation.** The file contains the calculation code of the app, not a copy of the rules.
  Tests compare both for random quotes and choices.
- **Nothing is sent.** The client accepts or asks for changes, then copies a text that ends in a reply code
  and sends it to you. Paste the whole message under "Read reply": a quote accepted as sent is marked as
  approved, anything else opens as a draft of the next revision for you to check. You see what will
  change before anything is saved.
- **The code is not trusted.** It names the quote by a fingerprint of its content and lists the chosen
  lines, nothing else; all amounts come from your own copy. Codes that are damaged, for an older revision or
  for a quote that is not here are refused with the reason. A code does not prove who replied and does not
  replace a signature. Files of drafts, and files made before version 3, have no code.
- **Closed by default.** A content security policy allows only the script and style of the file, by their
  hashes, and no connections. Without JavaScript the quote can still be read.
- **Not the binding document.** Anyone can edit an HTML file, so send the PDF along with it. Some email
  services block `.html` attachments; a link from a file sharing service helps.

The file has one look for all three designs, with your logo and accent color. It can be printed, but the
pages differ from the PDF.

## Packages

"Split into packages" in the line items turns one quote into two or three. Each line belongs to all packages
or to those you tick, and a package costs what its lines cost; optional lines can be added on top.

- **One package counts at a time.** All totals, lists and the payment plan follow the package you choose for
  this, until the client has chosen.
- **The document** compares the packages and their totals in a table, and then describes the one that counts.
- **The client chooses** in the HTML file or during the presentation. The reply code carries the choice, and
  marking the quote as approved asks for the package if the code did not say.
- **Changing your mind is safe.** Removing the packages keeps all lines.

## After approval

**Payments** open from an approved quote. Mark the stages that were paid, with their dates, and see what
is left. Payments belong to the quote number, not to a revision: when a new revision changes the amount, what was
paid still counts, and an overpayment is shown as such. The overview adds up payable, received and remaining
amounts per currency.

**The payment summary** is a page for the client, printed like the quote, with paid and open amounts and your
bank account. It does not replace an invoice. Accounts are kept in the settings, one per currency. An IBAN is checked for
typing errors only, not for whether the account exists. A quote shows bank details only if you tick the box in
its payment plan.

**The project scorecard** compares the time, cost, profit and margin you estimated with what the work really
took, unplanned work included, and shows what an hour brought in. Once five completed jobs have a
time for every hourly and daily line, Kalem tells you by how much your estimates are usually off: the median of
the last ten. It never changes a quote by itself, and samples do not count once you have a completed job of your own.

## Clients and their history

**The page of a client** opens from the library. It shows what was agreed, received and is left, per
currency and never added up across currencies, the amounts that are open or approved, and all quotes with
their payments. Payments stay on the screen while costs are hidden.

A quote holds a copy of the client, so Kalem has to work out whom it belongs to. It counts by itself when
the tax number or the company name is the same, or, without a company, both the person and the email.
Anything less certain, such as the same email at another company, is only suggested and does not count until
you add it. You can also add any quote by hand, or say that it is not for this client. Old quotes are never
changed by this.

## Reports

"Download report" in the overview makes a CSV file for a spreadsheet:

- **List of quotes:** one row per quote with client, status, dates and amounts.
- **Payment ledger:** the payments received in the year you choose, and what is left to pay today.
- **Profit and scorecards:** estimate and reality of approved quotes. It is internal: it is not offered
  while costs are hidden, and its file name says so.

Every amount has its currency in a column of its own, and there is no grand total across currencies. Choose
the format that fits your spreadsheet: _Turkish Excel_ separates with semicolons and writes `1234,56`,
_International_ separates with commas and writes `1234.56`. **With the wrong one, all columns can end up in
one,** or amounts are read as text; download the other one then. Text that a spreadsheet would run as a
formula, or turn into another number, gets an apostrophe (`'`) in front of it. Sample data is left out once
you have quotes of your own.

## Command palette

`Ctrl+K`, `Cmd+K` on a Mac, or **Search** at the top opens one field for quotes, clients, approved projects,
catalog items, templates and commands such as "New quote" or "Read reply". Choose with the arrow keys and
`Enter`. Turkish letters need not be typed exactly: `cinar` finds "Çınar". For an open quote it also offers
the presentation, the PDF and the negotiation desk.

While costs are hidden, the scorecard, the hourly rate, the negotiation desk and the profit report are not
listed at all, and the internal cost of a catalog item never is. The palette does not open on top of another
dialog or the presentation, or while printing.

## Hourly rate and quote coach

**The calculator** in the library works out what an hour has to cost:

```
base cost per hour = 12 × (net income ÷ (1 − tax) + fixed costs) ÷ billable hours a year
suggested rate     = base cost ÷ (1 − margin)
billable hours     = (52 × working days a week − days off) × hours a day × billable share
```

The tax rate is an average that you enter yourself; this is not tax advice. One click puts the result
into a catalog item, with the base cost as its internal cost.

**The coach** looks for twelve things and says why each one matters: no payment plan, everything paid at the
end, a payment date in the past, no word about revisions, no descriptions, no schedule, a start date in the
past, a quote valid for less than 7 or more than 60 days, lines without a cost, a margin below your red line, and
prices below your base cost per hour. There is no AI behind it: it does not understand your text, it only looks for
words such as "revision". Turn tips off one by one, or all of them in the settings.

## Accessibility

The target is WCAG 2.2 AA. Browser tests scan every screen and dialog with [axe](https://github.com/dequelabs/axe-core)
on desktop and phone sizes, and take a quote from template to approval with the keyboard alone.
They run in Chrome, Edge, Firefox and WebKit, the engine of Safari.

When Chrome or Edge saves the PDF with tags, it has a title, the language of the quote, headings, a text
for the logo, and tables whose columns are named again on every page. A test reads this back from the
finished file.

Automated tests find only part of all problems. Not tested: screen readers, Safari itself, real phones and
pens, the PDFs that Firefox and Safari make, conformance with PDF/UA, and the _International_ report format
in a real Excel. The Turkish one was opened in Excel 16.

## Clients and catalog

Save clients and line items from any quote, or enter them under **Library**. Picking an entry copies
it into the quote, so later changes in the library never touch existing quotes. A catalog item has one
currency. In a quote with another currency it is added without a price or cost; nothing is converted.
Catalog costs are as private as those in quotes and disappear with **Hide costs**.

## Sample data

"Explore with sample data" is offered while there are no quotes. The samples have numbers of their own
(`SAMPLE-2026-001`), so yours still start at 001, and your settings stay as they are. Lists and
overview include them, and a strip at the top says so.

"Clear sample data" deletes samples that are as they were added. Those you have edited, revised, given
another status or noted a payment for are listed and stay unless you tick them. Your own records are never touched.

## Quotes, revisions and backups

- **Drafts are editable, everything else is locked.** Once a quote is marked as sent, changes need a
  new revision (`TKL-2026-001-R2`). Earlier revisions stay as read-only history.
- **Statuses:** draft, sent, approved, rejected. "Expired" is derived from the validity date of sent
  quotes, not stored.
- **Numbers** restart at 001 every year and are never reused, even after a quote is deleted.
- **Backups** are versioned JSON files that hold the whole workspace or a single quote. An import is
  validated and previewed first, and saved completely or not at all. Conflicting quotes are skipped
  unless you choose to copy or replace them.

**Comparing revisions** lists added, removed and changed lines, payments and milestones, texts, and the
difference of every total. Lines are matched by identity, so a renamed line counts as changed, not as
removed and added. The comparison is made from the client's view of the quote and never contains costs,
so the page can be shown to a client.

**The overview** counts every quote once, by its latest revision that is not a draft. Amounts exclude VAT
and are added up per currency, never converted. The acceptance rate is approved ÷ (approved + rejected).
The profit of approved quotes disappears with **Hide costs**.

**The negotiation desk** opens from "Summary & Margin" in a draft, or from a quote that was sent or rejected.
Move the discount or enter the amount the client wants, and see the new totals, profit and margin next to
your red line: the lowest margin you accept, 20% unless you change it. Instead of a discount, it suggests up
to three included lines to make optional, with the profit each suggestion leaves. The suggestions compare
amounts only; whether the work makes sense without a line is for you to judge. Where costs are missing, the
desk says "at most" instead of giving a break-even point. Applying something is one undo step in a draft, and
opens a new revision otherwise. While costs are hidden, the desk is not there.

**The presentation** opens from "Export / Share". It is drawn from the client's view of the quote, in the
quote's language, and adds up totals with the same code as the HTML file. Opening it also turns on **Hide
costs**, which stays on afterwards, in case your screen is still shared. A choice is kept only when you apply
it: as one undo step in a draft, or as a new revision of a locked quote. An older revision can only be shown.

**The project calendar** in the overview has approved projects as solid bars and pending ones as dashed bars.
Choose a pending quote to see the weeks in which it has days in common with approved projects. It compares
dates only and knows nothing about workload. Quotes without a start date or milestones are listed below it.

**Following up:** a sent quote is pointed out in the list and the overview once it has waited 3 days for a
reply or expires within 3 days, unless you have started a new revision of it. This is derived from its
dates; Kalem does not record whether you wrote. The message is in the language of the quote, and you copy
it or open it in your email app. Kalem sends nothing itself.

**The calendar file** (`.ics`) can hold the follow-up day, the last valid day and the payment days as
all-day events. Amounts are left out unless you ask for them. Payments whose date is not known yet are
named and left out. Events keep their identity across revisions, so calendars that support this update them
on a second import instead of adding them twice. The tests read the file back with an independent parser,
[ical.js](https://github.com/kewisch/ical.js); importing it into real calendar apps is not tested. Some calendars ignore the reminder in the file and use
their own.

Quotes live in the IndexedDB of one browser profile. Clearing site data deletes them, so keep backups. **A
reminder** appears after a week of work without a backup, and again 30 days after the last one. "Not now"
puts it off for a week, and sample data alone never causes it. Kalem knows only that it handed a file to the
browser, not whether you kept it.

**Upgrading from 1.x:** quotes and backups of version 1 open without changes. There is no way back:
version 1 cannot open data or backups of later versions, so take a backup before you upgrade.

**Upgrading from 2.x:** quotes and backups open without changes, and the next paragraph applies, too.

**Upgrading from 3.x:** quotes, backups and the reply codes of files you have already sent keep working, and
quotes without packages or bank details give the same PDF as before. There is no way back: version 3 cannot
open data or backups of version 4, so take a backup before you upgrade.

**Upgrading from 4.x:** quotes, clients, payments, backups and the reply codes of files you have already
sent keep working, and quotes without a signature give the same PDF as before. **There is no way back:**
version 4 cannot open data or backups of version 5, so take a backup before you upgrade.

**Hosting your own copy:** serve it over HTTPS (or `localhost`). On plain HTTP, browsers withhold functions
that Kalem needs to create quotes and HTML files.

## Project structure

```
src/
  domain/    Pure TypeScript: data model, pricing, margin, schedule, revisions, templates, backups,
             packages, payments, scorecard, coach, client history, reports, CSV
  storage/   IndexedDB repository; every change is one transaction
  document/  The A4 document: content, page breaks, preview and print
  client-html/  The HTML file for clients and the script inside it
  features/  Workspace state and the screens: quotes, editor, library, profile, backup, settings,
             comparison, overview, follow-up, negotiation, presentation, payments, scorecard,
             hourly rate, coach, client pages, reports, command palette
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
- [x] Version 2: library, own templates, three designs, HTML file for clients, revision comparison,
      overview
- [x] Version 2.1: new look, sample data, compact lines, map of the quote, style bar, clearer guidance
- [x] Version 3: reply codes, follow-ups with a calendar file, negotiation desk, presentation, project
      calendar
- [x] Version 4: packages, payments and payment summary, project scorecard, hourly rate, quote coach
- [x] Version 5 (final): client pages, reports as CSV files, signature or stamp, command palette, backup
      reminder

Version 5 completes the plan; no further versions are planned.

## License

[MIT](LICENSE)

The app is set in [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), which is bundled
under the [SIL Open Font License 1.1](public/licenses/plus-jakarta-sans.txt).
