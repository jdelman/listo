import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { E2E_PASSWORD, usernameFor } from "./settings";

test("sorts all lists and preserves a list's manual order when sorting its items", async ({ page }, info) => {
  await page.goto("/login");
  await page.getByLabel("Username", { exact: true }).fill(usernameFor(info.project.name));
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Lists", exact: true })).toBeVisible();

  const listId = randomUUID();
  const tag = `sorting-${listId}`;
  await page.evaluate(async ({ listId, emptyListId, itemIds, tag }) => {
    async function command(body: object) {
      const result = await fetch("/api/commands", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      if (!result.ok) throw new Error(`Test setup failed with HTTP ${result.status}`);
    }
    const timestamp = new Date().toISOString();
    const list = { description: "", tags: [tag], defaultView: "grid", createdAt: timestamp, updatedAt: timestamp };
    await command({ type: "createList", list: { ...list, id: listId, title: "Album sorting" } });
    await command({ type: "createList", list: { ...list, id: emptyListId, title: "Empty sorting list" } });
    const records = [
      { title: "Third album", metadata: { artist: "C Artist", year: 2009 } },
      { title: "First album", metadata: { artist: "A Artist", year: 1998 } },
      { title: "Second album", metadata: { artist: "B Artist" } },
    ];
    for (const [index, record] of records.entries()) {
      await command({
        type: "createItem", listIds: [listId],
        item: {
          ...record, id: itemIds[index], type: "album", description: "", tags: [],
          availability: { external: false, localReference: false, imported: false },
        },
      });
    }
  }, { listId, emptyListId: randomUUID(), itemIds: [randomUUID(), randomUUID(), randomUUID()], tag });

  await page.goto(`/lists?tag=${tag}`);
  await page.getByLabel("Sort by").selectOption({ label: "Item count" });
  await expect(page.locator(".list-tile .title-button")).toHaveText(["Empty sorting list", "Album sorting"]);
  await page.getByRole("button", { name: "Album sorting" }).click();

  const tiles = page.locator(".grid-tile span");
  await expect(tiles).toHaveText(["Third album", "First album", "Second album"]);
  await page.getByLabel("Sort by").selectOption({ label: "Artist" });
  await expect(tiles).toHaveText(["First album", "Second album", "Third album"]);
  await page.getByLabel("Sort by").selectOption({ label: "Year" });
  await expect(tiles).toHaveText(["First album", "Third album", "Second album"]);
  await page.getByLabel("Direction").selectOption({ label: "Descending" });
  await expect(page).toHaveURL(/sort=year&direction=desc$/);
  await expect(tiles).toHaveText(["Third album", "First album", "Second album"]);
  await expect(page.locator(".grid-tile").first()).toHaveAttribute("draggable", "false");

  await page.getByRole("button", { name: "Third album", exact: true }).click();
  await page.getByRole("button", { name: "← Back", exact: true }).click();
  await expect(page.getByLabel("Direction")).toHaveValue("desc");
  await page.getByRole("combobox", { name: "View", exact: true }).selectOption("list");
  await expect(page.locator(".item-card .title-button")).toHaveText(["Third album", "First album", "Second album"]);
  await page.getByLabel("Direction").selectOption({ label: "Ascending" });
  await expect(page.locator(".item-card .title-button")).toHaveText(["First album", "Third album", "Second album"]);
  await expect(page.getByRole("button", { name: "Move Third album up" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Search this list" }).fill("first");
  await expect(page.locator(".item-card .title-button")).toHaveText(["First album"]);
  await page.getByRole("textbox", { name: "Search this list" }).clear();
  await expect(page.locator(".item-card .title-button")).toHaveText(["First album", "Third album", "Second album"]);
  await page.getByLabel("Sort by").selectOption({ label: "Manual order" });
  await expect(page.locator(".item-card .title-button")).toHaveText(["Third album", "First album", "Second album"]);
  await expect(page.getByRole("button", { name: "Move First album up" })).toBeEnabled();
});
