/** A problem to tell the person in plain words, with the HTTP status to answer with. */
export class LearningError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
    this.name = "LearningError"
  }
}

export const planNotFound = () =>
  new LearningError(
    "That learning plan was not found. It may have been deleted.",
    404
  )

export const topicNotFound = () =>
  new LearningError("That topic is no longer in the plan.", 404)
