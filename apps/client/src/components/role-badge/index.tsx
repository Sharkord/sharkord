import type { TRole } from '@sharkord/shared';
import { Badge, IconButton } from '@sharkord/ui';
import { Lock, X } from 'lucide-react';
import { memo } from 'react';

type TRoleBadgeProps = {
  role: Pick<TRole, 'id' | 'name' | 'color'>;
  locked?: boolean;
  onRemoveRole?: (roleId: number, roleName: string) => void;
};

const RoleBadge = memo(({ role, locked, onRemoveRole }: TRoleBadgeProps) => {
  return (
    <Badge
      style={{
        backgroundColor: role.color + '20',
        borderColor: role.color
      }}
    >
      <span style={{ color: role.color }}>{role.name}</span>
      {locked && <Lock style={{ color: role.color }} />}
      {onRemoveRole && (
        <IconButton
          icon={X}
          size="xs"
          aria-label={`Remove ${role.name} role`}
          style={{ color: role.color }}
          onClick={() => onRemoveRole(role.id, role.name)}
        />
      )}
    </Badge>
  );
});

export { RoleBadge };
