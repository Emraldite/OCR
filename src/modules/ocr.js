import { createWorker } from 'tesseract.js';

const MAX_OCR_WIDTH = 1100;

export async function runOcr(sourceCanvas, onProgress) {
  const preparedCanvas = preprocessForOcr(sourceCanvas);
  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        onProgress?.(Math.max(0.1, message.progress));
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: '7',
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 :/#-',
      preserve_interword_spaces: '1',
    });
    onProgress?.(0.1);
    const result = await worker.recognize(preparedCanvas);
    onProgress?.(1);
    return {
      text: result.data.text || '',
      confidence: result.data.confidence || 0,
    };
  } finally {
    await worker.terminate();
  }
}

function preprocessForOcr(sourceCanvas) {
  const crop = getCenterCrop(sourceCanvas);
  const scale = Math.min(1, MAX_OCR_WIDTH / crop.width);
  const width = Math.round(crop.width * scale);
  const height = Math.round(crop.height * scale);

  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const context = output.getContext('2d', { willReadFrequently: true });
  context.drawImage(
    sourceCanvas,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    width,
    height,
  );

  const imageData = context.getImageData(0, 0, width, height);
  boostTextContrast(imageData.data);
  context.putImageData(imageData, 0, 0);
  return output;
}

function getCenterCrop(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const cropWidth = Math.round(width * 0.92);
  const cropHeight = Math.round(height * 0.26);

  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round(height * 0.37),
    width: cropWidth,
    height: cropHeight,
  };
}

function boostTextContrast(data) {
  for (let index = 0; index < data.length; index += 4) {
    const gray = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
    const contrasted = clamp((gray - 128) * 1.75 + 128);
    const thresholded = contrasted > 150 ? 255 : 0;
    data[index] = thresholded;
    data[index + 1] = thresholded;
    data[index + 2] = thresholded;
  }
}

function clamp(value) {
  return Math.max(0, Math.min(255, value));
}
