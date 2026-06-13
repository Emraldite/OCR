import './styles.css';
import { captureFrame, startCamera, stopCamera } from './modules/camera.js';
import { runOcr } from './modules/ocr.js';
import { parseSerialText, validateSerial } from './modules/parser.js';
import {
  addScan,
  exportScansCsv,
  getCart,
  getScans,
  setCart,
} from './modules/storage.js';

const els = {
  video: document.querySelector('#cameraPreview'),
  canvas: document.querySelector('#captureCanvas'),
  cartInput: document.querySelector('#cartInput'),
  scanCount: document.querySelector('#scanCount'),
  cameraStatus: document.querySelector('#cameraStatus'),
  ocrStatus: document.querySelector('#ocrStatus'),
  ocrProgress: document.querySelector('#ocrProgress'),
  serialInput: document.querySelector('#serialInput'),
  rawOcrText: document.querySelector('#rawOcrText'),
  validationMessage: document.querySelector('#validationMessage'),
  lastSaved: document.querySelector('#lastSaved'),
  startCameraButton: document.querySelector('#startCameraButton'),
  captureButton: document.querySelector('#captureButton'),
  retakeButton: document.querySelector('#retakeButton'),
  saveButton: document.querySelector('#saveButton'),
  manualSaveButton: document.querySelector('#manualSaveButton'),
  exportButton: document.querySelector('#exportButton'),
};

let cameraStream = null;
let latestOcrText = '';
let latestConfidence = 0;
let latestSource = 'manual';
let isProcessing = false;

function setBusy(nextBusy) {
  isProcessing = nextBusy;
  els.captureButton.disabled = nextBusy || !cameraStream;
  els.startCameraButton.disabled = nextBusy;
  els.retakeButton.disabled = nextBusy || !cameraStream;
}

function updateSavedUi() {
  const scans = getScans();
  els.scanCount.textContent = String(scans.length);
  els.exportButton.disabled = scans.length === 0;

  const lastScan = scans.at(-1);
  els.lastSaved.textContent = lastScan
    ? `${lastScan.serial} saved from ${lastScan.cart || 'no cart'}`
    : 'No scans saved yet.';
}

function setValidation(message, isError = false) {
  els.validationMessage.textContent = message;
  els.validationMessage.classList.toggle('error', isError);
}

function resetForNextScan(message = 'Ready for next scan.') {
  latestOcrText = '';
  latestConfidence = 0;
  latestSource = 'manual';
  els.serialInput.value = '';
  els.ocrProgress.value = 0;
  els.ocrStatus.textContent = message;
  els.rawOcrText.textContent = 'No OCR text yet.';
  els.saveButton.disabled = true;
  setValidation('Align "Serial Number" inside the guide, then capture.');
}

function buildScan(status) {
  return {
    serial: els.serialInput.value.trim().toUpperCase(),
    cart: els.cartInput.value.trim(),
    timestamp: new Date().toISOString(),
    status,
    confidence: latestConfidence,
    source: latestSource,
    rawOcrText: latestOcrText,
  };
}

function saveCurrentScan(status) {
  const serial = els.serialInput.value.trim().toUpperCase();
  const validation = validateSerial(serial);

  if (!validation.valid) {
    setValidation(validation.reason, true);
    els.saveButton.disabled = true;
    return;
  }

  els.serialInput.value = serial;
  addScan(buildScan(status));
  updateSavedUi();
  resetForNextScan(`${serial} saved.`);
}

els.cartInput.value = getCart();
els.cartInput.addEventListener('input', () => setCart(els.cartInput.value));

els.serialInput.addEventListener('input', () => {
  const upperSerial = els.serialInput.value.toUpperCase();
  if (els.serialInput.value !== upperSerial) {
    els.serialInput.value = upperSerial;
  }

  const validation = validateSerial(els.serialInput.value);
  els.saveButton.disabled = !validation.valid;
  setValidation(validation.valid ? 'Serial format looks valid.' : validation.reason, !validation.valid);
});

els.startCameraButton.addEventListener('click', async () => {
  try {
    els.cameraStatus.textContent = 'Starting rear camera...';
    cameraStream = await startCamera(els.video);
    els.cameraStatus.textContent = 'Camera ready';
    els.captureButton.disabled = false;
    els.retakeButton.disabled = false;
  } catch (error) {
    els.cameraStatus.textContent = 'Camera failed';
    setValidation(error.message, true);
  }
});

els.captureButton.addEventListener('click', async () => {
  if (!cameraStream || isProcessing) return;

  try {
    setBusy(true);
    els.ocrStatus.textContent = 'Capturing image...';
    els.ocrProgress.value = 0.05;
    const image = captureFrame(els.video, els.canvas);

    const result = await runOcr(image, (progress) => {
      els.ocrProgress.value = progress;
      els.ocrStatus.textContent = progress < 1 ? 'Reading screen text...' : 'Parsing result...';
    });

    latestOcrText = result.text;
    els.rawOcrText.textContent = latestOcrText.trim() || 'OCR returned no readable text.';
    const parsed = parseSerialText(result.text);
    latestConfidence = parsed.confidence;
    latestSource = parsed.source;
    els.serialInput.value = parsed.serial;

    if (parsed.shouldAutoSave) {
      saveCurrentScan('auto-saved');
      return;
    }

    els.saveButton.disabled = !parsed.valid;
    els.ocrStatus.textContent = parsed.valid
      ? `Confirm serial (${parsed.source}, ${Math.round(parsed.confidence * 100)}%).`
      : 'Serial not found. Check raw OCR text.';
    setValidation(parsed.message, !parsed.valid);
  } catch (error) {
    els.ocrStatus.textContent = 'OCR failed';
    setValidation(error.message, true);
  } finally {
    setBusy(false);
  }
});

els.retakeButton.addEventListener('click', () => resetForNextScan('Retake ready.'));
els.saveButton.addEventListener('click', () => saveCurrentScan('confirmed'));
els.manualSaveButton.addEventListener('click', () => {
  latestSource = latestSource === 'manual' ? 'manual-entry' : latestSource;
  saveCurrentScan('manual');
});

els.exportButton.addEventListener('click', () => {
  const csvUrl = exportScansCsv();
  const link = document.createElement('a');
  link.href = csvUrl;
  link.download = `ipad-serial-scans-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(csvUrl);
});

window.addEventListener('pagehide', () => {
  if (cameraStream) stopCamera(cameraStream);
});

updateSavedUi();
