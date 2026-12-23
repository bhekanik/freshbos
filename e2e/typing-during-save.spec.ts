import type { Locator, Page, Route } from "@playwright/test";
import { api, createClient, createInvoice, expect, test, uniq } from "./helpers";

/** Holds the first `method` request to `path` until the returned function answers it. */
async function holdSave(page: Page, method: string, path: string) {
  let held!: (route: Route) => void;
  const waiting = new Promise<Route>((done) => (held = done));
  let first = true;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (!first || route.request().method() !== method) return route.fallback();
      first = false;
      held(route);
    },
  );
  return waiting;
}

/**
 * Clicks into the field and types, as a person would: Playwright's fill() waits for the lock. A
 * space typed while the form is locked lands on the page and scrolls it (smoothly), so the field is
 * brought back into view and the click waits for it to stay put: aimed mid-scroll, it hits another.
 */
async function typeInto(page: Page, field: Locator, text: string) {
  let box = null;
  for (;;) {
    await field.scrollIntoViewIfNeeded();
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const now = (await field.boundingBox())!;
    if (box && now.x === box.x && now.y === box.y) break;
    box = now;
  }
  await page.mouse.click(box.x + box.width - 12, box.y + box.height / 2);
  await page.keyboard.type(text);
}

test("a client form takes no typing while it saves, and is as it was when the save fails", async ({
  page,
}) => {
  const client = await createClient(page);
  const path = `/api/resources/clients/${client.sourceId}`;
  await page.goto(`/clients/${client.sourceId}/edit`);
  const name = page.getByLabel("Company / Organization Name");
  const renamed = uniq("Renamed Co");
  await name.fill(renamed);

  const failing = holdSave(page, "PUT", path);
  const save = page.getByRole("button", { name: "Save Client" });
  await save.click();
  const route = await failing;
  await typeInto(page, name, " typed too late");
  await expect(name).toHaveValue(renamed);
  await route.fulfill({ status: 500, json: { error: "Not now" } });

  // Still there, editable, and the keyboard is where it was.
  await expect(save).toBeFocused();
  await expect(name).toHaveValue(renamed);
  await typeInto(page, name, " Ltd");
  await expect(name).toHaveValue(`${renamed} Ltd`);
  await save.click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client.sourceId}$`));
  expect((await api(page, "GET", path)).data.organization).toBe(`${renamed} Ltd`);
});

test("Settings takes no typing until the saved values are back in the form", async ({ page }) => {
  await page.goto("/settings/business");
  const phone = page.getByLabel(/phone/i).first();
  await expect(phone).toBeEditable();
  const number = `555-${String(Date.now()).slice(-4)}`;
  await phone.fill(number);

  const saving = await Promise.all([
    holdSave(page, "PUT", "/api/settings/business"),
    page.getByRole("button", { name: "Save Changes" }).click(),
  ]).then(([route]) => route);
  // The save is answered, but the settings it reloads are slow.
  const reloading = holdSave(page, "GET", "/api/settings");
  await saving.continue();
  const reload = await reloading;
  await typeInto(page, phone, "9");
  await expect(phone).toHaveValue(number);
  await reload.continue();

  await expect(page.getByRole("button", { name: "Save Changes" })).toBeEnabled();
  await expect(phone).toHaveValue(number);
  await typeInto(page, phone, "9");
  await expect(phone).toHaveValue(`${number}9`);
});

test("a client's comment box takes no typing while the comment is sent", async ({
  page,
  browser,
}) => {
  const client = await createClient(page);
  const invoice = await createInvoice(page, client.sourceId, 100);
  const { url } = await api(page, "GET", `/api/invoices/${invoice.sourceId}/share-link`);
  const context = await browser.newContext({ storageState: undefined });
  const shared = await context.newPage();
  await shared.goto(new URL(url).pathname);
  const comments = shared.getByRole("region", { name: "Comments" });
  const box = comments.getByRole("textbox");
  await box.fill("Is the deposit included?");
  let route!: Route;
  const posted = new Promise<void>((done) => {
    void shared.route("**/api/**", (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      route = r;
      done();
    });
  });
  const post = comments.getByRole("button", { name: "Send comment" });
  await post.click();
  await posted;
  await typeInto(shared, box, " Thanks!");
  await expect(box).toHaveValue("Is the deposit included?");
  await route.fulfill({ status: 500, json: { error: "Not now" } });

  await expect(comments.getByRole("alert")).toBeVisible();
  await expect(post).toBeFocused();
  await typeInto(shared, box, " Thanks!");
  await expect(box).toHaveValue("Is the deposit included? Thanks!");
  await context.close();
});
