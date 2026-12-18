export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function integer(value, label, max = 2147483647) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > max) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return Number(value);
}

export function found(row, label) {
  if (!row) throw new HttpError(404, `${label} not found`);
  return row;
}
