import { memo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useContentHeaderTargets } from './context';
import { HeaderBar } from './header-bar';

type TContentHeaderProps = {
  children?: ReactNode;
  actions?: ReactNode;
};

// inside the main content area the title and actions are portaled into the one header
// the layout keeps mounted, anywhere else (thread and voice chat sidebars) it draws its own
const ContentHeader = memo(({ children, actions }: TContentHeaderProps) => {
  const targets = useContentHeaderTargets();

  if (!targets) {
    return <HeaderBar actions={actions}>{children}</HeaderBar>;
  }

  const { title, actions: actionsTarget } = targets;

  return (
    <>
      {title && createPortal(children, title)}
      {actionsTarget && createPortal(actions, actionsTarget)}
    </>
  );
});

export { ContentHeader };
