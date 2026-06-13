const SERIAL_PATTERN = /^[A-HJ-KM-NP-Z0-9]{10,15}$/;
const LOOSE_SERIAL_TOKEN_PATTERN = /\b[A-Z0-9]{10,15}\b/g;
const FORBIDDEN_APPLE_SERIAL_CHARS = /[OIL]/;

export function validateSerial(value) {
  const serial = value.trim().toUpperCase();

  if (!serial) {
    return { valid: false, reason: 'Enter or scan a serial number.' };
  }

  if (!/^[A-Z0-9]+$/.test(serial)) {
    return { valid: false, reason: 'Serial must use only letters and numbers.' };
  }

  if (FORBIDDEN_APPLE_SERIAL_CHARS.test(serial)) {
    return { valid: false, reason: 'Apple serials do not use O, I, or L. Use 0 or 1 if that is what you see.' };
  }

  if (!SERIAL_PATTERN.test(serial)) {
    return { valid: false, reason: 'Serial must be 10-15 letters/numbers.' };
  }

  return { valid: true, reason: 'Serial format looks valid.' };
}

export function parseSerialText(text) {
  const normalized = text
    .replace(/[|]/g, 'I')
    .toUpperCase();

  const labelCandidates = findLabelCandidates(normalized);

  if (labelCandidates.length === 1) {
    return buildResult(
      labelCandidates[0].serial,
      labelCandidates[0].corrected ? 0.82 : 0.96,
      labelCandidates[0].corrected ? 'serial-label-corrected' : 'serial-label',
      !labelCandidates[0].corrected,
    );
  }

  if (labelCandidates.length > 1) {
    return buildResult(labelCandidates[0].serial, 0.72, 'serial-label-multiple', false);
  }

  const tokenCandidates = uniqueCandidates(normalized.match(LOOSE_SERIAL_TOKEN_PATTERN) || []);

  if (tokenCandidates.length === 1) {
    return buildResult(tokenCandidates[0].serial, tokenCandidates[0].corrected ? 0.54 : 0.62, 'fallback-token', false);
  }

  if (tokenCandidates.length > 1) {
    return buildResult(tokenCandidates[0].serial, 0.45, 'fallback-token-multiple', false);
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
    if (!hasSerialLabel(line)) continue;

    const sameLineCandidates = uniqueCandidates(line.match(LOOSE_SERIAL_TOKEN_PATTERN) || []);
    if (sameLineCandidates.length > 0) {
      candidates.push(...sameLineCandidates);
      continue;
    }

    const nextLines = `${lines[index + 1] || ''} ${lines[index + 2] || ''}`;
    const nextLineCandidates = uniqueCandidates(nextLines.match(LOOSE_SERIAL_TOKEN_PATTERN) || []);
    if (nextLineCandidates.length > 0) {
      candidates.push(...nextLineCandidates);
    }
  }

  return dedupeCandidateObjects(candidates);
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

function hasSerialLabel(line) {
  return /S[E3]R[I1|!]A[L1]\s*(NUM(B|8|H)?ER|NO|#)?/.test(line)
    || /\bS\s*\/\s*N\b/.test(line);
}

function uniqueCandidates(tokens) {
  return dedupeCandidateObjects(tokens
    .map((token) => buildCandidate(token))
    .filter((candidate) => candidate && validateSerial(candidate.serial).valid));
}

function buildCandidate(token) {
  const raw = token.trim().toUpperCase();
  const corrected = raw.replace(/O/g, '0').replace(/[IL]/g, '1');
  return {
    serial: corrected,
    corrected: raw !== corrected,
  };
}

function dedupeCandidateObjects(candidates) {
  const seen = new Set();
  const unique = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.serial)) continue;
    seen.add(candidate.serial);
    unique.push(candidate);
  }

  return unique;
}
