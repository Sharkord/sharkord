import { ChannelPicker, RolePicker, UserPicker } from '@/components/pickers';
import { cn } from '@/lib/utils';
import type { ChannelType, TChannel, TCommandArg } from '@sharkord/shared';
import {
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch
} from '@sharkord/ui';
import { memo, useCallback, useMemo, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

const NONE_VALUE = '__none__';

type TCommandArgControlProps = {
  arg: TCommandArg;
  value: string;
  onChange: (name: string, value: string) => void;
  onEnter?: () => void;
  id?: string;
  placeholder?: string;
  className?: string;
};

export const CommandArgControl = memo(
  ({
    arg,
    value,
    onChange,
    onEnter,
    id,
    placeholder,
    className
  }: TCommandArgControlProps) => {
    const { t } = useTranslation('common');

    const handleInput = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => {
        onChange(arg.name, event.target.value);
      },
      [onChange, arg.name]
    );

    const handleSelect = useCallback(
      (picked: string) => {
        onChange(arg.name, picked === NONE_VALUE ? '' : picked);
      },
      [onChange, arg.name]
    );

    const handleSwitch = useCallback(
      (checked: boolean) => {
        onChange(arg.name, String(checked));
      },
      [onChange, arg.name]
    );

    const handlePick = useCallback(
      (picked: number | null) => {
        onChange(arg.name, picked === null ? '' : String(picked));
      },
      [onChange, arg.name]
    );

    const channelTypes = arg.type === 'channel' ? arg.channelTypes : undefined;

    const channelFilter = useMemo(() => {
      if (!channelTypes) return undefined;

      return (channel: TChannel) =>
        channelTypes.includes(channel.type as ChannelType);
    }, [channelTypes]);

    const choices = 'choices' in arg ? arg.choices : undefined;
    const pickedId = value ? Number(value) : null;

    const pickerPlaceholder = arg.required ? placeholder : undefined;

    if (choices) {
      return (
        <Select value={value || NONE_VALUE} onValueChange={handleSelect}>
          <SelectTrigger id={id} className={cn('w-full', className)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {!arg.required && (
                <SelectItem value={NONE_VALUE}>{t('pickerNone')}</SelectItem>
              )}
              {choices.map((choice) => (
                <SelectItem key={choice.value} value={String(choice.value)}>
                  {choice.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      );
    }

    if (arg.type === 'boolean') {
      return (
        <Switch
          id={id}
          checked={value === 'true'}
          onCheckedChange={handleSwitch}
        />
      );
    }

    if (arg.type === 'user') {
      return (
        <UserPicker
          id={id}
          value={pickedId}
          onChange={handlePick}
          placeholder={pickerPlaceholder}
          required={arg.required}
          className={cn('w-full', className)}
        />
      );
    }

    if (arg.type === 'channel') {
      return (
        <ChannelPicker
          id={id}
          value={pickedId}
          onChange={handlePick}
          filter={channelFilter}
          placeholder={pickerPlaceholder}
          required={arg.required}
          className={cn('w-full', className)}
        />
      );
    }

    if (arg.type === 'role') {
      return (
        <RolePicker
          id={id}
          value={pickedId}
          onChange={handlePick}
          placeholder={pickerPlaceholder}
          required={arg.required}
          className={cn('w-full', className)}
        />
      );
    }

    if (arg.type === 'number') {
      return (
        <Input
          id={id}
          type="number"
          min={arg.min}
          max={arg.max}
          step={arg.integer ? 1 : 'any'}
          placeholder={placeholder}
          className={className}
          value={value}
          onChange={handleInput}
          onEnter={onEnter}
        />
      );
    }

    return (
      <Input
        id={id}
        type={arg.sensitive ? 'password' : 'text'}
        autoComplete="off"
        maxLength={arg.maxLength}
        placeholder={placeholder}
        className={className}
        value={value}
        onChange={handleInput}
        onEnter={onEnter}
      />
    );
  }
);
