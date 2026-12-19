import type { TSearchResultFile, TSearchResultMessage } from '@sharkord/shared';

export type TUnifiedSearchResult =
  | {
      type: 'message';
      createdAt: number;
      key: string;
      item: TSearchResultMessage;
    }
  | {
      type: 'file';
      createdAt: number;
      key: string;
      item: TSearchResultFile;
    };
