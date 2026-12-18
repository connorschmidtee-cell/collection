/**
 * Dollar amounts enter from forms, CSV, and JSON.
 * Stored money is integer cents so profit cannot drift.
 */

export function parseMoney(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const negative = value < 0;
    const cents = Math.round(Math.abs(value) * 100 + 1e-8);
    return negative ? -cents : cents;
  }

  let text = String(value).trim();
  if (!text || text === '-' || text === '\u2014' || text === '\u2013') return null;

  let negative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    negative = true;
    text = text.slice(1, -1).trim();
  }

  text = text.replace(/usd/gi, '').replace(/\$/g, '').replace(/,/g, '').replace(/\s+/g, '');
  if (text.startsWith('+')) text = text.slice(1);
  if (text.startsWith('-')) {
    negative = !negative;
    text = text.slice(1);
  }
  if (text.endsWith('.')) text = text.slice(0, -1);
  if (!/\d/.test(text)) return null;

  const match = text.match(/^(\d+)?(?:\.(\d+))?$/);
  if (!match) return null;

  const whole = match[1] ? Number(match[1]) : 0;
  const fraction = match[2] || '';
  let cents = whole * 100 + Number((fraction + '00').slice(0, 2));
  if (fraction.length > 2 && fraction[2] >= '5') cents += 1;
  return negative ? -cents : cents;
}

export function formatPlain(cents) {
  if (cents == null || !Number.isFinite(Number(cents))) return '';
  const rounded = Math.round(cents);
  const negative = rounded < 0;
  const absolute = Math.abs(rounded);
  const body = `${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
  return negative ? `-${body}` : body;
}

function groupThousands(whole) {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMoney(cents, options = {}) {
  if (cents == null || !Number.isFinite(Number(cents))) return '\u2014';
  const rounded = Math.round(cents);
  const negative = rounded < 0;
  const absolute = Math.abs(rounded);
  const body = `$${groupThousands(Math.floor(absolute / 100))}.${String(absolute % 100).padStart(2, '0')}`;
  if (negative) return `-${body}`;
  if (options.signed && rounded > 0) return `+${body}`;
  return body;
}
