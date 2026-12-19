import { memo, type ReactNode, type Ref } from 'react';

type THeaderBarProps = {
  leading?: ReactNode;
  children?: ReactNode;
  beforeActions?: ReactNode;
  actions?: ReactNode;
  trailing?: ReactNode;
  titleRef?: Ref<HTMLDivElement>;
  actionsRef?: Ref<HTMLDivElement>;
};

const HeaderBar = memo(
  ({
    leading,
    children,
    beforeActions,
    actions,
    trailing,
    titleRef,
    actionsRef
  }: THeaderBarProps) => (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-2 md:px-4">
      {leading}
      <div ref={titleRef} className="flex min-w-0 flex-1 items-center gap-2">
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-3 pointer-coarse:gap-4">
        {beforeActions}
        <div
          ref={actionsRef}
          className="flex items-center gap-3 empty:hidden pointer-coarse:gap-4"
        >
          {actions}
        </div>
        {trailing}
      </div>
    </div>
  )
);

export { HeaderBar };
