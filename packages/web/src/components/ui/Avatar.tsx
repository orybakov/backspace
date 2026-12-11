import React from 'react';
import '../../styles/collectibles.css';
import '../../styles/collectiblesPremium.css';
import type { User, ProfileStyle } from '@backspace/shared';
import { useShopStore } from '../../stores/shopStore';
import { resolveCosmeticRenderIdentity } from '../../utils/shopCatalog';
import { getAvatarGradient, getSpaceGradient } from '../../utils/gradients';
import { defaultAvatarFor } from '../../utils/defaultAvatars';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: number;
  status?: 'online' | 'idle' | 'dnd' | 'offline' | null;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
  user?: User;
  userId?: string;
  ring?: { width: number; color: string };
  avatarColor?: string | null;
  profileFrame?: ProfileStyle['frame'];
  /**
   * Which gradient family the initials fallback is painted from. A space's
   * icon is `space`, so it matches the space sidebar and every other space
   * icon (`getSpaceGradient`); people use `user`, the default.
   */
  palette?: 'user' | 'space';
}

const statusColors: Record<string, string> = {
  online: 'bg-status-online',
  idle: 'bg-status-idle',
  dnd: 'bg-status-dnd',
  offline: 'bg-status-offline',
};

/**
 * Builds a CSS radial-gradient mask that punches a circular hole in the avatar
 * where the status dot sits. The hole reveals the parent background, creating
 * a true cutout effect on any surface — no border-color matching needed.
 *
 * Prototype reference (.m-dot): 12px box with 3px border (border-box) = 6px
 * visible color, positioned at bottom:-2 right:-2 → center 4px from corner.
 */
function buildCutoutMask(avatarSize: number, ringWidth: number = 0): string {
  const outerSize = avatarSize + ringWidth * 2;
  const { dot, gap, inset } = getDotMetrics(avatarSize, ringWidth);
  const cx = outerSize - inset;
  const cy = outerSize - inset;
  const r = dot / 2 + gap;
  return `radial-gradient(circle at ${cx}px ${cy}px, transparent ${r}px, black ${r + 0.5}px)`;
}

/** Returns visible dot diameter, gap width, and center inset from outer edge. */
function getDotMetrics(avatarSize: number, ringWidth: number = 0) {
  let dot: number, gap: number, avatarInset: number;
  if (avatarSize <= 24) {
    dot = 5; gap = 2; avatarInset = 3;
  } else if (avatarSize <= 48) {
    dot = 6; gap = 3; avatarInset = 4;
  } else {
    dot = Math.round(avatarSize * 0.15);
    gap = Math.round(avatarSize * 0.05);
    avatarInset = Math.round(avatarSize * 0.10);
  }
  return { dot, gap, inset: avatarInset + ringWidth };
}

/** Motion is allowed by the OS setting and by the in-app animations switch. */
function motionAllowed(): boolean {
  return document.documentElement.dataset.animations !== 'off'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Animated avatars rest on a captured first frame; the GIF itself is only mounted
 * while the pointer is over it and motion is allowed, so idle lists decode nothing.
 */
function AnimatedPicture({ src, name }: { src: string; name: string }) {
  const still = React.useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  if (failed) return null;
  const showLive = !ready || playing;
  return (
    <span className="avatar-anim relative block w-full h-full rounded-full overflow-hidden"
      onPointerEnter={() => { if (ready && motionAllowed()) setPlaying(true); }}
      onPointerLeave={() => setPlaying(false)}>
      <canvas ref={still} role="img" aria-label={name} className="absolute inset-0 w-full h-full rounded-full" />
      {showLive && (
        <img
          src={src}
          alt={ready ? '' : name}
          loading="lazy"
          // Until the first frame is captured the GIF stays invisible, so motion never leaks.
          className={`relative w-full h-full rounded-full object-cover ${ready ? '' : 'opacity-0'}`}
          onLoad={(e) => {
            if (ready) return;
            const img = e.currentTarget; const canvas = still.current;
            const ctx = canvas?.getContext('2d');
            if (!canvas || !ctx) return;
            const side = Math.min(img.naturalWidth, img.naturalHeight) || 1;
            canvas.width = Math.min(side, 256); canvas.height = canvas.width;
            ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
            setReady(true);
          }}
          onError={(e) => {
            const fallback = e.currentTarget.closest('[data-avatar]')?.querySelector('.avatar-fallback') as HTMLElement | null;
            if (fallback) fallback.style.display = 'flex';
            setFailed(true);
          }}
        />
      )}
    </span>
  );
}

export function Avatar({ src, name, size = 40, status, className = '', onClick, user, userId, ring, avatarColor, profileFrame, palette = 'user' }: AvatarProps) {
  const ornament = useShopStore(() => resolveCosmeticRenderIdentity('avatar', user?.cosmetics?.avatar));
  const initials = name.charAt(0).toUpperCase();
  const fontPx = Math.round(size * 0.4);
  const gradient = palette === 'space'
    ? getSpaceGradient(userId, name, avatarColor)
    : getAvatarGradient(userId ?? user?.homeUserId ?? user?.id, name, avatarColor ?? user?.avatarColor);
  const defaultPicture = palette === 'user' ? defaultAvatarFor(userId ?? user?.homeUserId ?? user?.id) : null;

  const ringWidth = ring?.width ?? 0;
  const outerSize = size + ringWidth * 2;

  // Only compute mask when status dot is visible
  const cutoutMask = status ? buildCutoutMask(size, ringWidth) : undefined;
  const maskStyle: React.CSSProperties | undefined = cutoutMask
    ? { maskImage: cutoutMask, WebkitMaskImage: cutoutMask }
    : undefined;

  const { dot: dotDiameter, inset: dotInset } = getDotMetrics(size, ringWidth);

  return (
    <div
      data-ornament={ornament}
      data-ornament-size={size <= 40 ? 'small' : 'full'}
      data-ornament-fit={size <= 34 ? 'compact' : undefined}
      data-avatar
      data-season-hat={palette === 'user' && size >= 24 && !ornament ? '' : undefined}
      className={`relative inline-flex flex-shrink-0 ${onClick ? 'cursor-pointer' : ''} ${className}`}
      style={{ width: outerSize, height: outerSize, '--avatar-outer': `${outerSize}px`, '--avatar-dot-inset': `${dotInset}px` } as React.CSSProperties}
      onClick={onClick}
    >
      {/* Inner masked circle — ring background + avatar content */}
      <div
        className="avatar-core w-full h-full rounded-full"
        style={{
          padding: ringWidth,
          backgroundColor: ring?.color,
          ...maskStyle,
        }}
      >
        {src && /\.gif(?:$|\?)/i.test(src) ? (
          <AnimatedPicture key={src} src={(src.startsWith('http') || src.startsWith('/')) ? src : `/api/uploads/${src}`} name={name} />
        ) : src ? (
          <img
            src={(src.startsWith('http') || src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('/'))
              ? src : `/api/uploads/${src}`}
            alt={name}
            loading="lazy"
            className="w-full h-full rounded-full object-cover"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
              const parent = (e.target as HTMLImageElement).parentElement;
              if (parent) {
                const fallback = parent.querySelector('.avatar-fallback') as HTMLElement;
                if (fallback) fallback.style.display = 'flex';
              }
            }}
          />
        ) : null}
        <div
          className={`avatar-fallback w-full h-full rounded-full flex items-center justify-center font-bold text-white ${src ? 'hidden' : 'flex'}`}
          data-default-avatar={defaultPicture ? '' : undefined}
          style={{ background: defaultPicture ? `center / cover no-repeat url("${defaultPicture}"), ${gradient.gradient}` : gradient.gradient, fontSize: fontPx, ...(src ? { display: 'none' } : {}) }}
        >
          {defaultPicture ? null : initials}
        </div>
      </div>
      {profileFrame && profileFrame !== 'none' && (
        <span aria-hidden="true" className={`profile-avatar-frame profile-frame-${profileFrame}`} style={maskStyle} />
      )}
      {/* Status dot — outside the masked div so it isn't clipped */}
      {status && (
        <div
          className={`avatar-status-dot absolute rounded-full ${statusColors[status] ?? 'bg-status-offline'}`}
          data-status={status}
          // Big enough to read a shape: idle is a moon, dnd a bar, offline a ring.
          data-status-shape={dotDiameter >= 8 ? '' : undefined}
          style={{
            width: dotDiameter,
            height: dotDiameter,
            bottom: dotInset - dotDiameter / 2,
            right: dotInset - dotDiameter / 2,
          }}
        />
      )}
    </div>
  );
}
