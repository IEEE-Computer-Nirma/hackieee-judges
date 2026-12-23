/** Codes raised by the judging_* functions, in words a judge or organizer can act on. */
const MESSAGES: Record<string, string> = {
  JUDGE_NOT_ACTIVE: "This judge is no longer on the panel. Go back and pick your name again.",
  NOT_ASSIGNED: "This team was handed to another judge. Your list has been refreshed.",
  JUDGE_NAME_TAKEN: "Another judge already has that name. Add an initial or surname to tell them apart.",
  JUDGE_NOT_FOUND: "That judge was removed. The list has been refreshed.",
  JUDGE_HAS_SCORES: "This judge has already scored teams, so their theme can't change.",
  JUDGE_WRONG_THEME: "Pick a judge from the same theme as the team.",
  ALREADY_SCORED: "This judge has already scored the team, so it can't be moved.",
  ALREADY_ASSIGNED: "That judge already has this team.",
};

/** An error whose message is safe and useful to show to the person using the portal. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

/** Turns a database error into an AppError when it is one of ours. */
export function fromDatabase(message: string): Error {
  const code = Object.keys(MESSAGES).find((key) => message.includes(key));
  return code ? new AppError(MESSAGES[code], 409) : new Error(message);
}
