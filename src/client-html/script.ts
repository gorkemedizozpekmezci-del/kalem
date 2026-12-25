/** Runs inside the file that clients open. Text only ever goes in through `textContent`. */
import { createFormat } from '../i18n/format';
import { calculate, summaryText, totalRows, type FileData } from './choice';

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
const data = JSON.parse(find('#quote')?.textContent ?? '') as FileData;
const { formatMoney } = createFormat(data.language);
const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-option]')];
const summary = document.querySelector<HTMLTextAreaElement>('[data-summary]');
const copyStatus = find('[data-copy-status]');

function element(tag: string, ...children: (Node | string)[]) {
  const created = document.createElement(tag);
  created.append(...children);
  return created;
}

function update() {
  const chosen = new Set(
    boxes.filter((box) => box.checked).map((box) => Number(box.dataset['option'])),
  );
  const outcome = calculate(data, chosen);
  find('[data-totals]')?.replaceChildren(
    ...totalRows(data, outcome).map(({ label, value }) =>
      element('div', element('dt', label), element('dd', value)),
    ),
  );
  document.querySelectorAll('[data-payment]').forEach((payment, index) => {
    payment.textContent = formatMoney(outcome.payments[index] ?? 0, data.currency);
  });
  const payable = find('[data-payable]');
  if (payable) payable.textContent = formatMoney(outcome.payable, data.currency);
  if (summary) summary.value = summaryText(data, chosen);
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

for (const box of boxes) {
  box.disabled = false;
  box.addEventListener('change', update);
}
for (const control of document.querySelectorAll<HTMLElement>(
  '[data-print], [data-copy], [data-bar]',
)) {
  control.hidden = false;
}
// Not `noscript`: browsers leave that out when something else, such as an extension, blocks scripts.
find('[data-no-script]')?.remove();
find('[data-print]')?.addEventListener('click', () => {
  window.print();
});
find('[data-copy]')?.addEventListener('click', () => {
  if (!summary) return;
  void copy(summary).then((isCopied) => {
    if (copyStatus) {
      copyStatus.textContent = data.labels[isCopied ? 'file.copied' : 'file.copyFailed'];
    }
  });
});
// Browsers may bring back earlier check marks, also when returning to the page.
window.addEventListener('pageshow', update);
