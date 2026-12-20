function toRupees(paise) {
  return Math.round(Number(paise)) / 100;
}

function toPaise(rupees) {
  return Math.round(Number(rupees) * 100);
}

function formatINR(paise) {
  const rupees = toRupees(paise);
  return '₹' + rupees.toLocaleString('en-IN', {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}

function istTimestamp(date = new Date()) {
  const ms = date.getTime() + 19800000;
  const ist = new Date(ms);
  return ist.toISOString().replace('Z', '+05:30');
}

function istDateOnly(date = new Date()) {
  const ms = date.getTime() + 19800000;
  return new Date(ms).toISOString().slice(0, 10);
}

module.exports = { toRupees, toPaise, formatINR, istTimestamp, istDateOnly };
