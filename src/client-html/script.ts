/** Runs inside the file that clients open. Text only ever goes in through `textContent`. */
import { createFormat } from '../i18n/format';
import { calculate, initialTier, summaryText, totalRows, type FileData } from './choice';

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
const data = JSON.parse(find('#quote')?.textContent ?? '') as FileData;
const { formatMoney } = createFormat(data.language);
const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-option]')];
const tiers = [...document.querySelectorAll<HTMLInputElement>('[data-tier]')];
const decisions = [...document.querySelectorAll<HTMLInputElement>('[data-decision]')];
const summary = document.querySelector<HTMLTextAreaElement>('[data-summary]');
const copyStatus = find('[data-copy-status]');

function element(tag: string, ...children: (Node | string)[]) {
  const created = document.createElement(tag);
  created.append(...children);
  return created;
}

function decision() {
  const value = decisions.find((radio) => radio.checked)?.value;
  return value === 'accept' || value === 'change' ? value : null;
}

function update() {
  const chosen = new Set(
    boxes.filter((box) => box.checked).map((box) => Number(box.dataset['option'])),
  );
  const checked = tiers.findIndex((radio) => radio.checked);
  const tier = checked < 0 ? initialTier(data) : checked;
  for (const part of document.querySelectorAll<HTMLElement>('[data-in]')) {
    part.hidden = !part.dataset['in']?.split(' ').includes(String(tier));
  }
  document.querySelectorAll('[data-tier-payable]').forEach((payable, index) => {
    payable.textContent = formatMoney(calculate(data, chosen, index).payable, data.currency);
  });
  const outcome = calculate(data, chosen, tier);
  find('[data-totals]')?.replaceChildren(
    ...totalRows(data, outcome, tier).map(({ label, value }) =>
      element('div', element('dt', label), element('dd', value)),
    ),
  );
  document.querySelectorAll('[data-payment]').forEach((payment, index) => {
    payment.textContent = formatMoney(outcome.payments[index] ?? 0, data.currency);
  });
  const payable = find('[data-payable]');
  if (payable) payable.textContent = formatMoney(outcome.payable, data.currency);
  if (summary) summary.value = summaryText(data, chosen, decision(), tier);
  if (copyStatus) copyStatus.textContent = '';
}

/** A file opened from disk may not be allowed to use the clipboard, hence the two fallbacks. */
async function copy(field: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    field.focus();
    field.select();
    try {
      // Outdated, but the only other way there is.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      return document.execCommand('copy');
    } catch {
      return false; // Some previews inside other programs do not allow it at all.
    }
  }
}

for (const control of [...tiers, ...boxes, ...decisions]) {
  control.disabled = false;
  control.addEventListener('change', update);
}
for (const control of document.querySelectorAll<HTMLElement>(
  '[data-print], [data-copy], [data-bar], [data-answer]',
)) {
  control.hidden = false;
}
// Not `noscript`: browsers leave that out when something else, such as an extension, blocks scripts.
document.querySelectorAll('[data-no-script]').forEach((note) => {
  note.remove();
});
find('[data-print]')?.addEventListener('click', () => {
  window.print();
});
find('[data-copy]')?.addEventListener('click', () => {
  if (!summary || !copyStatus) return;
  // Without a decision the text would have no code, which nobody would notice before it is sent.
  if (decisions[0] && decision() === null) {
    copyStatus.textContent = data.labels['file.reply.missing'];
    decisions[0].focus();
    return;
  }
  void copy(summary).then((isCopied) => {
    const done = decisions[0] ? 'file.reply.copied' : 'file.copied';
    copyStatus.textContent = data.labels[isCopied ? done : 'file.copyFailed'];
  });
});
// Browsers may bring back earlier check marks, also when returning to the page.
window.addEventListener('pageshow', update);
