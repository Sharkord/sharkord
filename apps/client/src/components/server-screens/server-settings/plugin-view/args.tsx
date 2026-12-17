import type { TCommandArg } from '@sharkord/shared';
import { Group, Input, Switch } from '@sharkord/ui';
import { memo, useCallback } from 'react';

type TArgFieldProps = {
  arg: TCommandArg;
  value: unknown;
  onChange: (argName: string, value: unknown) => void;
  onEnter: () => void;
};

const ArgField = memo(({ arg, value, onChange, onEnter }: TArgFieldProps) => {
  const handleSwitch = useCallback(
    (checked: boolean) => onChange(arg.name, checked),
    [onChange, arg.name]
  );

  const handleInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;

      if (raw === '') {
        onChange(arg.name, undefined);

        return;
      }

      onChange(arg.name, arg.type === 'number' ? Number(raw) : raw);
    },
    [onChange, arg.name, arg.type]
  );

  let field = (
    <Input
      type={arg.sensitive ? 'password' : 'text'}
      autoComplete="off"
      className="max-w-md"
      value={value === undefined ? '' : String(value)}
      onChange={handleInput}
      onEnter={onEnter}
    />
  );

  if (arg.type === 'boolean') {
    field = <Switch checked={Boolean(value)} onCheckedChange={handleSwitch} />;
  } else if (arg.type === 'number') {
    field = (
      <Input
        type="number"
        className="max-w-xs"
        value={value === undefined ? '' : String(value)}
        onChange={handleInput}
        onEnter={onEnter}
      />
    );
  }

  return (
    <Group
      label={arg.name}
      description={arg.description}
      required={arg.required && arg.type !== 'boolean'}
    >
      {field}
    </Group>
  );
});

type TArgsProps = {
  args: TCommandArg[];
  values: Record<string, unknown>;
  onChange: (argName: string, value: unknown) => void;
  onEnter: () => void;
};

const Args = memo(({ args, values, onChange, onEnter }: TArgsProps) => (
  <div className="space-y-4">
    {args.map((arg) => (
      <ArgField
        key={arg.name}
        arg={arg}
        value={values[arg.name]}
        onChange={onChange}
        onEnter={onEnter}
      />
    ))}
  </div>
));

export { Args };
