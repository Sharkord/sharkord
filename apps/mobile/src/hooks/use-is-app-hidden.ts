import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export const useIsAppHidden = () => {
  const [isHidden, setIsHidden] = useState(
    AppState.currentState === 'background'
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setIsHidden(state === 'background');
    });

    return () => subscription.remove();
  }, []);

  return isHidden;
};
