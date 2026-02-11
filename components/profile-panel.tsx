"use client";

import { useEffect, useState } from "react";

import { useArcade } from "@/components/arcade-provider";

export function ProfilePanel() {
  const { loading, displayName, setDisplayName, sendMagicLink, supabaseEnabled } = useArcade();
  const [nameInput, setNameInput] = useState(displayName);
  const [emailInput, setEmailInput] = useState("");
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    setNameInput(displayName);
  }, [displayName]);

  if (loading) {
    return <section className="card">Loading profile...</section>;
  }

  return (
    <section className="card profile-card">
      <h2>Player Profile</h2>
      <p className="muted">Guest play is enabled by default. Set your display name for leaderboards.</p>

      <div className="profile-row">
        <input
          aria-label="Display name"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="Display name"
          maxLength={30}
        />
        <button
          onClick={async () => {
            const result = await setDisplayName(nameInput);
            setStatus(result.message);
          }}
          type="button"
        >
          Save Name
        </button>
      </div>

      <p className="muted">Current name: <strong>{displayName}</strong></p>

      {supabaseEnabled ? (
        <div className="profile-row">
          <input
            aria-label="Email"
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Optional email for magic link"
          />
          <button
            onClick={async () => {
              const result = await sendMagicLink(emailInput);
              setStatus(result.message);
            }}
            type="button"
          >
            Send Magic Link
          </button>
        </div>
      ) : (
        <p className="muted">Supabase env vars missing. Running in local guest-only mode.</p>
      )}

      {status ? <p className="status">{status}</p> : null}
    </section>
  );
}
