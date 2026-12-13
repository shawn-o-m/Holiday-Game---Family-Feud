import Link from "next/link";
import { ConnectionStatus } from "@/components/ConnectionStatus";

export default function Home() {
  return (
    <main className="home">
      <h1 className="title">Holiday Face-Off</h1>
      <p className="tagline">Two families. One survey. Who knows the crowd best?</p>

      <div className="actions">
        <Link className="button" href="/host">
          Host a game
        </Link>
        <Link className="button button-secondary" href="/play">
          Join a game
        </Link>
      </div>
      <p className="hint">
        <Link href="/questions">Write your own family questions</Link> · <Link href="/tv">Put it on your TV</Link>
      </p>

      <ConnectionStatus />
    </main>
  );
}
