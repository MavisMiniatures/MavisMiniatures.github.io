import { activateModal, deactivateModal } from './modal-a11y.js';
import { els, showToast, state } from './state.js';
import { captureError } from './telemetry.js';

let onPhotoCapturedCb = () => {};

export function isMobileCameraSupported() {
  const hasGetUserMedia = Boolean(
    typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
  );
  if (!hasGetUserMedia) return false;

  const uaMobile = navigator.userAgentData?.mobile === true;
  const uaRegex = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  return uaMobile || uaRegex || coarsePointer;
}

export function stopCameraStream() {
  if (state.cameraStream) {
    for (const track of state.cameraStream.getTracks()) {
      track.stop();
    }
    state.cameraStream = null;
  }
  if (els.cameraVideo) {
    els.cameraVideo.srcObject = null;
  }
}

export async function startCameraStream() {
  stopCameraStream();
  els.cameraCaptureBtn.disabled = true;
  els.cameraError.classList.add('hidden');
  els.cameraError.textContent = '';

  if (!navigator.mediaDevices?.getUserMedia) {
    els.cameraError.textContent =
      'Camera access is not supported in this browser (HTTPS is required).';
    els.cameraError.classList.remove('hidden');
    return;
  }

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: state.cameraFacing },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
    } catch (err) {
      if (err && err.name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      } else {
        throw err;
      }
    }

    if (els.cameraModal.classList.contains('hidden')) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    state.cameraStream = stream;
    els.cameraVideo.srcObject = stream;
    await els.cameraVideo.play();
    els.cameraCaptureBtn.disabled = false;
  } catch (err) {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      els.cameraError.textContent =
        'Camera permission was denied. Please allow camera access for this site in your browser settings.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      els.cameraError.textContent = 'No camera was detected on this device.';
    } else {
      captureError(err, { area: 'camera', facing: state.cameraFacing });
      els.cameraError.textContent = err?.message || 'Could not start the camera.';
    }
    els.cameraError.classList.remove('hidden');
  }
}

export function openCameraModal() {
  state.cameraFacing = 'environment';
  els.cameraModal.classList.remove('hidden');
  activateModal(els.cameraModal, { initialFocusEl: els.cameraCloseBtn });
  startCameraStream();
}

export function closeCameraModal() {
  stopCameraStream();
  if (!els.cameraModal.classList.contains('hidden')) {
    els.cameraModal.classList.add('hidden');
    deactivateModal(els.cameraModal);
  }
}

export function captureCameraPhoto() {
  const video = els.cameraVideo;
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) {
    showToast('Camera is not ready yet.', true);
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    showToast('Could not capture photo.', true);
    return;
  }
  ctx.drawImage(video, 0, 0, width, height);

  els.cameraCaptureBtn.disabled = true;
  canvas.toBlob(
    (blob) => {
      if (!blob) {
        captureError(new Error('Camera canvas.toBlob returned null'), {
          area: 'camera',
          facing: state.cameraFacing,
          op: 'captureBlob',
        });
        showToast('Failed to capture image.', true);
        els.cameraCaptureBtn.disabled = false;
        return;
      }
      const file = new File([blob], `camera-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      onPhotoCapturedCb(file);
      closeCameraModal();
    },
    'image/jpeg',
    0.92
  );
}

export function wireCameraEvents({ onPhotoCaptured = () => {} } = {}) {
  onPhotoCapturedCb = onPhotoCaptured;
  els.cameraCloseBtn.addEventListener('click', closeCameraModal);
  els.cameraCancelBtn.addEventListener('click', closeCameraModal);
  els.cameraModal.addEventListener('click', (e) => {
    if (e.target === els.cameraModal) closeCameraModal();
  });
  els.cameraFlipBtn.addEventListener('click', () => {
    state.cameraFacing = state.cameraFacing === 'environment' ? 'user' : 'environment';
    startCameraStream();
  });
  els.cameraCaptureBtn.addEventListener('click', captureCameraPhoto);
}
