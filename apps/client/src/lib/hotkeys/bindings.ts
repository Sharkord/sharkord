import type { THotkeyAction, THotkeyBinding } from './types';

// earlier builds recorded extra keys without a code as UNK168, the current
// name for the same key is Unknown168, so stored combos are renamed on load
const normalizeCombo = (combo: string): string =>
  combo
    .split('+')
    .map((part, index, parts) =>
      index === parts.length - 1 && /^UNK\d+$/.test(part)
        ? `Unknown${part.slice('UNK'.length)}`
        : part
    )
    .join('+');

const findBindingOwner = (
  bindings: THotkeyBinding[],
  actionId: string,
  combo: string
) =>
  bindings.find(
    (bind) =>
      normalizeCombo(bind.combo) === normalizeCombo(combo) &&
      bind.actionId !== actionId
  );

const findConflictLabel = (
  bindings: THotkeyBinding[],
  actions: THotkeyAction[],
  actionId: string,
  combo: string
) => {
  const owner = findBindingOwner(bindings, actionId, combo);

  if (!owner) {
    return undefined;
  }

  const action = actions.find(({ id }) => id === owner.actionId);

  return action ? action.label : owner.actionId;
};

export { findBindingOwner, findConflictLabel, normalizeCombo };
