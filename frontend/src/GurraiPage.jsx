import { ArrowRight, Home, Plus, Users, X } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "./api";

export default function GurraiPage() {
  const [customers, setCustomers] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [selected, setSelected] = useState(null),
    [saving, setSaving] = useState(false),
    [formError, setFormError] = useState("");
  const [formKey, setFormKey] = useState(0);
  const dialog = useRef(null),
    submitting = useRef(false);
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setCustomers(await api("/customers"));
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    document.title = "Rolling credit system | D-POS";
    refresh();
  }, []);
  function open(customer = null) {
    setSelected(customer);
    setFormKey((key) => key + 1);
    setFormError("");
    dialog.current.showModal();
  }
  async function save(event) {
    event.preventDefault();
    if (submitting.current) return;
    const body = Object.fromEntries(new FormData(event.currentTarget));
    submitting.current = true;
    setSaving(true);
    setFormError("");
    try {
      const customer = await api("/customers", { method: "POST", body });
      setCustomers((previous) =>
        [...previous, customer].sort((a, b) => a.name.localeCompare(b.name)),
      );
      dialog.current.close();
    } catch (error) {
      setFormError(error.message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  return (
    <main className="start-page gurrai-page">
      <div className="launcher-heading">
        <div className="eyebrow">D-POS</div>
        <h1>Rolling credit system</h1>
        <p>Your customers, all in one place.</p>
      </div>
      <section className="customer-panel" aria-labelledby="customers-title">
        <div className="customer-heading">
          <h2 id="customers-title">Customers</h2>
          <button className="primary" onClick={() => open()}>
            <Plus size={18} /> Add customer
          </button>
        </div>
        {loading ? (
          <p className="empty" role="status">
            Loading customers...
          </p>
        ) : error ? (
          <div className="empty" role="alert">
            <p>{error}</p>
            <button className="primary" onClick={refresh}>
              Retry
            </button>
          </div>
        ) : customers.length ? (
          <ul className="customer-list">
            {customers.map((customer) => (
              <li key={customer.id}>
                <Link to={`/gurrai/customers/${customer.id}`}>
                  <span className="customer-icon">
                    <Users size={22} />
                  </span>
                  <span className="customer-name">
                    <strong>{customer.name}</strong>
                    <small>{customer.phone || "No phone number"}</small>
                  </span>
                  <ArrowRight size={19} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">
            <Users size={32} />
            <p>No customers yet. Add your first customer to get started.</p>
          </div>
        )}
      </section>
      <Link className="primary" to="/">
        <Home size={18} /> Main menu
      </Link>
      <dialog
        ref={dialog}
        className="modal customer-dialog"
        onCancel={(event) => {
          if (submitting.current) event.preventDefault();
        }}
      >
        <button
          className="modal-close icon-button"
          aria-label="Close dialog"
          disabled={saving}
          onClick={() => dialog.current.close()}
        >
          <X size={20} />
        </button>
        {selected ? (
          <>
            <div className="eyebrow">CUSTOMER DETAILS</div>
            <h2>{selected.name}</h2>
            <dl className="customer-details">
              <dt>Phone</dt>
              <dd>{selected.phone || "Not provided"}</dd>
              <dt>Address</dt>
              <dd>{selected.address || "Not provided"}</dd>
            </dl>
          </>
        ) : (
          <form onSubmit={save} key={formKey}>
            <div className="eyebrow">ROLLING CREDIT SYSTEM</div>
            <h2>Add customer</h2>
            <label>
              Name
              <input name="name" required maxLength={80} autoFocus />
            </label>
            <label>
              Phone <span>(optional)</span>
              <input name="phone" type="tel" maxLength={50} />
            </label>
            <label>
              Address <span>(optional)</span>
              <input name="address" maxLength={300} />
            </label>
            {formError && (
              <p className="error" role="alert">
                {formError}
              </p>
            )}
            <button className="primary full" disabled={saving}>
              {saving ? "Saving..." : "Save customer"}
            </button>
          </form>
        )}
      </dialog>
    </main>
  );
}
