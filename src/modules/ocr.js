import { createWorker } from 'tesseract.js';
import { parseSerialText } from './parser.js';

const MAX_OCR_WIDTH = 1100;
const OCR_VARIANTS = [
  { name: 'soft-block', mode: '6', contrast: 1.25, threshold: null },
  { name: 'contrast-block', mode: '6', contrast: 1.55, threshold: null },
  { name: 'threshold-line', mode: '7', contrast: 1.45, threshold: 165 },
];

export async function runOcr(sourceCanvas, onProgress) {
  const preparedCanvases = OCR_VARIANTS.map((variant) => ({
    ...variant,
    canvas: preprocessForOcr(sourceCanvas, variant),
  }));

  let activePassIndex = 0;
  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        onProgress?.((activePassIndex + message.progress) / preparedCanvases.length);
      }
    },
  });

  try {
    onProgress?.(0.1);
    const results = [];

    for (let index = 0; index < preparedCanvases.length; index += 1) {
      const variant = preparedCanvases[index];
      activePassIndex = index;
      await worker.setParameters({
        tessedit_pageseg_mode: variant.mode,
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 :/#-',
        preserve_interword_spaces: '1',
      });

      const result = await worker.recognize(variant.canvas);
      results.push({
        name: variant.name,
        text: result.data.text || '',
        confidence: result.data.confidence || 0,
      });

      onProgress?.((index + 1) / preparedCanvases.length);
    }

    const bestResult = chooseBestResult(results);
    onProgress?.(1);
    return {
      text: bestResult.text,
      confidence: bestResult.confidence,
      variant: bestResult.name,
      variants: results,
    };
  } finally {
    await worker.terminate();
  }
}

function preprocessForOcr(sourceCanvas, variant) {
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
  boostTextContrast(imageData.data, variant);
  context.putImageData(imageData, 0, 0);
  return output;
}

function getCenterCrop(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const cropWidth = Math.round(width * 0.94);
  const cropHeight = Math.round(height * 0.34);

  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round(height * 0.33),
    width: cropWidth,
    height: cropHeight,
  };
}

function boostTextContrast(data, variant) {
  for (let index = 0; index < data.length; index += 4) {
    const gray = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
    const contrasted = clamp((gray - 128) * variant.contrast + 128);
    const finalValue = variant.threshold === null
      ? contrasted
      : contrasted > variant.threshold ? 255 : 0;

    data[index] = finalValue;
    data[index + 1] = finalValue;
    data[index + 2] = finalValue;
  }
}

function clamp(value) {
  return Math.max(0, Math.min(255, value));
}

function chooseBestResult(results) {
  return [...results].sort((first, second) => scoreResult(second) - scoreResult(first))[0];
}

function scoreResult(result) {
  const parsed = parseSerialText(result.text);
  const parseScore = parsed.valid ? 100 : 0;
  const labelScore = parsed.source.includes('serial-label') ? 30 : 0;
  const autoSaveScore = parsed.shouldAutoSave ? 20 : 0;
  const lengthScore = Math.min(result.text.trim().length, 120) / 12;
  return parseScore + labelScore + autoSaveScore + result.confidence / 5 + lengthScore;
}
