import { updatePluginUi } from '@/features/app/actions';
import { MEDIA_QUERY, useMediaQuery } from '@sharkord/ui';
import { useEffect } from 'react';

type TPluginSidebarState = {
  isMobileMenuOpen: boolean;
  isChannelListHome: boolean;
  rightSidebarOpen: boolean;
};

export const usePluginSidebarState = ({
  isMobileMenuOpen,
  isChannelListHome,
  rightSidebarOpen
}: TPluginSidebarState) => {
  const isDesktop = useMediaQuery(MEDIA_QUERY.md);
  const leftSidebarOpen = isDesktop || isMobileMenuOpen || isChannelListHome;

  useEffect(() => {
    updatePluginUi({ leftSidebarOpen, rightSidebarOpen });
  }, [leftSidebarOpen, rightSidebarOpen]);

  useEffect(
    () => () => {
      updatePluginUi({ leftSidebarOpen: false, rightSidebarOpen: false });
    },
    []
  );
};
