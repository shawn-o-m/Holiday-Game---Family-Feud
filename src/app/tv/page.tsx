// A short guide to getting the board onto the family TV.
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Put the game on your TV · Holiday Face-Off" };

export default function TvGuidePage() {
  return (
    <main className="screen tv-guide">
      <h1>Put the board on your TV</h1>
      <p className="hint">
        Only the board goes on the TV. The host keeps their own screen (it shows every answer!), and players use
        their phones.
      </p>

      <section>
        <h2>📺 Easiest: the TV&apos;s own web browser</h2>
        <ol>
          <li>Open the web browser app on your smart TV (or games console).</li>
          <li>
            Go to this site and add <strong>/board/</strong> and your room code, e.g. <strong>/board/ABCD</strong>.
          </li>
          <li>Use the TV remote to press &quot;Tap to start the show&quot;.</li>
        </ol>
      </section>

      <section>
        <h2>🍎 From a Mac or iPhone: AirPlay</h2>
        <ol>
          <li>Open the board on the Mac (from the host screen, &quot;open board&quot;).</li>
          <li>
            Mac: open <strong>Control Centre → Screen Mirroring</strong> and pick your TV or Apple TV. iPhone/iPad:
            swipe down to Control Centre and tap <strong>Screen Mirroring</strong>.
          </li>
          <li>
            On a Mac, click <strong>⛶ Full screen</strong> on the board. Tip: mirror a second device for the board,
            so the host&apos;s answers never appear on the TV.
          </li>
        </ol>
      </section>

      <section>
        <h2>🟦 From Chrome: Chromecast or Google TV</h2>
        <ol>
          <li>Open the board in Chrome on a laptop.</li>
          <li>
            Click the <strong>⋮ menu → Cast, save and share → Cast…</strong> and pick your TV.
          </li>
          <li>
            Choose <strong>Cast tab</strong> so only the board shows, then press <strong>⛶ Full screen</strong>.
          </li>
        </ol>
      </section>

      <section>
        <h2>🔌 Old reliable: an HDMI cable</h2>
        <ul>
          <li>Plug a laptop into the TV, open the board, and press ⛶ Full screen.</li>
          <li>The board asks the screen to stay awake while it&apos;s open, so it won&apos;t dim mid-round.</li>
          <li>Sound plays through the TV once you press &quot;Tap to start the show&quot;.</li>
        </ul>
      </section>

      <p className="hint">
        <Link href="/">← Back to Holiday Face-Off</Link>
      </p>
    </main>
  );
}
