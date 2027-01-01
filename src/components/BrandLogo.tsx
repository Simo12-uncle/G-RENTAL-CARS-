import { useEffect, useState } from 'react';

interface BrandLogoProps {
  logoUrl?: string;
  companyName?: string;
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md';
}

export function BrandLogo({
  logoUrl,
  companyName = 'G Rental Cars',
  variant = 'light',
  size = 'md',
}: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const imgHeight = size === 'sm' ? 'h-7 max-w-[130px]' : 'h-8 max-w-[160px]';
  const textClass =
    variant === 'dark'
      ? 'font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0'
      : 'font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0';

  if (logoUrl && !failed) {
    return (
      <span className="inline-flex items-center gap-2.5 shrink-0">
        <img
          src={logoUrl}
          alt={companyName}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${imgHeight} w-auto object-contain rounded-sm`}
        />
      </span>
    );
  }

  return <span className={textClass}>{companyName}</span>;
}
