import { fetchProducts, formatMoney, storefront, SHOP_DOMAIN } from "./storefront.js";

/* A painting is one item. Shopify remains authoritative for its price and stock.
 * The HTML link also works without JavaScript; the enhanced path checks the live
 * listing again before opening a fresh checkout for exactly that painting. */
const CREATE_CHECKOUT = `mutation PaintingCheckout($input: CartInput!) {
  cartCreate(input: $input) {
    cart {
      checkoutUrl totalQuantity
      lines(first: 2) { nodes {
        quantity
        merchandise { ... on ProductVariant { id } }
      } }
    }
    userErrors { field message }
    warnings { code message }
  }
}`;

const records = [...document.querySelectorAll("[data-purchase-work]")].map(element => ({
  element,
  handle: element.dataset.purchaseWork,
  title: element.querySelector("h1, h2")?.textContent.trim() || "",
  variantId: `gid://shopify/ProductVariant/${element.dataset.variantId}`,
  buy: element.querySelector("[data-buy]"),
  price: element.querySelector("[data-purchase-price]"),
  status: element.querySelector("[data-purchase-status]"),
  amount: Number(element.dataset.price),
  currency: "USD",
  state: "loading",
  revision: 0
})).filter(record => record.buy && record.price && record.status);

let openingCheckout = false;

function updateControls() {
  for (const record of records) {
    const unavailable = record.state === "unavailable";
    const pending = record.state === "loading" || record.state === "busy";
    record.buy.hidden = unavailable;
    record.buy.setAttribute("aria-disabled", String(unavailable || pending || openingCheckout));
    record.buy.textContent = record.state === "busy" ? "Opening checkout…"
      : record.state === "loading" ? "Checking availability…"
      : record.state === "error" ? "Try again" : "Buy this painting";
    record.buy.setAttribute("aria-label", record.title ? `${record.buy.textContent} — ${record.title}` : record.buy.textContent);
    if (pending) record.buy.setAttribute("aria-busy", "true");
    else record.buy.removeAttribute("aria-busy");
  }
}

function state(record, value, message) {
  record.state = value;
  record.element.dataset.purchaseState = value;
  record.status.textContent = message;
  updateControls();
}

function exactVariant(record, product) {
  if (!product || product.handle !== record.handle) return null;
  const variant = product.variants?.nodes?.find(item => item.id === record.variantId);
  if (!product.availableForSale || !variant?.availableForSale) return null;
  if (variant.price?.currencyCode !== "USD" || !Number.isFinite(Number(variant.price.amount)) || Number(variant.price.amount) <= 0) {
    throw new Error("Unverified price");
  }
  return variant;
}

function showPrice(record, variant) {
  record.amount = Number(variant.price.amount);
  record.currency = variant.price.currencyCode;
  record.price.textContent = formatMoney(variant.price);
  record.element.dataset.price = variant.price.amount;
}

function unavailable(record) {
  state(record, "unavailable", "Currently unavailable. Ask Cole about similar work.");
}

function checkoutUrl(result, variantId) {
  const payload = result?.cartCreate;
  if (!payload || payload.userErrors?.length || payload.warnings?.length) throw new Error("Checkout needs review");
  const cart = payload.cart;
  const lines = cart?.lines?.nodes;
  if (cart?.totalQuantity !== 1 || !Array.isArray(lines) || lines.length !== 1 || lines[0].quantity !== 1 || lines[0].merchandise?.id !== variantId) {
    throw new Error("The checkout item could not be verified");
  }
  const url = new URL(cart.checkoutUrl);
  if (url.protocol !== "https:" || ![SHOP_DOMAIN, "checkout.shopify.com"].includes(url.hostname) || url.username || url.password) {
    throw new Error("The checkout destination could not be verified");
  }
  return url.href;
}

for (const record of records) {
  state(record, "loading", "Checking availability…");
  record.buy.addEventListener("click", async event => {
    // A Buy action always stays in the same tab, including modified clicks.
    event.preventDefault();
    if (openingCheckout || record.state === "loading" || record.state === "unavailable") return;
    openingCheckout = true;
    record.revision++;
    const previousAmount = record.amount;
    const previousCurrency = record.currency;
    state(record, "busy", "Checking this painting before checkout…");
    let navigating = false;
    try {
      const product = (await fetchProducts([record.handle])).get(record.handle);
      const variant = exactVariant(record, product);
      if (!variant) { unavailable(record); return; }
      showPrice(record, variant);
      if (record.amount !== previousAmount || record.currency !== previousCurrency) {
        state(record, "ready", `The price is now ${formatMoney(variant.price)}. Review it, then choose Buy this painting again.`);
        return;
      }
      const result = await storefront(CREATE_CHECKOUT, {
        input: { lines: [{ merchandiseId: record.variantId, quantity: 1 }] }
      });
      const destination = checkoutUrl(result, record.variantId);
      record.status.textContent = "Opening secure checkout…";
      window.location.assign(destination);
      navigating = true;
    } catch (_) {
      state(record, "error", "Checkout could not be opened. Try again, or ask Cole for help.");
    } finally {
      if (!navigating) {
        openingCheckout = false;
        updateControls();
      }
    }
  });
}

if (records.length) {
  const revisions = new Map(records.map(record => [record, record.revision]));
  fetchProducts(records.map(record => record.handle)).then(products => {
    for (const record of records) {
      if (record.revision !== revisions.get(record)) continue;
      try {
        const variant = exactVariant(record, products.get(record.handle));
        if (!variant) { unavailable(record); continue; }
        showPrice(record, variant);
        state(record, "ready", "Available");
      } catch (_) {
        state(record, "error", "The price could not be confirmed. Try again, or ask Cole.");
      }
    }
  }).catch(() => {
    for (const record of records) {
      if (record.revision === revisions.get(record)) {
        state(record, "error", "Availability could not be checked. Try again, or ask Cole.");
      }
    }
  });
}

for (const button of document.querySelectorAll("[data-share-work]")) {
  const container = button.closest("[data-purchase-work]") || button.parentElement;
  const feedback = container.querySelector("[data-share-status]");
  const fallback = container.querySelector("[data-share-fallback]");
  const input = container.querySelector("[data-share-input]");
  const url = button.dataset.shareUrl;
  const title = button.dataset.shareTitle;
  button.hidden = false;
  button.textContent = navigator.share ? "Share" : "Copy link";
  button.addEventListener("click", async () => {
    if (feedback) feedback.textContent = "";
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch (error) { if (error.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      if (feedback) feedback.textContent = "Link copied.";
    } catch (_) {
      if (fallback && input) {
        fallback.hidden = false;
        input.value = url;
        input.focus();
        input.select();
        if (feedback) feedback.textContent = "Select and copy this painting’s link.";
      }
    }
  });
}

// Safari can restore a previous page with its pending navigation state intact.
window.addEventListener("pageshow", event => {
  if (event.persisted) window.location.reload();
});
