import { notFound } from "next/navigation";
import { CardGameFrame } from "@/components/play/CardGameFrame";
import { cardGame } from "@/lib/golf-db";

export async function generateMetadata({ params }: { params: Promise<{ game: string }> }) {
  const g = cardGame((await params).game);
  return { title: `${g?.title ?? "Card games"} · Life Hub` };
}

export default async function CardGamePage({ params }: { params: Promise<{ game: string }> }) {
  const g = cardGame((await params).game);
  if (!g) notFound();
  return <CardGameFrame id={g.id} title={g.title} />;
}
