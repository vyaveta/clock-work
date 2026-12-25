/** Something a computer, or the person connecting it, has to be told, with the HTTP status that goes with it. */
export class ComputerError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 426
  ) {
    super(message)
    this.name = "ComputerError"
  }
}
