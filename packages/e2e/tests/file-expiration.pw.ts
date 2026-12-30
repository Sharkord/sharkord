import type { Locator, Page } from '@playwright/test';
import { TestId } from '@sharkord/shared';
import { expect, loginAs, test } from './fixtures';
import { LIVE_MESSAGES_CHANNEL, openChannel } from './helpers/channels';
import { withSecondClient } from './helpers/clients';
import { messageByText, sendMessage } from './helpers/messages';
import { openServerSettings, settingsEntry } from './helpers/settings';

test.describe.configure({ mode: 'default' });

const RUN_ID = Date.now();

const ONE_MINUTE_SECONDS = 60;
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const EXPIRY_TIMEOUT_MS = 90_000;
const FLOW_TIMEOUT_MS = 180_000;

const expirationTrigger = (page: Page) =>
  page.getByTestId(TestId.FILE_EXPIRATION_TRIGGER);

const expirationOption = (page: Page, seconds: number) =>
  page
    .getByTestId(TestId.FILE_EXPIRATION_OPTION)
    .and(page.locator(`[data-value="${seconds}"]`));

const customExpiration = (page: Page) =>
  page.getByTestId(TestId.FILE_EXPIRATION_CUSTOM);

const fileCard = (message: Locator) => message.getByTestId(TestId.FILE_CARD);

const expiredNotice = (message: Locator) =>
  message.getByTestId(TestId.FILES_EXPIRED_NOTICE);

const chooseExpiration = async (page: Page, seconds: number) => {
  await expirationTrigger(page).click();
  await expirationOption(page, seconds).click();
  await expect(customExpiration(page)).toBeHidden();
};

const attachFile = async (page: Page, name: string) => {
  await page.locator('.compose-container input[type="file"]').setInputFiles({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(`contents of ${name}`)
  });

  await expect(page.locator('.compose-container')).toContainText(name);
};

const setDefaultExpiration = async (page: Page, seconds: number) => {
  await openServerSettings(page);
  await settingsEntry(page, 'Storage').click();
  await chooseExpiration(page, seconds);
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Storage settings updated')).toBeVisible();
};

test('the composer applies, keeps and resets the chosen expiration', async ({
  page
}) => {
  await loginAs(page, 'testowner', 'password123');
  await openChannel(page, LIVE_MESSAGES_CHANNEL);
  await expect(expirationTrigger(page)).toHaveCount(0);

  const name = `choice-${RUN_ID}.txt`;

  await attachFile(page, name);
  await expect(expirationTrigger(page)).toHaveText('1 year');

  await expirationTrigger(page).click();
  await customExpiration(page).getByRole('spinbutton').fill('45');
  await page.keyboard.press('Escape');

  await expect(customExpiration(page)).toBeHidden();
  await expect(expirationTrigger(page)).toHaveText('1 year');
  await expect(expirationTrigger(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await customExpiration(page).getByRole('spinbutton').fill('45');
  await page.keyboard.press('Enter');

  await expect(expirationTrigger(page)).toHaveText('45 minutes');
  await expect(messageByText(page, name)).toHaveCount(0);

  const preview = page
    .locator('.compose-container .group')
    .filter({ hasText: name });

  await preview.hover();
  await preview.getByRole('button').click();
  await expect(expirationTrigger(page)).toHaveCount(0);

  await attachFile(page, name);
  await expect(expirationTrigger(page)).toHaveText('1 year');
});

test('finishing an upload does not close the open expiration picker', async ({
  page
}) => {
  await loginAs(page, 'testowner', 'password123');
  await openChannel(page, LIVE_MESSAGES_CHANNEL);

  const { promise: uploadReleased, resolve: releaseUpload } =
    Promise.withResolvers<void>();

  await page.route('**/upload', async (route) => {
    await uploadReleased;
    await route.continue();
  });

  await attachFile(page, `slow-${RUN_ID}.txt`);
  await expirationTrigger(page).click();

  const amount = customExpiration(page).getByRole('spinbutton');

  await amount.fill('2');
  releaseUpload();

  await expect(page.getByTestId(TestId.MESSAGE_COMPOSE_EDITOR)).toHaveAttribute(
    'contenteditable',
    'true'
  );
  await expect(amount).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(expirationTrigger(page)).toHaveText('2 minutes');
});

test('a file expires for everyone with the lifetime picked by its sender', async ({
  page,
  browser
}) => {
  test.setTimeout(FLOW_TIMEOUT_MS);

  const text = `expiring attachment ${RUN_ID}`;
  const name = `expiring-${RUN_ID}.txt`;

  await loginAs(page, 'testowner', 'password123');
  await setDefaultExpiration(page, SEVEN_DAYS_SECONDS);

  try {
    await page.keyboard.press('Escape');
    await expect(settingsEntry(page, 'Storage')).toBeHidden();
    await openChannel(page, LIVE_MESSAGES_CHANNEL);
    await attachFile(page, name);
    await expect(expirationTrigger(page)).toHaveText('7 days');
  } finally {
    await withSecondClient(browser, 'testowner', 'password123', (owner) =>
      setDefaultExpiration(owner, ONE_YEAR_SECONDS)
    );
  }

  await expect(expirationTrigger(page)).toHaveText('1 year');
  await chooseExpiration(page, ONE_MINUTE_SECONDS);

  await withSecondClient(browser, 'testuser', 'password123', async (reader) => {
    await openChannel(reader, LIVE_MESSAGES_CHANNEL);
    await sendMessage(page, text);

    const messages = [messageByText(page, text), messageByText(reader, text)];

    for (const message of messages) {
      await expect(fileCard(message)).toContainText(name);
      await expect(
        message.getByTestId(TestId.FILE_EXPIRATION_LABEL)
      ).toHaveText(/^Expires in /);
      await expect(expiredNotice(message)).toHaveCount(0);
    }

    const url = await fileCard(messages[1]!).getAttribute('href');
    const available = await reader.request.get(url!);

    expect(available.status()).toBe(200);

    for (const message of messages) {
      await expect(expiredNotice(message)).toBeVisible({
        timeout: EXPIRY_TIMEOUT_MS
      });
      await expect(fileCard(message)).toHaveCount(0);
    }

    const expired = await reader.request.get(url!);

    expect(expired.status()).toBe(404);

    await loginAs(reader, 'testuser', 'password123');
    await openChannel(reader, LIVE_MESSAGES_CHANNEL);

    const reloaded = messageByText(reader, text);

    await expect(expiredNotice(reloaded)).toBeVisible();
    await expect(fileCard(reloaded)).toHaveCount(0);
  });
});
