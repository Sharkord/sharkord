import type { Page } from '@playwright/test';
import { TestId } from '@sharkord/shared';

const settingsEntry = (page: Page, label: string) =>
  page.getByTestId(TestId.SETTINGS_SIDEBAR_ENTRY).filter({ hasText: label });

const openServerSettings = async (page: Page) => {
  await page.getByTestId(TestId.SERVER_MENU_TRIGGER).click();
  await page.getByTestId(TestId.SERVER_MENU_SERVER_SETTINGS).click();
};

export { openServerSettings, settingsEntry };
