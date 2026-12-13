import { FileSaveType } from '@sharkord/shared';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { removeFile } from '../db/mutations/files';
import { publishUser } from '../db/publishers';
import { getUserById } from '../db/queries/users';
import { users } from '../db/schema';
import { fileManager } from '../helpers/file-manager';
import { invariant } from '../utils/invariant';

type TUserImageTarget = 'avatar' | 'banner';

const saveReplacementImage = async (
  userId: number,
  saveType: FileSaveType,
  fileId?: string
): Promise<number | null> => {
  if (!fileId) return null;

  invariant(fileManager.temporaryFileExists(fileId), {
    code: 'NOT_FOUND',
    message: 'The image upload expired. Please select the image again.'
  });

  invariant(fileManager.temporaryFileHasMimeType(fileId, 'image/'), {
    code: 'BAD_REQUEST',
    message: 'Invalid file type. Please try again.'
  });

  const newFile = await fileManager.saveFile(fileId, userId, saveType);

  return newFile.id;
};

const changeUserImage = async (
  userId: number,
  target: TUserImageTarget,
  fileId?: string
) => {
  const isAvatar = target === 'avatar';

  const user = await getUserById(userId);

  invariant(user, {
    code: 'NOT_FOUND',
    message: 'User not found'
  });

  const previousFileId = isAvatar ? user.avatarId : user.bannerId;

  const nextFileId = await saveReplacementImage(
    userId,
    isAvatar ? FileSaveType.AVATAR : FileSaveType.BANNER,
    fileId
  );

  await db
    .update(users)
    .set(isAvatar ? { avatarId: nextFileId } : { bannerId: nextFileId })
    .where(eq(users.id, userId))
    .run();

  if (previousFileId) {
    await removeFile(previousFileId);
  }

  publishUser(userId, 'update');
};

export { changeUserImage, saveReplacementImage };
