"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { STUDENT_SIGNED_OUT } from "../../../lib/student-session-events";
import styles from "./kids.module.css";

export function KidsFrame({ src }: { src: string }) {
  const router = useRouter();
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    if (typeof BroadcastChannel !== "function") return;
    const channel = new BroadcastChannel(STUDENT_SIGNED_OUT);
    channel.onmessage = () => {
      setSignedOut(true);
      router.refresh();
    };
    return () => channel.close();
  }, [router]);

  if (signedOut) return null;
  return <iframe
    src={src}
    title="TaskUP Aventura"
    className={styles.frame}
    sandbox="allow-scripts allow-forms allow-same-origin"
    referrerPolicy="no-referrer"
  />;
}
