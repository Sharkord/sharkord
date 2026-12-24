import { cn } from '@/lib/utils';
import { ExternalLink } from 'lucide-react';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

type TLinkOverrideProps = {
  link: string;
  className?: string;
};

const LinkOverride = memo(({ link, className }: TLinkOverrideProps) => {
  const { t } = useTranslation();

  return (
    <div
      className={cn('flex items-center gap-1 pointer-coarse:hidden', className)}
    >
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className="text-xs hover:underline text-primary/60"
      >
        {t('openInNewTab')}
      </a>
      <ExternalLink size="0.8rem" />
    </div>
  );
});

export { LinkOverride };
