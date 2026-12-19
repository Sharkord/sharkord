import { parseArgsStringToArgv } from 'string-argv';

const parseCommandArgs = (plainText: string) => {
  const tokens = parseArgsStringToArgv(plainText);
  const [first, ...args] = tokens;

  if (!first?.startsWith('/')) {
    return { commandName: undefined, args: [] };
  }

  return {
    commandName: first.slice(1),
    args
  };
};

export { parseCommandArgs };
