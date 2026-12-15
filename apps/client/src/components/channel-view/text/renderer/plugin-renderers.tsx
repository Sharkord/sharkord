import { ErrorBoundary } from '@/components/error-boundary';
import { PluginIdContext } from '@/features/server/plugins/plugin-id-context';
import type { activeMessageRenderersSelector } from '@/features/server/selectors';
import type { TJoinedMessage, TPluginMessageRenderer } from '@sharkord/shared';
import { domToReact, type DOMNode, type Element } from 'html-react-parser';
import { type ReactNode } from 'react';
import { isElementNode } from './helpers';
import { serializer } from './serializer';

export type TActiveRenderers = ReturnType<
  typeof activeMessageRenderersSelector
>;

type TMatch = {
  index: number;
  text: string;
  pluginId: string;
  renderer: Extract<TPluginMessageRenderer, { type: 'text' }>;
};

const renderMatch = (
  pluginId: string,
  key: string,
  fallback: ReactNode,
  children: ReactNode
) => (
  <ErrorBoundary key={key} fallback={fallback}>
    <PluginIdContext.Provider value={pluginId}>
      {children}
    </PluginIdContext.Provider>
  </ErrorBoundary>
);

const renderText = (
  text: string,
  message: TJoinedMessage,
  entries: TActiveRenderers
) => {
  const matches: TMatch[] = [];

  for (const { pluginId, renderers } of entries) {
    for (const renderer of renderers) {
      if (renderer.type !== 'text') continue;

      const pattern = new RegExp(
        renderer.pattern.source,
        renderer.pattern.flags
      );

      for (const match of text.matchAll(pattern)) {
        if (!match[0]) continue;

        matches.push({
          index: match.index,
          text: match[0],
          pluginId,
          renderer
        });
      }
    }
  }

  if (!matches.length) return;

  matches.sort((a, b) => a.index - b.index);

  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const match of matches) {
    const { index, pluginId, renderer } = match;

    if (index < cursor) continue;
    if (index > cursor) parts.push(text.slice(cursor, index));

    const Component = renderer.component;

    parts.push(
      renderMatch(
        pluginId,
        `${pluginId}:${renderer.id}:${index}:${match.text}`,
        match.text,
        <Component
          text={match.text}
          messageId={message.id}
          channelId={message.channelId}
          userId={message.userId}
        />
      )
    );

    cursor = index + match.text.length;
  }

  if (cursor < text.length) parts.push(text.slice(cursor));

  return <>{parts}</>;
};

const isProtected = (node: Element) =>
  ['code', 'pre', 'command', 'a'].includes(node.name) ||
  !!node.attribs['data-type'];

const getLinkText = (node: Element): string | undefined => {
  let text = '';

  for (const child of node.children) {
    if (child.type === 'text') {
      text += child.data;

      continue;
    }

    if (child.type !== 'tag' || isProtected(child)) return;

    const nested = getLinkText(child);

    if (nested === undefined) return;

    text += nested;
  }

  return text;
};

export const renderPluginNode = (
  node: DOMNode,
  message: TJoinedMessage,
  entries: TActiveRenderers
) => {
  const link = isElementNode(node) && node.name === 'a';

  if (!link && node.type !== 'text') return;

  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'tag' && isProtected(parent)) return;
  }

  if (node.type === 'text') return renderText(node.data, message, entries);

  const href = node.attribs.href;

  if (!href || !/^https?:\/\//i.test(href) || !URL.canParse(href)) return;

  for (const { pluginId, renderers } of entries) {
    for (const renderer of renderers) {
      if (renderer.type !== 'link') continue;

      try {
        if (renderer.matches(new URL(href)) !== true) continue;
      } catch {
        continue;
      }

      const text = getLinkText(node);

      if (!text) return;

      const Component = renderer.component;

      const fallback = domToReact([node], {
        replace: (child) => serializer(child, message.id)
      });

      return renderMatch(
        pluginId,
        `${pluginId}:${renderer.id}:${href}`,
        fallback,
        <Component
          url={new URL(href)}
          text={text}
          messageId={message.id}
          channelId={message.channelId}
          userId={message.userId}
        />
      );
    }
  }
};
