// A failure the screens know how to show: a short code, with a detail for the console.
export class AppError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}
