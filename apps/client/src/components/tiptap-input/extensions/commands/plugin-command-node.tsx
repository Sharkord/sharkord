import { CommandArgControl } from '@/components/command-arg-control';
import { useFlatPluginCommands } from '@/features/server/plugins/hooks';
import { MessageNodeType, type TCommandArg } from '@sharkord/shared';
import { IconButton } from '@sharkord/ui';
import { Node } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps
} from '@tiptap/react';
import { Terminal, X } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { memo, useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  safeJsonParse,
  serializePluginCommandText,
  type TPluginCommandValues
} from './helpers';

type TPluginCommandAttrs = {
  pluginId: string;
  commandName: string;
  args: string;
  values: string;
};

type TPluginCommandOptions = {
  onSubmit?: () => void;
};

const CONTROL_SELECTOR = '[data-slot=input], [role=combobox], [role=switch]';

// the controls sit borderless inside the pill, which draws the border and the
// focus ring for them
const PILL_CONTROL_CLASS_NAME =
  'h-7 w-auto data-[size=default]:h-7 min-w-16 max-w-64 [field-sizing:content] rounded-none border-0 bg-transparent px-2 text-sm shadow-none dark:bg-transparent dark:hover:bg-transparent focus-visible:ring-0 [&_[data-slot=avatar]]:size-4 [&_svg]:size-3.5';

type TCommandArgPillProps = {
  arg: TCommandArg;
  value: string;
  onChange: (name: string, value: string) => void;
};

const CommandArgPill = memo(
  ({ arg, value, onChange }: TCommandArgPillProps) => {
    const { t } = useTranslation('common');
    const id = useId();

    const requirement = arg.required
      ? t('commandArgRequired')
      : t('commandArgOptional');

    return (
      <span
        className="inline-flex h-7 max-w-full items-center overflow-hidden rounded-md border border-border bg-background transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 [&>[data-slot=switch]]:mx-2"
        title={arg.description}
      >
        <label
          htmlFor={id}
          className="flex h-full shrink-0 items-center gap-0.5 border-r border-border bg-muted/60 px-2 text-xs font-medium text-muted-foreground"
        >
          {arg.name}
          {arg.required && <span className="text-destructive">*</span>}
        </label>
        <CommandArgControl
          id={id}
          arg={arg}
          value={value}
          onChange={onChange}
          placeholder={arg.description ?? requirement}
          className={PILL_CONTROL_CLASS_NAME}
        />
      </span>
    );
  }
);

const PluginCommandNodeView = memo(
  ({
    node,
    updateAttributes,
    deleteNode,
    editor,
    getPos,
    extension
  }: NodeViewProps) => {
    const { t } = useTranslation('common');
    const attrs = node.attrs as TPluginCommandAttrs;
    const wrapperRef = useRef<HTMLSpanElement | null>(null);
    const commands = useFlatPluginCommands();

    const command = useMemo(
      () =>
        commands.find(
          ({ pluginId, name }) =>
            pluginId === attrs.pluginId && name === attrs.commandName
        ),
      [commands, attrs.pluginId, attrs.commandName]
    );

    const argDefs = useMemo(
      () => safeJsonParse<TCommandArg[]>(attrs.args, []),
      [attrs.args]
    );

    const values = useMemo(
      () => safeJsonParse<TPluginCommandValues>(attrs.values, {}),
      [attrs.values]
    );

    const setValue = useCallback(
      (argName: string, value: string) => {
        updateAttributes({
          values: JSON.stringify({ ...values, [argName]: value })
        });
      },
      [values, updateAttributes]
    );

    const focusEditorAfterNode = useCallback(() => {
      const pos = typeof getPos === 'function' ? getPos() : null;

      if (typeof pos === 'number') {
        editor
          .chain()
          .setTextSelection(pos + node.nodeSize)
          .focus()
          .run();

        return;
      }

      editor.chain().focus().run();
    }, [editor, getPos, node.nodeSize]);

    const handleRemove = useCallback(() => {
      deleteNode();
      editor.chain().focus().run();
    }, [deleteNode, editor]);

    const handleKeyDown = useCallback(
      (event: ReactKeyboardEvent<HTMLElement>) => {
        const wrapper = wrapperRef.current;
        const target = event.target as HTMLElement;

        if (!wrapper || !wrapper.contains(target)) return;

        if (event.key === 'Escape') {
          event.preventDefault();
          focusEditorAfterNode();

          return;
        }

        const controls = Array.from(
          wrapper.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)
        );
        const index = controls.indexOf(target);

        if (index === -1) return;

        const isLast = index === controls.length - 1;
        const isEnter =
          event.key === 'Enter' &&
          !event.shiftKey &&
          !event.nativeEvent.isComposing;

        // a select or a picker opens on enter, only a text field moves on
        if (isEnter && target instanceof HTMLInputElement) {
          event.preventDefault();

          if (!isLast) {
            controls[index + 1]?.focus();

            return;
          }

          const { onSubmit } = extension.options as TPluginCommandOptions;

          if (onSubmit) {
            onSubmit();
          } else {
            focusEditorAfterNode();
          }

          return;
        }

        if (event.key !== 'Tab') return;

        const leavesFirst = event.shiftKey && index === 0;
        const leavesLast = !event.shiftKey && isLast;

        if (leavesFirst || leavesLast) {
          event.preventDefault();
          focusEditorAfterNode();
        }
      },
      [extension.options, focusEditorAfterNode]
    );

    useEffect(() => {
      const rafId = requestAnimationFrame(() => {
        const wrapper = wrapperRef.current;

        if (!wrapper) return;

        const firstControl =
          wrapper.querySelector<HTMLElement>(CONTROL_SELECTOR);

        firstControl?.focus();
      });

      return () => {
        cancelAnimationFrame(rafId);
      };
    }, []);

    return (
      <NodeViewWrapper
        as="span"
        ref={wrapperRef}
        contentEditable={false}
        onKeyDown={handleKeyDown}
        className="my-0.5 inline-flex max-w-full cursor-default flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/50 py-1 pr-1 pl-2 align-middle"
      >
        <span
          className="inline-flex shrink-0 items-center gap-1.5"
          title={command?.description}
        >
          {command?.pluginLogo ? (
            <img
              src={command.pluginLogo}
              alt=""
              className="size-4 rounded-sm object-cover"
            />
          ) : (
            <Terminal className="size-4 text-primary" />
          )}
          <span className="text-sm font-semibold text-foreground">
            /{attrs.commandName}
          </span>
        </span>

        {argDefs.map((arg) => (
          <CommandArgPill
            key={arg.name}
            arg={arg}
            value={values[arg.name] ?? ''}
            onChange={setValue}
          />
        ))}

        <IconButton
          icon={X}
          size="sm"
          variant="ghost"
          className="size-7"
          onClick={handleRemove}
          title={t('commandRemove')}
          aria-label={t('commandRemove')}
        />
      </NodeViewWrapper>
    );
  }
);

export const PluginCommandNode = Node.create({
  name: 'pluginCommand',
  group: 'inline',
  inline: true,
  atom: true,

  addOptions(): TPluginCommandOptions {
    return { onSubmit: undefined };
  },

  addNodeView() {
    return ReactNodeViewRenderer(PluginCommandNodeView, { as: 'span' });
  },

  addAttributes() {
    return {
      pluginId: {
        default: '',
        parseHTML: (el: Element) => el.getAttribute('data-plugin-id') || '',
        renderHTML: (attrs: TPluginCommandAttrs) => ({
          'data-plugin-id': attrs.pluginId
        })
      },
      commandName: {
        default: '',
        parseHTML: (el: Element) => el.getAttribute('data-command-name') || '',
        renderHTML: (attrs: TPluginCommandAttrs) => ({
          'data-command-name': attrs.commandName
        })
      },
      args: {
        default: '[]',
        parseHTML: (el: Element) =>
          el.getAttribute('data-command-args') || '[]',
        renderHTML: (attrs: TPluginCommandAttrs) => ({
          'data-command-args': attrs.args
        })
      },
      values: {
        default: '{}',
        parseHTML: (el: Element) =>
          el.getAttribute('data-command-values') || '{}',
        renderHTML: (attrs: TPluginCommandAttrs) => ({
          'data-command-values': attrs.values
        })
      }
    };
  },

  parseHTML() {
    return [
      {
        tag: `span[data-type="${MessageNodeType.PLUGIN_COMMAND}"]`
      }
    ];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as TPluginCommandAttrs;
    const argDefs = safeJsonParse<TCommandArg[]>(attrs.args, []);
    const values = safeJsonParse<TPluginCommandValues>(attrs.values, {});

    return [
      'span',
      {
        'data-type': MessageNodeType.PLUGIN_COMMAND,
        'data-plugin-id': attrs.pluginId,
        'data-command-name': attrs.commandName,
        'data-command-args': attrs.args,
        'data-command-values': attrs.values,
        class: 'plugin-command'
      },
      serializePluginCommandText(attrs.commandName, argDefs, values)
    ];
  }
});
