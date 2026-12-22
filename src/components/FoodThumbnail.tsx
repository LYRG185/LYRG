import React, { useState } from 'react';
import { Coffee, Cookie } from 'lucide-react';
import { FoodCategory } from '../types/models';

interface FoodThumbnailProps {
  src: string;
  alt: string;
  category: FoodCategory;
  className?: string;
}

export function FoodThumbnail({ src, alt, category, className = 'h-12 w-12' }: FoodThumbnailProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-xl border border-white/15 object-cover bg-slate-900`}
      />
    );
  }

  const Icon = category === 'Drinks' ? Coffee : Cookie;
  const tone =
    category === 'Drinks'
      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/25'
      : 'bg-amber-500/15 text-amber-300 border-amber-400/25';

  return (
    <div
      className={`${className} flex shrink-0 items-center justify-center rounded-xl border ${tone}`}
      aria-label={alt}
    >
      <Icon className="h-5 w-5" />
    </div>
  );
}
