import type { Page, WebSocketRoute } from '@playwright/test';
import type { TPluginStore } from '@sharkord/shared';
import { DisconnectCode, TestId } from '@sharkord/shared';
import { expect, loginAs, test } from './fixtures';
import { openChannel } from './helpers/channels';
import { withSecondClient } from './helpers/clients';
import { confirmDialog } from './helpers/dialogs';
import { dmItem, openDmPanel } from './helpers/dms';
import {
  clickMessageAction,
  messageByText,
  sendMessage
} from './helpers/messages';

declare const window: { __SHARKORD_STORE__: TPluginStore };

// the seed grants USE_PLUGINS to the moderator role alone, so testmoderator sees
// plugin UI and testuser does not. the owner sees everything either way
// tests here disable the plugin and revoke its capabilities for every user,
// and join the same call as the same user, so they cannot overlap
test.describe.configure({ mode: 'default' });

const OWNER = { identity: 'testowner', password: 'password123' };
const MODERATOR = { identity: 'testmoderator', password: 'password123' };
const PLAIN_USER = { identity: 'testuser', password: 'password123' };

const background = (page: Page) => page.locator('html[data-background-id]');
const topbarSlot = (page: Page) => page.getByTestId('e2e-plugin-topbar');
const chatActionSlot = (page: Page) =>
  page.getByTestId('e2e-plugin-chat-action');

const openUserSettings = (page: Page) =>
  page.getByTestId(TestId.USER_SETTINGS_TRIGGER).click();

const openPluginUserSettings = async (page: Page) => {
  await openUserSettings(page);
  await settingsEntry(page, 'E2E Plugin').click();
};

const storedNote = (page: Page) => page.getByTestId('e2e-plugin-note');

const settingsEntry = (page: Page, label: string) =>
  page.getByTestId(TestId.SETTINGS_SIDEBAR_ENTRY).filter({ hasText: label });

const openServerSettings = async (page: Page) => {
  await page.getByTestId(TestId.SERVER_MENU_TRIGGER).click();
  await page.getByTestId(TestId.SERVER_MENU_SERVER_SETTINGS).click();
};

const pluginToggle = (page: Page, name: string) =>
  page
    .getByTestId(TestId.INSTALLED_PLUGIN_ITEM)
    .filter({ hasText: name })
    .getByRole('switch');

const capabilityRow = (page: Page, label: string) =>
  page
    .getByTestId(TestId.PLUGIN_CAPABILITY_ROW)
    .filter({ has: page.getByText(label, { exact: true }) });

// tab labels are translated, so this keys on the tab's value instead
const pluginTab = (page: Page, tab: string) =>
  page.locator(`[data-tab="${tab}"]`);

test('renders a plugin component in a slot that is always on screen', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);

  await expect(topbarSlot(page)).toBeVisible();
});

// this slot only mounts with a channel open, unlike the topbar
test('renders a plugin component in the chat actions slot', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await expect(chatActionSlot(page)).toBeVisible();
});

// the store's selected channel is a guess: it is wrong in a thread, and says
// nothing about which message a row belongs to. the slot has to pass it
test('passes the channel to a chat actions component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await expect(page.getByTestId('e2e-plugin-chat-action-props')).toHaveText(
    'channel:1'
  );
});

test('passes the message to a message actions component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  // the actions row only exists while the message is hovered
  await page.getByTestId(TestId.MESSAGE_ITEM).first().hover();

  const action = page.getByTestId('e2e-plugin-message-action').first();

  await expect(action).toBeVisible();
  await expect(action).toHaveText(/^message:\d+ channel:1$/);
});

test('plugin queries search and page through another channel without navigating', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const result = await page.evaluate(async () => {
    const { actions, getState } = window.__SHARKORD_STORE__;
    const search = await actions.searchMessages('Mock message 150');
    const match = search.messages.find(
      ({ plainContent }) => plainContent === 'Mock message 150'
    );

    if (!match) throw new Error('Missing seeded search result');

    const message = await actions.getMessage(match.id);
    const latest = await actions.getMessages(message.channelId, { limit: 2 });
    const older = await actions.getMessages(message.channelId, {
      cursor: latest.nextCursor,
      limit: 2
    });
    const context = await actions.getMessages(message.channelId, {
      targetMessageId: message.id
    });
    const state = getState();

    return {
      selected: state.selectedChannelId,
      channel: message.channelId,
      content: message.content,
      latest: latest.messages.map(({ id }) => id),
      older: older.messages.map(({ id }) => id),
      found: context.messages.some(({ id }) => id === match.id),
      hasNewer: context.hasNewer
    };
  });

  expect(result.selected).toBe(1);
  expect(result.channel).not.toBe(result.selected);
  expect(result.content).toContain('Mock message 150');
  expect(result.latest).toHaveLength(2);
  expect(result.older).toHaveLength(2);
  expect(result.older).not.toContain(result.latest[1]);
  expect(result.found).toBe(true);
  expect(result.hasNewer).toBe(true);
});

test('plugin actions edit, react to, pin, unpin and delete a message', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const text = `plugin actions ${Date.now()}`;

  await sendMessage(page, text);

  const original = messageByText(page, text);
  const id = await original.getAttribute('data-message-id');
  const messageId = Number(id);
  const edited = `edited ${Date.now()}`;

  await page.evaluate(
    async ({ messageId, edited }) => {
      const { actions } = window.__SHARKORD_STORE__;

      await actions.editMessage(messageId, edited);
      await actions.toggleReaction(messageId, 'smile');
      await actions.setMessagePinned(messageId, true);
    },
    { messageId, edited }
  );

  const pinned = () =>
    page.evaluate((id) => {
      const state = window.__SHARKORD_STORE__.getState();

      return state.loadedPinnedMessages.find((message) => message.id === id);
    }, messageId);

  await expect(original).toHaveCount(0);
  await expect(messageByText(page, edited)).toBeVisible();
  await expect.poll(pinned).toMatchObject({ reactions: [{ emoji: 'smile' }] });

  const pins = await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    return actions.getPinnedMessages(1);
  });

  expect(pins).toContainEqual(expect.objectContaining({ id: messageId }));

  await page.evaluate(
    (id) => window.__SHARKORD_STORE__.actions.toggleReaction(id, 'smile'),
    messageId
  );
  await expect.poll(pinned).toMatchObject({ reactions: [] });

  await page.evaluate(
    (id) => window.__SHARKORD_STORE__.actions.setMessagePinned(id, false),
    messageId
  );
  await expect.poll(pinned).toBeUndefined();

  await page.evaluate(
    (id) => window.__SHARKORD_STORE__.actions.deleteMessage(id),
    messageId
  );
  await expect(messageByText(page, edited)).toHaveCount(0);
});

test('plugin message actions quote a thread reply inside the same thread', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');
  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openThread({
      channelId: 1,
      parentMessageId: 1
    })
  );

  const thread = page.getByTestId(TestId.THREAD_VIEW);
  const text = `quote target ${Date.now()}`;

  await sendMessage(thread, text);

  const target = messageByText(thread, text);
  const id = await target.getAttribute('data-message-id');

  await target.hover();
  await target.getByRole('button', { name: 'Quote in thread' }).click();

  const reply = messageByText(thread, `quoted reply to ${id}`);

  await expect(reply).toBeVisible();
  await expect(thread.getByRole('button', { name: text })).toBeVisible();

  const history = await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    return actions.getThreadMessages(1, { limit: 1 });
  });

  expect(history.messages).toMatchObject([
    { parentMessageId: 1, replyToMessageId: Number(id) }
  ]);
});

test('passes the message to a message footer component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await expect(
    page.getByTestId('e2e-plugin-message-footer').first()
  ).toHaveText(/^message:\d+ channel:1$/);
});

test('passes the channel to a channel header component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const header = page.getByTestId('e2e-plugin-channel-header');
  const topbar = topbarSlot(page);
  const slots = topbar.or(header);

  await expect(slots).toHaveText(['topbar', 'channel:1']);
});

// this one mounts once per member, which is the slot most likely to be noticed
test('passes the member to a member list component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const items = page.getByTestId('e2e-plugin-member-item');

  await expect(items.first()).toBeVisible();
  await expect(items.first()).toHaveText(/^user:\d+$/);

  // one per member row, not one for the list
  const members = await page.getByTestId(TestId.MEMBER_ITEM).count();

  expect(await items.count()).toBe(members);
});

test('passes the user to a popover component', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await page.getByTestId(TestId.MEMBER_ITEM).first().click();

  await expect(page.getByTestId('e2e-plugin-user-popover')).toHaveText(
    /^user:\d+$/
  );
});

test('renders the plugin entry and its component in user settings', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openUserSettings(page);
  await settingsEntry(page, 'E2E Plugin').click();

  await expect(page.getByTestId('e2e-plugin-user-settings')).toBeVisible();
});

const restrictedAction = (page: Page) =>
  page.getByTestId('e2e-plugin-restricted-action');
const openAction = (page: Page) => page.getByTestId('e2e-plugin-open-action');

// the owner is never restricted, whatever a capability declares
test('a plugin ui reflects the access the owner has', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);

  await expect(restrictedAction(page)).toBeEnabled();
  await expect(openAction(page)).toBeEnabled();
});

// the moderator may use plugins but does not hold MANAGE_MESSAGES, which is what
// the restricted action declares
test('a plugin ui reflects a capability the user may not use', async ({
  page
}) => {
  await loginAs(page, MODERATOR.identity, MODERATOR.password);

  await expect(restrictedAction(page)).toBeDisabled();
  await expect(openAction(page)).toBeEnabled();
});

test('a permission change reaches the grant, action and command hooks together', async ({
  page,
  browser
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openServerSettings(page);
  const plugin = settingsEntry(page, 'E2E Plugin');
  await plugin.click();
  const permissions = pluginTab(page, 'permissions');
  await permissions.click();

  const row = capabilityRow(page, 'Ping');
  const restrict = row.getByRole('tab', { name: 'Specific roles' });
  const everyone = row.getByRole('tab', { name: 'Everyone' });
  const save = page.getByRole('button', { name: 'Save Changes', exact: true });

  await withSecondClient(
    browser,
    MODERATOR.identity,
    MODERATOR.password,
    async (member) => {
      const actions = member.getByTestId('e2e-plugin-actions');

      await expect(openAction(member)).toBeEnabled();

      await restrict.click();
      await save.click();

      await expect(actions).toHaveAttribute('data-granted', 'false');
      await expect(actions).toHaveAttribute('data-command', 'false');
      await expect(openAction(member)).toBeDisabled();

      await everyone.click();
      await save.click();

      await expect(actions).toHaveAttribute('data-granted', 'true');
      await expect(actions).toHaveAttribute('data-command', 'true');
      await expect(openAction(member)).toBeEnabled();
    }
  );
});

test('plugin dialogs retain form state across updates and follow native dismissal', async ({
  page
}) => {
  await loginAs(page, MODERATOR.identity, MODERATOR.password);

  const trigger = openAction(page);
  const dialog = page.getByRole('dialog');
  const draft = dialog.getByRole('textbox', { name: 'Draft' });
  const review = dialog.getByRole('button', { name: 'Review' });
  const finish = dialog.getByRole('button', { name: 'Finish' });

  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await draft.fill('Keep this draft');
  await review.click();
  await expect(dialog).toHaveAccessibleName('Review draft');
  await expect(dialog).toHaveAccessibleDescription('Plugin draft editor');
  await expect(draft).toHaveValue('Keep this draft');

  await finish.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await trigger.click();
  await expect(dialog).toHaveAccessibleName('Write draft');
  await expect(draft).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('closing a plugin dialog leaves the profile that replaced it open', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);

  const trigger = openAction(page);
  const dialog = page.getByRole('dialog');
  const profile = dialog.getByRole('button', { name: 'View author' });

  await trigger.click();
  await profile.click();

  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog).toContainText('Test User');
});

test('renders a plugin custom tab in the plugin view', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);

  await openServerSettings(page);
  await settingsEntry(page, 'E2E Plugin').click();
  await pluginTab(page, 'e2e-tab').click();

  await expect(page.getByTestId('e2e-plugin-tab')).toBeVisible();
});

test('a user allowed to use plugins sees the component', async ({ page }) => {
  await loginAs(page, MODERATOR.identity, MODERATOR.password);

  await expect(topbarSlot(page)).toBeVisible();
});

// the failure this guards against is a client wide disconnect, which no unit
// test sees: a user without USE_PLUGINS still subscribes to the plugin topics
test('a user not allowed to use plugins sees nothing and stays connected', async ({
  page
}) => {
  await loginAs(page, PLAIN_USER.identity, PLAIN_USER.password);

  await expect(page.getByTestId(TestId.SERVER_VIEW)).toBeVisible();
  await expect(topbarSlot(page)).toBeHidden();
  await expect(background(page)).toHaveCount(0);

  // opening a channel proves the socket is alive rather than the page merely
  // rendered: a dropped connection never gets this far
  await openChannel(page, 'General');

  await expect(page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR)).toBeVisible();
  await expect(chatActionSlot(page)).toBeHidden();
  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;
    actions.openPluginPage('e2e-plugin', 'navigation');
    actions.openThread({ channelId: 5, parentMessageId: 1 });
  });
  await expect(page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR)).toBeVisible();
  await expect(page.getByTestId(TestId.THREAD_VIEW)).toBeHidden();
});

const openToastDemo = async (page: Page) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(topbarSlot(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.openPluginPage('e2e-plugin', 'navigation');
  });
};

// disabling the plugin over the socket must also remove persistent toasts.
test('disabling and enabling a plugin removes and restores its components', async ({
  page
}) => {
  await openToastDemo(page);

  const start = page.getByRole('button', { name: 'Start import' });
  const loading = page.getByText('Importing tracks');

  await start.click();
  await expect(loading).toBeVisible();

  await openServerSettings(page);
  await settingsEntry(page, 'Plugins').click();

  const toggle = pluginToggle(page, 'E2E Plugin');
  const instance = background(page);
  await expect(instance).toHaveCount(1);

  await toggle.click();

  await expect(topbarSlot(page)).toBeHidden();
  await expect(loading).toHaveCount(0);
  await expect(background(page)).toHaveCount(0);
  await expect(settingsEntry(page, 'E2E Plugin')).toBeHidden();

  await toggle.click();

  await expect(topbarSlot(page)).toBeVisible();
  await expect(settingsEntry(page, 'E2E Plugin')).toBeVisible();
  await expect(instance).toHaveCount(1);
});

// the whole per-user storage loop through a browser: the hook reads, the button
// writes, and a reload proves it landed in the database rather than in memory
test('a plugin stores and reloads data for the user viewing it', async ({
  page,
  browser
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openPluginUserSettings(page);

  await expect(storedNote(page)).toHaveText('empty');

  await page.getByTestId('e2e-plugin-save').click();

  await expect(storedNote(page)).toHaveText('saved');

  // a full page load rather than a refresh: only auto-login sessions resume one,
  // and signing in again rebuilds the store from nothing, so the value can only
  // come back from the database
  await loginAs(page, OWNER.identity, OWNER.password);
  await openPluginUserSettings(page);

  await expect(storedNote(page)).toHaveText('saved');

  // the row is keyed by plugin and user, so another user sees their own nothing
  await withSecondClient(
    browser,
    MODERATOR.identity,
    MODERATOR.password,
    async (moderatorPage) => {
      await openPluginUserSettings(moderatorPage);

      await expect(storedNote(moderatorPage)).toHaveText('empty');
    }
  );
});

test('a plugin replaces a loading toast, runs its action and dismisses by ID', async ({
  page
}) => {
  await openToastDemo(page);

  const start = page.getByRole('button', { name: 'Start import' });
  const finish = page.getByRole('button', { name: 'Finish import' });
  const dismiss = page.getByRole('button', { name: 'Dismiss import' });
  const loading = page.getByText('Importing tracks');
  const description = page.getByText('Please wait', { exact: true });
  const undo = page.getByRole('button', { name: 'Undo import' });

  await start.click();
  await expect(description).toBeVisible();
  await finish.click();
  await expect(undo).toBeVisible();
  await expect(description).toHaveCount(0);
  await expect(loading).toHaveCount(0);

  await undo.click();
  await expect(page.getByTestId('toast-result')).toHaveText('Undone');
  await expect(undo).toHaveCount(0);

  await start.click();
  await expect(loading).toBeVisible();
  await dismiss.click();
  await expect(loading).toHaveCount(0);
});

test('toast throttling still lets a plugin finish a loading toast', async ({
  page
}) => {
  await openToastDemo(page);

  const start = page.getByRole('button', { name: 'Start import' });
  const burst = page.getByRole('button', { name: 'Send burst' });
  const finish = page.getByRole('button', { name: 'Finish import' });

  await start.click();
  await burst.click();
  await expect(page.getByTestId('toast-result')).toHaveText('4');
  await finish.click();
  await expect(page.getByText('Importing tracks')).toHaveCount(0);
  await expect(page.getByText('Import complete')).toHaveCount(1);
});

test('plugin navigation opens visible pages, messages and threads', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(topbarSlot(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;
    actions.openPluginPage('e2e-plugin', 'navigation');
  });
  const pluginPage = page.getByTestId('e2e-plugin-page');
  await expect(pluginPage).toBeVisible();

  const active = await page.evaluate(() => {
    const { activePluginPage } = window.__SHARKORD_STORE__.getState();

    return activePluginPage;
  });

  expect(active).toEqual({ pluginId: 'e2e-plugin', pageId: 'navigation' });

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;
    actions.openPluginPage('e2e-plugin', 'missing');
    actions.jumpToMessage({ channelId: 99999, messageId: 1 });
    actions.openThread({ channelId: 99999, parentMessageId: 1 });
  });
  await expect(pluginPage).toBeVisible();

  await page.evaluate(() => {
    window.__SHARKORD_STORE__.actions.openThread({
      channelId: 1,
      parentMessageId: 1
    });
  });
  const thread = page.getByTestId(TestId.THREAD_VIEW);
  await expect(thread).toBeVisible();
  const activeThread = await page.evaluate(() => {
    const state = window.__SHARKORD_STORE__.getState();

    return state.activeThread;
  });

  expect(activeThread).toEqual({ channelId: 1, parentMessageId: 1 });

  const replyText = `navigation reply ${Date.now()}`;
  await sendMessage(thread, replyText);
  const reply = messageByText(thread, replyText);
  const replyId = await reply.getAttribute('data-message-id');

  await page.evaluate(() => {
    window.__SHARKORD_STORE__.actions.jumpToMessage({
      channelId: 1,
      messageId: 1
    });
  });
  await expect(thread).toBeHidden();
  const parent = page.locator('[data-message-id="1"]');
  await expect(parent).toHaveClass(/animate-pulse/);
  await page.evaluate((messageId) => {
    window.__SHARKORD_STORE__.actions.jumpToMessage({
      channelId: 1,
      parentMessageId: 1,
      messageId
    });
  }, Number(replyId));
  await expect(reply).toHaveClass(/animate-pulse/);
});

test('plugin navigation opens profiles, settings and direct messages', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(topbarSlot(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;
    actions.openUserProfile(99999);
  });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeHidden();
  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserProfile(2)
  );
  await expect(dialog).toContainText('Test User');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserSettings()
  );
  const entry = settingsEntry(page, 'E2E Plugin');
  await expect(entry).toBeVisible();
  await expect(settingsEntry(page, 'Profile')).toHaveAttribute(
    'aria-current',
    'page'
  );

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserSettings({
      pluginId: 'e2e-plugin'
    })
  );
  await expect(entry).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('e2e-plugin-user-settings')).toBeVisible();

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserSettings('notifications')
  );
  await expect(settingsEntry(page, 'Notifications')).toHaveAttribute(
    'aria-current',
    'page'
  );

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserSettings({
      pluginId: 'not-installed'
    })
  );
  await expect(settingsEntry(page, 'Profile')).toHaveAttribute(
    'aria-current',
    'page'
  );

  const self = page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openDirectMessage(1)
  );
  await expect(self).rejects.toThrow(
    'Cannot create a direct message with yourself'
  );
  await expect(entry).toBeVisible();
  const channelId = await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openDirectMessage(2)
  );
  await expect(entry).toBeHidden();
  const dm = dmItem(page, 'Test User');
  await expect(dm).toBeVisible();

  const dmId = await page.evaluate(() => {
    const state = window.__SHARKORD_STORE__.getState();

    return state.selectedDmChannelId;
  });

  expect(dmId).toBe(channelId);

  const content = `navigation dm ${Date.now()}`;
  await sendMessage(page, content);
  const message = messageByText(page, content);
  const id = await message.getAttribute('data-message-id');
  await page.evaluate(() => window.__SHARKORD_STORE__.actions.selectChannel(1));
  await expect(dm).toBeHidden();
  await page.evaluate(
    (target) => window.__SHARKORD_STORE__.actions.jumpToMessage(target),
    { channelId, messageId: Number(id) }
  );
  await expect(dm).toBeVisible();
  await expect(message).toHaveClass(/animate-pulse/);
});

test('plugin navigation opens voice chat and recovers from a missing message', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(topbarSlot(page)).toBeVisible();

  const content = `voice chat jump ${Date.now()}`;
  await page.evaluate(async (text) => {
    const { actions } = window.__SHARKORD_STORE__;

    await actions.sendMessage(2, text);
    // message 1 belongs to General, not this voice channel
    actions.jumpToMessage({ channelId: 2, messageId: 1 });
  }, content);

  const missing = page.getByText('Target message not found');
  await expect(missing).toBeVisible();
  const voiceChat = page.locator('[data-messages-container="channel:2"]');
  const message = messageByText(voiceChat, content);
  const id = await message.getAttribute('data-message-id');

  await page.evaluate((messageId) => {
    window.__SHARKORD_STORE__.actions.jumpToMessage({
      channelId: 2,
      messageId
    });
  }, Number(id));
  await expect(message).toHaveClass(/animate-pulse/);
});

test('client events follow navigation and stop reaching unmounted pages', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);

  const instance = background(page);

  await expect(instance).toBeVisible();
  await openChannel(page, 'General');
  await page.evaluate(() => {
    window.__SHARKORD_STORE__.actions.openPluginPage(
      'e2e-plugin',
      'navigation'
    );
  });
  await expect(instance).toHaveAttribute('data-destination', 'navigation');
  await expect(page.getByTestId('e2e-plugin-page')).toBeVisible();

  const content = `client event ${Date.now()}`;

  await page.evaluate(
    (text) => window.__SHARKORD_STORE__.actions.sendMessage(1, text),
    content
  );
  await expect(instance).toHaveAttribute('data-page-message', /^\d+$/);

  const first = await instance.getAttribute('data-page-message');

  await expect(instance).toHaveAttribute('data-last-message', first!);
  await openChannel(page, 'General');
  await expect(instance).toHaveAttribute('data-destination', '1');
  await expect(page.getByTestId('e2e-plugin-page')).toBeHidden();

  await sendMessage(page, `${content} again`);
  await expect(instance).not.toHaveAttribute('data-last-message', first!);
  await expect(instance).toHaveAttribute('data-page-message', first!);
});

test('background keeps its hooks across navigation and cleans up on disconnect', async ({
  page
}) => {
  await page.goto('/');
  const instance = background(page);
  const connect = page.getByTestId(TestId.CONNECT_BUTTON);
  await expect(connect).toBeVisible();
  await expect(instance).toHaveCount(0);

  await loginAs(page, MODERATOR.identity, MODERATOR.password);
  await expect(instance).toHaveCount(1);
  const id = await instance.getAttribute('data-background-id');

  await openChannel(page, 'General');
  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;
    actions.openPluginPage('e2e-plugin', 'navigation');
  });
  const pluginPage = page.getByTestId('e2e-plugin-page');
  await expect(pluginPage).toBeVisible();
  await expect(instance).toHaveAttribute('data-background-id', id!);

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.executePluginAction(
      'e2e-plugin',
      'e2e-open'
    )
  );
  await expect(instance).toHaveAttribute('data-background-push', 'received');

  const menu = page.getByTestId(TestId.SERVER_MENU_TRIGGER);
  const disconnect = page.getByTestId(TestId.SERVER_MENU_DISCONNECT);
  await menu.click();
  await disconnect.click();
  await confirmDialog(page);
  await expect(connect).toBeVisible();
  await expect(instance).toHaveCount(0);
});

test('background follows component access independently of visible slots', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  const instance = background(page);
  await expect(instance).toHaveCount(1);

  await openServerSettings(page);
  const plugin = settingsEntry(page, 'E2E Plugin');
  await plugin.click();
  const permissions = pluginTab(page, 'permissions');
  await permissions.click();

  const row = capabilityRow(page, 'background');
  const save = page.getByRole('button', { name: 'Save Changes', exact: true });

  await row.getByRole('tab', { name: 'Specific roles' }).click();
  await save.click();
  await expect(instance).toHaveCount(0);
  await expect(topbarSlot(page)).toBeVisible();

  await row.getByRole('button', { name: 'Add role' }).click();
  await page.getByRole('menuitem', { name: 'Owner' }).click();
  await save.press('Enter');
  await expect(instance).toHaveCount(1);

  await row.getByRole('button', { name: 'Remove Owner role' }).click();
  await save.press('Enter');
  await expect(instance).toHaveCount(0);

  await row.getByRole('tab', { name: 'Everyone' }).click();
  await save.press('Enter');
  await expect(instance).toHaveCount(1);
});

test('background stays mounted through a reconnect and hears it drop and come back', async ({
  page
}) => {
  let socket: WebSocketRoute | undefined;

  await page.routeWebSocket(/:4991\//, (route) => {
    socket = route;
    route.connectToServer();
  });

  await loginAs(page, MODERATOR.identity, MODERATOR.password);
  const instance = background(page);
  await expect(instance).toHaveCount(1);

  const before = await instance.getAttribute('data-background-id');

  await socket!.close({ code: DisconnectCode.SERVER_SHUTDOWN });
  await expect(instance).toHaveAttribute('data-connection', 'lost,restored');
  await expect(instance).toHaveAttribute('data-background-id', before!);
});

test('plugin link previews share native expansion, hiding and fallback behavior', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await page.evaluate(async () => {
    const { actions } = window.__SHARKORD_STORE__;

    await actions.sendMessage(
      1,
      'preview check https://projects.invalid/one https://projects.invalid/two https://projects.invalid/broken'
    );
  });

  const cards = page.getByTestId('project-preview');
  const message = page
    .locator('[data-message-id]')
    .filter({ hasText: 'preview check' });

  await expect(cards).toHaveText(['/one in 1 by 1']);
  await expect(message.locator('.msg-content a')).toHaveCount(3);
  await message.getByRole('button', { name: 'Show 2 more embeds' }).click();
  await expect(cards).toHaveText(['/one in 1 by 1', '/two in 1 by 1']);
  await expect(
    message.locator('a[href="https://projects.invalid/broken"]')
  ).toHaveCount(2);

  const first = cards.first();

  await first.hover();
  const hide = message.getByRole('button', { name: 'Hide embed' });

  await hide.first().click();
  await expect(cards).toHaveText(['/two in 1 by 1']);
});

test('inline message renderers preserve protected text and fall back on errors', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await page.evaluate(async () => {
    const { actions } = window.__SHARKORD_STORE__;

    await actions.sendMessage(
      1,
      'inline check TICKET-21 and TICKET-22 <code>TICKET-23</code> BROKEN-21 empty <a href="https://example.org/ticket"><strong>TICKET-24</strong></a> <a href="https://example.org/ticket"><code>TICKET-25</code></a>'
    );
  });

  const content = page
    .locator('.msg-content')
    .filter({ hasText: 'inline check' });
  const tickets = content.getByTestId('ticket');
  const link = content.getByTestId('ticket-link');

  await expect(tickets).toHaveText([
    'TICKET-21 in 1 by 1',
    'TICKET-22 in 1 by 1'
  ]);
  await expect(content.locator('code')).toHaveText(['TICKET-23', 'TICKET-25']);
  await expect(content).toContainText('BROKEN-21 empty');
  await expect(content).not.toContainText('unexpected overlap');
  await expect(link).toHaveText('Open TICKET-24');
});

test('chat slots receive the displayed message, author and conversation IDs', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const author = page.getByTestId('slot-message_author');
  const message = page.locator('[data-message-id="1"]');
  const before = message.getByTestId('slot-message_before_content');
  const banner = page.getByTestId('slot-channel_banner');
  const empty = page.getByTestId('slot-channel_empty_state');
  const composer = page.getByTestId('slot-composer_above');
  const channelProps = JSON.stringify({ channelId: 1 });

  await expect(author.first()).toHaveAttribute(
    'data-props',
    JSON.stringify({
      messageId: 1,
      channelId: 1,
      userId: 1,
      pluginId: null
    })
  );
  await expect(before).toHaveAttribute(
    'data-props',
    JSON.stringify({ messageId: 1, channelId: 1 })
  );
  await expect(banner).toHaveAttribute('data-props', channelProps);
  await expect(composer).toHaveAttribute('data-props', channelProps);
  await expect(empty).toHaveCount(0);

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openThread({
      channelId: 1,
      parentMessageId: 1
    })
  );
  await expect(composer).toHaveAttribute(
    'data-props',
    JSON.stringify({ channelId: 1, parentMessageId: 1 })
  );
  await expect(banner).toHaveCount(0);
  await expect(empty).toHaveCount(0);

  await page.evaluate(() => window.__SHARKORD_STORE__.actions.selectChannel(5));
  await expect(empty).toHaveAttribute(
    'data-props',
    JSON.stringify({ channelId: 5 })
  );
});

test('sidebar and profile slots distinguish the viewer from the displayed user', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const category = page.locator('[data-category-id="1"]');
  const header = category.getByTestId('slot-category_header');
  const controls = page.getByTestId('slot-user_controls');
  const members = page.getByTestId('slot-member_list_header');
  const dropdown = page.getByTestId('slot-server_dropdown');
  const menu = page.getByTestId(TestId.SERVER_MENU_TRIGGER);
  const profile = page.getByTestId('slot-user_profile');

  await expect(header).toHaveAttribute(
    'data-props',
    JSON.stringify({ categoryId: 1 })
  );
  await expect(controls).toHaveAttribute(
    'data-props',
    JSON.stringify({ userId: 1 })
  );
  await expect(members).toHaveCount(1);
  await expect(dropdown).toHaveCount(0);
  await menu.click();
  await expect(dropdown).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.openUserProfile(2)
  );
  await expect(profile).toHaveAttribute(
    'data-props',
    JSON.stringify({ userId: 2 })
  );
});

test('plugin voice devices share saved input and output and follow hardware changes', async ({
  page
}) => {
  // the headless browser has no physical headset to attach or unplug
  await page.addInitScript(`
    const devices = [
      {kind: 'audioinput', deviceId: 'default', label: 'Default mic'},
      {kind: 'audiooutput', deviceId: 'default', label: 'Default output'},
      {kind: 'audioinput', deviceId: 'headset-mic', label: 'Headset mic'},
      {kind: 'audiooutput', deviceId: 'headset-output', label: 'Headset output'}
    ];

    navigator.mediaDevices.enumerateDevices = async () => devices.slice();
    window.unplugHeadset = () => {
      devices.splice(2);
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    };
    window.attachMic = () => devices.push({kind:'audioinput', deviceId:'usb', label:'USB mic'});
  `);

  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(background(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.openPluginPage('e2e-plugin', 'navigation');
  });

  const devices = page.getByTestId('plugin-voice-devices');
  const headset = '["headset-mic","headset-output","headset-output"]';

  await expect(devices).toContainText('Headset mic');
  await expect(devices).toContainText('Headset output');
  await devices.getByText('Select headset').click();
  await expect(devices).toContainText(headset);
  await expect(devices).toContainText('"accepted":"true"');

  await devices.getByText('Invalid devices').click();
  await expect(devices).toContainText('"accepted":"false"');
  await expect(devices).toContainText(headset);

  const saved = await page.evaluate(
    `JSON.parse(localStorage.getItem('sharkord-devices-settings'))`
  );

  expect(saved).toMatchObject({
    microphoneId: 'headset-mic',
    playbackId: 'headset-output'
  });

  await page.evaluate('window.unplugHeadset()');
  await expect(devices).toContainText('["default","default","default"]');
  await expect(devices).not.toContainText('Headset mic');

  await page.evaluate('window.attachMic()');
  await devices.getByText('Refresh devices').click();
  await expect(devices).toContainText('USB mic');
});

test('plugin audio replaces and releases sounds and respects deafen', async ({
  page
}) => {
  await page.addInitScript(`
    window.samples = [];
    window.Audio = class extends Audio {
      play() {
        if (this.loop && this.src.startsWith('blob:')) window.samples.push(this);
        return super.play();
      }
    };
  `);

  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(background(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.openPluginPage('e2e-plugin', 'navigation');
  });

  const audio = page.getByTestId('plugin-audio');
  const controls = page.getByTestId('plugin-voice-controls');
  const play = audio.getByText('Play sample');
  const samples = () =>
    page.evaluate('window.samples.map(a => [a.paused, a.volume, !!a.src])');

  await controls.getByText('Join call').click();
  await expect(controls).toContainText('joined');
  await play.click();
  await expect(audio).toContainText('playing');
  await play.click();
  await expect.poll(samples).toEqual([
    [true, 0.35, false],
    [false, 0.35, true]
  ]);

  await controls.getByText('Deafen').click();
  await expect(audio).toContainText('false');
  await play.click();
  await expect.poll(samples).toEqual([
    [true, 0.35, false],
    [true, 0.35, false]
  ]);

  await controls.getByText('Restore audio').click();
  await play.click();
  await expect(audio).toContainText('playing');
  await audio.getByText('Stop sample').click();
  await expect(audio).toContainText('true');
});

test('plugin voice controls join without navigating, update native audio and leave', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(background(page)).toBeVisible();

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.openPluginPage('e2e-plugin', 'navigation');
  });

  const controls = page.getByTestId('plugin-voice-controls');
  const press = (name: string) =>
    controls.getByRole('button', { name, exact: true }).click();
  const state = () =>
    page.evaluate(() => {
      const { currentVoiceChannelId, ownVoiceState, activePluginPage } =
        window.__SHARKORD_STORE__.getState();

      return {
        channel: currentVoiceChannelId,
        page: activePluginPage?.pageId,
        ...ownVoiceState
      };
    });

  await press('Join text');
  await expect(controls).toContainText('refused');
  await press('Join call');
  await expect(controls).toContainText('joined', { timeout: 10000 });
  await expect.poll(state).toMatchObject({ channel: 2, page: 'navigation' });

  await press('Mute mic');
  await expect.poll(state).toMatchObject({ micMuted: true });
  await press('Unmute mic');
  await expect.poll(state).toMatchObject({ micMuted: false });
  await press('Deafen');
  await expect.poll(state).toMatchObject({ micMuted: true, soundMuted: true });
  await press('Unmute mic');
  await expect.poll(state).toMatchObject({ micMuted: true });
  await press('Restore audio');
  await expect
    .poll(state)
    .toMatchObject({ micMuted: false, soundMuted: false });

  await press('Quiet mic');
  await press('Quiet screen');
  await expect(controls).toContainText('35/15');
  await press('Leave call');
  await expect
    .poll(state)
    .toMatchObject({ channel: undefined, page: 'navigation' });
});

test('voice header and overlay follow the selected stage without joining the call', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await page.evaluate(() => window.__SHARKORD_STORE__.actions.selectChannel(2));
  const header = page.getByTestId('slot-voice_channel_header');
  const overlay = page.getByTestId('slot-voice_overlay');
  const props = JSON.stringify({ channelId: 2 });
  await expect(header).toHaveAttribute('data-props', props);
  await expect(overlay).toHaveAttribute('data-props', props);
  await openChannel(page, 'General');
  await expect(header).toHaveCount(0);
  await expect(overlay).toHaveCount(0);
});

test('plugin context menus scope actions to the clicked target', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const message = page.locator('[data-message-id="1"]');

  const inspect = async (name: string, target: Record<string, number>) => {
    await page.getByRole('menuitem', { name }).click();

    await expect(page.locator('html')).toHaveAttribute(
      'data-menu-target',
      JSON.stringify(target)
    );
  };

  await message
    .getByText('Test message', { exact: true })
    .click({ button: 'right' });

  await expect(
    page.getByRole('menuitem', { name: 'Unavailable' })
  ).toBeDisabled();
  await expect(page.getByRole('menuitem', { name: 'Hidden' })).toHaveCount(0);

  await inspect('Inspect message', { messageId: 1, channelId: 1 });

  await message.getByText('general.txt').click({ button: 'right' });

  await expect(
    page.getByRole('menuitem', { name: 'Inspect message' })
  ).toHaveCount(0);

  await inspect('Inspect file', { fileId: 1, messageId: 1, channelId: 1 });

  await page
    .getByTestId(TestId.CHANNEL_ITEM)
    .filter({ hasText: 'General' })
    .first()
    .click({ button: 'right', force: true });

  await inspect('Inspect channel', { channelId: 1 });

  await page
    .getByTestId(TestId.MEMBER_ITEM)
    .filter({ hasText: 'Test User' })
    .first()
    .click({ button: 'right' });

  await inspect('Inspect member', { userId: 2 });
});

test('plugin context menus respect plugin and category permissions', async ({
  page
}) => {
  await loginAs(page, MODERATOR.identity, MODERATOR.password);

  await page
    .locator('[data-category-id="1"] span.truncate')
    .first()
    .click({ button: 'right', force: true });

  await expect(page.getByTestId(TestId.CATEGORY_MENU_DELETE)).toHaveCount(0);

  await page.getByRole('menuitem', { name: 'Inspect category' }).click();

  await expect(page.locator('html')).toHaveAttribute(
    'data-menu-target',
    JSON.stringify({ categoryId: 1 })
  );
});

test('plugin context menus stay hidden without plugin access', async ({
  page
}) => {
  await loginAs(page, PLAIN_USER.identity, PLAIN_USER.password);

  await page
    .getByTestId(TestId.CHANNEL_ITEM)
    .first()
    .click({ button: 'right', force: true });

  await expect(page.getByRole('menu')).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Inspect channel' })
  ).toHaveCount(0);
});

test('plugin context menus resolve current plugin state on each opening', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const message = page.locator('[data-message-id="1"]');
  const body = message.getByText('Test message', { exact: true });
  const saved = page.getByRole('menuitem', { name: 'Saved only' });
  const copy = page.getByRole('menuitem', { name: 'Save copy' });
  const icon = page.getByTestId('menu-icon');

  await body.click({ button: 'right' });

  await expect(icon).toHaveText('1');
  await expect(saved).toHaveCount(0);
  await expect(copy).toBeEnabled();
  await expect(
    page.getByRole('menuitem', { name: '', exact: true })
  ).toHaveCount(0);

  await page.getByRole('menuitem', { name: /Save$/ }).click();

  // the file no longer offers any actions, so the parent message handles it.
  const attachment = message.getByText('general.txt');

  await attachment.click({ button: 'right' });

  await expect(page.getByRole('menuitem', { name: /Unsave/ })).toBeVisible();
  await expect(saved).toBeVisible();
  await expect(copy).toBeDisabled();
});

test('plugin store follows the server layout and locale', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const layout = () =>
    page.evaluate(() => {
      const { isMobile, leftSidebarOpen, rightSidebarOpen, language, theme } =
        window.__SHARKORD_STORE__.getState();

      return { isMobile, leftSidebarOpen, rightSidebarOpen, language, theme };
    });

  await expect.poll(layout).toMatchObject({
    isMobile: false,
    leftSidebarOpen: true,
    rightSidebarOpen: true,
    theme: 'dark',
    language: 'en'
  });

  await page.setViewportSize({ width: 390, height: 800 });

  await expect.poll(layout).toMatchObject({
    isMobile: true,
    leftSidebarOpen: false,
    rightSidebarOpen: false
  });
});

test('composer attachments share native previews and stay scoped to the draft', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const editor = page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR);
  const main = page.getByTestId('draft-main');
  const attach = main.getByText('Attach', { exact: true });
  const remove = main.getByText('Remove', { exact: true });
  const other = main.getByText('Remove other');
  const discard = main.getByText('Discard');
  const preview = page.getByText('plugin.txt', { exact: true });

  await editor.pressSequentially('Keep this');
  await attach.dispatchEvent('click');
  await expect(preview).toBeVisible();
  await expect(main).toHaveAttribute('data-uploading', 'false');

  await expect(main).toHaveAttribute('data-attached', 'true');
  const files = await main.getAttribute('data-files');

  expect(JSON.parse(files!)).toEqual([
    { id: expect.any(String), name: 'plugin.txt', size: 6 }
  ]);
  await expect(main).toHaveAttribute('data-other-files', '0');
  await other.dispatchEvent('click');
  await expect(preview).toBeVisible();
  await remove.dispatchEvent('click');
  await expect(preview).toHaveCount(0);

  const input = page.locator('.compose-container input[type=file]');
  await input.setInputFiles({
    name: 'native.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('native')
  });
  await expect(main).toHaveAttribute('data-files', /native.txt/);
  await expect(main).toHaveAttribute('data-uploading', 'false');
  await attach.dispatchEvent('click');
  await expect(preview).toBeVisible();
  await expect(main).toHaveAttribute('data-uploading', 'false');
  await discard.dispatchEvent('click');
  await expect(main).toHaveAttribute('data-files', '[]');
  await expect(preview).toHaveCount(0);
  await expect(editor).toHaveText('Keep this');
});

test('discarded composer attachments stay removed when the upload finishes', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const main = page.getByTestId('draft-main');
  const attach = main.getByText('Attach', { exact: true });
  const discard = main.getByText('Discard');
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();

  await page.route('**/upload', async (route) => {
    started.resolve();
    await pending.promise;
    await route.continue();
  });

  await attach.dispatchEvent('click');
  await started.promise;
  await expect(main).toHaveAttribute('data-uploading', 'true');
  await expect(main).toHaveAttribute('data-files', /"progress":/);
  await discard.dispatchEvent('click');
  await expect(main).toHaveAttribute('data-uploading', 'false');

  pending.resolve();
  await expect(main).toHaveAttribute('data-attached', 'false');

  await expect(main).toHaveAttribute('data-files', '[]');
});

test('concurrent plugin uploads reserve attachment slots before completion', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const main = page.getByTestId('draft-main');
  const attach = main.getByText('Attach', { exact: true });
  const pending = Promise.withResolvers<void>();

  await page.route('**/upload', async (route) => {
    await pending.promise;
    await route.abort();
  });

  const limit = await page.evaluate(() => {
    const state = window.__SHARKORD_STORE__.getState();

    return state.publicSettings!.storageMaxFilesPerMessage;
  });

  try {
    const uploads = Array.from({ length: limit + 1 }, () =>
      attach.dispatchEvent('click')
    );

    await Promise.all(uploads);

    await expect(main).toHaveAttribute('data-attached', 'false');
    const files = await main.getAttribute('data-files');

    expect(JSON.parse(files!)).toHaveLength(limit);
  } finally {
    pending.resolve();
  }

  await expect(main).toHaveAttribute('data-uploading', 'false');
  await expect(main).toHaveAttribute('data-files', '[]');
});

test('composer plugins edit the selection as literal text and isolate thread drafts', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const editor = page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR).first();
  const main = page.getByTestId('draft-main');
  const action = page.getByTestId('e2e-plugin-chat-action-props').first();
  const insert = main.getByText('Insert');

  await editor.pressSequentially('abcd');
  await editor.press('ArrowLeft');
  await editor.press('Shift+ArrowLeft');

  // the formatting menu confirms that ProseMirror has received the selection.
  const bold = page.getByTitle('Bold', { exact: true });
  await expect(bold).toBeVisible();

  await editor.blur();
  await insert.dispatchEvent('click');

  await expect(editor).toBeFocused();
  await expect(editor).toHaveText('ab<b>literal</b>d');
  await expect(action).toHaveAttribute('data-text', 'ab<b>literal</b>d');

  const parent = page.locator('[data-message-id="1"]');
  await clickMessageAction(parent, TestId.MESSAGE_REPLY_IN_THREAD);

  const thread = page.getByTestId('draft-thread');
  const replace = thread.getByText('Replace');
  const clear = thread.getByText('Clear');

  await expect(thread).toHaveAttribute('data-empty', 'true');
  await replace.dispatchEvent('click');
  await expect(thread).toHaveAttribute('data-text', 'first\nsecond');
  await expect(thread).toHaveAttribute('data-other', '');
  await expect(main).toHaveAttribute('data-other', '');
  await clear.dispatchEvent('click');
  await expect(thread).toHaveAttribute('data-empty', 'true');
  await expect(main).toHaveAttribute('data-text', 'ab<b>literal</b>d');
});

test('composer plugins keep DM drafts separate and restore edits on return', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const main = page.getByTestId('draft-main');
  const replace = main.getByText('Replace');
  await replace.dispatchEvent('click');
  await expect(main).toHaveAttribute('data-text', 'first\nsecond');

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    return actions.openDirectMessage(2);
  });

  await expect(main).toHaveAttribute('data-empty', 'true');
  const editor = page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR);
  await editor.pressSequentially('private');
  await expect(main).toHaveAttribute('data-text', 'private');

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.selectChannel(1);
  });
  await expect(main).toHaveAttribute('data-text', 'first\nsecond');
});

test('chat actions target their own composer in the sidebar and full thread view', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const parent = page.locator('[data-message-id="1"]');

  await clickMessageAction(parent, TestId.MESSAGE_REPLY_IN_THREAD);

  const thread = page.getByTestId(TestId.THREAD_VIEW);
  const reply = thread.getByTestId('e2e-plugin-chat-action-props');
  const main = page.getByRole('button', { name: 'channel:1', exact: true });

  await expect(reply).toHaveText('thread:1');
  await reply.click();

  const posted = messageByText(thread, 'Plugin reply to thread:1');

  await expect(posted).toBeVisible();
  await main.click();

  const post = messageByText(page, 'Plugin post to channel:1');

  await expect(post).toBeVisible();
  await expect(messageByText(thread, 'Plugin post to channel:1')).toHaveCount(
    0
  );

  await page.evaluate(() => {
    const { actions } = window.__SHARKORD_STORE__;

    actions.openThread({ channelId: 1, parentMessageId: 1 });
  });

  await expect(main).toHaveCount(0);
  await expect(reply).toHaveText('thread:1');
  await expect(posted).toBeVisible();
});

test('a user messages the plugin directly and gets its answer', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openDmPanel(page);

  const conversation = dmItem(page, 'E2E Plugin');

  // the database outlives a single run, so a retry finds the conversation open
  if ((await conversation.count()) === 0) {
    await page.getByRole('button', { name: 'Start new conversation' }).click();
    await page.getByRole('menuitem', { name: 'E2E Plugin' }).click();
  } else {
    await conversation.click();
  }

  await expect(conversation).toBeVisible();

  const token = Date.now();

  await sendMessage(page, `ping ${token}`);

  await expect(messageByText(page, `pong ${token}`)).toBeVisible();
});

test('a public setting reaches other users as soon as it is saved', async ({
  page,
  browser
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openServerSettings(page);
  await settingsEntry(page, 'E2E Plugin').click();
  await pluginTab(page, 'settings').click();

  // the database outlives a single run, so each run saves a value of its own
  const greeting = `hi ${Date.now()}`;
  const field = page
    .getByText('Greeting', { exact: true })
    .locator('../../..')
    .getByRole('textbox');

  await withSecondClient(
    browser,
    MODERATOR.identity,
    MODERATOR.password,
    async (member) => {
      const shown = member.getByTestId('e2e-plugin-greeting');

      await expect(shown).toBeVisible();

      await field.fill(greeting);
      await page
        .getByRole('button', { name: 'Save Changes', exact: true })
        .click();

      await expect(shown).toHaveText(greeting);
    }
  );
});

test('a sensitive command argument stays masked in the chip and in plugin events', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.sendMessage(
      1,
      '/e2e-login "release bot" s3cret-token'
    )
  );

  const message = messageByText(page, 'e2e-login').last();

  await expect(message).toContainText('Completed');
  await expect(message).toContainText('****');
  await expect(message).not.toContainText('s3cret-token');

  const reported = await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.executePluginAction(
      'e2e-plugin',
      'e2e-sign-in-text'
    )
  );

  expect(reported).toBe('/e2e-login "release bot" ****');
});

test('disabling a plugin stops the command it is running', async ({ page }) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.sendMessage(1, '/e2e-wait')
  );

  const message = messageByText(page, 'e2e-wait').last();

  // the server starts the command before it announces the message, so a
  // visible message is a running command
  await expect(message).toBeVisible();

  await openServerSettings(page);
  await settingsEntry(page, 'Plugins').click();

  const toggle = pluginToggle(page, 'E2E Plugin');

  await toggle.click();
  await expect(background(page)).toHaveCount(0);
  await toggle.click();
  await expect(background(page)).toHaveCount(1);
  await page.keyboard.press('Escape');

  // the command never ends on its own and times out only after 30 seconds, so
  // failing within the default expect timeout is the abort on unload
  await expect(message).toContainText('Failed');
});

test('a plugin being disabled never renders without its settings', async ({
  page,
  browser
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openServerSettings(page);
  await settingsEntry(page, 'Plugins').click();

  const toggle = pluginToggle(page, 'E2E Plugin');

  await withSecondClient(
    browser,
    MODERATOR.identity,
    MODERATOR.password,
    async (member) => {
      const shown = member.getByTestId('e2e-plugin-greeting');

      await expect(shown).toBeVisible();

      // every text the greeting ever renders, including the last one before
      // it unmounts, which the assertions below would be too late to see. a
      // string, as this package is typed without the dom
      await member.evaluate(`
        window.__rendered = [];

        new MutationObserver(() => {
          const element = document.querySelector(
            '[data-testid="e2e-plugin-greeting"]'
          );

          if (element) {
            window.__rendered.push(element.textContent ?? '');
          }
        }).observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true
        });
      `);

      await toggle.click();
      await expect(shown).toHaveCount(0);
      await toggle.click();
      await expect(shown).toBeVisible();

      const rendered = await member.evaluate(
        () => (window as unknown as Record<string, string[]>).__rendered
      );

      expect(rendered).not.toContain('undefined');
    }
  );
});

test('a plugin pages a thread forward and walks every thread once', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const token = `history ${Date.now()}`;

  await sendMessage(page, token);

  const parentId = Number(
    await page
      .locator('[data-message-id]')
      .filter({ hasText: token })
      .getAttribute('data-message-id')
  );

  // a thread rather than the channel, so messages other specs send into General
  // cannot land between the replies
  await page.evaluate(async (parentMessageId) => {
    const { actions } = window.__SHARKORD_STORE__;

    for (const reply of ['first', 'second', 'third']) {
      await actions.sendMessage(1, reply, { parentMessageId });
    }
  }, parentId);

  const history = (options: Record<string, number>) =>
    page.evaluate(
      (payload) =>
        window.__SHARKORD_STORE__.actions.executePluginAction<number[]>(
          'e2e-plugin',
          'e2e-history',
          payload
        ),
      { channelId: 1, parentMessageId: parentId, ...options }
    );

  const newestFirst = await history({ limit: 10 });

  expect(newestFirst).toHaveLength(3);

  const [oldest, ...rest] = [...newestFirst].reverse();

  expect(await history({ after: oldest! })).toEqual(rest);

  const threads = await page.evaluate(() =>
    window.__SHARKORD_STORE__.actions.executePluginAction<number[]>(
      'e2e-plugin',
      'e2e-threads',
      { channelId: 1 }
    )
  );

  expect(threads.filter((id) => id === parentId)).toHaveLength(1);
  expect(new Set(threads).size).toBe(threads.length);
});

test('a deleted thread reply tells mounted plugins which thread it left', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await openChannel(page, 'General');

  const token = `deleted reply ${Date.now()}`;

  await sendMessage(page, token);

  const parentId = Number(
    await page
      .locator('[data-message-id]')
      .filter({ hasText: token })
      .getAttribute('data-message-id')
  );

  const replyId = await page.evaluate(async (parentMessageId) => {
    const { actions } = window.__SHARKORD_STORE__;

    await actions.sendMessage(1, 'about to go', { parentMessageId });

    const [reply] = await actions.executePluginAction<number[]>(
      'e2e-plugin',
      'e2e-history',
      { channelId: 1, parentMessageId, limit: 1 }
    );

    await actions.deleteMessage(reply!);

    return reply!;
  }, parentId);

  await expect(background(page)).toHaveAttribute(
    'data-deleted',
    `${replyId} in ${parentId}`
  );
});

test('category changes reach mounted plugin components in order', async ({
  page
}) => {
  await loginAs(page, OWNER.identity, OWNER.password);
  await expect(background(page)).toHaveCount(1);

  const name = `Cat ${Date.now().toString().slice(-8)}`;

  await page.evaluate(
    (category) =>
      window.__SHARKORD_STORE__.actions.executePluginAction(
        'e2e-plugin',
        'e2e-category-cycle',
        { name: category }
      ),
    name
  );

  // other specs create categories in parallel, so their events may sit between
  // these three
  await expect(background(page)).toHaveAttribute(
    'data-category-events',
    new RegExp(
      `created ${name},(?:.*,)?updated ${name} renamed,(?:.*,)?deleted`
    )
  );
});

test('a plugin notification reaches only the user it was sent to', async ({
  page
}) => {
  // headless chromium cannot show a system notification, so a stand-in records
  // what would have been shown. plugin notifications are opt in on the web
  await page.addInitScript(() => {
    const target = window as unknown as Record<string, unknown>;
    const shown: string[] = [];

    class StandIn {
      static permission = 'granted';

      static requestPermission = async () => 'granted';

      constructor(title: string, options?: { body?: string }) {
        shown.push(`${title}: ${options?.body}`);
      }

      close() {
        // nothing to close
      }
    }

    localStorage.setItem('sharkord-notify-plugins', 'true');
    target.__shown = shown;
    target.Notification = StandIn;
  });

  await loginAs(page, MODERATOR.identity, MODERATOR.password);
  await expect(background(page)).toHaveCount(1);

  // the same user may be signed in elsewhere in a parallel run, so this run
  // only counts the notifications it tagged
  const tag = `run ${Date.now()}`;

  const shown = async () => {
    const all = await page.evaluate(
      () => (window as unknown as { __shown: string[] }).__shown
    );

    return all.filter((text) => text.endsWith(tag));
  };

  const notify = (userId: number) =>
    page.evaluate(
      (payload) =>
        window.__SHARKORD_STORE__.actions.executePluginAction(
          'e2e-plugin',
          'e2e-notify',
          payload
        ),
      { userId, tag }
    );

  // the owner is user 1 and offline here, the moderator is user 5
  await notify(1);
  await notify(5);

  await expect
    .poll(shown)
    .toEqual([`E2E Plugin: Build finished: Sent to 5 ${tag}`]);
});
