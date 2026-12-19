import { CommandArgControl } from '@/components/command-arg-control';
import type { TCommandArgValues } from '@/components/command-arg-control/helpers';
import type { TCommandArg } from '@sharkord/shared';
import { Group } from '@sharkord/ui';
import { memo } from 'react';

type TArgsProps = {
  args: TCommandArg[];
  values: TCommandArgValues;
  onChange: (argName: string, value: string) => void;
  onEnter: () => void;
};

const Args = memo(({ args, values, onChange, onEnter }: TArgsProps) => (
  <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
    {args.map((arg) => (
      <Group
        key={arg.name}
        label={arg.name}
        description={arg.description}
        required={arg.required}
      >
        <CommandArgControl
          arg={arg}
          value={values[arg.name] ?? ''}
          onChange={onChange}
          onEnter={onEnter}
        />
      </Group>
    ))}
  </div>
));

export { Args };
