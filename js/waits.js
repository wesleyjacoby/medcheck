// Turns a stated wait into clock times. Only the forms Table A1 actually uses are read; anything else
// returns null and the app shows the wording without a time.
const FORM = /^(at least |more than )?(\d+)(?:-(\d+))? (hour|day|week|month)s?( without side effects)?$/i;
const HOURS = { hour: 1, day: 24, week: 168 };

function after(start, count, unit) {
  if (unit !== 'month') return new Date(start.getTime() + count * HOURS[unit] * 3600e3);
  const end = new Date(start);
  end.setMonth(end.getMonth() + count);
  if (end.getDate() !== start.getDate()) end.setDate(0); // 30 November + 3 months is the end of February
  return end;
}

// A range keeps both ends: it is never reduced to one number.
export function flyTimes(start, wait) {
  const m = FORM.exec(String(wait ?? '').trim());
  if (!m || !(start instanceof Date) || Number.isNaN(start.getTime())) return null;
  const [, lead, low, high, unit, sideEffects] = m;
  const at = (n) => after(start, Number(n), unit.toLowerCase());
  const times = high
    ? [{ label: 'Shorter end of the range', date: at(low) }, { label: 'Longer end of the range', date: at(high) }]
    : [{ label: lead?.toLowerCase() === 'more than ' ? 'After' : 'Not before', date: at(low) }];
  return { times, proviso: sideEffects ? 'Only if you have had no side effects.' : null };
}
