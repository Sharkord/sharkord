import { SoundType } from '@/features/server/types';
import {
  getLocalStorageItem,
  LocalStorageKey,
  setLocalStorageItemAsJSON
} from '@/helpers/storage';

// custom sounds are stored as data urls in localStorage, so the files have
// to stay small enough to share that quota with the rest of the client
// storage: capped per file and in aggregate, because the quota is shared
// with everything else the client persists
const MAX_CUSTOM_SOUND_BYTES = 512 * 1024;
const MAX_CUSTOM_SOUND_LENGTH = 700_000;
const MAX_CUSTOM_SOUNDS_TOTAL_LENGTH = 2 * 1024 * 1024;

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

    if (typeof dataUrl !== 'string') {
      return;
    }

    if (!dataUrl.startsWith('data:audio/')) {
      return;
    }

    if (dataUrl.length === 0 || dataUrl.length > MAX_CUSTOM_SOUND_LENGTH) {
      return;
    }

    sounds[type as SoundType] = dataUrl;
  });

  return sounds;
};

// sounds play often (every message), so the parsed map is cached against
// the raw stored string instead of reparsing megabytes of base64 each time
let cachedRaw: string | null = null;
let cachedSounds: TCustomSounds = {};

const getCustomSounds = (): TCustomSounds => {
  const raw = getLocalStorageItem(LocalStorageKey.CUSTOM_SOUNDS);

  if (raw === cachedRaw) {
    return { ...cachedSounds };
  }

  let parsed: unknown;

  try {
    parsed = raw === null ? null : JSON.parse(raw);
  } catch {
    parsed = null;
  }

  cachedRaw = raw;
  cachedSounds = parseCustomSounds(parsed);

  return { ...cachedSounds };
};

const getCustomSound = (type: SoundType): string | undefined =>
  getCustomSounds()[type];

const setCustomSound = (type: SoundType, dataUrl: string): boolean => {
  const existing = getCustomSounds();
  const totalLength = Object.entries(existing).reduce(
    (total, [entryType, entryDataUrl]) =>
      entryType === type ? total : total + entryDataUrl.length,
    dataUrl.length
  );

  if (totalLength > MAX_CUSTOM_SOUNDS_TOTAL_LENGTH) {
    return false;
  }

  const sounds = { ...existing, [type]: dataUrl };

  setLocalStorageItemAsJSON(LocalStorageKey.CUSTOM_SOUNDS, sounds);

  // storage writes swallow quota and privacy mode errors, so read back
  return getCustomSound(type) === dataUrl;
};

const removeCustomSound = (type: SoundType) => {
  const sounds = getCustomSounds();

  delete sounds[type];
  setLocalStorageItemAsJSON(LocalStorageKey.CUSTOM_SOUNDS, sounds);
};

type TCustomSoundFileError = 'too-large' | 'not-audio';

const AUDIO_EXTENSION = /\.(wav|mp3|ogg|oga|m4a|flac|aac|opus)$/i;

// some platforms hand over an empty mime type for sound files, the
// extension is the only hint left in that case
const customSoundFileError = (
  file: File
): TCustomSoundFileError | undefined => {
  if (file.size > MAX_CUSTOM_SOUND_BYTES) {
    return 'too-large';
  }

  if (file.size === 0) {
    return 'not-audio';
  }

  if (file.type.startsWith('audio/')) {
    return undefined;
  }

  if (file.type === '' && AUDIO_EXTENSION.test(file.name)) {
    return undefined;
  }

  return 'not-audio';
};

const isValidCustomSoundFile = (file: File): boolean =>
  customSoundFileError(file) === undefined;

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
  customSoundFileError,
  getCustomSound,
  getCustomSounds,
  isValidCustomSoundFile,
  MAX_CUSTOM_SOUND_BYTES,
  parseCustomSounds,
  readCustomSoundFile,
  removeCustomSound,
  setCustomSound
};
export type { TCustomSoundFileError, TCustomSounds };
