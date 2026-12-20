import { ChannelPicker, RolePicker } from '@/components/pickers';
import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { getTRPCClient } from '@/lib/trpc';
import {
  isMultipleSetting,
  isReferenceSetting,
  type TPluginSettingDefinition
} from '@sharkord/shared';
import {
  Combobox,
  Group,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsSection,
  Switch,
  Textarea,
  type TComboboxOption
} from '@sharkord/ui';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

type TPluginSettingValues = Record<string, unknown>;

type TOptionsFieldProps = {
  definition: TPluginSettingDefinition;
  value: unknown;
  options: readonly TComboboxOption[];
  onChange: (key: string, value: unknown) => void;
};

type TFieldProps = Omit<TOptionsFieldProps, 'options'>;

const EMPTY_OPTIONS: TComboboxOption[] = [];

const OptionsField = memo(
  ({ definition, value, options, onChange }: TOptionsFieldProps) => {
    const { t } = useTranslation('settings');
    const { t: tCommon } = useTranslation('common');
    const noneLabel = definition.noneLabel || t('settingNoneOption');

    const handleSelect = useCallback(
      (selected: string) => onChange(definition.key, selected),
      [onChange, definition.key]
    );

    const handleMultiChange = useCallback(
      (selected: string[]) => onChange(definition.key, selected),
      [onChange, definition.key]
    );

    const selected = useMemo(
      () => (Array.isArray(value) ? value.map(String) : []),
      [value]
    );

    if (isMultipleSetting(definition)) {
      return (
        <Combobox
          multiple
          className="max-w-xs"
          options={options}
          value={selected}
          onChange={handleMultiChange}
          placeholder={noneLabel}
          searchPlaceholder={tCommon('pickerSearch')}
          emptyLabel={tCommon('pickerEmpty')}
        />
      );
    }

    return (
      <Select value={String(value ?? '')} onValueChange={handleSelect}>
        <SelectTrigger className="max-w-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
);

const ReferenceField = memo(({ definition, value, onChange }: TFieldProps) => {
  const { t } = useTranslation('settings');
  const placeholder = definition.noneLabel || t('settingNoneOption');
  const Picker = definition.type === 'role' ? RolePicker : ChannelPicker;

  const handleSingle = useCallback(
    (id: number | null) => onChange(definition.key, id ?? 0),
    [onChange, definition.key]
  );

  const handleMultiple = useCallback(
    (ids: number[]) => onChange(definition.key, ids),
    [onChange, definition.key]
  );

  if (isMultipleSetting(definition)) {
    return (
      <Picker
        multiple
        className="max-w-xs"
        placeholder={placeholder}
        value={Array.isArray(value) ? value.map(Number) : []}
        onChange={handleMultiple}
      />
    );
  }

  return (
    <Picker
      className="max-w-xs"
      placeholder={placeholder}
      value={Number(value) || null}
      onChange={handleSingle}
    />
  );
});

type TSettingFieldProps = {
  definition: TPluginSettingDefinition;
  value: unknown;
  isSecretSet: boolean;
  onChange: (key: string, value: unknown) => void;
};

const SettingField = memo(
  ({ definition, value, isSecretSet, onChange }: TSettingFieldProps) => {
    const { t } = useTranslation('settings');
    const handleSwitch = useCallback(
      (checked: boolean) => onChange(definition.key, checked),
      [onChange, definition.key]
    );

    const handleInput = useCallback(
      (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const raw = e.target.value;

        onChange(definition.key, definition.type === 'number' ? +raw : raw);
      },
      [onChange, definition.key, definition.type]
    );

    let field = (
      <Textarea
        className="max-h-64 overflow-y-auto"
        value={String(value ?? '')}
        onChange={handleInput}
      />
    );

    if (definition.type === 'boolean') {
      field = (
        <Switch checked={Boolean(value)} onCheckedChange={handleSwitch} />
      );
    } else if (definition.type === 'number') {
      field = (
        <Input
          type="number"
          className="max-w-xs"
          value={value === undefined ? '' : String(value)}
          onChange={handleInput}
        />
      );
    } else if (definition.type === 'secret') {
      // the stored value never reaches the client, so an empty box means keep it
      field = (
        <Input
          type="password"
          autoComplete="new-password"
          className="max-w-md"
          placeholder={
            isSecretSet
              ? t('secretSetPlaceholder')
              : t('secretUnsetPlaceholder')
          }
          value={String(value ?? '')}
          onChange={handleInput}
        />
      );
    } else if (definition.type === 'enum') {
      field = (
        <OptionsField
          definition={definition}
          value={value}
          options={definition.options ?? EMPTY_OPTIONS}
          onChange={onChange}
        />
      );
    } else if (isReferenceSetting(definition)) {
      field = (
        <ReferenceField
          definition={definition}
          value={value}
          onChange={onChange}
        />
      );
    }

    return (
      <Group label={definition.name} description={definition.description}>
        {field}
      </Group>
    );
  }
);

type TPluginSettingsProps = {
  pluginId: string;
  definitions: TPluginSettingDefinition[];
  values: TPluginSettingValues;
  secretsSet: string[];
};

const PluginSettings = memo(
  ({
    pluginId,
    definitions,
    values: savedValues,
    secretsSet
  }: TPluginSettingsProps) => {
    const { t } = useTranslation('settings');
    // the saved values are the diff baseline, so only the keys the admin touched are written
    const savedRef = useRef(savedValues);

    const onSave = useCallback(
      async (values: TPluginSettingValues) => {
        const trpc = getTRPCClient();

        for (const definition of definitions) {
          const value = values[definition.key];

          if (value === savedRef.current[definition.key]) continue;
          if (definition.type === 'secret' && !String(value ?? '')) continue;

          await trpc.plugins.updateSetting.mutate({
            pluginId,
            key: definition.key,
            value: value as string | number | boolean | string[] | number[]
          });
        }

        savedRef.current = values;
      },
      [pluginId, definitions]
    );

    const { values, onChange } = useSettingsForm<TPluginSettingValues>({
      initialValues: savedValues,
      onSave,
      successMessage: t('pluginSettingsSaved'),
      errorMessage: t('failedSavePluginSettings')
    });

    const handleChange = useCallback(
      (key: string, value: unknown) => onChange(key, value),
      [onChange]
    );

    return (
      <SettingsSection
        title={t('pluginSettingsTitle')}
        description={t('pluginSettingsDesc')}
      >
        {definitions.map((definition) => (
          <SettingField
            key={definition.key}
            definition={definition}
            value={values[definition.key]}
            isSecretSet={secretsSet.includes(definition.key)}
            onChange={handleChange}
          />
        ))}
      </SettingsSection>
    );
  }
);

export { PluginSettings };
