import React, { createContext, useContext, useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { api } from "./api";
import PasswordReset from "./PasswordReset";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export default function Auth({ children }) {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const location = useLocation();
  async function check() {
    setLoading(true);
    setError("");
    try {
      setUser((await api("/auth/me")).user);
    } catch (e) {
      if (e.status !== 401) setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    check();
    const expired = () => setUser(null);
    window.addEventListener("session-expired", expired);
    return () => window.removeEventListener("session-expired", expired);
  }, []);
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await api("/auth/logout", { method: "POST", body: {} });
      setUser(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (["/forgot-password", "/reset-password"].includes(location.pathname))
    return (
      <PasswordReset
        key={location.pathname}
        reset={location.pathname === "/reset-password"}
        onReset={() => setUser(null)}
      />
    );
  if (loading)
    return (
      <main className="start-page">
        <p className="account-notice" role="status">
          Loading your account...
        </p>
      </main>
    );
  if (!user && error)
    return (
      <main className="start-page">
        <p className="account-notice" role="alert">
          {error}
        </p>
        <button className="primary" onClick={check}>
          Retry
        </button>
      </main>
    );
  if (!user)
    return ["/login", "/signup"].includes(location.pathname) ? (
      <AuthForm
        key={location.pathname}
        register={location.pathname === "/signup"}
        onSuccess={setUser}
      />
    ) : (
      <Navigate to="/login" replace />
    );
  if (["/login", "/signup"].includes(location.pathname))
    return <Navigate to="/" replace />;
  return (
    <AuthContext.Provider value={user}>
      <div className="account-bar">
        <span>
          {user.businessName} · {user.name}
        </span>
        <button onClick={logout} disabled={busy}>
          {busy ? "Signing out..." : "Sign out"}
        </button>
        {error && <span role="alert">{error}</span>}
      </div>
      <div key={user.id}>{children}</div>
    </AuthContext.Provider>
  );
}
function AuthForm({ register, onSuccess }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      onSuccess(
        (
          await api(register ? "/auth/register" : "/auth/login", {
            method: "POST",
            body: data,
          })
        ).user,
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="start-page auth-page">
      <section className="modal auth-card">
        <div className="eyebrow">D-POS / YOUR BUSINESS</div>
        <h1>{register ? "Register your business" : "Welcome back"}</h1>
        <p className="muted">
          {register
            ? "Create your business admin account to get started."
            : "Sign in to your business workspace."}
        </p>
        <form onSubmit={submit}>
          {register && (
            <>
              <label>
                Business name
                <input
                  name="businessName"
                  autoComplete="organization"
                  required
                  maxLength={100}
                  disabled={busy}
                />
              </label>
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                  disabled={busy}
                />
              </label>
            </>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              maxLength={254}
              disabled={busy}
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              required
              minLength={12}
              maxLength={128}
              disabled={busy}
            />
          </label>
          {register && <p className="auth-help">Use 12–128 characters.</p>}
          {!register && (
            <p className="auth-help">
              <Link to="/forgot-password">Forgot password?</Link>
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Please wait..." : register ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="auth-switch">
          {register ? "Already registered?" : "New business?"}{" "}
          <Link to={register ? "/login" : "/signup"}>
            {register ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}
