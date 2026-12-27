type TModifierState = Pick<
  KeyboardEvent,
  'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
>;

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'AltGraph',
  'MetaLeft',
  'MetaRight'
]);

// modifier keyCodes, for presses that arrive without a usable code
const MODIFIER_KEYCODES = new Set([
  16, // shift
  17, // control
  18, // alt
  91, // meta left
  92, // meta right
  225 // alt graph
]);

const MODIFIER_LABELS: Record<string, string> = {
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta'
};

// combos a page cannot take from the browser (tabs and windows) or that belong
// to the OS. meta is the Windows or Super key, which desktops use for their own
const RESERVED_COMBOS = new Set([
  'ctrl+KeyW',
  'ctrl+KeyT',
  'ctrl+KeyN',
  'ctrl+KeyQ',
  'ctrl+shift+KeyW',
  'ctrl+shift+KeyT',
  'ctrl+shift+KeyN',
  'ctrl+Tab',
  'ctrl+shift+Tab',
  'ctrl+PageUp',
  'ctrl+PageDown',
  'ctrl+F4',
  'alt+F4',
  'alt+Tab',
  'alt+Escape',
  'ctrl+Escape',
  'ctrl+alt+Delete'
]);

const withModifiers = (modifiers: TModifierState, key: string) => {
  const parts: string[] = [];

  if (modifiers.ctrlKey) parts.push('ctrl');
  if (modifiers.altKey) parts.push('alt');
  if (modifiers.shiftKey) parts.push('shift');
  if (modifiers.metaKey) parts.push('meta');

  return [...parts, key].join('+');
};

// uses the code, not the key, so a bind survives a layout change and the
// bridge only needs one table from code to native keycode
const comboFromKeyboardEvent = (event: KeyboardEvent) => {
  if (MODIFIER_CODES.has(event.code)) {
    return undefined;
  }

  // keys without a usable code (extra keyboard keys) keep their keyCode under
  // an UnknownNNN name. the bridge reports the same code on Windows, where
  // both sides see the virtual-key code; on other platforms the numeric
  // domains differ and such combos simply never match there
  let key: string | undefined;

  if (event.code && event.code !== 'Unidentified') {
    key = event.code;
  } else if (event.keyCode > 0 && !MODIFIER_KEYCODES.has(event.keyCode)) {
    key = `Unknown${event.keyCode}`;
  }

  if (!key) {
    return undefined;
  }

  return withModifiers(event, key);
};

const isReservedCombo = (combo: string) => {
  const keys = combo.split('+');

  return RESERVED_COMBOS.has(combo) || keys.includes('meta');
};

const formatKey = (key: string) => {
  const modifier = MODIFIER_LABELS[key];

  if (modifier) {
    return modifier;
  }

  if (key.startsWith('Key')) {
    return key.slice('Key'.length);
  }

  if (key.startsWith('Digit')) {
    return key.slice('Digit'.length);
  }

  return key;
};

const formatCombo = (combo: string) => {
  const keys = combo.split('+');
  const labels = keys.map(formatKey);

  return labels.join(' + ');
};

const isMac = () => navigator.userAgent.includes('Macintosh');

const MAC_ACCELERATOR_LABELS: Record<string, string> = {
  CmdOrCtrl: '⌘',
  Cmd: '⌘',
  Command: '⌘',
  Ctrl: '⌃',
  Control: '⌃',
  Alt: '⌥',
  Option: '⌥',
  Shift: '⇧'
};

const ACCELERATOR_LABELS: Record<string, string> = {
  CmdOrCtrl: 'Ctrl',
  Control: 'Ctrl',
  Option: 'Alt'
};

const formatAccelerator = (accelerator: string) => {
  const keys = accelerator.split('+');

  if (isMac()) {
    return keys.map((key) => MAC_ACCELERATOR_LABELS[key] ?? key).join('');
  }

  return keys.map((key) => ACCELERATOR_LABELS[key] ?? key).join('+');
};

export {
  comboFromKeyboardEvent,
  formatAccelerator,
  formatCombo,
  isReservedCombo
};
