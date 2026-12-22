import { MOBILE_SERVER_LIST_WIDTH } from '@sharkord/shared';
import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';

// the same duration and curve the client slides its channel list with, they move as one
const DURATION_MS = 300;
const EASING = Easing.bezier(0.4, 0, 0.2, 1);

const getOffset = (isVisible: boolean) =>
  isVisible ? 0 : -MOBILE_SERVER_LIST_WIDTH;

export const useRailSlide = (isVisible: boolean) => {
  const [offset] = useState(() => new Animated.Value(getOffset(isVisible)));

  useEffect(() => {
    Animated.timing(offset, {
      toValue: getOffset(isVisible),
      duration: DURATION_MS,
      easing: EASING,
      useNativeDriver: true
    }).start();
  }, [isVisible, offset]);

  return offset;
};
