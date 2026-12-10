import type { TDialogBaseProps } from '@/components/dialogs/types';
import { SoundType } from '@/features/server/types';
import type { TCustomSounds } from '@/helpers/custom-sounds';
import {
  customSoundFileError,
  getCustomSounds,
  readCustomSoundFile,
  removeCustomSound,
  setCustomSound
} from '@/helpers/custom-sounds';
import { getSoundTypes, playSound } from '@/helpers/sounds';
import { useFilePicker } from '@/hooks/use-file-picker';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Separator
} from '@sharkord/ui';
import { RotateCcw, Upload } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

const soundRows: SoundType[] = getSoundTypes();

type TSoundRowProps = {
  type: SoundType;
  hasCustom: boolean;
  onPlay: (type: SoundType) => void;
  onUpload: (type: SoundType) => void;
  onReset: (type: SoundType) => void;
};

const SoundRow = memo(
  ({ type, hasCustom, onPlay, onUpload, onReset }: TSoundRowProps) => {
    const { t } = useTranslation('dialogs');

    const handlePlay = useCallback(() => onPlay(type), [onPlay, type]);
    const handleUpload = useCallback(() => onUpload(type), [onUpload, type]);
    const handleReset = useCallback(() => onReset(type), [onReset, type]);

    return (
      <div className="flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-sm text-muted-foreground">
            {type}
          </span>
          {hasCustom && (
            <Badge variant="secondary">{t('customSoundCustom')}</Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasCustom && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleReset}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('customSoundReset')}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleUpload}
          >
            <Upload className="h-3.5 w-3.5" />
            {t('customSoundUpload')}
          </Button>
          <Button type="button" size="sm" onClick={handlePlay}>
            {t('playSound')}
          </Button>
        </div>
      </div>
    );
  }
);

const SoundsDialog = memo(({ isOpen, close }: TDialogBaseProps) => {
  const { t } = useTranslation('dialogs');
  const openFilePicker = useFilePicker();
  const [customSounds, setCustomSounds] =
    useState<TCustomSounds>(getCustomSounds);

  const refreshCustomSounds = useCallback(() => {
    setCustomSounds(getCustomSounds());
  }, []);

  const onPlay = useCallback((type: SoundType) => {
    playSound(type);
  }, []);

  const onUpload = useCallback(
    async (type: SoundType) => {
      let file: File | undefined;

      try {
        const files = await openFilePicker('audio/*');

        file = files[0];
      } catch {
        // the picker was cancelled or failed before giving us a file
        return;
      }

      if (!file) {
        return;
      }

      const fileError = customSoundFileError(file);

      if (fileError) {
        toast.error(
          t(
            fileError === 'too-large'
              ? 'customSoundTooLarge'
              : 'customSoundNotAudio'
          )
        );

        return;
      }

      try {
        const dataUrl = await readCustomSoundFile(file);

        if (!setCustomSound(type, dataUrl)) {
          toast.error(t('customSoundSaveFailed'));

          return;
        }
      } catch {
        toast.error(t('customSoundSaveFailed'));

        return;
      }

      refreshCustomSounds();
      playSound(type);
    },
    [openFilePicker, refreshCustomSounds, t]
  );

  const onReset = useCallback(
    (type: SoundType) => {
      removeCustomSound(type);
      refreshCustomSounds();
    },
    [refreshCustomSounds]
  );

  const handleClose = useCallback(() => {
    close();
  }, [close]);

  return (
    <Dialog open={isOpen}>
      <DialogContent
        className="max-h-[85vh] max-w-3xl overflow-hidden p-0"
        onInteractOutside={handleClose}
        close={handleClose}
      >
        <div className="flex max-h-[85vh] flex-col">
          <DialogHeader className="border-b border-border px-6 py-5 text-left">
            <DialogTitle>{t('soundsTitle')}</DialogTitle>
          </DialogHeader>

          <div className="overflow-y-auto px-6 py-4">
            <div className="space-y-3">
              {soundRows.map((type, index) => {
                const row = (
                  <SoundRow
                    key={type}
                    type={type}
                    hasCustom={type in customSounds}
                    onPlay={onPlay}
                    onUpload={onUpload}
                    onReset={onReset}
                  />
                );

                if (index === soundRows.length - 1) {
                  return row;
                }

                return (
                  <div key={type}>
                    {row}
                    <Separator />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
});

export { SoundsDialog };
