import {
  shouldUseFallbackImage,
  type TEmojiItem
} from '@/components/tiptap-input/helpers';
import { cn } from '@/lib/utils';
import { memo, useCallback } from 'react';

type TQuickReactionButtonProps = {
  emoji: TEmojiItem;
  isLarge?: boolean;
  onSelect: (emoji: TEmojiItem) => void;
};

const QuickReactionButton = memo(
  ({ emoji, isLarge, onSelect }: TQuickReactionButtonProps) => {
    const handleClick = useCallback(() => onSelect(emoji), [onSelect, emoji]);

    let content = <span>{emoji.name}</span>;

    if (emoji.emoji && !shouldUseFallbackImage(emoji)) {
      content = <span>{emoji.emoji}</span>;
    } else if (emoji.fallbackImage) {
      content = (
        <img
          src={emoji.fallbackImage}
          alt={emoji.name}
          className={cn('w-5 h-5 object-contain', isLarge && 'size-7')}
        />
      );
    }

    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'w-6 h-6 flex items-center justify-center hover:bg-accent rounded-md transition-colors text-md',
          isLarge && 'size-12 rounded-full bg-secondary text-2xl'
        )}
        title={`:${emoji.shortcodes[0]}:`}
      >
        {content}
      </button>
    );
  }
);

export { QuickReactionButton };
