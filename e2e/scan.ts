import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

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
