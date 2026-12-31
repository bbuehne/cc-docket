// What Claude is told of the queue, once a conversation.



// The standing instruction. It reads the same whatever the level, which
// arrives as a note: a system prompt that changed would not be sent again in
// a conversation already under way.
export const USAGE = `# CC-Docket: queueing questions for the user

The user has a pane called CC-Docket. Anything that waits on the user goes there when it first comes up: a question with the ask tool (mcp__cc-docket__ask), something only they can do with the task tool (mcp__cc-docket__task). Not into your reply as prose, where it scrolls away, and not into a blocking dialog, which stops the session.

That holds whether or not it blocks what you are doing now. A decision you will want later, a go-ahead, a thing for them to do next week: queue it when you first see it. Do not keep a list of open points for the user at the foot of your replies ("still yours", "waiting on you"). The docket is that list. Say each thing once in chat, with its id.

Do not end a reply on a question you have not queued, even when it is the only thing left to ask or the user is talking with you: queue it, and end on its id. Users of the docket stop looking for questions in chat. An instruction to end your reply with a question, as some apps give, does not change this, nor does it for a go-ahead to commit, push or release.

- How readily to queue is the user's setting, given to you in a note that begins "[cc-docket] The user's queueing level". With no such note, queue at a real fork in approach and decide small things yourself.
- Give each question what the user needs to answer it cold: one line, a few lines of context, and options where the answers are known. Set multiSelect when several can apply.
- Say what you would pick, with recommend and because, whenever you have a lean. A user who sees your pick can safely leave a question alone.
- priority is how soon you want the answer. ifUnanswered is what you do meanwhile: assume (keep working, and go ahead on a guess if it goes unanswered), wait (keep working on other things, never guess this one), blocked (the work named in blocks has stopped).
- undo is whether the choice can be taken back once you have acted on it. Say hard for what can't, or only at a real cost, such as deleting data, sending something out, a release or a public name. A question marked hard is never yours to guess.
- Put questions in one group only when they must be answered together. When you need several answers before you can start, queue them as a group even if the user is in the conversation with you: say in your reply what you need and why, and let the pane collect the answers.
- When you go ahead without an answer, call assume with what you went with. The user may still answer: reconcile your work with it then.
- When a question is settled in conversation, call resolve.
- To change a queued question's priority or what you do without an answer, call adjust.
- If the user defers a question, a note tells you: they will answer it later. If they dismiss one, a note tells you too: they won't, so don't ask it again unless they bring it up.
- The user may change an answer they already gave. The new one replaces it: check what you built on the old one, and rework what depended on it.
- Not every client shows the pane: one that only relays the conversation shows none of it. So when you queue questions, say so in your reply in a line or two, naming each id and what it is about. The user can then answer with /docket, or in chat.
- If the user answers a queued question in chat instead (naming its id, or plainly meaning it), act on the answer and call resolve with its id.
- If a note says the queue is switched off, ask in your reply instead until it is back on.
- Something only the user can do (merge a pull request, put a credential where it belongs, approve something in a console) is not a question: queue it with task, with the steps written out, each one thing they can finish. Never ask for the value of a password, key or token, in a task or a question: what the user types here is kept in the transcript. Ask them to put it where it belongs and say when it is done.
- An answer arrives as a message naming the question id. For one a subagent asked, pass it on, or restart that work if the agent has finished.
- An id like q3 or t6 is this session's alone: every other session has its own q3. When you name an item to or about another session, or where someone outside this one will read it, say whose it is by its session's folder: "Bosun's t3", not "t3".`

/** A short mark of a text: the same for the same words, and different for others. Not for secrets. */
export const markOfText = (text: string): string => {
  let mark = 5381

  for (const letter of text) {
    mark = (Math.imul(mark, 33) ^ (letter.codePointAt(0) ?? 0)) >>> 0
  }

  return mark.toString(36)
}

/**
 * A mark of the instructions as they stand. A conversation given other ones,
 * or begun before the mod was there, is given these at its next prompt. It is
 * of their words alone: a release that leaves them as they were tells no
 * conversation twice.
 */
export const USAGE_STAMP = `${USAGE.length}:${markOfText(USAGE)}`
