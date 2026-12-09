import { createContext, useContext } from 'react';

type TMainContentContext = {
  onOpenChannelList: () => void;
  onToggleMembers: () => void;
  isMembersOpen: boolean;
};

type TContentHeaderTargets = {
  title: HTMLElement | null;
  actions: HTMLElement | null;
};

const MainContentContext = createContext<TMainContentContext | undefined>(
  undefined
);

const ContentHeaderTargetsContext = createContext<
  TContentHeaderTargets | undefined
>(undefined);

const useMainContent = () => useContext(MainContentContext);

const useContentHeaderTargets = () => useContext(ContentHeaderTargetsContext);

export {
  ContentHeaderTargetsContext,
  MainContentContext,
  useContentHeaderTargets,
  useMainContent
};
export type { TContentHeaderTargets, TMainContentContext };
