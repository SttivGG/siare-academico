import { readFile } from "node:fs/promises";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { kidsBase, kidsUrl } from "../../../lib/kids-origin";
import { requireStudent } from "../../../lib/server-session";
import { KidsFrame } from "./kids-frame";
import styles from "./kids.module.css";

export const metadata: Metadata = { title: "Kids" };

export default async function KidsPage() {
  const student = await requireStudent();
  const game = kidsBase();
  if (!game || !process.env.KIDS_PARTITION_KEY_FILE) notFound();
  const key = (await readFile(process.env.KIDS_PARTITION_KEY_FILE, "utf8")).trim();
  const src = kidsUrl(game, student.id, key);
  return (
    <section className={styles.kids}>
      <h1>SIARE Kids</h1>
      <KidsFrame key={src} src={src} />
    </section>
  );
}
