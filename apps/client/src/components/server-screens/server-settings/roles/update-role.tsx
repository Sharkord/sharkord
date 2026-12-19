import { useSettingsForm } from '@/components/server-screens/settings-shell/use-settings-form';
import { requestConfirmation } from '@/features/dialogs/actions';
import { getTRPCClient } from '@/lib/trpc';
import {
  getTrpcError,
  OWNER_ROLE_ID,
  STORAGE_MAX_QUOTA_PER_USER,
  STORAGE_MIN_QUOTA_PER_USER,
  type Permission,
  type TJoinedRole
} from '@sharkord/shared';
import {
  Alert,
  AlertDescription,
  Button,
  ColorPicker,
  Group,
  IconButton,
  Input,
  SettingsSection,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip
} from '@sharkord/ui';
import { filesize } from 'filesize';
import { Info, Star, Trash2, X } from 'lucide-react';
import { memo, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { QUOTA_BY_USER_PRESETS } from '../storage/presets';
import { StorageSizeControl } from '../storage/storage-size-control';
import { PermissionList } from './permissions-list';

type TRoleValues = {
  name: string;
  color: string;
  permissions: Permission[];
  storageQuotaOverrideEnabled: boolean;
  storageSpaceQuota: number;
};

type TUpdateRoleProps = {
  selectedRole: TJoinedRole;
  setSelectedRoleId: (id: number | undefined) => void;
  refetch: () => void;
};

const UpdateRole = memo(
  ({ selectedRole, setSelectedRoleId, refetch }: TUpdateRoleProps) => {
    const { t } = useTranslation('settings');

    const onSave = useCallback(
      async (values: TRoleValues) => {
        const trpc = getTRPCClient();

        await trpc.roles.update.mutate({ roleId: selectedRole.id, ...values });

        await refetch();
      },
      [selectedRole.id, refetch]
    );

    const { r, onChange, values, errors } = useSettingsForm<TRoleValues>({
      initialValues: {
        name: selectedRole.name,
        color: selectedRole.color,
        permissions: selectedRole.permissions,
        storageQuotaOverrideEnabled: selectedRole.storageQuotaOverrideEnabled,
        storageSpaceQuota: selectedRole.storageSpaceQuota
      },
      onSave,
      successMessage: t('roleUpdated'),
      errorMessage: t('failedUpdateRole')
    });

    const isOwnerRole = selectedRole.id === OWNER_ROLE_ID;
    const storageQuotaLabel = filesize(Number(values.storageSpaceQuota ?? 0), {
      output: 'object',
      standard: 'jedec'
    });

    const onDeleteRole = useCallback(async () => {
      const choice = await requestConfirmation({
        title: t('deleteRoleTitle'),
        message: t('deleteRoleMsg'),
        confirmLabel: t('deleteRoleBtn'),
        variant: 'danger'
      });

      if (!choice) return;

      const trpc = getTRPCClient();

      try {
        await trpc.roles.delete.mutate({ roleId: selectedRole.id });
        toast.success(t('roleDeleted'));
        refetch();
        setSelectedRoleId(undefined);
      } catch (error) {
        toast.error(getTrpcError(error, t('roleDeleteFailed')));
      }
    }, [selectedRole.id, refetch, setSelectedRoleId, t]);

    const onClose = useCallback(
      () => setSelectedRoleId(undefined),
      [setSelectedRoleId]
    );

    const handleColorChange = useCallback(
      (color: string) => onChange('color', color),
      [onChange]
    );

    const handlePermissionsChange = useCallback(
      (permissions: Permission[]) => onChange('permissions', permissions),
      [onChange]
    );

    const handleStorageOverrideChange = useCallback(
      (checked: boolean) => onChange('storageQuotaOverrideEnabled', checked),
      [onChange]
    );

    const handleStorageQuotaChange = useCallback(
      (value: number) => onChange('storageSpaceQuota', value),
      [onChange]
    );

    const onSetAsDefaultRole = useCallback(async () => {
      const choice = await requestConfirmation({
        title: t('setDefaultRoleTitle'),
        message: t('setDefaultRoleMsg'),
        confirmLabel: t('setDefaultRoleBtn')
      });

      if (!choice) return;

      const trpc = getTRPCClient();

      try {
        await trpc.roles.setDefault.mutate({ roleId: selectedRole.id });

        toast.success(t('defaultRoleUpdated'));
        refetch();
      } catch (error) {
        toast.error(getTrpcError(error, t('failedSetDefaultRole')));
      }
    }, [selectedRole.id, refetch, t]);

    let defaultRoleControl: ReactNode = (
      <Button
        size="sm"
        variant="outline"
        className="w-fit"
        onClick={onSetAsDefaultRole}
      >
        {t('setDefaultRoleBtn')}
      </Button>
    );

    if (selectedRole.isDefault) {
      defaultRoleControl = (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Star className="h-4 w-4" />
          {t('isDefaultRole')}
        </span>
      );
    }

    return (
      <SettingsSection
        className="flex-1"
        title={
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="h-6 w-6 shrink-0 rounded-full"
              style={{ backgroundColor: values.color }}
            />
            <span className="truncate">{values.name || selectedRole.name}</span>
          </div>
        }
        action={
          <>
            <Tooltip content={t('deleteRoleTooltip')}>
              <IconButton
                icon={Trash2}
                size="sm"
                variant="destructive"
                disabled={selectedRole.isPersistent || selectedRole.isDefault}
                onClick={onDeleteRole}
              />
            </Tooltip>
            <Tooltip content={t('closeEditorTooltip')}>
              <IconButton
                icon={X}
                size="sm"
                variant="ghost"
                onClick={onClose}
              />
            </Tooltip>
          </>
        }
      >
        <Tabs defaultValue="general">
          <TabsList className="mb-2">
            <TabsTrigger value="general">{t('roleGeneralTab')}</TabsTrigger>
            <TabsTrigger value="permissions">
              {t('rolePermissionsTab')}
            </TabsTrigger>
            <TabsTrigger value="storage">{t('roleStorageTab')}</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-4">
            <Group label={t('roleNameLabel')}>
              <Input {...r('name')} />
            </Group>

            <Group label={t('roleColorLabel')}>
              <ColorPicker
                className="h-9 w-16"
                value={values.color}
                onChange={handleColorChange}
                error={errors.color}
              />
            </Group>

            {!isOwnerRole && (
              <Group
                label={t('roleDefaultLabel')}
                description={t('roleDefaultDesc')}
              >
                {defaultRoleControl}
              </Group>
            )}
          </TabsContent>

          <TabsContent value="permissions">
            {isOwnerRole ? (
              <Alert variant="default">
                <Info />
                <AlertDescription>{t('ownerRoleInfo')}</AlertDescription>
              </Alert>
            ) : (
              <PermissionList
                permissions={values.permissions}
                setPermissions={handlePermissionsChange}
              />
            )}
          </TabsContent>

          <TabsContent value="storage" className="space-y-4">
            <Group
              label={t('roleStorageOverrideLabel')}
              description={t('roleStorageOverrideDesc')}
            >
              <Switch
                checked={!!values.storageQuotaOverrideEnabled}
                onCheckedChange={handleStorageOverrideChange}
              />
            </Group>

            <Group label={t('roleStorageQuotaLabel')}>
              <StorageSizeControl
                value={Number(values.storageSpaceQuota)}
                max={STORAGE_MAX_QUOTA_PER_USER}
                min={STORAGE_MIN_QUOTA_PER_USER}
                disabled={!values.storageQuotaOverrideEnabled}
                onChange={handleStorageQuotaChange}
                preview={
                  Number(values.storageSpaceQuota) === 0 ? (
                    t('unlimitedLabel')
                  ) : (
                    <>
                      {storageQuotaLabel.value} {storageQuotaLabel.unit}
                    </>
                  )
                }
                presets={QUOTA_BY_USER_PRESETS}
              />
            </Group>
          </TabsContent>
        </Tabs>
      </SettingsSection>
    );
  }
);

export { UpdateRole };
