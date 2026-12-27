import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Looks for violations of WCAG 2.2 AA. By default, axe opens a second page for every scan and carries
 * all details there, also of what is fine. That is only of use for frames of other origins, which do
 * not exist here, and took two thirds of the time.
 */
export const scan = (page: Page, moreTags: string[] = []) =>
  new AxeBuilder({ page })
    .setLegacyMode()
    .options({ resultTypes: ['violations'] })
    .withTags([...WCAG_AA, ...moreTags]);

/** `within` limits the scan, for a panel that covers a part of the page. */
export async function expectAccessible(page: Page, state: string, within = 'html') {
  const { violations } = await scan(page)
    .include(within)
    // Faint by design. The status is also shown as text in the top bar.
    .exclude('.doc-draft')
    // Invisible copies of the preview, hidden from assistive technology.
    .exclude('.doc-measure')
    .exclude('.doc-print')
    .analyze();
  const found = violations.map(({ id, nodes }) => ({
    id,
    nodes: nodes.slice(0, 3).map(({ target, failureSummary }) => ({ target, failureSummary })),
  }));
  expect.soft(found, state).toEqual([]);
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
