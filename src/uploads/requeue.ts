/** One of Carlos's own messages in the upload channel, as far as the search for failed uploads needs it. */
export interface SeenReply {
  readonly id: string;
  readonly createdAt: Date;
  /** The custom IDs of the buttons under it. */
  readonly buttonIds: readonly string[];
}

/** How far back Carlos looks for failed uploads when it starts. */
export const REQUEUE_DAYS = 3;

/**
 * The uploads that failed and nobody tried again: Carlos's replies that still carry the Retry button (its
 * custom ID is `prefix` plus the ID of the post with the screenshots). A reply loses the button once its upload
 * is queued or sent, so nothing is found twice. One per post (its newest reply), oldest first, none from
 * before `since`.
 */
export function retryTargets(replies: readonly SeenReply[], prefix: string, since: Date): { postId: string; replyId: string }[] {
  const newest = new Map<string, SeenReply>();
  for (const reply of replies) {
    if (reply.createdAt.getTime() < since.getTime()) continue;
    const button = reply.buttonIds.find((id) => id.startsWith(prefix) && id.length > prefix.length);
    if (!button) continue;
    const postId = button.slice(prefix.length);
    const had = newest.get(postId);
    if (!had || had.createdAt.getTime() < reply.createdAt.getTime()) newest.set(postId, reply);
  }
  return [...newest.entries()]
    .sort((a, b) => a[1].createdAt.getTime() - b[1].createdAt.getTime())
    .map(([postId, reply]) => ({ postId, replyId: reply.id }));
}
