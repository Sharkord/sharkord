import { RoleDot } from '@/components/pickers';
import { useChannelById } from '@/features/server/channels/hooks';
import { usePluginMetadata } from '@/features/server/plugins/hooks';
import { useRoleById } from '@/features/server/roles/hooks';
import { useUserById } from '@/features/server/users/hooks';
import { type TParsedDomCommand } from '@sharkord/shared';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Terminal,
  XCircle
} from 'lucide-react';
import { memo, useCallback, useContext, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandResultContext } from './command-context';
import { OverrideLayout } from './layout';

type TCommandOverrideProps = {
  command: TParsedDomCommand;
};

const formatValue = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value);

const isFilled = (value: unknown) =>
  value !== undefined && value !== null && value !== '';

type TArgValueProps = {
  value: string;
};

const UserArgValue = memo(({ value }: TArgValueProps) => {
  const user = useUserById(Number(value));

  return <>{user ? `@${user.name}` : value}</>;
});

const ChannelArgValue = memo(({ value }: TArgValueProps) => {
  const channel = useChannelById(Number(value));

  return <>{channel ? `#${channel.name}` : value}</>;
});

const RoleArgValue = memo(({ value }: TArgValueProps) => {
  const role = useRoleById(Number(value));

  if (!role) return <>{value}</>;

  return (
    <span className="inline-flex items-center gap-1">
      <RoleDot color={role.color} />
      {role.name}
    </span>
  );
});

const PICKED_VALUE_COMPONENTS = {
  user: UserArgValue,
  channel: ChannelArgValue,
  role: RoleArgValue
};

const ArgValue = memo(({ arg }: { arg: TParsedDomCommand['args'][number] }) => {
  if (arg.type) {
    const PickedValue = PICKED_VALUE_COMPONENTS[arg.type];

    return <PickedValue value={formatValue(arg.value)} />;
  }

  return <>{formatValue(arg.value)}</>;
});

type TCommandStatusIconProps = {
  status: TParsedDomCommand['status'];
};

const CommandStatusIcon = memo(({ status }: TCommandStatusIconProps) => {
  if (status === 'completed') {
    return <CheckCircle2 className="size-3 text-green-500" />;
  }

  if (status === 'failed') {
    return <XCircle className="size-3 text-red-500" />;
  }

  return <Loader2 className="size-3 animate-spin text-muted-foreground" />;
});

const CommandHeader = memo(({ command }: TCommandOverrideProps) => {
  const filledArgs = useMemo(
    () => command.args.filter((arg) => isFilled(arg.value)),
    [command.args]
  );

  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {command.logo ? (
        <img
          src={command.logo}
          alt=""
          className="size-4 shrink-0 rounded-sm object-cover"
        />
      ) : (
        <Terminal className="size-3.5 shrink-0 text-primary" />
      )}
      <span className="shrink-0 font-semibold text-foreground">
        /{command.commandName}
      </span>
      {filledArgs.map((arg) => (
        <span key={arg.name} className="truncate" title={arg.name}>
          <ArgValue arg={arg} />
        </span>
      ))}
      {command.status !== 'completed' && (
        <span className="shrink-0" title={command.response}>
          <CommandStatusIcon status={command.status} />
        </span>
      )}
    </div>
  );
});

const CommandCard = memo(({ command }: TCommandOverrideProps) => {
  const { t } = useTranslation('common');
  const [isExpanded, setIsExpanded] = useState(false);
  const pluginMetadata = usePluginMetadata(command.pluginId);

  const filledArgs = useMemo(
    () => command.args.filter((arg) => isFilled(arg.value)),
    [command.args]
  );

  const toggleExpanded = useCallback(
    () => setIsExpanded((expanded) => !expanded),
    []
  );

  const getStatusText = useCallback(() => {
    switch (command.status) {
      case 'completed':
        return t('commandStatusCompleted');
      case 'failed':
        return t('commandStatusFailed');
      case 'pending':
      default:
        return t('commandStatusPending');
    }
  }, [command.status, t]);

  return (
    <OverrideLayout>
      <div className="flex gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded text-primary">
          {command.logo ? (
            <img
              src={command.logo}
              alt=""
              className="size-5 rounded object-cover"
            />
          ) : (
            <Terminal className="size-5" />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              {command.commandName}
            </span>
            <div className="flex items-center gap-1.5">
              <CommandStatusIcon status={command.status} />
              <span className="text-xs font-medium text-muted-foreground">
                {getStatusText()}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {pluginMetadata?.name ?? command.pluginId}
          </div>

          {filledArgs.length > 0 && (
            <div className="mt-0.5 flex flex-col gap-1 rounded-md bg-background/50 px-2 py-1.5">
              {filledArgs.map((arg, index) => (
                <div key={index} className="flex items-baseline gap-2">
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    {arg.name}:
                  </span>
                  <span className="truncate font-mono text-xs text-foreground">
                    <ArgValue arg={arg} />
                  </span>
                </div>
              ))}
            </div>
          )}

          {command.response && (
            <div className="mt-0.5 flex flex-col rounded-md border border-border/50 bg-background/50">
              <button
                onClick={toggleExpanded}
                className="flex w-full items-center gap-2 px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
              >
                {isExpanded ? (
                  <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                )}
                <span className="text-xs font-medium text-muted-foreground">
                  {t('commandResponse')}
                </span>
              </button>

              {isExpanded && (
                <div className="border-t border-border/50 px-2 py-1.5">
                  <pre className="whitespace-pre-wrap break-words break-all font-mono text-xs text-foreground">
                    {command.response}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </OverrideLayout>
  );
});

const CommandOverride = memo(({ command }: TCommandOverrideProps) => {
  const showsResult = useContext(CommandResultContext);

  if (showsResult || command.status === 'pending') {
    return <CommandHeader command={command} />;
  }

  return <CommandCard command={command} />;
});

export { CommandOverride };
