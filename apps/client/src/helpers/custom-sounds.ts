import { SoundType } from '@/features/server/types';
import {
  getLocalStorageItemAsJSON,
  LocalStorageKey,
  setLocalStorageItemAsJSON
} from '@/helpers/storage';

// custom sounds are stored as data urls in localStorage, so the file has to
// stay small enough to share that quota with the rest of the client storage
const MAX_CUSTOM_SOUND_BYTES = 512 * 1024;

type TCustomSounds = Partial<Record<SoundType, string>>;

const parseCustomSounds = (value: unknown): TCustomSounds => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }

  const soundTypes = new Set<string>(Object.values(SoundType));
  const sounds: TCustomSounds = {};

  Object.entries(value).forEach(([type, dataUrl]) => {
    if (!soundTypes.has(type)) {
      return;
    }

    if (typeof dataUrl !== 'string' || dataUrl.length === 0) {
      return;
    }

    sounds[type as SoundType] = dataUrl;
  });

  return sounds;
};

const getCustomSounds = (): TCustomSounds =>
  parseCustomSounds(
    getLocalStorageItemAsJSON<unknown>(LocalStorageKey.CUSTOM_SOUNDS)
  );

const getCustomSound = (type: SoundType): string | undefined =>
  getCustomSounds()[type];

const setCustomSound = (type: SoundType, dataUrl: string): boolean => {
  const sounds = { ...getCustomSounds(), [type]: dataUrl };

  setLocalStorageItemAsJSON(LocalStorageKey.CUSTOM_SOUNDS, sounds);

  // storage writes swallow quota and privacy mode errors, so read back
  return getCustomSound(type) === dataUrl;
};

const removeCustomSound = (type: SoundType) => {
  const sounds = getCustomSounds();

  delete sounds[type];
  setLocalStorageItemAsJSON(LocalStorageKey.CUSTOM_SOUNDS, sounds);
};

const isValidCustomSoundFile = (file: File): boolean =>
  file.type.startsWith('audio/') &&
  file.size > 0 &&
  file.size <= MAX_CUSTOM_SOUND_BYTES;

const readCustomSoundFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () =>
      reject(reader.error ?? new Error('failed to read the sound file'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);

        return;
      }

      reject(new Error('failed to read the sound file'));
    };
    reader.readAsDataURL(file);
  });

export {
  getCustomSound,
  getCustomSounds,
  isValidCustomSoundFile,
  MAX_CUSTOM_SOUND_BYTES,
  parseCustomSounds,
  readCustomSoundFile,
  removeCustomSound,
  setCustomSound
};
export type { TCustomSounds };
