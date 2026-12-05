"use client";

import { useState } from "react";
import { NotchToolbar } from "../misc/NotchToolbar";
import { UpdateSubscriptionPanel } from "./UpdateSubscriptionPanel";

export function StatusPageActions() {
  const [updatesOpen, setUpdatesOpen] = useState(false);

  function toggleUpdates() {
    const nextOpen = !updatesOpen;
    setUpdatesOpen(nextOpen);
    if (nextOpen) {
      window.setTimeout(() => {
        document
          .getElementById("update-signup")
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 320);
    }
  }

  return (
    <>
      <div
        id="update-signup"
        aria-hidden={!updatesOpen}
        inert={!updatesOpen}
        className={`grid overflow-hidden transition-[grid-template-rows,opacity,margin-top] duration-300 ease-out motion-reduce:transition-none ${
          updatesOpen
            ? "mt-4 grid-rows-[1fr] opacity-100"
            : "mt-0 grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <UpdateSubscriptionPanel />
        </div>
      </div>
      <NotchToolbar onGetUpdates={toggleUpdates} updatesOpen={updatesOpen} />
    </>
  );
}
