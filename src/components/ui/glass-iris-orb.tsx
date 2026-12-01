import React, { useEffect, useRef, useState } from 'react';
import { animateOrbIrisReveal } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface GlassIrisOrbProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'size-16',
  md: 'size-32',
  lg: 'size-52 sm:size-60',
};

export const GlassIrisOrb: React.FC<GlassIrisOrbProps> = ({ size = 'md', className }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const anim = animateOrbIrisReveal(containerRef.current, 60);
    return () => {
      anim?.cancel();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex items-center justify-center select-none pointer-events-none',
        SIZE_CLASSES[size],
        className
      )}
    >
      {/* Top cool electric-blue + violet atmospheric halo */}
      <div
        aria-hidden="true"
        className="absolute inset-0 scale-125 rounded-full bg-[radial-gradient(circle_at_50%_40%,rgba(64,110,255,0.42),rgba(124,72,240,0.22)_50%,transparent_75%)] blur-xl"
      />

      {!imgFailed ? (
        <img
          src="/src/assets/images/glass_iris_orb_1795453053349.jpg"
          alt="Orbe de cristal luminoso SelloClub"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="relative z-10 h-full w-full object-cover rounded-full glass-iris-orb-mask glass-iris-orb-live"
        />
      ) : (
        <div
          aria-hidden="true"
          className="relative z-10 h-[78%] w-[78%] rounded-full border border-white/15 bg-[radial-gradient(circle_at_35%_30%,rgba(130,175,255,0.55),rgba(47,107,255,0.45)_38%,rgba(90,76,245,0.4)_65%,#0E0E0E_100%)] shadow-[0_0_40px_rgba(47,107,255,0.35)] glass-iris-orb-live"
        />
      )}
    </div>
  );
};
