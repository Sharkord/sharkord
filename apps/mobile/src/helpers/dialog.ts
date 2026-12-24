import { i18n } from '@/i18n';
import { useSyncExternalStore } from 'react';

type TDialog = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
};

type TOpenDialog = TDialog & {
  resolve: (isConfirmed: boolean) => void;
};

let dialogs: TOpenDialog[] = [];

const listeners = new Set<() => void>();

const setDialogs = (next: TOpenDialog[]) => {
  dialogs = next;

  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const getCurrentDialog = () => dialogs[0];

export const showDialog = (dialog: TDialog) =>
  new Promise<boolean>((resolve) => {
    setDialogs([...dialogs, { ...dialog, resolve }]);
  });

export const showError = (error: unknown) => {
  console.error(error);
  showDialog({ title: i18n.t('somethingWentWrong') });
};

export const answerDialog = (isConfirmed: boolean) => {
  const [current, ...others] = dialogs;

  if (!current) return;

  setDialogs(others);

  current.resolve(isConfirmed);
};

export const useCurrentDialog = () =>
  useSyncExternalStore(subscribe, getCurrentDialog);
