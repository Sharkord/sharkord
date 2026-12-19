import { PencilIcon } from 'lucide-react';
import { HexColorPicker } from 'react-colorful';
import { cn } from '../lib/utils';
import { Button } from './button';
import { Input } from './input';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

type TColorPickerProps = {
  value?: string;
  onChange?: (value: string) => void;
  error?: string;
  defaultValue?: string;
  className?: string;
};

const ColorPicker = ({
  value,
  onChange,
  defaultValue = '#FFFFFF',
  error,
  className
}: TColorPickerProps) => {
  return (
    <div className="flex flex-col">
      <Popover>
        <PopoverTrigger asChild>
          <div
            className={cn(
              'relative group cursor-pointer w-full h-32',
              className
            )}
          >
            <div
              style={{ backgroundColor: value }}
              className={cn(
                'w-full h-full rounded-md border transition-opacity group-hover:opacity-70',
                error ? 'border-red-500' : 'border-border'
              )}
            />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 reveal:opacity-100 transition-opacity rounded-md">
              <div className="flex aspect-square h-1/2 max-h-12 items-center justify-center rounded-full bg-black/50">
                <PencilIcon className="h-1/2 w-1/2 text-white" />
              </div>
            </div>
          </div>
        </PopoverTrigger>
        <PopoverContent className="flex flex-col gap-2 w-fit h-fit overflow-x-hidden p-2 rounded-2xl">
          <HexColorPicker
            className="[&_[class$=pointer]]:size-4!"
            color={value}
            onChange={onChange}
          />
          <Input
            className="w-0 min-w-full"
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange?.(defaultValue)}
          >
            Reset
          </Button>
        </PopoverContent>
      </Popover>
      {error && <span className="text-sm text-red-500 mt-1">{error}</span>}
    </div>
  );
};

export { ColorPicker };
