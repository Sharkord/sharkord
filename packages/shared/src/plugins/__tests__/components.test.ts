import { describe, expect, test } from 'bun:test';
import {
  parsePluginBackground,
  parsePluginLinkPreviews,
  parsePluginMenuItems,
  parsePluginMessageRenderers,
  parsePluginPages,
  parsePluginSlots,
  parsePluginTabs,
  PluginSlot
} from '../components';

const Component = () => null;

// memo, forwardRef and lazy all return objects rather than functions, and this
// codebase writes every component as memo(...), so they have to be accepted
const MEMO_LIKE = { $$typeof: Symbol.for('react.memo'), type: Component };

test('link previews accept unique providers with callable matchers and components', () => {
  const provider = { id: 'docs', matches: () => true, component: Component };

  expect(
    parsePluginLinkPreviews([
      { ...provider, component: null },
      { ...provider, matches: true },
      { ...provider, id: ' ' },
      provider,
      provider
    ])
  ).toEqual([provider]);
});

test('message renderers keep valid entries in order and reject duplicate or unusable rules', () => {
  const text = {
    id: 'key',
    type: 'text',
    pattern: /ABC/g,
    component: Component
  };
  const link = {
    id: 'url',
    type: 'link',
    matches: () => true,
    component: MEMO_LIKE
  };

  const parsed = parsePluginMessageRenderers([
    null,
    { ...text, pattern: /ABC/ },
    { ...link, matches: true },
    { ...text, component: null },
    { ...link, id: ' ' },
    text,
    { ...link, id: 'key' },
    link
  ]);

  expect<unknown>(parsed).toEqual([text, link]);
});

describe('parsePluginBackground', () => {
  test('accepts a single component including memo wrappers', () => {
    expect(parsePluginBackground(Component)).toBe(Component);
    expect<unknown>(parsePluginBackground(MEMO_LIKE)).toBe(MEMO_LIKE);
  });

  test('ignores a missing or invalid export', () => {
    for (const value of [undefined, null, {}, 'invalid', [Component]]) {
      expect(parsePluginBackground(value)).toBeUndefined();
    }
  });
});

describe('parsePluginSlots', () => {
  test('should collect every export under its slot', () => {
    const renderer = {
      id: 'mention',
      type: 'text',
      pattern: /@\w+/g,
      component: Component
    };
    const preview = { id: 'docs', matches: () => true, component: Component };
    const menuItem = { id: 'copy', label: 'Copy', onSelect: () => {} };

    const slots: Record<string, unknown> = parsePluginSlots({
      components: { [PluginSlot.HOME_SCREEN]: [Component] },
      contextMenus: { [PluginSlot.MESSAGE_CONTEXT_MENU]: [menuItem] },
      messageRenderers: [renderer],
      linkPreviews: [preview],
      Background: Component
    });

    expect(slots).toEqual({
      [PluginSlot.HOME_SCREEN]: [Component],
      [PluginSlot.MESSAGE_CONTEXT_MENU]: [menuItem],
      [PluginSlot.MESSAGE_RENDERER]: [renderer],
      [PluginSlot.LINK_PREVIEW]: [preview],
      [PluginSlot.BACKGROUND]: [Component]
    });
  });

  test('should only read menus from contextMenus and renderers from their exports', () => {
    expect(
      parsePluginSlots({
        components: {
          [PluginSlot.MESSAGE_CONTEXT_MENU]: [Component],
          [PluginSlot.MESSAGE_RENDERER]: [Component],
          [PluginSlot.BACKGROUND]: [Component]
        }
      })
    ).toEqual({});
  });

  test('should leave out empty and missing exports', () => {
    expect(
      parsePluginSlots({ components: { [PluginSlot.HOME_SCREEN]: [] } })
    ).toEqual({});
    expect(parsePluginSlots({})).toEqual({});
  });
});

describe('parsePluginTabs', () => {
  test('should keep well formed tabs in the order given', () => {
    const tabs = parsePluginTabs([
      { id: 'dashboard', label: 'Dashboard', component: Component },
      { id: 'feeds', label: 'Feeds', component: Component }
    ]);

    expect(tabs.map((tab) => tab.id)).toEqual(['dashboard', 'feeds']);
  });

  // the tabs come from a plugin's own bundle, so anything malformed is dropped
  // rather than allowed to break the whole view
  test('should drop entries that are not a usable tab', () => {
    expect(
      parsePluginTabs([
        { id: 'ok', label: 'Ok', component: Component },
        { id: 'no-component', label: 'Nope' },
        { id: '', label: 'Empty id', component: Component },
        { id: 'no-label', label: '', component: Component },
        { id: 'not-a-function', label: 'Nope', component: 'oops' },
        null,
        'nonsense'
      ])
    ).toHaveLength(1);
  });

  test('should accept a component that is not a plain function', () => {
    const tabs = parsePluginTabs([
      { id: 'memoed', label: 'Memoed', component: MEMO_LIKE }
    ]);

    expect(tabs).toHaveLength(1);
  });

  test('should still refuse an object that is not a component', () => {
    expect(
      parsePluginTabs([
        { id: 'nope', label: 'Nope', component: { not: 'a component' } }
      ])
    ).toEqual([]);
  });

  test('should refuse a tab that would shadow a built in one', () => {
    const tabs = parsePluginTabs([
      { id: 'settings', label: 'My Settings', component: Component },
      { id: 'logs', label: 'My Logs', component: Component },
      { id: 'commands', label: 'My Commands', component: Component },
      { id: 'mine', label: 'Mine', component: Component }
    ]);

    expect(tabs.map((tab) => tab.id)).toEqual(['mine']);
  });

  test('should keep only the first tab claiming an id', () => {
    const tabs = parsePluginTabs([
      { id: 'dup', label: 'First', component: Component },
      { id: 'dup', label: 'Second', component: Component }
    ]);

    expect(tabs).toHaveLength(1);
    expect(tabs[0]!.label).toBe('First');
  });

  test('should return nothing when the export is missing or wrong', () => {
    expect(parsePluginTabs(undefined)).toEqual([]);
    expect(parsePluginTabs({ id: 'not-an-array' })).toEqual([]);
  });
});

describe('parsePluginPages', () => {
  test('should keep well formed pages in the order given', () => {
    const pages = parsePluginPages([
      { id: 'supporters', label: 'Supporters <3', component: Component },
      { id: 'stats', label: 'Stats', component: MEMO_LIKE }
    ]);

    expect(pages.map((page) => page.id)).toEqual(['supporters', 'stats']);
  });

  // tab ids are reserved because of the built-in tabs, pages have none
  test('should accept ids that are reserved for tabs', () => {
    const pages = parsePluginPages([
      { id: 'settings', label: 'Settings', component: Component }
    ]);

    expect(pages).toHaveLength(1);
  });

  test('should drop malformed pages and repeated ids', () => {
    const pages = parsePluginPages([
      { id: 'a', label: 'A', component: Component },
      { id: 'a', label: 'Again', component: Component },
      { id: 'b', label: '', component: Component },
      { id: 'c', label: 'C' },
      null
    ]);

    expect(pages.map((page) => page.label)).toEqual(['A']);
  });

  test('should keep a url or a component as the icon', () => {
    const [url, component] = parsePluginPages([
      {
        id: 'a',
        label: 'A',
        component: Component,
        icon: 'data:image/png;base64,x'
      },
      { id: 'b', label: 'B', component: Component, icon: MEMO_LIKE }
    ]);

    expect(url?.icon).toBe('data:image/png;base64,x');
    expect(component?.icon as unknown).toBe(MEMO_LIKE);
  });

  test('should keep a page with a bad icon, without the icon', () => {
    const pages = parsePluginPages([
      { id: 'a', label: 'A', component: Component, icon: 42 },
      { id: 'b', label: 'B', component: Component, icon: '' }
    ]);

    expect(pages.map((page) => page.icon)).toEqual([undefined, undefined]);
  });

  test('should return nothing for an export that is not an array', () => {
    expect(parsePluginPages(undefined)).toEqual([]);
    expect(parsePluginPages({ id: 'nope' })).toEqual([]);
  });
});

test('menu items reject malformed entries and keep the first valid id', () => {
  const item = {
    id: 'save',
    label: 'Save',
    onSelect: () => undefined,
    visible: () => true,
    disabled: false,
    icon: Component
  };

  const dynamic = { ...item, label: () => 'Remove' };

  expect(parsePluginMenuItems([dynamic])).toEqual([dynamic]);
  expect(parsePluginMenuItems(null)).toEqual([]);

  expect(
    parsePluginMenuItems([
      null,
      { ...item, id: ' ' },
      { ...item, label: '' },
      { ...item, label: 123 },
      { ...item, onSelect: 1 },
      { ...item, visible: true },
      { ...item, disabled: 1 },
      { ...item, icon: 'invalid' },
      item,
      { ...item, label: 'Duplicate' }
    ])
  ).toEqual([item]);
});
