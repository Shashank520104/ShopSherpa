export function toRupees(paise: number): number {
  return Math.round(Number(paise)) / 100;
}

export function toPaise(rupees: number): number {
  return Math.round(Number(rupees) * 100);
}

export function formatINR(paise: number): string {
  const rupees = toRupees(paise);
  return '₹' + rupees.toLocaleString('en-IN', {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}

export function istTimestamp(date: Date = new Date()): string {
  const ms = date.getTime() + 19800000;
  const ist = new Date(ms);
  return ist.toISOString().replace('Z', '+05:30');
}

export function istDateOnly(date: Date = new Date()): string {
  const ms = date.getTime() + 19800000;
  return new Date(ms).toISOString().slice(0, 10);
}
