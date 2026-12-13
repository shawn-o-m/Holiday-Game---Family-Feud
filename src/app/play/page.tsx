"use client";

import dynamic from "next/dynamic";

// The play screen reads saved info from the phone (localStorage), which only
// exists in the browser, so we skip rendering it on the server.
const PlayScreen = dynamic(() => import("./PlayScreen").then((m) => m.PlayScreen), {
  ssr: false,
});

export default function PlayPage() {
  return <PlayScreen />;
}
