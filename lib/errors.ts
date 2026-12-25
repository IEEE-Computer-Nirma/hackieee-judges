/** Codes raised by the judging_* functions, in words a judge or organizer can act on. */
const MESSAGES: Record<string, string> = {
  JUDGE_NOT_ACTIVE: "You are no longer on the judging panel. Ask an organizer if that's a mistake.",
  NOT_ASSIGNED: "This team was handed to another judge. Your list has been refreshed.",
  EMAIL_TAKEN: "Someone else already has that email. Check the removed people too.",
  JUDGE_NOT_FOUND: "That person was removed. The list has been refreshed.",
  GROUP_NOT_FOUND: "That group was deleted. The list has been refreshed.",
  GROUP_FULL: "That group already has 4 judges. Move one out first.",
  GROUP_NAME_TAKEN: "Another group already has that name.",
  GROUP_HAS_TEAMS: "This group still has teams. Give them to another group first.",
  TEAM_NOT_FOUND: "This team is no longer in the list.",
  TOO_MANY_JUDGES: "A team can have 4 judges at most.",
  ALREADY_SCORED: "A judge you took off has just scored this team, so they stay on it.",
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
