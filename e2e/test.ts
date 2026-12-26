import { test as base, type Locator } from '@playwright/test';

/**
 * WebKit shares the clipboard of the computer, also without a window. Its tests get one of their own,
 * so that they neither read nor replace what somebody has copied.
 */
export const test = base.extend<{ ownClipboard: undefined }>({
  ownClipboard: [
    async ({ context, browserName }, use) => {
      if (browserName === 'webkit') {
        await context.addInitScript(() => {
          let copied = '';
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
              writeText: (text: string) => {
                copied = text;
                return Promise.resolve();
              },
              readText: () => Promise.resolve(copied),
            },
          });
        });
      }
      await use(undefined);
    },
    { auto: true },
  ],
});

/** Replaces the text of a field with what was copied on this page. */
export async function paste(field: Locator) {
  await field.fill('');
  if (field.page().context().browser()?.browserType().name() === 'webkit') {
    await field.fill(await field.page().evaluate(() => navigator.clipboard.readText()));
  } else {
    await field.press('ControlOrMeta+V');
  }
}
