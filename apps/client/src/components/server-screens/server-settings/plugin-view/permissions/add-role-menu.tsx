import type { TJoinedRole } from '@sharkord/shared';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@sharkord/ui';
import { Plus } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

type TAddRoleItemProps = {
  role: TJoinedRole;
  onAdd: (roleId: number) => void;
};

const AddRoleItem = memo(({ role, onAdd }: TAddRoleItemProps) => {
  const handleSelect = useCallback(() => onAdd(role.id), [onAdd, role.id]);

  return (
    <DropdownMenuItem onSelect={handleSelect}>
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: role.color }}
      />
      {role.name}
    </DropdownMenuItem>
  );
});

AddRoleItem.displayName = 'AddRoleItem';

type TAddRoleMenuProps = {
  roles: TJoinedRole[];
  onAdd: (roleId: number) => void;
};

const AddRoleMenu = memo(({ roles, onAdd }: TAddRoleMenuProps) => {
  const { t } = useTranslation('settings');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-6 px-2 text-xs">
          <Plus className="h-3 w-3" />
          {t('pluginAccessAddRole')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto">
        {roles.map((role) => (
          <AddRoleItem key={role.id} role={role} onAdd={onAdd} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

AddRoleMenu.displayName = 'AddRoleMenu';

export { AddRoleMenu };
