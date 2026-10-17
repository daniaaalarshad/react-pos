import React, { useState } from "react";
import { Link } from "react-router";
import { api } from "./api";

export default function PasswordReset({ reset, onReset }) {
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") || "",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const validToken = /^[a-f0-9]{64}$/.test(token);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    if (reset && data.password !== data.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await api(
        reset ? "/auth/reset-password" : "/auth/forgot-password",
        {
          method: "POST",
          body: reset
            ? { token, password: data.password }
            : { email: data.email },
        },
      );
      if (reset) {
        onReset();
        window.history.replaceState(null, "", window.location.pathname);
      }
      setMessage(result.message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="start-page auth-page">
      <section className="modal auth-card">
        <div className="eyebrow">GURRAI SYSTEM</div>
        <h1>{reset ? "Choose a new password" : "Forgot password?"}</h1>
        {message ? (
          <p role="status">{message}</p>
        ) : reset && !validToken ? (
          <p role="alert">
            This reset link is invalid.{" "}
            <Link to="/forgot-password">Request a new link</Link>.
          </p>
        ) : (
          <>
            <p className="muted">
              {reset
                ? "Use 12–128 characters for your new password."
                : "Enter your account email and we will send you a password reset link."}
            </p>
            <form onSubmit={submit}>
              {reset ? (
                <>
                  <label>
                    New password
                    <input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      disabled={busy}
                    />
                  </label>
                  <label>
                    Confirm new password
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      disabled={busy}
                    />
                  </label>
                </>
              ) : (
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    required
                    disabled={busy}
                  />
                </label>
              )}
              {error && (
                <p className="error" role="alert">
                  {error}{" "}
                  {reset && (
                    <Link to="/forgot-password">Request a new link</Link>
                  )}
                </p>
              )}
              <button className="primary full" disabled={busy}>
                {busy
                  ? "Please wait..."
                  : reset
                    ? "Save new password"
                    : "Send reset link"}
              </button>
            </form>
          </>
        )}
        <p className="auth-switch">
          <Link to="/login">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
