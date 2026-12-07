"use client";

import { Undo2, Redo2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { mountTracker } from "./tracker-ui.js";

export function Tracker() {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (root.current) return mountTracker(root.current);
  }, []);
  return (
    <section ref={root} id="castlewood-notes" aria-label="Castlewood calendar and history">
      <div className="cw-app">
        <header className="cw-head">
          <div><div className="cw-brand">Castlewood Club</div></div>
          <div className="cw-actions">
            <div className="cw-balance" id="cw-notes-balance" aria-live="polite"></div>
            <button type="button" data-buy aria-pressed="false">Pass purchase</button>
          </div>
        </header>
        <nav className="cw-nav cw-actions" aria-label="Tracker views">
          <button type="button" data-view="calendar" aria-pressed="true">Calendar</button>
          <button type="button" data-view="history" aria-pressed="false">Monthly Ledger</button>
          <button type="button" data-history-action="undo" aria-label="Undo" title="Undo" disabled>
            <Undo2 size={20} aria-hidden="true" />
          </button>
          <button type="button" data-history-action="redo" aria-label="Redo" title="Redo" disabled>
            <Redo2 size={20} aria-hidden="true" />
          </button>
        </nav>
        <p className="cw-status cw-change-status" data-change-status role="status"></p>
        <div id="cw-notes-content" className="cw-main" role="status">Loading your tracker…</div>
      </div>
    </section>
  );
}
