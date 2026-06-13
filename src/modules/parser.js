const SERIAL_PATTERN = /^[A-Z0-9]{10,15}$/;
const SERIAL_TOKEN_PATTERN = /\b[A-Z0-9]{10,15}\b/g;

export function validateSerial(value) {
  const serial = value.trim().toUpperCase();

  if (!serial) {
    return { valid: false, reason: 'Enter or scan a serial number.' };
  }

  if (!/^[A-Z0-9]+$/.test(serial)) {
    return { valid: false, reason: 'Serial must use only letters and numbers.' };
  }

  if (!SERIAL_PATTERN.test(serial)) {
    return { valid: false, reason: 'Serial must be 10-15 letters/numbers.' };
  }

  return { valid: true, reason: 'Serial format looks valid.' };
}

export function parseSerialText(text) {
  const normalized = text
    .replace(/[|]/g, 'I')
    .replace(/[“”]/g, '"')
    .toUpperCase();

  const labelCandidates = findLabelCandidates(normalized);

  if (labelCandidates.length === 1) {
    return buildResult(labelCandidates[0], 0.96, 'serial-label', true);
  }

  if (labelCandidates.length > 1) {
    return buildResult(labelCandidates[0], 0.72, 'serial-label-multiple', false);
  }

  const tokenCandidates = [...new Set(normalized.match(SERIAL_TOKEN_PATTERN) || [])]
    .filter((candidate) => validateSerial(candidate).valid);

  if (tokenCandidates.length === 1) {
    return buildResult(tokenCandidates[0], 0.62, 'fallback-token', false);
  }

  if (tokenCandidates.length > 1) {
    return buildResult(tokenCandidates[0], 0.45, 'fallback-token-multiple', false);
  }

  return {
    serial: '',
    valid: false,
    confidence: 0,
    source: 'not-found',
    shouldAutoSave: false,
    message: 'No valid serial found. Retake the photo or type the serial manually.',
  };
}

function findLabelCandidates(text) {
  const candidates = [];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!/SERIAL\s*(NUMBER|NO|#)?/.test(line)) continue;

    const sameLineMatch = line.match(/SERIAL\s*(NUMBER|NO|#)?[^A-Z0-9]*([A-Z0-9]{10,15})/);
    if (sameLineMatch && validateSerial(sameLineMatch[2]).valid) {
      candidates.push(sameLineMatch[2]);
      continue;
    }

    const nextLine = lines[index + 1] || '';
    const nextLineMatch = nextLine.match(SERIAL_TOKEN_PATTERN);
    if (nextLineMatch) {
      candidates.push(...nextLineMatch.filter((candidate) => validateSerial(candidate).valid));
    }
  }

  return [...new Set(candidates)];
}

function buildResult(serial, confidence, source, shouldAutoSave) {
  const validation = validateSerial(serial);
  return {
    serial,
    valid: validation.valid,
    confidence,
    source,
    shouldAutoSave: validation.valid && shouldAutoSave,
    message: validation.valid
      ? 'Review the detected serial, then save.'
      : validation.reason,
  };
}

