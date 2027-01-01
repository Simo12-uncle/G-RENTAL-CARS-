import { useState } from 'react';
import { Car } from 'lucide-react';

interface VehicleImageFrameProps {
  src?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
}

export function VehicleImageFrame({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[4/3]',
}: VehicleImageFrameProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${aspectClass} w-full bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center text-slate-400 px-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Car className="w-10 h-10 mb-2 stroke-[1.5]" />
        <span className="text-xs font-medium text-slate-500 max-w-[200px] truncate">{alt}</span>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} w-full overflow-hidden bg-slate-100 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-center transition-transform duration-300 ease-out"
      />
    </div>
  );
}
