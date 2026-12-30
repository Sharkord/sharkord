import { formatDistanceToNow, type Locale } from 'date-fns';

const ONE_SECOND = 1000;

const getUpcomingTime = (date: Date, locale: Locale): string => {
  const upcomingTime = Math.max(date.getTime(), Date.now() + ONE_SECOND);

  return formatDistanceToNow(upcomingTime, { addSuffix: true, locale });
};

export { getUpcomingTime };
