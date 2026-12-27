/**
 * Writes the quote as one HTML file that works without a network, for the client to open.
 *
 * It only ever sees a `ClientQuote`. Everything is readable without the script, which adds the
 * choice of a package and of optional lines. The content security policy allows this one script and
 * style by their hashes, and nothing from any network.
 */
import clientScript from 'virtual:client-script';
import type { ClientLine, ClientQuote } from '../domain/client-quote';
import { sum } from '../domain/money';
import { formatQuoteNumber } from '../domain/numbering';
import { fingerprintOf } from '../domain/reply-code';
import { readableAccent } from '../document/color';
import {
  bankRows,
  formatDue,
  formatPeriod,
  isFilled,
  packageName,
  partyLines,
} from '../document/text';
import { createI18n, type I18n } from '../i18n';
import {
  calculate,
  initialChoice,
  initialTier,
  LABEL_KEYS,
  summaryText,
  totalRows,
  type FileData,
} from './choice';
import { html, safeJson, SafeHtml } from './html';
import { isOfferedIn, offeredLines, scopeSections, type OfferedLine } from './offer';
import styles from './style.css?raw';

export function toFileData(
  quote: ClientQuote,
  i18n: I18n,
  fingerprint: string | null = null,
): FileData {
  const { t } = i18n;
  const { packages } = quote;
  const title = (text: string) => (isFilled(text) ? text : t('doc.untitledItem'));
  return {
    language: quote.language,
    currency: quote.currency,
    number: formatQuoteNumber(quote),
    title: isFilled(quote.title) ? quote.title : t('doc.untitled'),
    isDraft: quote.isDraft,
    fingerprint,
    lines: offeredLines(quote).map(({ line, isOptional, isSelected, tiers }) => ({
      net: line.net,
      taxRateBps: line.taxRateBps,
      tiers,
      option: isOptional ? { title: title(line.title), isSelected } : null,
    })),
    packages: packages && {
      names: packages.tiers.map((tier) => packageName(tier, i18n)),
      initial: packages.tiers.findIndex(({ id }) => id === packages.active.id),
    },
    discount: quote.basis.discount,
    withholding: {
      enabled: quote.totals.withholding !== null,
      rateBps: quote.totals.withholding?.rateBps ?? 0,
    },
    shares: quote.paymentStages.map((stage) => stage.shareBps),
    labels: Object.fromEntries(LABEL_KEYS.map((key) => [key, t(key)])) as FileData['labels'],
  };
}

export function renderBody(quote: ClientQuote, data: FileData, i18n: I18n): SafeHtml {
  const { t, formatDate, formatMoney, formatQuantity, formatRate } = i18n;
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const { sender, client, brand, timeline } = quote;
  const senderName = sender.company || sender.name;
  const chosen = initialChoice(data);
  const canReply = data.fingerprint !== null;
  const outcome = calculate(data, chosen);
  const rows = totalRows(data, outcome);
  const lines = offeredLines(quote);
  const options = lines.filter(({ isOptional }) => isOptional);
  const sections = scopeSections(lines);

  // Whatever depends on the package is written once for all of them. Without the script, only what
  // belongs to the one that the author suggests can be seen, and that is a complete quote.
  const names = data.packages?.names ?? null;
  const active = initialTier(data);
  /** The attributes of an element that is only there in some of the packages. */
  const visibleIn = (isShown: (tier: number) => boolean) => {
    if (!names) return null;
    const shown = [...names.keys()].filter(isShown);
    if (shown.length === names.length) return null;
    return html` data-in="${shown.join(' ')}"${active !== null && !shown.includes(active) && html` hidden`}`;
  };
  const inAnyOf = (some: readonly OfferedLine[]) => (tier: number) =>
    some.some((entry) => isOfferedIn(entry, tier));
  const chosenName = names?.map(
    (name, index) => html`<span${visibleIn((tier) => tier === index)}>${name}</span>`,
  );
  const others = names ? lines.filter(({ tiers }) => tiers?.length !== names.length) : [];
  const canChoose = options.length > 0 || names !== null;
  const noScript = html`<p class="note" data-no-script>${t('file.noScript')}</p>`;

  const text = (value: string, className: string) =>
    isFilled(value) && html`<p class="${className}">${value.trimEnd()}</p>`;
  const titleOf = (line: ClientLine) => (isFilled(line.title) ? line.title : t('doc.untitledItem'));
  const facts = (line: ClientLine) =>
    html` <p class="facts">
      ${formatQuantity(line.quantityMilli, line.unit)} × ${money(line.unitPrice)} ·
      ${t('doc.tax', { rate: formatRate(line.taxRateBps) })}
      ${
        line.discount > 0 &&
        html`·
        ${
          line.discountRateBps === null
            ? t('doc.discount')
            : t('doc.discountRate', { rate: formatRate(line.discountRateBps) })
        }:
        ${money(-line.discount)}`
      }
    </p>`;
  const block = (
    title: string | SafeHtml,
    content: SafeHtml,
    note?: string | SafeHtml,
    attributes: SafeHtml | null = null,
  ) =>
    html` <section${attributes}>
      <h2>${title}</h2>
      ${note !== undefined && html`<p class="note">${note}</p>`} ${content}
    </section>`;
  /** Of what every package has in this section. The options are not part of it. */
  const subtotals = (own: readonly OfferedLine[]) => {
    const subtotal = (tier: number | null) =>
      html`<p class="row subtotal" ${tier !== null && visibleIn((other) => other === tier)}>
        <span>${t('doc.sectionTotal')}</span>
        <span class="amount"
          >${money(sum(own.filter((entry) => isOfferedIn(entry, tier)).map(({ line }) => line.net)))}</span
        >
      </p>`;
    return names ? [...names.keys()].map(subtotal) : subtotal(null);
  };
  const parties = [
    { label: t('doc.sender'), lines: partyLines(sender, i18n) },
    { label: t('doc.client'), lines: partyLines(client, i18n) },
  ].filter(({ lines }) => lines.length > 0);

  return html` <main>
      ${
        quote.isDraft &&
        html`<p class="draft"><strong>${t('doc.draft')}</strong> ${t('file.draft')}</p>`
      }
      <header>
        <div class="brand">
          ${
            brand.logoDataUrl === null
              ? html`<p class="wordmark">${senderName}</p>`
              : html`<img src="${brand.logoDataUrl}" alt="${senderName}" />`
          }
          <button type="button" data-print hidden>${t('file.print')}</button>
        </div>
        <h1>${data.title}</h1>
        <dl class="meta">
          <div>
            <dt>${t('doc.number')}</dt>
            <dd>${data.number}</dd>
          </div>
          <div>
            <dt>${t('doc.issueDate')}</dt>
            <dd>${formatDate(quote.issueDate)}</dd>
          </div>
          <div>
            <dt>${t('doc.validUntil')}</dt>
            <dd>${formatDate(quote.validUntil)}</dd>
          </div>
        </dl>
      </header>
      ${
        parties.length > 0 &&
        html`<div class="parties">
          ${parties.map(
            ({ label, lines }) =>
              html` <div>
                <h2>${label}</h2>
                ${lines.map((line) => html`<p>${line}</p>`)}
              </div>`,
          )}
        </div>`
      }
      ${
        quote.packages &&
        names &&
        block(
          t('doc.packages'),
          html` ${noScript}
            <div class="tiers" role="radiogroup" aria-labelledby="packages-note">
              ${quote.packages.tiers.map(
                (tier, index) =>
                  html` <label>
                    <input
                      type="radio"
                      name="package"
                      data-tier="${index}"
                      autocomplete="off"
                      disabled${index === active && html` checked`}
                    />
                    <span>
                      <strong>${names[index]}</strong>
                      ${
                        tier.isRecommended &&
                        html`<span class="mark">${t('doc.package.recommended')}</span>`
                      }
                      ${isFilled(tier.description) && html`<span class="text muted">${tier.description.trimEnd()}</span>`}
                    </span>
                    <span class="amount" data-tier-payable
                      >${money(calculate(data, chosen, index).payable)}</span
                    >
                  </label>`,
              )}
            </div>`,
          html`<span id="packages-note">${t('file.packages.note')}</span>`,
        )
      }
      ${
        sections.length > 0 &&
        block(
          chosenName ? html`${t('doc.items')}: ${chosenName}` : t('doc.items'),
          html`${sections.map(
            (section) =>
              html`<div${visibleIn(inAnyOf(section.lines))}>${isFilled(section.title) && html`<h3>${section.title}</h3>`}
                <ul class="lines">
                  ${section.lines.map(
                    ({ line, ...entry }) =>
                      html` <li${visibleIn((tier) => isOfferedIn({ line, ...entry }, tier))}>
                        <p class="row">
                          <span>${titleOf(line)}</span>
                          <span class="amount">${money(line.net)}</span>
                        </p>
                        ${facts(line)} ${text(line.description, 'text muted')}
                      </li>`,
                  )}
                </ul>
                ${sections.length > 1 && subtotals(section.lines)}</div>`,
          )}`,
          t('file.exclTax'),
          visibleIn(inAnyOf(sections.flatMap((section) => section.lines))),
        )
      }
      ${
        options.length > 0 &&
        block(
          t('doc.optional'),
          html` ${!names && noScript}
            <ul class="lines options">
              ${options.map((entry) => {
                const { line, sectionTitle, index, isSelected } = entry;
                return html` <li${visibleIn((tier) => isOfferedIn(entry, tier))}>
                    <label class="row">
                      <input
                        type="checkbox"
                        data-option="${index}"
                        autocomplete="off"
                        disabled${isSelected && html` checked`}
                      />
                      <span>${titleOf(line)}</span> <span class="amount">${money(line.net)}</span>
                    </label>
                    ${isFilled(sectionTitle) && html`<p class="facts">${sectionTitle}</p>`}
                    ${facts(line)} ${text(line.description, 'text muted')}
                  </li>`;
              })}
            </ul>`,
          t('file.options.note'),
          visibleIn(inAnyOf(options)),
        )
      }
      ${
        names &&
        others.length > 0 &&
        block(
          t('file.others'),
          html`<ul class="lines">
            ${others.map(
              (entry) =>
                html` <li${visibleIn((tier) => !isOfferedIn(entry, tier))}>
                  <p class="row">
                    <span>${titleOf(entry.line)}</span>
                    <span class="amount">${money(entry.line.net)}</span>
                  </p>
                  <p class="facts">
                    ${(entry.tiers ?? []).map((tier) => names[tier]).join(', ')}
                    ${entry.isOptional && html`· ${t('doc.package.optional')}`}
                  </p>
                </li>`,
            )}
          </ul>`,
          t('file.others.note'),
          visibleIn((tier) => others.some((entry) => !isOfferedIn(entry, tier))),
        )
      }
      ${
        data.lines.length > 0 &&
        block(
          t('file.totals'),
          html` <dl class="totals" data-totals>
            ${rows.map(
              ({ label, value }) =>
                html`<div>
                  <dt>${label}</dt>
                  <dd>${value}</dd>
                </div>`,
            )}
          </dl>`,
        )
      }
      ${
        quote.paymentStages.length > 0 &&
        block(
          t('doc.payment'),
          html` <ul class="lines">
            ${quote.paymentStages.map(
              (stage, index) =>
                html` <li>
                  <p class="row">
                    <span
                      >${
                        isFilled(stage.label) ? stage.label : t('doc.stage', { number: index + 1 })
                      }</span
                    >
                    <span class="amount" data-payment>${money(outcome.payments[index] ?? 0)}</span>
                  </p>
                  <p class="facts">${formatRate(stage.shareBps)} · ${formatDue(stage.due, i18n)}</p>
                </li>`,
            )}
          </ul>`,
        )
      }
      ${
        timeline.milestones.length > 0 &&
        block(
          t('doc.timeline'),
          html` <ol class="lines">
            ${timeline.milestones.map(
              (milestone) =>
                html` <li>
                  <p class="row">
                    <span
                      >${
                        isFilled(milestone.title) ? milestone.title : t('doc.untitledMilestone')
                      }</span
                    >
                    <span class="period">${formatPeriod(milestone, i18n)}</span>
                  </p>
                  ${text(milestone.description, 'text muted')}
                  ${
                    milestone.deliverables.length > 0 &&
                    html`<ul class="deliverables">
                      ${milestone.deliverables.map((deliverable) => html`<li>${deliverable}</li>`)}
                    </ul>`
                  }
                </li>`,
            )}
          </ol>`,
          timeline.skipWeekends ? t('doc.timeline.workingDays') : undefined,
        )
      }
      ${
        quote.bank &&
        block(
          t('doc.bank'),
          html`<dl class="bank">
            ${bankRows(quote.bank, i18n).map(
              ([label, value]) =>
                html`<div>
                  <dt>${label}</dt>
                  <dd>${value}</dd>
                </div>`,
            )}
          </dl>`,
        )
      }
      ${isFilled(quote.notes) && block(t('doc.notes'), html`${text(quote.notes, 'text')}`)}
      ${isFilled(quote.terms) && block(t('doc.terms'), html`${text(quote.terms, 'text')}`)}
      ${
        (canReply || canChoose) &&
        html` <section class="reply">
          <h2 id="summary-title">${t(canReply ? 'file.reply' : 'file.summary')}</h2>
          <p class="note" id="summary-note">
            ${t(canReply ? 'file.reply.note' : 'file.summary.note')}
          </p>
          ${chosenName && html`<p class="text"><strong>${t('file.package')}: ${chosenName}</strong></p>`}
          ${
            canReply &&
            html`<fieldset data-answer hidden>
              <legend>${t('file.reply.question')}</legend>
              ${(['accept', 'change'] as const).map(
                (decision) =>
                  html`<label>
                    <input
                      type="radio"
                      name="decision"
                      value="${decision}"
                      data-decision
                      autocomplete="off"
                      disabled
                    />
                    <span>${t(`file.reply.${decision}`)}</span>
                  </label>`,
              )}
              <p class="note">${t('file.reply.change.hint')}</p>
            </fieldset>`
          }
          <textarea
            readonly
            rows="12"
            data-summary
            aria-labelledby="summary-title"
            aria-describedby="summary-note"
          >
${summaryText(data, chosen)}</textarea>
          <div class="copy">
            <button type="button" class="primary" data-copy hidden>
              ${t(canReply ? 'file.reply.copy' : 'file.copy')}
            </button>
            <p role="status" data-copy-status></p>
          </div>
          ${canReply && html`<p class="note">${t('file.reply.signature')}</p>`}
        </section>`
      }
    </main>
    ${
      canChoose &&
      html` <div class="bar" data-bar hidden>
        <p role="status">
          <span>${chosenName && html`${chosenName} · `}${rows.at(-1)?.label}</span>
          <strong data-payable>${rows.at(-1)?.value}</strong>
        </p>
      </div>`
    }`;
}

async function sha256(content: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
}

/** Browsers read CR LF as LF, which would no longer match the hash. */
const unixLines = (content: string) => content.replace(/\r\n?/g, '\n');

/**
 * Not written as a template: code formatters change the space inside such templates, and every
 * character of the script and the style counts for the hash.
 */
const embed = (tag: 'script' | 'style', content: string, attributes = '') =>
  new SafeHtml(`<${tag}${attributes}>${content}</${tag}>`);

export async function createClientFile(quote: ClientQuote): Promise<string> {
  const i18n = createI18n(quote.language);
  const data = toFileData(quote, i18n, quote.isDraft ? null : await fingerprintOf(quote));
  const script = unixLines(clientScript);
  const style = unixLines(`:root{--accent:${readableAccent(quote.brand.accentColor)}}\n${styles}`);
  // Both are ours, so this can only be a mistake in the build; it must not produce a broken file.
  if (/<\/(script|style)|<!--/i.test(script + style))
    throw new Error('Script or style cannot be embedded');
  const policy = [
    "default-src 'none'",
    `script-src ${await sha256(script)}`,
    `style-src ${await sha256(style)}`,
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return html`<!doctype html>
    <html lang="${quote.language}">
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="Content-Security-Policy" content="${policy}" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <meta name="robots" content="noindex" />
        <title>${quote.isDraft && `${i18n.t('doc.draft')} · `}${data.number} · ${data.title}</title>
        ${embed('style', style)}
      </head>
      <body>
        ${renderBody(quote, data, i18n)}
        ${embed('script', safeJson(data).value, ' type="application/json" id="quote"')}
        ${embed('script', script)}
      </body>
    </html> `.value;
}
