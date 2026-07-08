/**
 * Free automatic task notifications for the Engineering Tasks app.
 *
 * This is a tiny, standalone project that runs on GitHub Actions every ~5
 * minutes (see .github/workflows/notify.yml). It finds tasks that were just
 * assigned and sends each assignee a push notification through Firebase Cloud
 * Messaging (free). It contains no app source code, so it lives in its own
 * PUBLIC repo to get unlimited free Actions minutes — while your main app repo
 * stays private.
 *
 * Duplicates are avoided by a `notifiedAssignment` flag the app writes on every
 * new task: this script sends the push, then flips the flag to `true`.
 */

const admin = require("firebase-admin");

admin.initializeApp({
  credential: admin.credential.cert(require("./service-account.json")),
});

const db = admin.firestore();
const messaging = admin.messaging();

// Only actually SEND for tasks created within this window. Older un-notified
// tasks are just marked as processed — prevents a flood the first time it runs.
const SEND_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours

async function run() {
  const snap = await db
    .collection("tasks")
    .where("notifiedAssignment", "==", false)
    .limit(200)
    .get();

  if (snap.empty) {
    console.log("No new task assignments to notify.");
    return;
  }

  const now = Date.now();
  let sent = 0;

  for (const doc of snap.docs) {
    const task = doc.data();
    const assignees = (task.assignedTo || []).filter(
      (uid) => uid && uid !== task.createdById,
    );
    const createdAt =
      task.createdAt && task.createdAt.toDate
        ? task.createdAt.toDate().getTime()
        : 0;
    const isFresh = createdAt >= now - SEND_WINDOW_MS;

    if (isFresh && assignees.length > 0) {
      for (const uid of assignees) {
        try {
          await messaging.send({
            topic: `user_${uid}`,
            notification: {
              title: "New task assigned",
              body: task.title || "You have a new task",
            },
            data: { taskId: doc.id, type: "assigned" },
            android: { priority: "high" },
          });
          sent++;
        } catch (err) {
          console.error(
            `Failed to notify ${uid} for task ${doc.id}: ${err.message}`,
          );
        }
      }
    }

    // Mark as processed so it is never notified again.
    await doc.ref.update({ notifiedAssignment: true });
  }

  console.log(`Processed ${snap.size} task(s); sent ${sent} notification(s).`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
