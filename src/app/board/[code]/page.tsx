import { Suspense } from "react";
import { PhotoProvider } from "@/components/PlayerPhotos";
import { BoardScreen } from "./BoardScreen";

// The room code comes from the URL (/board/GQZK). Reading it waits for the
// request, so it sits inside <Suspense>, which shows the fallback meanwhile.
export default function BoardPage({ params }: PageProps<"/board/[code]">) {
  return (
    <Suspense fallback={<main className="screen board"><p className="hint">Loading board…</p></main>}>
      <Board params={params} />
    </Suspense>
  );
}

async function Board({ params }: Pick<PageProps<"/board/[code]">, "params">) {
  const { code } = await params;
  return (
    <PhotoProvider>
      <BoardScreen code={code} />
    </PhotoProvider>
  );
}
