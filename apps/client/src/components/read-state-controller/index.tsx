import { markOnScreenChannelsAsRead } from '@/features/server/actions';
import { memo, useEffect } from 'react';

const handleVisibilityChange = () => {
  if (document.hidden) return;

  markOnScreenChannelsAsRead();
};

const ReadStateController = memo(() => {
  useEffect(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return null;
});

export { ReadStateController };
