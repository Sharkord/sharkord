import { getLatestCompatibleVersion } from '@/components/server-screens/server-settings/plugins/marketplace/helpers';
import type { TMarketplacePluginVersion } from '@sharkord/shared';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertTitle,
  Label,
  Switch
} from '@sharkord/ui';
import { TriangleAlert } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TDialogBaseProps } from '../types';
import { getDowngrade } from './helpers';
import { VersionRow } from './version-row';

type TPluginVersionsDialogProps = TDialogBaseProps & {
  pluginName: string;
  versions: TMarketplacePluginVersion[];
  installedVersion?: string;
  onSelect: (version: string) => void;
};

const PluginVersionsDialog = memo(
  ({
    isOpen,
    close,
    pluginName,
    versions,
    installedVersion,
    onSelect
  }: TPluginVersionsDialogProps) => {
    const { t } = useTranslation('dialogs');
    const [selected, setSelected] = useState<string>();
    const [acceptedRisk, setAcceptedRisk] = useState(false);
    const latest = getLatestCompatibleVersion(versions);
    const downgrade = selected
      ? getDowngrade(installedVersion, selected)
      : undefined;
    const canConfirm = !!selected && (downgrade !== 'major' || acceptedRisk);

    const handleSelect = useCallback((version: string) => {
      setSelected(version);
      setAcceptedRisk(false);
    }, []);

    const handleConfirm = useCallback(() => {
      if (!selected) return;

      close();
      onSelect(selected);
    }, [close, onSelect, selected]);

    return (
      <AlertDialog open={isOpen}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('pluginVersionsTitle', { name: pluginName })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('pluginVersionsDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div
            role="radiogroup"
            className="max-h-72 space-y-1.5 overflow-y-auto"
          >
            {versions.map((release) => (
              <VersionRow
                key={release.version}
                release={release}
                isSelected={release.version === selected}
                isInstalled={release.version === installedVersion}
                isLatest={release.version === latest?.version}
                onSelect={handleSelect}
              />
            ))}
          </div>

          {downgrade === 'minor' && (
            <Alert variant="warning">
              <TriangleAlert />
              <AlertTitle>{t('pluginDowngradeTitle')}</AlertTitle>
              <AlertDescription>{t('pluginDowngradeDesc')}</AlertDescription>
            </Alert>
          )}

          {downgrade === 'major' && (
            <Alert variant="destructive" className="border-destructive/50">
              <TriangleAlert />
              <AlertTitle>{t('pluginMajorDowngradeTitle')}</AlertTitle>
              <AlertDescription className="gap-3">
                <p>{t('pluginMajorDowngradeDesc')}</p>
                <div className="flex items-center gap-2 text-foreground">
                  <Switch
                    id="plugin-downgrade-risk"
                    checked={acceptedRisk}
                    onCheckedChange={setAcceptedRisk}
                  />
                  <Label htmlFor="plugin-downgrade-risk">
                    {t('pluginAcceptRisk')}
                  </Label>
                </div>
              </AlertDescription>
            </Alert>
          )}

          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel onClick={close}>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm} disabled={!canConfirm}>
              {selected
                ? t('pluginVersionInstallBtn', { version: selected })
                : t('pluginVersionPick')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
);

export { PluginVersionsDialog };
