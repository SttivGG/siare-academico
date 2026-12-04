import type { Metadata } from "next";

export const metadata: Metadata = { title: "Kids" };

export default function KidsPage() {
  return (
    <section className="panel">
      <h1>SIARE Kids</h1>
      <p>El juego aún no está disponible.</p>
    </section>
  );
}
