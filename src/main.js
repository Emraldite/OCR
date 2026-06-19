import './styles.css';
import { captureFrame, startCamera, stopCamera } from './modules/camera.js';
import { runOcr } from './modules/ocr.js';
import { parseSerialText, validateSerial } from './modules/parser.js';
import {
  addScan,
  deleteScansByIndexes,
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
  scanList: document.querySelector('#scanList'),
  deleteBar: document.querySelector('#deleteBar'),
  selectedCount: document.querySelector('#selectedCount'),
  startCameraButton: document.querySelector('#startCameraButton'),
  captureButton: document.querySelector('#captureButton'),
  saveButton: document.querySelector('#saveButton'),
  manualSaveButton: document.querySelector('#manualSaveButton'),
  cancelSelectButton: document.querySelector('#cancelSelectButton'),
  deleteSelectedButton: document.querySelector('#deleteSelectedButton'),
  exportButton: document.querySelector('#exportButton'),
};

let cameraStream = null;
let latestOcrText = '';
let latestConfidence = 0;
let latestSource = 'manual';
let isProcessing = false;
let isSelectMode = false;
let selectedScanIndexes = new Set();

function setBusy(nextBusy) {
  isProcessing = nextBusy;
  els.captureButton.disabled = nextBusy || !cameraStream;
  els.startCameraButton.disabled = nextBusy;
}

function updateSavedUi() {
  const scans = getScans();
  els.scanCount.textContent = String(scans.length);
  els.exportButton.disabled = scans.length === 0;
  renderScanList(scans);
}

function renderScanList(scans) {
  els.scanList.innerHTML = '';
  els.cancelSelectButton.hidden = !isSelectMode;
  els.deleteBar.hidden = !isSelectMode;
  els.selectedCount.textContent = `${selectedScanIndexes.size} selected`;
  els.deleteSelectedButton.disabled = selectedScanIndexes.size === 0;

  if (scans.length === 0) {
    const emptyRow = document.createElement('li');
    emptyRow.className = 'empty-row';
    emptyRow.textContent = 'No serials scanned yet.';
    els.scanList.append(emptyRow);
    return;
  }

  scans.forEach((scan, index) => {
    const row = document.createElement('li');
    row.className = 'scan-row';
    row.classList.toggle('selected', selectedScanIndexes.has(index));
    row.dataset.index = String(index);

    const serial = document.createElement('span');
    serial.className = 'scan-serial';
    serial.textContent = scan.serial;

    const confidence = document.createElement('span');
    confidence.className = 'scan-confidence';
    confidence.textContent = `${Math.round(Number(scan.confidence || 0) * 100)}%`;

    row.append(serial, confidence);
    attachSelectionGestures(row, index);
    els.scanList.append(row);
  });
}

function attachSelectionGestures(row, index) {
  let holdTimer = null;
  let startX = 0;
  let didLongPress = false;

  row.addEventListener('pointerdown', (event) => {
    startX = event.clientX;
    didLongPress = false;
    holdTimer = window.setTimeout(() => {
      didLongPress = true;
      enterSelectMode(index);
    }, 450);
  });

  row.addEventListener('pointerup', (event) => {
    if (holdTimer) window.clearTimeout(holdTimer);
    if (didLongPress) return;

    if (Math.abs(event.clientX - startX) > 55) {
      enterSelectMode(index);
      return;
    }

    if (isSelectMode) toggleSelectedScan(index);
  });

  row.addEventListener('pointercancel', () => {
    if (holdTimer) window.clearTimeout(holdTimer);
  });
}

function enterSelectMode(index) {
  isSelectMode = true;
  selectedScanIndexes.add(index);
  updateSavedUi();
}

function toggleSelectedScan(index) {
  if (selectedScanIndexes.has(index)) {
    selectedScanIndexes.delete(index);
  } else {
    selectedScanIndexes.add(index);
  }

  updateSavedUi();
}

function exitSelectMode() {
  isSelectMode = false;
  selectedScanIndexes = new Set();
  updateSavedUi();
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
  exitSelectMode();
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
    els.rawOcrText.textContent = formatOcrDebug(result);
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

els.saveButton.addEventListener('click', () => saveCurrentScan('confirmed'));
els.manualSaveButton.addEventListener('click', () => {
  latestSource = latestSource === 'manual' ? 'manual-entry' : latestSource;
  saveCurrentScan('manual');
});

els.cancelSelectButton.addEventListener('click', exitSelectMode);
els.deleteSelectedButton.addEventListener('click', () => {
  deleteScansByIndexes([...selectedScanIndexes]);
  exitSelectMode();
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

function formatOcrDebug(result) {
  const bestText = result.text.trim() || 'OCR returned no readable text.';
  const variantText = result.variants
    .map((variant) => {
      const text = variant.text.trim() || 'No readable text.';
      return `[${variant.name}] confidence ${Math.round(variant.confidence)}\n${text}`;
    })
    .join('\n\n');

  return `Best pass: ${result.variant}\n\n${bestText}\n\n--- All OCR passes ---\n${variantText}`;
}
