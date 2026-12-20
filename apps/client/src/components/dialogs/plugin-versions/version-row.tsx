import { useDateLocale } from '@/hooks/use-date-locale';
import { cn } from '@/lib/utils';
import {
  PLUGIN_SDK_VERSION,
  type TMarketplacePluginVersion
} from '@sharkord/shared';
import { Badge } from '@sharkord/ui';
import { format } from 'date-fns';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

type TVersionRowProps = {
  release: TMarketplacePluginVersion;
  isSelected: boolean;
  isInstalled: boolean;
  isLatest: boolean;
  onSelect: (version: string) => void;
};

const VersionRow = memo(
  ({
    release,
    isSelected,
    isInstalled,
    isLatest,
    onSelect
  }: TVersionRowProps) => {
    const { t } = useTranslation('dialogs');
    const dateLocale = useDateLocale();
    const isCompatible = release.sdkVersion === PLUGIN_SDK_VERSION;

    const handleClick = useCallback(() => {
      onSelect(release.version);
    }, [onSelect, release.version]);

    return (
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={handleClick}
        disabled={!isCompatible || isInstalled}
        className={cn(
          'flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted/50 disabled:pointer-events-none',
          isSelected && 'border-primary bg-primary/5',
          !isCompatible && 'opacity-50'
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm">v{release.version}</span>
            {isLatest && <Badge>{t('pluginVersionLatest')}</Badge>}
            {isInstalled && (
              <Badge variant="outline">{t('pluginVersionInstalled')}</Badge>
            )}
          </div>
          {!isCompatible && (
            <p className="text-xs text-muted-foreground">
              {t('settings:marketplaceSdkIncompatibleTooltip', {
                required: release.sdkVersion,
                current: PLUGIN_SDK_VERSION
              })}
            </p>
          )}
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">
          {format(release.timestamp, 'PP', { locale: dateLocale })}
        </span>
      </button>
    );
  }
);

export { VersionRow };
