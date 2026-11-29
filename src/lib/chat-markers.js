// Protocol markers the app and the server put at the start of a user turn: a form's answer
// ([UI_RESPONSE] {...}) and an approved proposal handed to its owner agent ([APPROVED_PROPOSAL] ...).
// They are for the model, never for the owner to read.

const MARKERS = ["UI_RESPONSE", "APPROVED_PROPOSAL"];
const LEADING = new RegExp(`^\\s*\\[(${MARKERS.join("|")})\\]\\s*`);

/** Which marker a message starts with, or null. */
export function markerOf(content) {
  if (typeof content !== "string") return null;
  return LEADING.exec(content)?.[1] ?? null;
}

/** The proposal's title from an [APPROVED_PROPOSAL] turn (its JSON sits between <<< and >>>), or null. */
function approvedTitle(content) {
  const json = /<<<\s*([\s\S]*?)\s*>>>/.exec(content)?.[1];
  if (!json) return null;
  try {
    const title = JSON.parse(json)?.title;
    return typeof title === "string" && title.trim() ? title.trim() : null;
  } catch {
    return null;
  }
}

/**
 * What a user turn shows in the thread: null hides it (a form's answer; the form already says
 * "Answered"), an approved proposal reads "Approved: <title>", anything else as written.
 */
export function userMessageText(content) {
  const marker = markerOf(content);
  if (!marker) return content;
  if (marker === "UI_RESPONSE") return null;
  const title = approvedTitle(content);
  return title ? `Approved: ${title}` : "Approved a proposed change";
}

/** Whether a user turn is protocol only and stays out of the thread. */
export const isHiddenUserMessage = (message) => message?.role === "user" && userMessageText(message.content) === null;

/** A saved conversation's title with any marker taken off: "Approved: …" for an approved proposal. */
export function conversationTitle(title) {
  const marker = markerOf(title);
  if (!marker) return title || "";
  if (marker === "APPROVED_PROPOSAL") return approvedTitle(title) ? `Approved: ${approvedTitle(title)}` : "Approved a proposed change";
  // A form's answer is never a title: left blank, the row reads "Untitled".
  return "";
}
