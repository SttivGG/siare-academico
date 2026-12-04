export const STUDENT_SIGNED_OUT = "siare-student-signed-out";

export function announceStudentSignOut() {
  if (typeof BroadcastChannel !== "function") return;
  const channel = new BroadcastChannel(STUDENT_SIGNED_OUT);
  channel.postMessage(null);
  channel.close();
}
