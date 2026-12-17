import { SettingsListEditor } from '@/components/server-screens/settings-shell/list-editor';
import {
  useCurrentVoiceChannelId,
  useSelectedChannelId
} from '@/features/server/channels/hooks';
import { usePluginCommands } from '@/features/server/plugins/hooks';
import { useOwnUserId } from '@/features/server/users/hooks';
import { getTRPCClient } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { getTrpcError, type TCommandInfo } from '@sharkord/shared';
import { Button, SettingsSection, Spinner } from '@sharkord/ui';
import { Play, Terminal } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Args } from './args';
import { Response } from './response';
import type { TCommandResponse } from './types';

const getInitialArgs = (command: TCommandInfo | undefined) => {
  const args: Record<string, unknown> = {};

  for (const arg of command?.args ?? []) {
    if (arg.type === 'boolean') {
      args[arg.name] = false;
    }
  }

  return args;
};

type TCommandItemProps = {
  command: TCommandInfo;
  isSelected: boolean;
  onSelect: (commandName: string) => void;
};

const CommandItem = memo(
  ({ command, isSelected, onSelect }: TCommandItemProps) => {
    const handleClick = useCallback(
      () => onSelect(command.name),
      [onSelect, command.name]
    );

    return (
      <button
        type="button"
        onClick={handleClick}
        aria-current={isSelected}
        className={cn(
          'w-full rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent',
          isSelected && 'bg-accent'
        )}
      >
        <div className="truncate font-mono font-medium">/{command.name}</div>
        {command.description && (
          <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
            {command.description}
          </div>
        )}
      </button>
    );
  }
);

type THelperValueProps = {
  label: string;
  value: number | undefined;
};

const HelperValue = memo(({ label, value }: THelperValueProps) => (
  <div className="flex items-center justify-between gap-4 text-sm">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-mono select-all">{value ?? '-'}</span>
  </div>
));

const HelperValues = memo(() => {
  const { t } = useTranslation('settings');
  const currentVoiceChannelId = useCurrentVoiceChannelId();
  const selectedChannelId = useSelectedChannelId();
  const ownUserId = useOwnUserId();

  return (
    <SettingsSection
      title={t('helperValuesTitle')}
      description={t('helperValuesDesc')}
    >
      <div className="space-y-2">
        <HelperValue label={t('ownUserIdLabel')} value={ownUserId} />
        <HelperValue
          label={t('selectedChannelIdLabel')}
          value={selectedChannelId}
        />
        <HelperValue
          label={t('currentVoiceChannelIdLabel')}
          value={currentVoiceChannelId}
        />
      </div>
    </SettingsSection>
  );
});

type TCommandRunnerProps = {
  pluginId: string;
  command: TCommandInfo;
};

const CommandRunner = memo(({ pluginId, command }: TCommandRunnerProps) => {
  const { t } = useTranslation('settings');
  const [args, setArgs] = useState(() => getInitialArgs(command));
  const [isExecuting, setIsExecuting] = useState(false);
  const [response, setResponse] = useState<TCommandResponse | null>(null);

  const commandArgs = command.args ?? [];

  const handleArgChange = useCallback((argName: string, value: unknown) => {
    setArgs((prev) => ({ ...prev, [argName]: value }));
  }, []);

  const canExecute = commandArgs.every(
    (arg) => !arg.required || args[arg.name] !== undefined
  );

  const handleExecute = useCallback(async () => {
    if (!canExecute || isExecuting) return;

    setIsExecuting(true);
    setResponse(null);

    try {
      const trpc = getTRPCClient();

      const data = await trpc.plugins.executeCommand.mutate({
        pluginId,
        commandName: command.name,
        args
      });

      setResponse({ success: true, data });
    } catch (error) {
      setResponse({
        success: false,
        error: getTrpcError(error, t('failedExecuteCommand'))
      });
    } finally {
      setIsExecuting(false);
    }
  }, [canExecute, isExecuting, pluginId, command.name, args, t]);

  let icon = <Play className="h-4 w-4" />;

  if (isExecuting) {
    icon = <Spinner size="xxs" />;
  }

  return (
    <SettingsSection
      className="flex-1"
      title={<span className="font-mono">/{command.name}</span>}
      description={command.description}
    >
      <div className="space-y-6">
        {commandArgs.length > 0 ? (
          <Args
            args={commandArgs}
            values={args}
            onChange={handleArgChange}
            onEnter={handleExecute}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{t('noArgsRequired')}</p>
        )}

        <Button onClick={handleExecute} disabled={!canExecute || isExecuting}>
          {icon}
          {t('executeCommandBtn')}
        </Button>
      </div>

      {response && <Response response={response} />}
    </SettingsSection>
  );
});

type TPluginCommandsProps = {
  pluginId: string;
};

const PluginCommands = memo(({ pluginId }: TPluginCommandsProps) => {
  const { t } = useTranslation('settings');
  const commandsMap = usePluginCommands();
  const [selectedCommand, setSelectedCommand] = useState('');

  const availableCommands = useMemo(
    () => commandsMap[pluginId] ?? [],
    [commandsMap, pluginId]
  );

  const selectedCommandInfo = useMemo(
    () => availableCommands.find(({ name }) => name === selectedCommand),
    [availableCommands, selectedCommand]
  );

  return (
    <SettingsListEditor
      emptyIcon={Terminal}
      emptyTitle={t('selectCommandToExecute')}
      list={
        <div className="space-y-6">
          <SettingsSection title={t('commandsTitle')}>
            <div className="space-y-1">
              {availableCommands.map((command) => (
                <CommandItem
                  key={command.name}
                  command={command}
                  isSelected={command.name === selectedCommand}
                  onSelect={setSelectedCommand}
                />
              ))}
            </div>
          </SettingsSection>

          <HelperValues />
        </div>
      }
      editor={
        selectedCommandInfo && (
          <CommandRunner
            key={selectedCommandInfo.name}
            pluginId={pluginId}
            command={selectedCommandInfo}
          />
        )
      }
    />
  );
});

export { PluginCommands };
