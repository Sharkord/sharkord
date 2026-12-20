import type { TPluginPickerProps } from '@sharkord/shared';
import { Combobox, type TComboboxOption } from '@sharkord/ui';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

const NONE_VALUE = '0';

type TPickerEntry<T> = { item: T; option: TComboboxOption };

type TIdPickerProps<T> = TPluginPickerProps<T> & {
  entries: readonly TPickerEntry<T>[];
};

const getSelectedIds = <T,>(props: TPluginPickerProps<T>): number[] => {
  if (props.multiple) return props.value;
  if (props.value === null) return [];

  return [props.value];
};

const IdPickerInner = <T,>(props: TIdPickerProps<T>) => {
  const { t } = useTranslation('common');
  const { entries, filter, required, placeholder } = props;
  const noneLabel = placeholder || t('pickerNone');
  const selectedKey = getSelectedIds(props).join(',');

  const selectedValues = useMemo(
    () => (selectedKey ? selectedKey.split(',') : []),
    [selectedKey]
  );

  const options = useMemo(() => {
    const visible = entries
      .filter(
        ({ item, option }) =>
          !filter || filter(item) || selectedValues.includes(option.value)
      )
      .map(({ option }) => option);

    if (props.multiple || required) return visible;

    return [{ value: NONE_VALUE, label: noneLabel }, ...visible];
  }, [entries, filter, selectedValues, props.multiple, required, noneLabel]);

  let selected = selectedValues;

  if (!props.multiple && !required && selected.length === 0) {
    selected = [NONE_VALUE];
  }

  const handleChange = useCallback(
    (values: string[]) => {
      if (props.multiple) {
        props.onChange(values.map(Number));

        return;
      }

      const [picked] = values;

      if (picked && picked !== NONE_VALUE) {
        props.onChange(Number(picked));
      } else if (!required) {
        props.onChange(null);
      }
    },
    [props, required]
  );

  return (
    <Combobox
      options={options}
      value={selected}
      onChange={handleChange}
      multiple={props.multiple}
      placeholder={noneLabel}
      searchPlaceholder={t('pickerSearch')}
      emptyLabel={t('pickerEmpty')}
      unknownLabel={t('pickerUnknown')}
      disabled={props.disabled}
      id={props.id}
      aria-label={props['aria-label']}
      className={props.className}
    />
  );
};

const IdPicker = memo(IdPickerInner) as typeof IdPickerInner;

export { IdPicker };
export type { TPickerEntry };
