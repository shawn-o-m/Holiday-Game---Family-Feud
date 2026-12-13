"use client";

import dynamic from "next/dynamic";

// The editor reads questions saved on this device (localStorage), which only
// exists in the browser, so we skip rendering it on the server.
export const QuestionEditorLoader = dynamic(() => import("./QuestionEditor").then((m) => m.QuestionEditor), {
  ssr: false,
});
