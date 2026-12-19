import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronDown,
  CreditCard,
  Files,
  Home,
  LayoutGrid,
  Minus,
  Monitor,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  Store,
  Tags,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";

import { createRoot } from "react-dom/client";

import {
  BrowserRouter,
  Link,
  Navigate,
  useLocation,
  useRoutes,
  useSearchParams,
} from "react-router";
import Auth, { useAuth } from "./Auth";
import { api } from "./api";
import CustomerPage from "./CustomerPage";
import GurraiPage from "./GurraiPage";
import { money } from "./money";
import SalesPage from "./SalesPage";
import "./styles.css";

const pagePaths = {
  Home: "/pos",
  Register: "/register",
  Sales: "/sales",
  Overview: "/overview",
  Products: "/products",
  Categories: "/categories",
  Suppliers: "/suppliers",
};
function AppRoutes() {
  return useRoutes([
    { path: "/", element: <StartPage /> },
    { path: "/gurrai", element: <GurraiPage /> },
    { path: "/gurrai/khata", element: <GurraiSection title="Gurrai khata" /> },
    { path: "/gurrai/customers", element: <GurraiPage /> },
    { path: "/gurrai/customers/:id", element: <CustomerPage /> },
    ...Object.entries(pagePaths).map(([page, path]) => ({
      path,
      element: <App page={page} />,
    })),
    { path: "*", element: <Navigate to="/" replace /> },
  ]);
}

function StartPage() {
  useEffect(() => {
    document.title = "Welcome | D-POS";
  }, []);
  return (
    <main className="start-page">
      <div className="launcher-heading">
        <div className="eyebrow">D-POS</div>
        <h1>Welcome</h1>
        <p>Select a workspace to get started.</p>
      </div>
      <nav className="main-menu-grid" aria-label="Main menu">
        <Link className="launcher-button launcher-register" to={pagePaths.Home}>
          <Monitor size={56} strokeWidth={1.5} />
          <strong>POS</strong>
          <span>
            Open dashboard <ArrowRight size={18} />
          </span>
        </Link>
        <Link className="launcher-button" to="/gurrai">
          <Files size={56} strokeWidth={1.5} />
          <strong>Rolling credit system</strong>
          <span>
            Open workspace <ArrowRight size={18} />
          </span>
        </Link>
      </nav>
    </main>
  );
}

function GurraiSection({ title }) {
  useEffect(() => {
    document.title = `${title} | D-POS`;
  }, [title]);
  return (
    <main className="start-page">
      <div className="launcher-heading">
        <div className="eyebrow">ROLLING CREDIT SYSTEM</div>
        <h1>{title}</h1>
        <p>This section is not configured yet.</p>
      </div>
      <Link className="primary" to="/gurrai">
        <Files size={18} /> Rolling credit system
      </Link>
    </main>
  );
}

function App({ page }) {
  const user = useAuth();
  const [data, setData] = useState({
    products: [],
    categories: [],
    suppliers: [],
    sales: [],
  });
  const { products, categories, suppliers, sales } = data;
  const [databaseError, setDatabaseError] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const saleRequest = useRef(null),
    submitting = useRef(false);
  async function refresh() {
    try {
      setData(await api("/state"));
      setDatabaseError("");
    } catch (error) {
      setDatabaseError(error.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  const [saleItems, setSaleItems] = useState([]),
    [modal, setModal] = useState(null),
    [error, setError] = useState(""),
    [payment, setPayment] = useState("Card"),
    [receipt, setReceipt] = useState(null),
    [toast, setToast] = useState("");
  const notify = (text) => {
    setToast(text);
    setTimeout(() => setToast(""), 3000);
  };
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") || "",
    category = searchParams.get("category") || "All items";
  const setFilter = (key, value) =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value && value !== "All items") next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const setQuery = (value) => setFilter("q", value),
    setCategory = (value) => setFilter("category", value);
  useEffect(() => {
    setModal(null);
    setReceipt(null);
    setError("");
    document.title = `${page} | D-POS`;
  }, [location.pathname, page]);
  const add = (p) => {
    const current = saleItems.find((item) => item.id === p.id);

    if ((current?.quantity || 0) >= p.stock) {
      notify("No more stock available");
      return;
    }

    if (!current) {
      setSaleItems((items) => [...items, { ...p, quantity: 1 }]);
      return;
    }

    setSaleItems((items) =>
      items.map((item) =>
        item.id === p.id ? { ...item, quantity: item.quantity + 1 } : item,
      ),
    );
  };
  const change = (id, n) =>
    setSaleItems((items) =>
      items.flatMap((item) => {
        if (item.id !== id) return [item];

        const quantity = item.quantity + n;
        if (quantity <= 0) return [];

        const stock = products.find((product) => product.id === id)?.stock || 0;

        return [{ ...item, quantity: Math.min(quantity, stock) }];
      }),
    );
  const subtotal = saleItems.reduce((n, p) => n + p.price * p.quantity, 0),
    total = subtotal,
    count = saleItems.reduce((n, p) => n + p.quantity, 0);
  const filtered = products.filter(
    (p) =>
      (category === "All items" || p.category === category) &&
      `${p.name} ${p.sku}`.toLowerCase().includes(query.toLowerCase()),
  );
  const open = (type, item = null) => {
    setError("");
    setModal({ type, item });
  };
  async function save(event) {
    event.preventDefault();
    if (submitting.current) return;
    const d = Object.fromEntries(new FormData(event.target));
    if (modal.type === "product") {
      d.price = Number(d.price);
      d.stock = Number(d.stock);
      d.previousStock = modal.item?.stock;
      d.color = modal.item?.color || "#edf2f8";
    }
    const resourceByType = {
      product: "products",
      category: "categories",
      supplier: "suppliers",
    };
    const resource = resourceByType[modal.type];
    const method = modal.item ? "PUT" : "POST";
    const url = modal.item ? `/${resource}/${modal.item.id}` : `/${resource}`;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await api(url, {
        method,
        body: d,
      });
      if (modal.type === "product") setSaleItems([]);
      setModal(null);
      notify("Saved to PostgreSQL");
      await refresh();
    } catch (error) {
      setError(error.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function completeSale() {
    if (!saleItems.length || submitting.current) return;
    const body = {
      items: saleItems.map(({ id, quantity }) => ({ id, quantity })),
      payment,
    };
    const signature = JSON.stringify(body);
    if (saleRequest.current?.signature !== signature)
      saleRequest.current = { signature, id: crypto.randomUUID() };
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const sale = await api("/sales", {
        method: "POST",
        body: { ...body, id: saleRequest.current.id },
      });
      setReceipt(sale);
      setSaleItems([]);
      saleRequest.current = null;
      setModal(null);
      await refresh();
    } catch (error) {
      setError(error.message);
      await refresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function deleteItem() {
    if (submitting.current) return;
    const target = modal.item;
    const isProduct = modal.type === "delete-product";
    const url = isProduct ? `/products/${target.id}` : "/categories";
    const options = { method: "DELETE" };

    if (!isProduct) options.body = { name: target.name };

    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await api(url, options);

      if (isProduct) {
        setSaleItems((items) => items.filter((item) => item.id !== target.id));
      } else if (category === target.name) {
        setCategory("All items");
      }

      setModal(null);
      notify(`${isProduct ? "Product" : "Category"} deleted`);
      await refresh();
    } catch (error) {
      setError(error.message);
      await refresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const nav = [
    ["Register", Monitor],
    ["Sales", Receipt],
    ["Overview", LayoutGrid],
    ["Products", Package],
    ["Categories", Tags],
    ["Suppliers", Truck],
  ];
  const pageDetails = {
    Register: {
      eyebrow: "POINT OF SALE",
      title: "Sales register",
      description: "Search a product or enter a SKU to record a sale.",
    },
    Sales: {
      eyebrow: "YOUR STORE, AT A GLANCE",
      title: "Sales",
      description: "All recorded sales, newest first.",
    },
    Overview: {
      eyebrow: "YOUR STORE, AT A GLANCE",
      title: "Overview",
      description: "A little clarity for your everyday business.",
    },
    Products: {
      eyebrow: "YOUR STORE, AT A GLANCE",
      title: "Products",
      description: "Keep your shelves stocked and your catalog organized.",
    },
    Categories: {
      eyebrow: "YOUR STORE, AT A GLANCE",
      title: "Categories",
      description: "A place for everything in your store.",
    },
    Suppliers: {
      eyebrow: "YOUR STORE, AT A GLANCE",
      title: "Suppliers list",
      description: "Good relationships start with good records.",
    },
  };
  const inventoryTypeByPage = {
    Products: "product",
    Categories: "category",
    Suppliers: "supplier",
  };
  const currentPage = pageDetails[page];
  const inventoryType = inventoryTypeByPage[page];
  const isDeleteModal = modal?.type.startsWith("delete-") ?? false;
  const isPaymentModal = modal?.type === "payment";
  const isProductDelete = modal?.type === "delete-product";
  const modalLabel = isDeleteModal
    ? "Confirm deletion"
    : isPaymentModal
      ? "Complete payment"
      : `Add or edit ${modal?.type}`;
  const deleteItemLabel = isProductDelete ? "product" : "category";
  const deleteDescription = isProductDelete
    ? "It will be removed from the catalog and current sale. Past sales will retain their details."
    : "This category must have no products before it can be deleted.";

  return (
    <div className={page === "Home" ? "app home-app" : "app"}>
      <aside className="sidebar">
        <Link className="brand" to={pagePaths.Home}>
          <span className="brand-icon">
            <Monitor size={23} />
          </span>
          D-POS
        </Link>
        <div className="store-switch">
          <span className="store-icon">
            <Store size={18} />
          </span>
          <div>
            <strong>{user.businessName}</strong>
            <small>Business workspace</small>
          </div>
          <ChevronDown size={14} />
        </div>
        <p className="nav-label">WORKSPACE</p>
        <nav>
          <Link className="nav-item" to={pagePaths.Home} aria-label="Home">
            <Home size={19} />
            Home
          </Link>
          {nav.map(([name, Icon], i) => (
            <React.Fragment key={name}>
              {i === 2 && <p className="nav-label office-label">BACKOFFICE</p>}
              <Link
                className={page === name ? "nav-item active" : "nav-item"}
                to={pagePaths[name]}
                aria-current={page === name ? "page" : undefined}
              >
                <Icon size={19} />
                {name === "Suppliers" ? "Suppliers list" : name}
              </Link>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-status">
            <span /> PostgreSQL workspace
          </div>
          <div className="profile">
            <span className="avatar">
              {user.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>Store administrator</small>
            </div>
            <span className="admin-dot" />
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <Link
              className="home-link"
              to={page === "Home" ? "/" : pagePaths.Home}
            >
              <Home size={16} /> {page === "Home" ? "Main menu" : "Home"}
            </Link>
            <span className="slash">/</span>
            <strong>{page}</strong>
          </div>
          <div className="top-right">
            <span className="date">
              {new Date().toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
            <span className="open-badge">
              <span /> Store open
            </span>
          </div>
        </header>
        {(loading || databaseError) && (
          <div className="database-status" role="status">
            {loading ? "Connecting to PostgreSQL..." : databaseError}
            {!loading && (
              <button
                className="primary"
                onClick={() => {
                  setLoading(true);
                  refresh();
                }}
              >
                Retry connection
              </button>
            )}
          </div>
        )}
        {page === "Home" ? (
          <section className="home-launcher" aria-labelledby="home-title">
            <div className="launcher-heading">
              <div className="eyebrow">D-POS</div>
              <h1 id="home-title">Point of sale</h1>
              <p>Select a workspace to get started.</p>
            </div>
            <nav className="launcher-grid" aria-label="POS workspaces">
              {nav.map(([name, Icon]) => (
                <Link
                  key={name}
                  className={`launcher-button launcher-${name.toLowerCase()}`}
                  to={pagePaths[name]}
                >
                  <Icon size={48} strokeWidth={1.6} />
                  <strong>
                    {name === "Suppliers" ? "Suppliers list" : name}
                  </strong>
                  <span>
                    {
                      {
                        Register: "Start or continue a sale",
                        Sales: "View all recorded sales",
                        Overview: "Store performance and stock",
                        Products: "Manage products and stock",
                        Categories: "Organize your products",
                        Suppliers: "Manage supplier details",
                      }[name]
                    }
                  </span>
                </Link>
              ))}
            </nav>
            <p className="launcher-store">
              <Store size={16} /> {user.businessName} <span>/</span> Business
              workspace
            </p>
          </section>
        ) : (
          <div className="workspace">
            <section className="content">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">{currentPage.eyebrow}</div>
                  <h1>{currentPage.title}</h1>
                  <p>{currentPage.description}</p>
                </div>
                {inventoryType && (
                  <button
                    disabled={loading || !!databaseError || busy}
                    className="primary"
                    onClick={() => open(inventoryType)}
                  >
                    <Plus size={17} /> Add {inventoryType}
                  </button>
                )}
              </div>
              {page === "Sales" ? (
                <SalesPage
                  sales={sales}
                  loading={loading}
                  error={databaseError}
                  query={query}
                  setQuery={setQuery}
                  onRefresh={() => {
                    setLoading(true);
                    refresh();
                  }}
                />
              ) : page === "Register" ? (
                <>
                  <div className="catalog-toolbar">
                    <label className="search">
                      <Search size={19} />
                      <input
                        aria-label="Search products"
                        placeholder="Search products or enter SKU…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const match = products.find(
                              (p) =>
                                p.sku.toLowerCase() ===
                                query.trim().toLowerCase(),
                            );
                            if (match) {
                              add(match);
                              setQuery("");
                            } else
                              notify(
                                "Enter an exact SKU or select a product below",
                              );
                          }
                        }}
                      />
                      <span>⌕</span>
                    </label>
                    <span className="item-count">
                      {products.length} products
                    </span>
                  </div>
                  <div className="category-tabs">
                    {["All items", ...categories].map((c) => (
                      <button
                        key={c}
                        onClick={() => setCategory(c)}
                        className={category === c ? "selected" : ""}
                      >
                        {c === "All items" && <LayoutGrid size={15} />} {c}
                      </button>
                    ))}
                  </div>
                  <div className="table-wrap register-products">
                    <table>
                      <thead>
                        <tr>
                          <th>Product / SKU</th>
                          <th>Available</th>
                          <th>Price</th>
                          <th>Sale</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.name}</strong>
                              <small className="register-sku">
                                {p.sku} / {p.unit}
                              </small>
                            </td>
                            <td>{p.stock}</td>
                            <td>{money(p.price)}</td>
                            <td>
                              <button
                                className="add-to-sale"
                                disabled={
                                  !p.stock || loading || !!databaseError || busy
                                }
                                onClick={() => add(p)}
                                aria-label={`Add ${p.name} to sale`}
                              >
                                <Plus size={15} /> Add
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!filtered.length && (
                      <div className="empty">
                        No products found. Try another name or SKU.
                      </div>
                    )}
                  </div>
                </>
              ) : page === "Products" ? (
                <>
                  <label className="search admin-search">
                    <Search size={18} />
                    <input
                      placeholder="Search name or SKU…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Category</th>
                          <th>Supplier</th>
                          <th>Price</th>
                          <th>Stock</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <div className="table-product">
                                <span style={{ background: "#edf2f8" }}>
                                  {p.emoji}
                                </span>
                                <div>
                                  <strong>{p.name}</strong>
                                  <small>{p.sku}</small>
                                </div>
                              </div>
                            </td>
                            <td>{p.category}</td>
                            <td>{p.supplier || "Unassigned"}</td>
                            <td>{money(p.price)}</td>
                            <td>
                              <span
                                className={p.stock <= 8 ? "pill low" : "pill"}
                              >
                                {p.stock} units
                              </span>
                            </td>
                            <td>
                              <button
                                className="icon-button"
                                aria-label={`Edit ${p.name}`}
                                onClick={() => open("product", p)}
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="icon-button delete-button"
                                disabled={busy || loading || !!databaseError}
                                aria-label={`Delete ${p.name}`}
                                title="Delete product"
                                onClick={() => open("delete-product", p)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!filtered.length && (
                      <div className="empty">No products found.</div>
                    )}
                  </div>
                </>
              ) : page === "Categories" ? (
                <div className="management-grid">
                  {categories.map((c) => (
                    <div className="management-card" key={c}>
                      <div className="card-top">
                        <span className="management-icon">
                          <Tags size={22} />
                        </span>
                        <button
                          className="icon-button delete-button"
                          disabled={busy || loading || !!databaseError}
                          aria-label={`Delete ${c}`}
                          title="Delete category"
                          onClick={() => open("delete-category", { name: c })}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                      <h2>{c}</h2>
                      <p>
                        {products.filter((p) => p.category === c).length}{" "}
                        products
                      </p>
                      <Link
                        className="text-button"
                        to={`/products?${new URLSearchParams({ category: c })}`}
                      >
                        View products <ArrowUpRight size={16} />
                      </Link>
                    </div>
                  ))}
                </div>
              ) : page === "Suppliers" ? (
                <div className="management-grid">
                  {suppliers.map((s) => (
                    <div className="management-card" key={s.id}>
                      <div className="card-top">
                        <span className="management-icon">
                          <Truck size={22} />
                        </span>
                        <button
                          className="icon-button"
                          aria-label={`Edit ${s.name}`}
                          onClick={() => open("supplier", s)}
                        >
                          <Pencil size={16} />
                        </button>
                      </div>
                      <h2>{s.name}</h2>
                      <p>{s.contact || "No email added"}</p>
                      <p>{s.phone || "No phone added"}</p>
                      <span className="pill">
                        {products.filter((p) => p.supplier === s.name).length}{" "}
                        products supplied
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="stats">
                    <div>
                      <span>Total sales</span>
                      <strong>
                        {money(sales.reduce((n, s) => n + s.total, 0))}
                      </strong>
                      <small>All recorded transactions</small>
                    </div>
                    <div>
                      <span>Sales completed</span>
                      <strong>{sales.length}</strong>
                      <small>Completed register transactions</small>
                    </div>
                    <div>
                      <span>Low-stock products</span>
                      <strong>
                        {products.filter((p) => p.stock <= 8).length}
                      </strong>
                      <small>8 units or fewer remaining</small>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <div className="table-title">
                      <h2>Recent transactions</h2>
                      <Receipt size={20} />
                    </div>
                    <table>
                      <thead>
                        <tr>
                          <th>Sale</th>
                          <th>Date</th>
                          <th>Items</th>
                          <th>Payment</th>
                          <th>Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sales
                          .slice()
                          .reverse()
                          .map((s) => (
                            <tr key={s.id}>
                              <td>#{String(s.id).slice(-6)}</td>
                              <td>{new Date(s.date).toLocaleString()}</td>
                              <td>
                                {s.items.reduce((n, i) => n + i.quantity, 0)}
                              </td>
                              <td>{s.payment}</td>
                              <td>{money(s.total)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {!sales.length && (
                      <div className="empty">
                        Your first sale starts at the register.
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
            {page === "Register" && (
              <aside className="order-panel">
                <div className="order-heading">
                  <div>
                    <h2>
                      Current sale <span>{count}</span>
                    </h2>
                    <p>Register 01 / Retail sale</p>
                  </div>
                  <button
                    aria-label="Void current sale"
                    className="icon-button"
                    disabled={!saleItems.length}
                    onClick={() => setSaleItems([])}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
                <div className="sale-lines">
                  {!saleItems.length ? (
                    <div className="sale-empty">
                      <span>
                        <Monitor size={32} strokeWidth={1.4} />
                      </span>
                      <h3>Ready for a sale</h3>
                      <p>
                        Search by name or SKU, then add
                        <br />
                        items to the sale ticket.
                      </p>
                    </div>
                  ) : (
                    saleItems.map((p) => (
                      <div className="sale-line" key={p.id}>
                        <span
                          className="sale-symbol"
                          style={{ background: "#edf2f8" }}
                        >
                          {p.emoji}
                        </span>
                        <div className="sale-detail">
                          <strong>{p.name}</strong>
                          <small>
                            {money(p.price)} / {p.unit}
                          </small>
                          <div className="quantity">
                            <button
                              aria-label={`Remove one ${p.name}`}
                              onClick={() => change(p.id, -1)}
                            >
                              <Minus size={12} />
                            </button>
                            <span>{p.quantity}</span>
                            <button
                              aria-label={`Add one ${p.name}`}
                              onClick={() => change(p.id, 1)}
                              disabled={
                                p.quantity >=
                                products.find((x) => x.id === p.id)?.stock
                              }
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                        <strong>{money(p.price * p.quantity)}</strong>
                      </div>
                    ))
                  )}
                </div>
                <div className="order-summary">
                  <div>
                    <span>Subtotal</span>
                    <span>{money(subtotal)}</span>
                  </div>
                  <div className="total">
                    <strong>Total</strong>
                    <strong>{money(total)}</strong>
                  </div>
                  <button
                    className="charge-button"
                    disabled={
                      !saleItems.length || loading || !!databaseError || busy
                    }
                    onClick={() => open("payment")}
                  >
                    <CreditCard size={18} /> Charge {money(total)}
                    <ArrowRight size={18} />
                  </button>
                  <p className="charge-note">
                    {count
                      ? `${count} item${count === 1 ? "" : "s"} · Ready when you are`
                      : "Select products to start a sale"}
                  </p>
                </div>
                <div className="register-footer">
                  <span className="live-dot" /> Register 01{" "}
                  <span>Powered by D-POS.</span>
                </div>
              </aside>
            )}
          </div>
        )}
      </main>
      {toast && (
        <div className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
      {modal && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!busy) setModal(null);
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={modalLabel}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close dialog"
              onClick={() => {
                if (!busy) setModal(null);
              }}
            >
              <X size={20} />
            </button>
            {isDeleteModal && (
              <>
                <h2>Delete {deleteItemLabel}?</h2>
                <p className="muted">
                  Delete <strong>{modal.item.name}</strong>? {deleteDescription}
                </p>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <div className="delete-actions">
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => setModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    className="primary delete-confirm"
                    disabled={busy}
                    onClick={deleteItem}
                  >
                    <Trash2 size={16} />
                    {busy ? "Deleting..." : "Delete"}
                  </button>
                </div>
              </>
            )}
            {isPaymentModal && (
              <>
                <div className="eyebrow">REGISTER PAYMENT</div>
                <h2>Complete payment</h2>
                <p className="muted">
                  Demo payment — no real payment is processed.
                </p>
                <div className="payment-total">{money(total)}</div>
                <div className="payment-options">
                  {[
                    ["Card", CreditCard],
                    ["Cash", Banknote],
                  ].map(([name, Icon]) => (
                    <button
                      className={payment === name ? "chosen" : ""}
                      key={name}
                      onClick={() => setPayment(name)}
                    >
                      <Icon size={22} />
                      {name}
                      {payment === name && <Check size={16} />}
                    </button>
                  ))}
                </div>
                <p className="error" role="alert">
                  {error}
                </p>
                <button
                  className="primary full"
                  disabled={busy || loading || !!databaseError}
                  onClick={completeSale}
                >
                  {busy ? "Saving sale..." : "Complete sale"}{" "}
                  <ArrowRight size={17} />
                </button>
              </>
            )}
            {!isDeleteModal && !isPaymentModal && (
              <form onSubmit={save}>
                <div className="eyebrow">BACKOFFICE</div>
                <h2>
                  {modal.item ? "Edit" : "Add"} {modal.type}
                </h2>
                <p className="muted">
                  A few details to keep everything in order.
                </p>
                <label>
                  Name
                  <input
                    name="name"
                    required
                    maxLength={80}
                    autoFocus
                    defaultValue={modal.item?.name}
                  />
                </label>
                {modal.type === "product" && (
                  <>
                    <div className="form-row">
                      <label>
                        SKU
                        <input
                          name="sku"
                          required
                          defaultValue={modal.item?.sku}
                        />
                      </label>
                      <label>
                        Display emoji
                        <input
                          name="emoji"
                          maxLength={12}
                          defaultValue={modal.item?.emoji || "📦"}
                        />
                      </label>
                    </div>
                    <div className="form-row">
                      <label>
                        Price (PKR)
                        <input
                          type="number"
                          name="price"
                          min="0"
                          max="999999"
                          step="0.01"
                          required
                          defaultValue={modal.item?.price}
                        />
                      </label>
                      <label>
                        Stock quantity
                        <input
                          type="number"
                          name="stock"
                          min="0"
                          max="999999"
                          step="1"
                          required
                          defaultValue={modal.item?.stock ?? 0}
                        />
                      </label>
                    </div>
                    <label>
                      Unit / pack size
                      <input
                        name="unit"
                        required
                        defaultValue={modal.item?.unit || "each"}
                      />
                    </label>
                    <div className="form-row">
                      <label>
                        Category
                        <select
                          name="category"
                          defaultValue={modal.item?.category}
                        >
                          {categories.map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Supplier
                        <select
                          name="supplier"
                          defaultValue={modal.item?.supplier || ""}
                        >
                          <option value="">Unassigned</option>
                          {suppliers.map((s) => (
                            <option key={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </>
                )}
                {modal.type === "supplier" && (
                  <>
                    <label>
                      Email
                      <input
                        name="contact"
                        type="email"
                        defaultValue={modal.item?.contact}
                      />
                    </label>
                    <label>
                      Phone
                      <input
                        name="phone"
                        type="tel"
                        defaultValue={modal.item?.phone}
                      />
                    </label>
                  </>
                )}
                {error && <p className="error">{error}</p>}
                <button className="primary full" disabled={busy} type="submit">
                  <Check size={17} /> Save {modal.type}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
      {receipt && (
        <div className="modal-backdrop">
          <section
            className="modal receipt"
            role="dialog"
            aria-modal="true"
            aria-label="Sale receipt"
          >
            <span className="success-icon">
              <Check size={30} />
            </span>
            <h2>Sale completed</h2>
            <p>
              Sale #{String(receipt.id).slice(-6)} · Paid with{" "}
              {receipt.payment.toLowerCase()}
            </p>
            <div className="receipt-lines">
              {receipt.items.map((p) => (
                <div key={p.id}>
                  <span>
                    {p.quantity} × {p.name}
                  </span>
                  <strong>{money(p.price * p.quantity)}</strong>
                </div>
              ))}
              {receipt.tax > 0 && (
                <div>
                  <span>Previously recorded tax</span>
                  <strong>{money(receipt.tax)}</strong>
                </div>
              )}
              <div className="receipt-total">
                <strong>Total paid</strong>
                <strong>{money(receipt.total)}</strong>
              </div>
            </div>
            <p className="muted">
              Sale saved to PostgreSQL. Inventory has been updated.
            </p>
            <button className="primary full" onClick={() => setReceipt(null)}>
              Start next sale <ArrowRight size={17} />
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Auth>
      <AppRoutes />
    </Auth>
  </BrowserRouter>,
);
