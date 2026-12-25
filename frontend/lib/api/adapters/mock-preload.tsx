"use client";

import "@/lib/api/adapters/mock-adapter";

/** Renders nothing: being on the page makes the browser fetch the sample API together with the other scripts. */
export default function MockPreload() {
  return null;
}
