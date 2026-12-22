import { useMemo } from 'react';
import { PanResponder } from 'react-native';

const MIN_DISTANCE = 20;

export const useSwipeLeft = (onSwipeLeft: (() => void) | undefined) => {
  const { panHandlers } = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) =>
          onSwipeLeft !== undefined &&
          dx < -MIN_DISTANCE &&
          Math.abs(dx) > Math.abs(dy) * 2,
        onPanResponderGrant: onSwipeLeft
      }),
    [onSwipeLeft]
  );

  return panHandlers;
};
