/**
 * Writes the quote as one HTML file that works without a network, for the client to open.
 *
 * It only ever sees a `ClientQuote`. Everything is readable without the script, which adds the
 * choice of optional lines. The content security policy allows this one script and style by their
 * hashes, and nothing from any network.
 */
import clientScript from 'virtual:client-script';
import type { ClientLine, ClientQuote } from '../domain/client-quote';
import { sum } from '../domain/money';
import { formatQuoteNumber } from '../domain/numbering';
import { fingerprintOf } from '../domain/reply-code';
import { readableAccent } from '../document/color';
import { formatDue, formatPeriod, isFilled, partyLines } from '../document/text';
import { createI18n, type I18n } from '../i18n';
import {
  calculate,
  initialChoice,
  LABEL_KEYS,
  summaryText,
  totalRows,
  type FileData,
} from './choice';
import { html, safeJson, SafeHtml } from './html';
import styles from './style.css?raw';

export function toFileData(
  quote: ClientQuote,
  { t }: I18n,
  fingerprint: string | null = null,
): FileData {
  const titles = new Map(optionsOf(quote).map(({ line }) => [line.id, line.title]));
  const title = (text: string) => (isFilled(text) ? text : t('doc.untitledItem'));
  return {
    language: quote.language,
    currency: quote.currency,
    number: formatQuoteNumber(quote),
    title: isFilled(quote.title) ? quote.title : t('doc.untitled'),
    isDraft: quote.isDraft,
    fingerprint,
    lines: quote.basis.lines.map((line) => ({
      net: line.net,
      taxRateBps: line.taxRateBps,
      option: line.isOptional
        ? { title: title(titles.get(line.id) ?? ''), isSelected: line.isSelected }
        : null,
    })),
    discount: quote.basis.discount,
    withholding: {
      enabled: quote.totals.withholding !== null,
      rateBps: quote.totals.withholding?.rateBps ?? 0,
    },
    shares: quote.paymentStages.map((stage) => stage.shareBps),
    labels: Object.fromEntries(LABEL_KEYS.map((key) => [key, t(key)])) as FileData['labels'],
  };
}

/** Optional lines in document order, whether they are selected or not. */
export function optionsOf(quote: ClientQuote) {
  const lines = new Map([
    ...quote.sections.flatMap((section) =>
      section.lines.map((line) => [line.id, { line, sectionTitle: section.title }] as const),
    ),
    ...quote.optionalLines.map(
      (line) => [line.id, { line, sectionTitle: line.sectionTitle }] as const,
    ),
  ]);
  return quote.basis.lines.flatMap(({ id, isOptional, isSelected }, index) => {
    const entry = isOptional ? lines.get(id) : undefined;
    return entry ? [{ ...entry, index, isSelected }] : [];
  });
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
  const options = optionsOf(quote);
  const optionIds = new Set(options.map(({ line }) => line.id));
  const sections = quote.sections
    .map((section) => ({
      ...section,
      lines: section.lines.filter((line) => !optionIds.has(line.id)),
    }))
    .filter((section) => section.lines.length > 0);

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
  const block = (title: string, content: SafeHtml, note?: string) =>
    html` <section>
      <h2>${title}</h2>
      ${note !== undefined && html`<p class="note">${note}</p>`} ${content}
    </section>`;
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
        sections.length > 0 &&
        block(
          t('doc.items'),
          html`${sections.map(
            (section) =>
              html` ${isFilled(section.title) && html`<h3>${section.title}</h3>`}
                <ul class="lines">
                  ${section.lines.map(
                    (line) =>
                      html` <li>
                        <p class="row">
                          <span>${titleOf(line)}</span>
                          <span class="amount">${money(line.net)}</span>
                        </p>
                        ${facts(line)} ${text(line.description, 'text muted')}
                      </li>`,
                  )}
                </ul>
                ${
                  sections.length > 1 &&
                  html`<p class="row subtotal">
                    <span>${t('doc.sectionTotal')}</span>
                    <span class="amount">${money(sum(section.lines.map((line) => line.net)))}</span>
                  </p>`
                }`,
          )}`,
          t('file.exclTax'),
        )
      }
      ${
        options.length > 0 &&
        block(
          t('doc.optional'),
          html` <p class="note" data-no-script>${t('file.noScript')}</p>
            <ul class="lines options">
              ${options.map(
                ({ line, sectionTitle, index, isSelected }) =>
                  html` <li>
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
                  </li>`,
              )}
            </ul>`,
          t('file.options.note'),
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
      ${isFilled(quote.notes) && block(t('doc.notes'), html`${text(quote.notes, 'text')}`)}
      ${isFilled(quote.terms) && block(t('doc.terms'), html`${text(quote.terms, 'text')}`)}
      ${
        (canReply || options.length > 0) &&
        html` <section class="reply">
          <h2 id="summary-title">${t(canReply ? 'file.reply' : 'file.summary')}</h2>
          <p class="note" id="summary-note">
            ${t(canReply ? 'file.reply.note' : 'file.summary.note')}
          </p>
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
      options.length > 0 &&
      html` <div class="bar" data-bar hidden>
        <p role="status">
          <span>${rows.at(-1)?.label}</span> <strong data-payable>${rows.at(-1)?.value}</strong>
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
