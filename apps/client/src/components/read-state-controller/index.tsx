import { markOnScreenChannelsAsRead } from '@/features/server/actions';
import {
  isPageHidden,
  onPageVisibilityChange
} from '@/helpers/page-visibility';
import { memo, useEffect } from 'react';

const handleVisibilityChange = () => {
  if (isPageHidden()) return;

  markOnScreenChannelsAsRead();
};

const ReadStateController = memo(() => {
  useEffect(() => onPageVisibilityChange(handleVisibilityChange), []);

  return null;
});

export { ReadStateController };
