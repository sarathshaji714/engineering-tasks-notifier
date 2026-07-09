/**
 * Free automatic notifications for the Engineering Tasks app.
 *
 * Runs on GitHub Actions every ~5 minutes (see .github/workflows/notify.yml).
 * Sends a push through Firebase Cloud Messaging (free) when:
 *   - a task is assigned to someone, and
 *   - someone posts a comment on a task (to the other participants).
 *
 * This project contains no app source code, so it lives in its own PUBLIC repo
 * to get unlimited free Actions minutes; the main app repo stays private.
 *
 * Duplicates are avoided with flags the app writes:
 *   - tasks.notifiedAssignment (false -> notify -> true)
 *   - tasks.commentNotifyPending + each comment's `notified` flag
 */

const admin = require("firebase-admin");

admin.initializeApp({
  credential: admin.credential.cert(require("./service-account.json")),
});

const db = admin.firestore();
const messaging = admin.messaging();

// Only SEND for items created within this window; older un-notified items are
// just marked processed (prevents a flood the first time the job runs).
const SEND_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours

async function pushToUser(uid, title, body, data) {
  try {
    await messaging.send({
      topic: `user_${uid}`,
      notification: { title, body },
      data,
      android: { priority: "high" },
    });
    return 1;
  } catch (err) {
    console.error(`Failed to notify ${uid}: ${err.message}`);
    return 0;
  }
}

function freshMs(ts) {
  return ts && ts.toDate ? ts.toDate().getTime() : 0;
}

// New task assigned -> notify each assignee.
async function notifyAssignments() {
  const snap = await db
    .collection("tasks")
    .where("notifiedAssignment", "==", false)
    .limit(200)
    .get();
  if (snap.empty) return 0;

  const now = Date.now();
  let sent = 0;
  for (const doc of snap.docs) {
    const task = doc.data();
    const assignees = (task.assignedTo || []).filter(
      (uid) => uid && uid !== task.createdById,
    );
    if (freshMs(task.createdAt) >= now - SEND_WINDOW_MS && assignees.length) {
      for (const uid of assignees) {
        sent += await pushToUser(uid, "New task assigned",
          task.title || "You have a new task",
          { taskId: doc.id, type: "assigned" });
      }
    }
    await doc.ref.update({ notifiedAssignment: true });
  }
  console.log(`Assignments: processed ${snap.size}, sent ${sent}.`);
  return sent;
}

// New comment -> notify the other participants of the task.
async function notifyComments() {
  const snap = await db
    .collection("tasks")
    .where("commentNotifyPending", "==", true)
    .limit(100)
    .get();
  if (snap.empty) return 0;

  const now = Date.now();
  let sent = 0;
  for (const taskDoc of snap.docs) {
    const task = taskDoc.data();
    const participants = task.participants || [];
    const comments = await taskDoc.ref
      .collection("comments")
      .where("notified", "==", false)
      .limit(50)
      .get();

    for (const c of comments.docs) {
      const cm = c.data();
      const mentions = cm.mentions || [];
      // Notify task participants AND anyone @mentioned (even non-participants).
      const recipients = [...new Set([...participants, ...mentions])].filter(
        (uid) => uid && uid !== cm.authorId,
      );
      if (freshMs(cm.createdAt) >= now - SEND_WINDOW_MS && recipients.length) {
        for (const uid of recipients) {
          const isMention = mentions.includes(uid);
          const title = isMention
            ? `${cm.authorName || "Someone"} mentioned you`
            : `New comment on ${task.title || "a task"}`;
          sent += await pushToUser(uid, title, cm.text || "", {
            taskId: taskDoc.id,
            type: isMention ? "mention" : "comment",
          });
        }
      }
      await c.ref.update({ notified: true });
    }
    await taskDoc.ref.update({ commentNotifyPending: false });
  }
  console.log(`Comments: processed ${snap.size} task(s), sent ${sent}.`);
  return sent;
}

async function run() {
  const a = await notifyAssignments();
  const b = await notifyComments();
  console.log(`Total notifications sent: ${a + b}.`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
