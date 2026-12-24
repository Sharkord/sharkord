import type { TSavedServer } from '@sharkord/shared';
import { Storage } from 'expo-sqlite/kv-store';
import { z } from 'zod';

const STORAGE_KEY = 'servers';

export type TMobileServer = TSavedServer & {
  isMicrophoneAllowed: boolean;
  isCameraAllowed: boolean;
};

export type TServerStore = {
  servers: TMobileServer[];
  selectedId: string | null;
};

const storeSchema: z.ZodType<TServerStore> = z.object({
  servers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      url: z.string(),
      iconUrl: z.string().nullable(),
      isMicrophoneAllowed: z.boolean().default(false),
      isCameraAllowed: z.boolean().default(false)
    })
  ),
  selectedId: z.string().nullable()
});

export const readServerStore = (): TServerStore => {
  try {
    const raw = Storage.getItemSync(STORAGE_KEY);

    if (raw) {
      return storeSchema.parse(JSON.parse(raw));
    }
  } catch (error) {
    // a corrupt store just means a fresh start
    console.error(error);
  }

  return { servers: [], selectedId: null };
};

export const writeServerStore = (store: TServerStore) => {
  Storage.setItemSync(STORAGE_KEY, JSON.stringify(store));
};
