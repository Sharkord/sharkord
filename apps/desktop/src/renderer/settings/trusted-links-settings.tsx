import { IconButton, Label, SettingsSection } from '@sharkord/ui';
import { Trash2Icon } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { TAllowedLinkScheme, TServer } from '../../shared/types';

type TTrustedLinkRowProps = {
  serverId: string;
  serverName: string;
  protocol: string;
};

const TrustedLinkRow = memo(
  ({ serverId, serverName, protocol }: TTrustedLinkRowProps) => {
    const { t } = useTranslation();

    const handleRevoke = useCallback(() => {
      window.desktop.revokeLinkScheme(serverId, protocol);
    }, [serverId, protocol]);

    return (
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <Label>{`${protocol}//`}</Label>
          <span className="mt-0.5 truncate text-xs text-muted-foreground">
            {serverName}
          </span>
        </div>
        <IconButton
          variant="ghost"
          icon={Trash2Icon}
          title={t('settings.revokeTrustedLink')}
          onClick={handleRevoke}
        />
      </div>
    );
  }
);

type TTrustedLinksSettingsProps = {
  servers: TServer[];
  allowedLinkSchemes: TAllowedLinkScheme[];
};

const TrustedLinksSettings = memo(
  ({ servers, allowedLinkSchemes }: TTrustedLinksSettingsProps) => {
    const { t } = useTranslation();

    return (
      <SettingsSection
        title={t('settings.trustedLinks')}
        description={t('settings.trustedLinksDescription')}
      >
        {allowedLinkSchemes.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('settings.noTrustedLinks')}
          </p>
        )}
        {allowedLinkSchemes.map(({ serverId, protocol }) => {
          const server = servers.find(({ id }) => id === serverId);

          return (
            <TrustedLinkRow
              key={`${serverId} ${protocol}`}
              serverId={serverId}
              serverName={server ? server.name : serverId}
              protocol={protocol}
            />
          );
        })}
      </SettingsSection>
    );
  }
);

export { TrustedLinksSettings };
