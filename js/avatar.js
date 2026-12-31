import { getAvatarFrameDefinition } from './decorations.js';

/**
 * Shared DOM renderer for framed and animated profile avatars.
 * Keeps the avatar photo clipped to a circle inside `.avatar-media` while
 * `.avatar-frame-overlay` stays unclipped so animated rings, glows, or
 * Steam-style WebP/APNG/GIF/SVG overlays can bleed outside the edge.
 *
 * @param {HTMLElement|null|undefined} containerEl
 * @param {{ imageUrl?: string|null, initials?: string, alt?: string, frameId?: string, baseClass?: string }} [options={}]
 */
export function renderFramedAvatar(
  containerEl,
  {
    imageUrl = '',
    initials = 'MM',
    alt = '',
    frameId = 'none',
    baseClass = 'profile-avatar-wrap',
  } = {}
) {
  if (!containerEl) return;
  const frameDef = getAvatarFrameDefinition(frameId);
  const classNames = [baseClass, 'avatar-framed', `frame-${frameDef.id}`];
  if (frameDef.animated) classNames.push('frame-animated');
  if (frameDef.renderMode === 'asset') classNames.push('frame-asset');

  containerEl.className = classNames.join(' ');
  containerEl.setAttribute('data-avatar-frame', frameDef.id);
  containerEl.replaceChildren();

  const media = document.createElement('span');
  media.className = 'avatar-media';

  const cleanInitials =
    String(initials ?? '')
      .trim()
      .slice(0, 2)
      .toUpperCase() || 'MM';
  const showInitials = () => {
    media.replaceChildren();
    const span = document.createElement('span');
    span.className = 'avatar-initials';
    span.textContent = cleanInitials;
    media.appendChild(span);
  };

  if (imageUrl) {
    const img = document.createElement('img');
    img.className = 'avatar-photo';
    img.alt = alt;
    img.src = imageUrl;
    img.addEventListener('error', showInitials);
    media.appendChild(img);
  } else {
    showInitials();
  }

  containerEl.appendChild(media);

  const overlay = document.createElement('span');
  overlay.className = 'avatar-frame-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  if (frameDef.bleed) {
    overlay.style.setProperty('--frame-bleed', frameDef.bleed);
  }

  if (frameDef.artUrl) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const art = document.createElement('img');
    art.className = 'avatar-frame-art';
    art.alt = '';
    art.setAttribute('aria-hidden', 'true');
    art.src = prefersReducedMotion ? frameDef.staticArtUrl || frameDef.artUrl : frameDef.artUrl;
    overlay.appendChild(art);
  }

  containerEl.appendChild(overlay);
}
