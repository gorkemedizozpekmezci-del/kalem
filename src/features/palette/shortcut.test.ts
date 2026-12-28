import { expect, it } from 'vitest';
import { isPaletteShortcut } from './shortcut';

const press = (keys: Partial<Parameters<typeof isPaletteShortcut>[0]>) => ({
  ...{ key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
  ...keys,
});

it('is Ctrl+K, but only Cmd+K on a Mac', () => {
  expect(isPaletteShortcut(press({ ctrlKey: true }), false)).toBe(true);
  expect(isPaletteShortcut(press({ ctrlKey: true, key: 'K' }), false)).toBe(true);
  expect(isPaletteShortcut(press({ metaKey: true }), false)).toBe(false);
  expect(isPaletteShortcut(press({ metaKey: true }), true)).toBe(true);
  expect(isPaletteShortcut(press({ ctrlKey: true }), true)).toBe(false);
});

it('is not a key alone or with others', () => {
  for (const onApple of [false, true]) {
    const main = onApple ? { metaKey: true } : { ctrlKey: true };
    expect(isPaletteShortcut(press({}), onApple)).toBe(false);
    expect(isPaletteShortcut(press({ ...main, key: 'j' }), onApple)).toBe(false);
    expect(isPaletteShortcut(press({ ...main, shiftKey: true }), onApple)).toBe(false);
    expect(isPaletteShortcut(press({ ...main, altKey: true }), onApple)).toBe(false);
    expect(isPaletteShortcut(press({ ctrlKey: true, metaKey: true }), onApple)).toBe(false);
  }
});
