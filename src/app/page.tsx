import { ConnectionStatus } from "@/components/ConnectionStatus";

export default function Home() {
  return (
    <main className="home">
      <h1 className="title">Holiday Face-Off</h1>
      <p className="tagline">Two families. One survey. Who knows the crowd best?</p>

      <div className="actions">
        <button className="button" disabled>
          Host a game
        </button>
        <button className="button button-secondary" disabled>
          Join a game
        </button>
      </div>
      <p className="hint">Hosting and joining arrive in Milestone 4.</p>

      <ConnectionStatus />
    </main>
  );
}
