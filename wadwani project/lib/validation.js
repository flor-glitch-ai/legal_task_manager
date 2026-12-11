function requireString(val, fieldName, minLen = 1, maxLen = 500) {
  if (typeof val !== 'string') {
    throw new Error(`${fieldName} must be a string`);
  }
  const trimmed = val.trim();
  if (trimmed.length < minLen) {
    throw new Error(`${fieldName} is required`);
  }
  if (trimmed.length > maxLen) {
    throw new Error(`${fieldName} must be at most ${maxLen} characters`);
  }
  return trimmed;
}

function optionalString(val, maxLen = 2000) {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function validateEmail(val, fieldName = 'Email') {
  const s = requireString(val, fieldName, 3, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    throw new Error(`Invalid ${fieldName.toLowerCase()} format`);
  }
  return s;
}

function validateEnum(val, allowed, fieldName, defaultVal = null) {
  if ((val === undefined || val === null || val === '') && defaultVal !== null) {
    return defaultVal;
  }
  if (!allowed.includes(val)) {
    throw new Error(`Invalid ${fieldName}: must be one of ${allowed.join(', ')}`);
  }
  return val;
}

function validatePositiveInt(val, fieldName, required = false) {
  if (val === undefined || val === null || val === '') {
    if (required) throw new Error(`${fieldName} is required`);
    return null;
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`${fieldName} must be a valid positive integer`);
  }
  return num;
}

module.exports = {
  requireString,
  optionalString,
  validateEmail,
  validateEnum,
  validatePositiveInt,
};
