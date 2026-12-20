import { useConvertAsciiEmoji } from '@/features/app/hooks';
import { useCustomEmojis } from '@/features/server/emojis/hooks';
import { useReferenceableChannels } from '@/features/server/hooks';
import { useRoles } from '@/features/server/roles/hooks';
import { useFilteredUsers } from '@/features/server/users/hooks';
import { TestId, type TCommandInfo } from '@sharkord/shared';
import { isNodeEmpty, type Editor } from '@tiptap/core';
import { gitHubEmojis } from '@tiptap/extension-emoji';
import Link from '@tiptap/extension-link';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref
} from 'react';
import { ChannelReference } from './extensions/channel-reference';
import { ChannelReferenceNode } from './extensions/channel-reference/node';
import {
  CHANNEL_REF_STORAGE_KEY,
  ChannelReferenceSuggestion
} from './extensions/channel-reference/suggestion';
import {
  COMMANDS_STORAGE_KEY,
  CommandSuggestion
} from './extensions/commands/command-suggestion';
import { PluginCommandNode } from './extensions/commands/plugin-command-node';
import { SlashCommands } from './extensions/commands/slash-commands-extension';
import { CachedEmoji } from './extensions/emojis/cached-emoji';
import { EmojiSuggestion } from './extensions/emojis/suggestions';
import { Mention } from './extensions/mentions';
import { MentionNode } from './extensions/mentions/node';
import { RoleMentionNode } from './extensions/mentions/role-node';
import {
  MENTION_STORAGE_KEY,
  MentionSuggestion
} from './extensions/mentions/suggestion';
import { FormattingMenu } from './formatting-menu';
import { mergeEmojis, type TEmojiItem } from './helpers';

type TTiptapInputHandle = {
  insertEmoji: (emoji: TEmojiItem) => void;
  focus: () => void;
};

type TTiptapInputProps = {
  disabled?: boolean;
  readOnly?: boolean;
  value?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  onArrowUp?: () => void;
  onTyping?: () => void;
  commands?: TCommandInfo[];
  editorRef?: Ref<Editor | null>;
  ref?: Ref<TTiptapInputHandle>;
};

const TiptapInput = memo(
  ({
    value,
    placeholder,
    onChange,
    onSubmit,
    onCancel,
    onArrowUp,
    onTyping,
    disabled,
    readOnly,
    commands,
    editorRef,
    ref
  }: TTiptapInputProps) => {
    const readOnlyRef = useRef(readOnly);
    const onSubmitRef = useRef(onSubmit);
    const onCancelRef = useRef(onCancel);
    const onArrowUpRef = useRef(onArrowUp);

    readOnlyRef.current = readOnly;
    onSubmitRef.current = onSubmit;

    const submit = useCallback(() => onSubmitRef.current?.(), []);
    onCancelRef.current = onCancel;
    onArrowUpRef.current = onArrowUp;

    const customEmojis = useCustomEmojis();
    const convertAsciiEmoji = useConvertAsciiEmoji();
    // tiptap 3 hands out a fresh copy of an extension's options on every read,
    // so assigning a new list later never reaches setEmoji or the rendering.
    // both hold this one array instead, and it is updated in place
    const [emojis] = useState(() => mergeEmojis(gitHubEmojis, customEmojis));
    const users = useFilteredUsers();
    const roles = useRoles();
    const channels = useReferenceableChannels();

    const extensions = useMemo(() => {
      const exts = [
        StarterKit.configure({
          hardBreak: {
            HTMLAttributes: {
              class: 'hard-break'
            }
          }
        }),
        Link.extend({ inclusive: () => false }).configure({
          autolink: true,
          defaultProtocol: 'https',
          openOnClick: false,
          HTMLAttributes: {
            target: '_blank',
            rel: 'noopener noreferrer'
          },
          shouldAutoLink: (url) => {
            return /^https?:\/\//i.test(url);
          }
        }),
        CachedEmoji.configure({
          emojis,
          enableEmoticons: convertAsciiEmoji,
          suggestion: EmojiSuggestion,
          HTMLAttributes: {
            class: 'emoji-image'
          }
        }),
        Mention.configure({
          users,
          roles,
          suggestion: MentionSuggestion
        }),
        MentionNode,
        RoleMentionNode,
        ChannelReference.configure({
          channels,
          suggestion: ChannelReferenceSuggestion
        }),
        ChannelReferenceNode,
        PluginCommandNode.configure({ onSubmit: submit })
      ];

      if (commands) {
        exts.push(
          SlashCommands.configure({
            commands,
            suggestion: CommandSuggestion
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          }) as any
        );
      }

      return exts;
    }, [emojis, commands, users, roles, channels, submit, convertAsciiEmoji]);

    // the emoticon input rule is baked into the Emoji extension at creation,
    // so the editor is recreated when the setting flips. content: value
    // restores the draft, which every caller controls through value
    const editor = useEditor(
      {
        extensions,
        content: value,
        editable: !disabled,
        onUpdate: ({ editor }) => {
          const html = editor.getHTML();

          onChange?.(html);

          if (!editor.isEmpty) {
            onTyping?.();
          }
        },
        editorProps: {
          attributes: {
            'data-testid': TestId.MESSAGE_COMPOSE_EDITOR
          },
          handleKeyDown: (view, event) => {
            // block all input when readOnly
            if (readOnlyRef.current) {
              event.preventDefault();
              return true;
            }

            const suggestionElement = document.querySelector('.bg-popover');
            const hasSuggestions =
              suggestionElement && document.body.contains(suggestionElement);

            if (event.key === 'Enter') {
              if (event.shiftKey) {
                return false;
              }

              // if suggestions are active, don't handle Enter - let the suggestion handle it
              if (hasSuggestions) {
                return false;
              }

              event.preventDefault();
              onSubmitRef.current?.();
              return true;
            }

            if (
              event.key === 'Escape' &&
              (onCancelRef.current || hasSuggestions)
            ) {
              event.preventDefault();
              onCancelRef.current?.();
              return true;
            }

            if (event.key === 'ArrowUp') {
              if (isNodeEmpty(view.state.doc) && onArrowUpRef.current) {
                event.preventDefault();
                onArrowUpRef.current();
                return true;
              }
              return false;
            }

            return false;
          },
          handleClickOn: (_view, _pos, _node, _nodePos, event) => {
            const target = event.target as HTMLElement;

            // prevents clicking on links inside the edit from opening them in the browser
            if (target.tagName === 'A') {
              event.preventDefault();

              return true;
            }

            return false;
          },
          handlePaste: () => !!readOnlyRef.current,
          handleDrop: () => readOnlyRef.current
        }
      },
      [convertAsciiEmoji]
    );

    const handleEmojiSelect = (emoji: TEmojiItem) => {
      if (disabled || readOnly) return;

      if (emoji.shortcodes.length > 0) {
        editor?.chain().focus().setEmoji(emoji.shortcodes[0]).run();
      }
    };

    const editableRef = disabled || readOnly ? null : editorRef;

    useImperativeHandle(editableRef, () => editor, [editor]);

    useImperativeHandle(ref, () => ({
      insertEmoji: handleEmojiSelect,
      focus: () => editor?.commands.focus()
    }));

    // keeps newly added custom emojis usable without refreshing the app
    useEffect(() => {
      const allEmojis = mergeEmojis(gitHubEmojis, customEmojis);

      emojis.splice(0, emojis.length, ...allEmojis);
    }, [emojis, customEmojis]);

    // keep commands storage in sync with plugin commands from the store
    useEffect(() => {
      if (editor && commands) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const storage = editor.storage as any;
        if (storage[COMMANDS_STORAGE_KEY]) {
          storage[COMMANDS_STORAGE_KEY].commands = commands;
        }
      }
    }, [editor, commands]);

    // keep mention storage in sync with the users and roles from the store
    useEffect(() => {
      if (editor) {
        const storage = editor.storage as unknown as Record<
          string,
          { users?: typeof users; roles?: typeof roles }
        >;

        if (storage[MENTION_STORAGE_KEY]) {
          storage[MENTION_STORAGE_KEY].users = users;
          storage[MENTION_STORAGE_KEY].roles = roles;
        }
      }
    }, [editor, users, roles]);

    // keep channel reference storage in sync with the channels from the store
    useEffect(() => {
      if (editor) {
        const storage = editor.storage as unknown as Record<
          string,
          { channels?: typeof channels }
        >;

        if (storage[CHANNEL_REF_STORAGE_KEY]) {
          storage[CHANNEL_REF_STORAGE_KEY].channels = channels;
        }
      }
    }, [editor, channels]);

    useEffect(() => {
      if (editor && value !== undefined) {
        const currentContent = editor.getHTML();

        // only update if content is actually different to avoid cursor jumping
        if (currentContent !== value) {
          editor.commands.setContent(value);
        }
      }
    }, [editor, value]);

    useEffect(() => {
      if (editor) {
        editor.setEditable(!disabled);
      }
    }, [editor, disabled]);

    const isEmpty = !editor || editor.isEmpty;

    return (
      <div className="relative flex min-w-0 flex-1">
        <EditorContent
          editor={editor}
          className={`w-full tiptap relative transition-colors [&_.ProseMirror]:px-5 [&_.ProseMirror]:py-[14px] [&_.ProseMirror:focus]:outline-none ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        />
        {editor && !readOnly && <FormattingMenu editor={editor} />}
        {isEmpty && placeholder && (
          <div className="absolute inset-0 px-5 py-[14px] text-muted-foreground/50 pointer-events-none select-none truncate">
            {placeholder}
          </div>
        )}
      </div>
    );
  }
);

export { TiptapInput, type TTiptapInputHandle };
