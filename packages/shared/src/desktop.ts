import type { TAppNotification, TNotificationTarget } from './notifications';

export type TDesktopUnreadState = {
  count: number;
  mentioned: boolean;
};

export const DESKTOP_CONNECTION_STATES = [
  'connecting',
  'connected',
  'signed-out',
  'disconnected'
] as const;

export type TDesktopConnectionState =
  (typeof DESKTOP_CONNECTION_STATES)[number];

export type TDesktopHotkeyBinding = {
  actionId: string;
  combo: string;
};

export type TDesktopHotkeyPhase = 'down' | 'up';

// systemManaged: the desktop environment owns the keys (wayland), the user approves and
// changes them in its own settings
export type TDesktopHotkeyCapabilities = {
  keyUp: boolean;
  systemManaged: boolean;
};

export const DESKTOP_HOTKEY_ERROR_REASONS = [
  'unsupported',
  'needs-modifier',
  'taken',
  'declined'
] as const;

export type TDesktopHotkeyErrorReason =
  (typeof DESKTOP_HOTKEY_ERROR_REASONS)[number];

export type TDesktopHotkeyError = {
  actionId: string;
  reason: TDesktopHotkeyErrorReason;
};

const ACCELERATOR_MODIFIERS: Record<string, string> = {
  ctrl: 'Control',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Super'
};

// physical key codes, as the key picker records them, to electron's key names
const ACCELERATOR_NAMED_KEYS: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  CapsLock: 'Capslock',
  NumLock: 'Numlock',
  ScrollLock: 'Scrolllock',
  PrintScreen: 'PrintScreen',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec',
  MediaPlayPause: 'MediaPlayPause',
  MediaStop: 'MediaStop',
  MediaTrackNext: 'MediaNextTrack',
  MediaTrackPrevious: 'MediaPreviousTrack',
  AudioVolumeUp: 'VolumeUp',
  AudioVolumeDown: 'VolumeDown',
  AudioVolumeMute: 'VolumeMute'
};

const ACCELERATOR_PATTERN_KEYS: [
  RegExp,
  (match: RegExpMatchArray) => string
][] = [
  [/^Key([A-Z])$/, ([, letter]) => letter!],
  [/^Digit([0-9])$/, ([, digit]) => digit!],
  [/^Numpad([0-9])$/, ([, digit]) => `num${digit}`],
  [/^(F(?:[1-9]|1[0-9]|2[0-4]))$/, ([, key]) => key!]
];

const keyToAccelerator = (code: string) => {
  const named = ACCELERATOR_NAMED_KEYS[code];

  if (named) {
    return named;
  }

  for (const [pattern, toKey] of ACCELERATOR_PATTERN_KEYS) {
    const match = code.match(pattern);

    if (match) {
      return toKey(match);
    }
  }

  return undefined;
};

export type TComboToAcceleratorResult =
  | { accelerator: string }
  | { error: Extract<TDesktopHotkeyErrorReason, 'unsupported'> };

// the desktop app registers combos through electron accelerators and the
// client routes the unsupported ones to the bridge fallback, so both sides
// have to agree on which combos the desktop can take
export const comboToAccelerator = (
  combo: string
): TComboToAcceleratorResult => {
  const parts = combo.split('+');
  const code = parts.pop();

  if (!code) {
    return { error: 'unsupported' };
  }

  const modifiers = parts.map((part) => ACCELERATOR_MODIFIERS[part]);

  if (modifiers.some((modifier) => modifier === undefined)) {
    return { error: 'unsupported' };
  }

  const key = keyToAccelerator(code);

  if (!key) {
    return { error: 'unsupported' };
  }

  return { accelerator: [...modifiers, key].join('+') };
};

export type TDesktopBridge = {
  getServerListVisible: () => Promise<boolean>;
  onServerListVisibleChange: (
    listener: (visible: boolean) => void
  ) => () => void;
  toggleServerList: () => Promise<void>;
  openSettings: () => Promise<void>;
  setUnreadState: (state: TDesktopUnreadState) => void;
  setConnectionState: (state: TDesktopConnectionState) => void;
  setVoiceActive: (active: boolean) => void;
  startSystemAudio: () => Promise<boolean>;
  stopSystemAudio: () => Promise<void>;
  showNotification: (notification: TAppNotification) => void;
  setHotkeys: (
    bindings: TDesktopHotkeyBinding[]
  ) => Promise<TDesktopHotkeyError[]>;
  getHotkeyCapabilities: () => Promise<TDesktopHotkeyCapabilities>;
  onHotkey: (
    listener: (actionId: string, phase: TDesktopHotkeyPhase) => void
  ) => () => void;
  onHotkeyErrors: (
    listener: (errors: TDesktopHotkeyError[]) => void
  ) => () => void;
  onNotificationClick: (
    listener: (target: TNotificationTarget) => void
  ) => () => void;
};

// must match exactly between the desktop app and a server's client
// this will be changed in the future for a better versioning scheme
// a bump splits every desktop app from every server on another version, so only bump when
// there is no way around it. if a change can stay compatible without being super hacky, do
// that instead and list the cleanup it leaves behind below, so it ships with the next bump
//
// pending for version 2:
// - remove 'needs-modifier' from DESKTOP_HOTKEY_ERROR_REASONS and its client translation,
//   the desktop app no longer sends it but version 1 apps still do
export const DESKTOP_BRIDGE_VERSION = 1;

// this should NEVER change, it is how every client and desktop app of any version find
export type TDesktopEntry = {
  version: number;
  connect: (clientVersion: number) => TDesktopBridge | undefined;
};

// server-outdated: the server's client is older than the desktop app,
// app-outdated: the desktop app is older than the server's client
export const DESKTOP_MISMATCHES = ['server-outdated', 'app-outdated'] as const;

export type TDesktopMismatch = (typeof DESKTOP_MISMATCHES)[number];

export const getDesktopMismatch = (
  desktopVersion: number,
  clientVersion: number
): TDesktopMismatch | undefined => {
  if (clientVersion < desktopVersion) {
    return 'server-outdated';
  }

  if (clientVersion > desktopVersion) {
    return 'app-outdated';
  }

  return undefined;
};

export const DESKTOP_PROTOCOL = 'sharkord';

export const DESKTOP_ADD_SERVER_ACTION = 'add-server';

export const getDesktopAddServerLink = (serverUrl: string) =>
  `${DESKTOP_PROTOCOL}://${DESKTOP_ADD_SERVER_ACTION}?url=${encodeURIComponent(serverUrl)}`;
