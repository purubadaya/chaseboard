import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
async function firm(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Firm name").fill("Demo Practice");
  await page.getByLabel("Firm slug").fill("qa-" + randomUUID());
  await page.getByLabel("Email", { exact: true }).fill("owner@example.test");
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Create firm" }).click();
  await expect(
    page.getByRole("heading", { name: "Chase board" }),
  ).toBeVisible();
}
async function importClient(page: Page) {
  await page.goto("/clients");
  await page
    .getByLabel("Client CSV", { exact: true })
    .setInputFiles({
      name: "clients.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "name,gstin,phone,language\nAravali Test,27AAPFU0939F1ZV,+919000000001,en",
      ),
    });
  await page.getByRole("button", { name: "Import clients" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 client imported." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Aravali Test" })).toBeVisible();
}
test("signup and import a client", async ({ page }) => {
  await firm(page);
  await importClient(page);
  await page.reload();
  await expect(page.getByRole("link", { name: "Aravali Test" })).toBeVisible();
});
test("inbound invoice marks the checklist received", async ({ page }) => {
  await firm(page);
  await importClient(page);
  await page.goto("/board");
  await page.getByText("Create cycles", { exact: true }).first().click();
  await page
    .getByLabel("Clients", { exact: true })
    .selectOption({ label: "Aravali Test" });
  await page.locator('select[name="kind"]').first().selectOption("GSTR-3B");
  await page.getByLabel("Period", { exact: true }).fill("2026-10");
  await page.getByLabel("Due date", { exact: true }).fill("2026-11-20");
  await page.getByRole("button", { name: "Create cycles" }).click();
  await expect(
    page.getByText("Purchase invoices", { exact: false }).first(),
  ).toBeVisible();
  await page.goto("/dev/mock-whatsapp");
  await page
    .getByLabel("Client", { exact: true })
    .selectOption({ label: "Aravali Test" });
  await page
    .getByLabel("Attachment")
    .setInputFiles("public/samples/invoice.png");
  await page.getByRole("button", { name: "Simulate inbound" }).click();
  await expect(page.getByText("Inbound message received")).toBeVisible();
  await page.goto("/board");
  await expect(
    page
      .locator(".item")
      .filter({ hasText: "Purchase invoices" })
      .locator(".badge"),
  ).toHaveText("received");
});
test("reconcile samples and approve a follow-up", async ({ page }) => {
  await firm(page);
  await importClient(page);
  await page.goto("/reconciliation");
  await page
    .getByLabel("Client", { exact: true })
    .selectOption({ label: "Aravali Test" });
  await page
    .getByLabel("GSTR-2B JSON or Excel")
    .setInputFiles("public/samples/gstr-2b.json");
  await page
    .getByLabel("Purchase register CSV or Excel")
    .setInputFiles("public/samples/purchase-register.csv");
  await page.getByRole("button", { name: "Run reconciliation" }).click();
  await expect(
    page.getByRole("heading", { name: "Invoices and drafts" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Approve and send", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("Approved ·", { exact: false }).first(),
  ).toBeVisible();
  await page.goto("/clients");
  await page.getByRole("link", { name: "Aravali Test" }).click();
  await expect(page.locator(".event").first()).toContainText(/queued|sent/i);
});
