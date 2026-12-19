import { Check, ChevronDown, Search } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode
} from 'react';
import { cn } from '../lib/utils';
import { Button } from './button';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

type TComboboxOption = { value: string; label: string; icon?: ReactNode };

type TComboboxProps = {
  options: readonly TComboboxOption[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  unknownLabel?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
};

type TComboboxItemProps = {
  id: string;
  option: TComboboxOption;
  index: number;
  selected: boolean;
  active: boolean;
  onPick: (value: string) => void;
  onHover: (index: number) => void;
};

const ComboboxItem = memo(
  ({
    id,
    option,
    index,
    selected,
    active,
    onPick,
    onHover
  }: TComboboxItemProps) => {
    const ref = useRef<HTMLDivElement>(null);

    const handleClick = useCallback(
      () => onPick(option.value),
      [onPick, option.value]
    );

    const handleMouseMove = useCallback(() => onHover(index), [onHover, index]);

    useEffect(() => {
      if (!active) return;

      ref.current?.scrollIntoView({ block: 'nearest' });
    }, [active]);

    return (
      <div
        ref={ref}
        id={id}
        role="option"
        aria-selected={selected}
        data-active={active || undefined}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        className="data-[active]:bg-accent data-[active]:text-accent-foreground relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pointer-coarse:py-2.5 pr-8 pl-2 text-sm select-none [&_svg]:shrink-0"
      >
        <span className="pointer-events-none absolute right-2 flex size-3.5 items-center justify-center">
          {selected && <Check className="size-4" />}
        </span>
        {option.icon}
        <span className="flex-1 truncate">{option.label}</span>
      </div>
    );
  }
);

const Combobox = memo(
  ({
    options,
    value,
    onChange,
    multiple = false,
    placeholder,
    searchPlaceholder,
    emptyLabel,
    unknownLabel,
    disabled,
    id,
    'aria-label': ariaLabel,
    className
  }: TComboboxProps) => {
    const listId = useId();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);

    const filtered = useMemo(() => {
      const needle = query.trim().toLowerCase();

      if (!needle) return options;

      return options.filter((option) =>
        option.label.toLowerCase().includes(needle)
      );
    }, [options, query]);

    // a value with no option left (deleted, or no longer visible) still shows,
    // so it is never mistaken for an empty choice
    const selectedOptions = useMemo<TComboboxOption[]>(
      () =>
        value.map(
          (selected) =>
            options.find((option) => option.value === selected) ?? {
              value: selected,
              label: unknownLabel ?? selected
            }
        ),
      [options, value, unknownLabel]
    );

    const handleOpenChange = useCallback((next: boolean) => {
      setOpen(next);
      setQuery('');
      setActiveIndex(0);
    }, []);

    const handlePick = useCallback(
      (picked: string) => {
        const isSelected = value.includes(picked);

        if (multiple) {
          if (isSelected) {
            onChange(value.filter((selected) => selected !== picked));
          } else {
            onChange([...value, picked]);
          }

          return;
        }

        // picking the current value again clears a single choice
        if (isSelected) {
          onChange([]);
        } else {
          onChange([picked]);
        }

        handleOpenChange(false);
      },
      [value, multiple, onChange, handleOpenChange]
    );

    const handleQueryChange = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => {
        setQuery(event.target.value);
        setActiveIndex(0);
      },
      []
    );

    const handleKeyDown = useCallback(
      (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveIndex((index) => Math.max(index - 1, 0));
        } else if (event.key === 'Enter') {
          event.preventDefault();

          const option = filtered[activeIndex];

          if (option) {
            handlePick(option.value);
          }
        }
      },
      [filtered, activeIndex, handlePick]
    );

    let triggerContent: ReactNode = (
      <span className="text-muted-foreground truncate">{placeholder}</span>
    );

    const [firstSelected] = selectedOptions;

    if (selectedOptions.length === 1 && firstSelected) {
      triggerContent = (
        <span className="flex min-w-0 items-center gap-2">
          {firstSelected.icon}
          <span className="truncate">{firstSelected.label}</span>
        </span>
      );
    } else if (selectedOptions.length > 1) {
      triggerContent = (
        <span className="truncate">
          {selectedOptions.map((option) => option.label).join(', ')}
        </span>
      );
    }

    const activeOption = filtered[activeIndex];

    return (
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            id={id}
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            disabled={disabled}
            aria-controls={listId}
            className={cn('justify-between font-normal', className)}
          >
            {triggerContent}
            <ChevronDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-56 p-0"
        >
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="text-muted-foreground size-4 shrink-0" />
            <input
              value={query}
              onChange={handleQueryChange}
              onKeyDown={handleKeyDown}
              placeholder={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={
                activeOption ? `${listId}-${activeOption.value}` : undefined
              }
              className="placeholder:text-muted-foreground h-9 w-full bg-transparent text-sm outline-hidden"
            />
          </div>
          <div
            id={listId}
            role="listbox"
            aria-multiselectable={multiple}
            className="max-h-64 overflow-y-auto p-1"
          >
            {filtered.length === 0 && (
              <p className="text-muted-foreground px-2 py-4 text-center text-sm">
                {emptyLabel}
              </p>
            )}
            {filtered.map((option, index) => (
              <ComboboxItem
                key={option.value}
                id={`${listId}-${option.value}`}
                option={option}
                index={index}
                selected={value.includes(option.value)}
                active={index === activeIndex}
                onPick={handlePick}
                onHover={setActiveIndex}
              />
            ))}
          </div>
        </PopoverContent>
      </Popover>
    );
  }
);

export { Combobox, type TComboboxOption };
