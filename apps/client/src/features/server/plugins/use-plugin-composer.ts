import type { TConversation } from '@/types';
import type { TPluginComposer } from '@sharkord/shared';
import type { Editor, JSONContent } from '@tiptap/core';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore
} from 'react';

type TComposerContext = TConversation & { editor: Editor | null } & Pick<
    TPluginComposer,
    | 'attachments'
    | 'isUploading'
    | 'addAttachment'
    | 'removeAttachment'
    | 'clearAttachments'
  >;

const EMPTY_ATTACHMENTS: TPluginComposer['attachments'] = [];

const PluginComposerContext = createContext<TComposerContext | null>(null);

const plainTextNodes = (text: string) => {
  const nodes: JSONContent[] = [];
  const lines = text.split(/\r\n?|\n/);

  for (const [index, line] of lines.entries()) {
    if (index) {
      nodes.push({ type: 'hardBreak' });
    }

    if (line) {
      nodes.push({ type: 'text', text: line });
    }
  }

  return nodes;
};

const usePluginComposer = (
  channelId: number,
  parentMessageId?: number
): TPluginComposer => {
  const composer = useContext(PluginComposerContext);

  const matching =
    composer &&
    composer.channelId === channelId &&
    composer.parentMessageId === parentMessageId
      ? composer
      : null;

  const editor = matching?.editor ?? null;
  const attachments = matching?.attachments ?? EMPTY_ATTACHMENTS;
  const isUploading = matching?.isUploading ?? false;
  const active = useRef<TComposerContext | null>(null);

  useLayoutEffect(() => {
    active.current = matching;

    return () => {
      active.current = null;
    };
  }, [matching]);

  const subscribe = useCallback(
    (notify: () => void) => {
      editor?.on('update', notify);

      return () => {
        editor?.off('update', notify);
      };
    },
    [editor]
  );

  const doc = useSyncExternalStore(subscribe, () => editor?.state.doc);

  const fileControls = useMemo(
    () => ({
      addAttachment: async (file: File) => {
        if (!active.current) return false;

        return active.current.addAttachment(file);
      },
      removeAttachment: (id: string) => active.current?.removeAttachment(id),
      clearAttachments: () => active.current?.clearAttachments()
    }),
    []
  );

  const controls = useMemo(() => {
    const current = () => {
      if (
        !editor ||
        active.current?.editor !== editor ||
        editor.isDestroyed ||
        !editor.isEditable
      ) {
        return null;
      }

      return editor.commands;
    };

    return {
      insertText: (text: string) => {
        if (!text) return;

        const commands = current();

        commands?.insertContent(plainTextNodes(text));
      },
      setText: (text: string) => {
        const commands = current();

        commands?.setContent({
          type: 'doc',
          content: [{ type: 'paragraph', content: plainTextNodes(text) }]
        });
      },
      clear: () => {
        const commands = current();

        commands?.clearContent();
      },
      focus: () => {
        const commands = current();

        commands?.focus();
      }
    };
  }, [editor]);

  return useMemo(
    () => ({
      ...controls,
      ...fileControls,
      attachments,
      isUploading,
      isAvailable: !!doc,
      isEmpty: editor?.isEmpty ?? true,
      text:
        editor?.getText({
          blockSeparator: '\n',
          textSerializers: {
            mention: ({ node }) => `@${node.attrs.label}`,
            roleMention: ({ node }) => `@${node.attrs.label}`,
            channelReference: ({ node }) => `#${node.attrs.channelId}`
          }
        }) ?? ''
    }),
    [controls, fileControls, attachments, isUploading, editor, doc]
  );
};

export { PluginComposerContext, usePluginComposer };
