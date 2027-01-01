/**
 * Browser-side image resizing and compression helpers.
 */

import { t } from './i18n.js';

/**
 * Converts a miniature name or filename into a safe ASCII slug (max 40 chars).
 * @param {string} name
 * @returns {string}
 */
export function slugifyFilename(name) {
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'miniature';
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(t('image.readError')));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Scales down and compresses an image file in the browser (WebP with JPEG fallback).
 * @param {File|Blob} file
 * @param {{ maxDimension?: number, quality?: number }} [options]
 * @returns {Promise<{ blob: Blob, contentType: string, extension: string, width: number, height: number }>}
 */
export async function compressImage(file, options = {}) {
  const maxDimension = options.maxDimension || 1400;
  const quality = options.quality || 0.82;

  const img = await loadImageFromFile(file);
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(t('image.canvasError'));
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  let contentType = 'image/webp';
  let extension = 'webp';

  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    contentType = 'image/jpeg';
    extension = 'jpg';
  }

  if (!blob) {
    throw new Error(t('image.compressError'));
  }

  return {
    blob,
    contentType,
    extension,
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Builds immutable storage paths for the full-size image and its gallery thumbnail.
 * @param {string} userId
 * @param {string} slug
 * @param {string} extension
 * @param {string} [thumbExtension]
 * @param {number} [timestamp]
 * @returns {{ imagePath: string, thumbnailPath: string }}
 */
export function buildStorageImagePaths(
  userId,
  slug,
  extension,
  thumbExtension = extension,
  timestamp = Date.now()
) {
  const safeUser = String(userId ?? '').trim();
  const safeSlug = String(slug ?? '').trim() || 'miniature';
  const safeExt = String(extension ?? 'webp')
    .trim()
    .replace(/^\.+/, '');
  const safeThumbExt =
    String(thumbExtension ?? safeExt)
      .trim()
      .replace(/^\.+/, '') || safeExt;
  return {
    imagePath: `${safeUser}/${timestamp}-${safeSlug}.${safeExt}`,
    thumbnailPath: `${safeUser}/thumbs/${timestamp}-${safeSlug}.${safeThumbExt}`,
  };
}

/**
 * Builds an immutable storage path for a user's single custom profile picture.
 * @param {string} userId
 * @param {string} extension
 * @param {number} [timestamp]
 * @returns {string}
 */
export function buildStorageAvatarPath(userId, extension = 'webp', timestamp = Date.now()) {
  const safeUser = String(userId ?? '').trim();
  const safeExt =
    String(extension ?? 'webp')
      .trim()
      .replace(/^\.+/, '') || 'webp';
  return `${safeUser}/avatar/${timestamp}.${safeExt}`;
}

/**
 * Builds an immutable storage path for a bug report screenshot attachment.
 * @param {string} userId
 * @param {string} slug
 * @param {string} [extension]
 * @param {number} [timestamp]
 * @returns {string}
 */
export function buildStorageFeedbackImagePath(
  userId,
  slug,
  extension = 'webp',
  timestamp = Date.now()
) {
  const safeUser = String(userId ?? '').trim();
  const safeSlug = String(slug ?? '').trim() || 'bug-report';
  const safeExt =
    String(extension ?? 'webp')
      .trim()
      .replace(/^\.+/, '') || 'webp';
  return `${safeUser}/feedback/${timestamp}-${safeSlug}.${safeExt}`;
}

/**
 * Generates a compact gallery thumbnail from an image file in the browser.
 * @param {File|Blob} file
 * @param {{ maxDimension?: number, quality?: number }} [options]
 * @returns {Promise<{ blob: Blob, contentType: string, extension: string, width: number, height: number }>}
 */
export async function createGalleryThumbnail(file, options = {}) {
  return compressImage(file, {
    maxDimension: options.maxDimension || 400,
    quality: options.quality || 0.78,
  });
}

/**
 * Reads a Blob into a Base64 Data URL for previews and Demo Mode persistence.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t('image.readBlobError')));
    reader.readAsDataURL(blob);
  });
}
