const PORT = Number(process.env.NEIGHBORS_TEST_PORT || "18791");
const BASE_URL = `http://127.0.0.1:${PORT}`;
const FIXTURE_TOKEN = "browser-fixture-token";

module.exports = { PORT, BASE_URL, FIXTURE_TOKEN };
