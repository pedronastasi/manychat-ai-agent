/** What the model reads about the tools: their listings and the notes on their results. */

export const idsOf = (entries: { id: string }[]) =>
  entries.map(entry => entry.id) as [string, ...string[]];

export const catalogOf = (
  entries: {
    id: string;
    description: string;
    offering?: string | undefined;
    onStage?: string | undefined;
    silent?: boolean | undefined;
  }[],
) =>
  entries
    .map(entry => {
      const notes = [
        entry.offering === undefined ? null : `offering ${entry.offering}`,
        entry.onStage === undefined ? null : `sent by the system when you record ${entry.onStage}`,
        entry.silent ? 'silent: sends the contact nothing' : null,
      ].filter(Boolean);
      return `- ${entry.id}${notes.length > 0 ? ` (${notes.join('; ')})` : ''}: ${entry.description}`;
    })
    .join('\n');

export const STAGED =
  'The action is staged, not performed: it happens after your reply is sent, and not at all if the turn escalates.';

/** Why `set_field` may refuse a value nobody named (specs/060). */
export const NOT_NAMED_NOTE =
  'The reason not_named means nobody has named that value in the conversation: carry on without it, and ask only if your reply needs the answer. It is not a reason to escalate, nor to tell the contact that anything failed.';

export const SENT_NOW =
  'The flow is sent when you call this, before your reply: the contact receives it first and your reply follows it. Do not repeat what it contains. The result says whether it went out.';

/** What the model is told of a flow that waits for its reply to be written (specs/061). */
export const heldNote = ({ shown, afterReply }: { shown: boolean; afterReply: boolean }) =>
  `The flow is not sent yet. It goes out ${afterReply ? 'after' : 'before'} your reply` +
  (shown ? '.' : ', and only if your reply does what this stage says.');

export const SILENT =
  'A silent flow sends the contact nothing: write your reply in full, as if it had not been sent.';

/** The note a silent flow's result carries; the payment link's names the link. */
export const silentResult = (role: string | undefined) =>
  role === 'payment_link'
    ? 'The contact received nothing from this flow. Your reply must carry the link of the contact’s offering from the CATALOG.'
    : 'The contact received nothing from this flow. Write your reply in full, as if it had not been sent.';

/** What the model still writes when the server builds the payment message (specs/057). */
const OPENING_LINE =
  'The server writes the payment message: the terms, the methods, the totals, the links and the question. Your reply is one line that opens it, in one message, with no link, no amount, and closing_question null. Anything else you write is not sent.';

export type PaymentOutlook = 'choice' | 'built' | 'own';

/** The payment message as the model is told of it, by who writes it (specs/057). */
export const PAYMENT_NOTES: Record<PaymentOutlook, string> = {
  choice: `The contact chose a method that has a link, so the server sends the payment link after your reply: do not call send_flow for it. ${OPENING_LINE} Offer no other step, whatever the NEXT STEP note says.`,
  built: OPENING_LINE,
  own: silentResult('payment_link'),
};

export const CONTACT_ASKED =
  'The payment link is refused before the stage is prepared. Pass contactAsked: true only when the contact’s message this turn asks for the link, the payment methods or how to pay; it is recorded.';

/** The same, for a tenant whose steps end on the payment link (specs/055). */
export const CONTACT_ASKED_STEPS =
  'The payment link is refused before the stage is prepared, unless the next step is the one that sends it. Before that, pass contactAsked: true only when the contact’s message this turn asks for the link, the payment methods or how to pay; it is recorded.';

export const STAGED_NOTE =
  'The note is staged, not written: it is written after your reply is sent. It replaces what the note held, so read it first with get_contact to add to it.';
