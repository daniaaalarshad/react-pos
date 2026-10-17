import { RefreshCw, Search } from "lucide-react";
import React from "react";

import { money } from "./money";

export default function SalesPage({
  sales,
  loading,
  error,
  query,
  setQuery,
  onRefresh,
}) {
  const search = query.trim().toLowerCase();
  const visible = sales
    .filter((sale) =>
      `${sale.id} ${sale.payment} ${sale.items.map((item) => item.name).join(" ")}`
        .toLowerCase()
        .includes(search),
    )
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  return (
    <>
      <div className="sales-toolbar">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Search sales"
            placeholder="Search sale reference, product, or payment..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button className="primary" disabled={loading} onClick={onRefresh}>
          <RefreshCw size={16} /> {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      <div className="table-wrap">
        <div className="table-title">
          <h2>Sales history</h2>
          <span>
            {visible.length} of {sales.length} sales
          </span>
        </div>
        <table>
          <thead>
            <tr>
              <th>Sale reference</th>
              <th>Date and time</th>
              <th>Items</th>
              <th>Payment</th>
              <th>Total</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((sale) => (
              <tr key={sale.id}>
                <td title={sale.id}>#{String(sale.id).slice(-8)}</td>
                <td>{new Date(sale.date).toLocaleString()}</td>
                <td>
                  {sale.items.reduce((sum, item) => sum + item.quantity, 0)}
                </td>
                <td>{sale.payment}</td>
                <td>
                  <strong>{money(sale.total)}</strong>
                </td>
                <td>
                  <details className="sale-history-details">
                    <summary aria-label={`View sale ${sale.id}`}>
                      View sale
                    </summary>
                    <p className="sale-reference">{sale.id}</p>
                    {sale.items.map((item) => (
                      <div key={item.id}>
                        <span>
                          {item.quantity} × {item.name}
                        </span>
                        <strong>{money(item.price * item.quantity)}</strong>
                      </div>
                    ))}
                    <div>
                      <span>Subtotal</span>
                      <strong>{money(sale.subtotal)}</strong>
                    </div>
                    {sale.tax > 0 && (
                      <div>
                        <span>Previously recorded tax</span>
                        <strong>{money(sale.tax)}</strong>
                      </div>
                    )}
                    <div>
                      <span>Total</span>
                      <strong>{money(sale.total)}</strong>
                    </div>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <div className="empty">
            {loading
              ? "Loading sales..."
              : error
                ? "Sales could not be loaded. Retry the database connection above."
                : sales.length
                  ? "No sales match your search."
                  : "No sales recorded yet. Complete a sale in Register to see it here."}
          </div>
        )}
      </div>
    </>
  );
}
