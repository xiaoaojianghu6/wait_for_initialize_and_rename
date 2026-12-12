"use client";

import { useState } from "react";

type MapExploreEntryProps = {
  onExplore: () => void;
  navigation: boolean;
};

/** A small doorway into the existing map discovery controls. */
export function MapExploreEntry({ onExplore, navigation }: MapExploreEntryProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <button
      type="button"
      className={`hustmap-explore${navigation ? " hustmap-explore--navigation" : ""}${imageFailed ? " hustmap-explore--text-only" : ""}`}
      onClick={onExplore}
      aria-label="探索校园，打开地点与图层"
    >
      {!imageFailed && (
        <img
          className="hustmap-explore__mascot"
          src="/assets/hustmap/mascot/squirrel.png"
          alt=""
          aria-hidden="true"
          width={452}
          height={706}
          decoding="async"
          draggable={false}
          onError={() => setImageFailed(true)}
        />
      )}
      <span className="hustmap-explore__sign">
        <span className="hustmap-explore__title">
          探索校园
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2 6h7M6 2.5 9.5 6 6 9.5" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </span>
        <span className="hustmap-explore__hint">发现身边的地点</span>
      </span>
    </button>
  );
}
