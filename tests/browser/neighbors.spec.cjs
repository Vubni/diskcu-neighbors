const { createHmac } = require("node:crypto");
const { expect, test } = require("@playwright/test");
const { BASE_URL, FIXTURE_TOKEN } = require("./settings.cjs");

function signedInitData(user) {
  const values = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: `test-${user.id}`,
    user: JSON.stringify(user),
  };
  const message = Object.entries(values).map(([name, value]) => `${name}=${value}`).join("\n");
  const key = createHmac("sha256", "WebAppData").update(FIXTURE_TOKEN).digest();
  const hash = createHmac("sha256", key).update(message).digest("hex");
  return new URLSearchParams({ ...values, hash }).toString();
}

function projectOffset(testInfo) {
  return testInfo.project.name === "mobile-webkit" ? 1 : 0;
}

async function start(page, user) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const initData = user ? signedInitData(user) : "";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (/\/telegram-web-app(?:\.[a-f0-9]{12})?\.js$/.test(url.pathname)) {
      return route.fulfill({
        contentType: "application/javascript",
        body: `window.Telegram = { WebApp: {
          initData: ${JSON.stringify(initData)}, colorScheme: "dark",
          ready() {}, expand() {}, onEvent() {}, openTelegramLink() {},
        } };`,
      });
    }
    return url.origin === BASE_URL ? route.continue() : route.abort();
  });
  await page.goto("/");
  return errors;
}

async function join(request, user, block) {
  const response = await request.post("/api/join", {
    data: { wing: "A", num: block, side: "a", capacity: 3, consent: "2026-12-11" },
    headers: { Authorization: "tma " + signedInitData(user) },
  });
  await expect(response).toBeOK();
}

test("registers in Telegram, changes capacity and keeps the room after reload", async ({ page }, testInfo) => {
  const offset = projectOffset(testInfo);
  const block = 305 + offset;
  const user = { id: 7001 + offset, first_name: "Тестовый жилец", username: "test_resident" };
  const errors = await start(page, user);

  await page.getByLabel("Номер блока").fill(String(block));
  await page.locator("#privacyConsent").check();
  await page.getByRole("button", { name: /Продолжить/ }).click();
  await page.locator("#capacity").fill("3");
  await page.getByRole("button", { name: /Заселиться/ }).click();
  await expect(page.getByRole("heading", { name: "Мой профиль" })).toBeVisible();
  await expect(page.locator("#myName")).toHaveText(user.first_name);
  await expect(page.locator("#myRoom")).toHaveText(`${block}a`);
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*3/);

  await page.getByRole("button", { name: /Изменить вместимость/ }).click();
  const dialog = page.getByRole("dialog", { name: "Вместимость комнаты" });
  await dialog.locator("label").filter({ hasText: /^4$/ }).click();
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*4/);

  await page.reload();
  await page.getByRole("button", { name: "Профиль", exact: true }).click();
  await expect(page.locator("#myRoom")).toHaveText(`${block}a`);
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*4/);
  expect(errors).toEqual([]);
});

test("shows neighbors and opens the correct room on plan and corridor", async ({ page, request }, testInfo) => {
  const offset = projectOffset(testInfo);
  const block = 309 + offset;
  const user = { id: 7101 + offset, first_name: "Сосед с картой" };
  const neighbor = { id: 7201 + offset, first_name: "Тестовый сосед" };
  await join(request, user, block);
  await join(request, neighbor, block);
  const errors = await start(page, user);

  await expect(page.locator("#list").getByText(neighbor.first_name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Номер комнаты или блока" });
  await search.fill("299а");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(search).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#mapSearchError")).toBeVisible();

  await search.fill(`${block}а`);
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(search).toHaveAttribute("aria-invalid", "false");
  const sheet = page.getByRole("region", { name: "Выбранный блок" });
  await expect(sheet.getByRole("heading", { name: `Блок ${block}` })).toBeVisible();
  await sheet.locator("button[data-room]").filter({ hasText: new RegExp(`${block}\\.a`) }).click();
  const room = page.getByRole("dialog");
  await expect(room.getByRole("heading", { name: `Комната ${block}.a` })).toBeVisible();
  await expect(room.getByText(neighbor.first_name, { exact: true })).toBeVisible();
  await room.getByRole("button", { name: "Закрыть", exact: true }).click();
  await expect(room).toBeHidden();
  await sheet.getByRole("button", { name: "Закрыть карточку блока" }).click();

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await expect(page.getByRole("button", { name: "Коридор", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#mapStage svg.aisle")).toBeVisible();
  await page.getByRole("button", { name: /Моя комната/ }).click();
  await expect(sheet.getByRole("heading", { name: `Блок ${block}` })).toBeVisible();
  expect(errors).toEqual([]);
});

test("opens a public preview without resident API calls and remembers the chosen theme", async ({ page }) => {
  const requests = [];
  page.on("request", req => {
    if (new URL(req.url()).pathname.startsWith("/api/")) requests.push(req.url());
  });
  const errors = await start(page);
  await expect(page.locator("#status")).toContainText("Режим просмотра");
  await expect(page.getByRole("button", { name: "Тёмная тема" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Светлая тема" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("#status")).toContainText("Режим просмотра");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Светлая тема" })).toHaveAttribute("aria-pressed", "true");
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("shows all blocks on the complete building D plans and opens newly mapped rooms", async ({ page }) => {
  const errors = await start(page);
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  await page.getByRole("button", { name: "Корпус D", exact: true }).click();
  const blocks = page.locator(".floorplan [data-block]");
  await expect(page.getByRole("button", { name: "4 этаж" })).toHaveAttribute("aria-pressed", "true");

  const kitchen = page.getByRole("button", { name: "Кухня (примерно)", exact: true });
  const kitchenDialog = page.getByRole("dialog");
  for (const floor of [2, 3, 4]) {
    await page.getByRole("button", { name: `${floor} этаж` }).click();
    await expect(kitchen).toHaveAttribute("transform", "translate(630 456)");
    await kitchen.click();
    await expect(kitchenDialog).toContainText(`Рядом с ${floor}11.b`);
    await kitchenDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  }
  await expect(blocks).toHaveCount(16);
  await page.getByRole("button", { name: "2 этаж" }).click();
  await expect(blocks).toHaveCount(16);

  const search = page.getByRole("searchbox", { name: "Номер комнаты или блока" });
  const sheet = page.getByRole("region", { name: "Выбранный блок" });
  await search.fill("206а");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(sheet.locator(".mapRoomLinks button[data-room='206.a']")).toBeVisible();
  await page.getByRole("button", { name: "3 этаж" }).click();
  await expect(blocks).toHaveCount(16);
  await expect(blocks.filter({ hasText: "306" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "2 этаж" }).click();

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await search.fill("203");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page.locator(".aisle [data-room='203']")).toBeVisible();
  await expect(sheet.locator(".mapRoomLinks button")).toHaveText(["Комната 203"]);
  expect(errors).toEqual([]);
});

test("opens both lower floors of building A with their room and facility labels", async ({ page }, testInfo) => {
  const offset = projectOffset(testInfo);
  const number = String(101 + offset);
  const user = { id: 7401 + offset, first_name: "Жилец первого этажа" };
  const errors = await start(page, user);
  await page.setViewportSize({ width: 320, height: 800 });

  await page.getByLabel("Номер блока").fill(number);
  await expect(page.locator("#sides")).toBeHidden();
  await page.locator("#privacyConsent").check();
  await page.getByRole("button", { name: /Продолжить/ }).click();
  await page.locator("#capacity").fill("3");
  await page.getByRole("button", { name: /Заселиться/ }).click();
  await expect(page.locator("#myRoom")).toHaveText(number);
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  await expect(page.getByRole("button", { name: "1 этаж", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".floorplan [data-block]")).toHaveCount(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("button", { name: "−1 этаж, подвал" }).click();
  await expect(page.getByText("Подвал · этаж −1", { exact: true })).toBeVisible();
  await expect(page.locator(".floorplan [data-block]")).toHaveCount(0);
  const dialog = page.getByRole("dialog");
  for (const [label, position] of [["Багажная", "translate(767 12)"], ["Прачечная", "translate(770 391)"]]) {
    const facility = page.getByRole("button", { name: label, exact: true });
    await expect(facility).toHaveAttribute("transform", position);
    await facility.click();
    await expect(dialog.getByRole("heading", { name: label })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  }

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await page.locator(".zones").getByRole("button", { name: "Правая часть" }).click();
  await expect(page.locator(".aisle [data-place=luggage]")).toBeVisible();
  await expect(page.locator(".aisle [data-place=laundry]")).toBeVisible();
  await page.getByRole("button", { name: "1 этаж", exact: true }).click();
  await page.getByRole("searchbox", { name: "Номер комнаты или блока" }).fill("109б");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page.locator(".mapRoomLinks button[data-room='109.b']")).toBeVisible();
  expect(errors).toEqual([]);
});
