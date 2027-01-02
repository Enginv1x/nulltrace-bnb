import assert from "node:assert/strict";
import { test } from "node:test";
import {
  evaluateStall,
  lastSuccessAgeMs,
  noteMixnetStart,
  noteMixnetSuccess,
  noteMixnetTimeout,
  reportedTunnelState,
  resetWatchdog,
  watchdogDegraded,
} from "../src/watchdog.js";

test("watchdog degrades after two consecutive mixnet timeouts", () => {
  resetWatchdog(1_000);
  noteMixnetStart();
  noteMixnetTimeout(2_000);
  assert.equal(watchdogDegraded(), false);
  assert.equal(reportedTunnelState("ready", 2_000), "ready");

  noteMixnetStart();
  noteMixnetTimeout(3_000);
  assert.equal(watchdogDegraded(), true);
  assert.equal(reportedTunnelState("ready", 3_000), "degraded");
});

test("watchdog degrades when a ready tunnel has a pending request and no success for 20s", () => {
  resetWatchdog(0);
  noteMixnetSuccess(1_000);
  noteMixnetStart();
  evaluateStall(20_999, true);
  assert.equal(reportedTunnelState("ready", 20_999), "ready");
  evaluateStall(21_000, true);
  assert.equal(reportedTunnelState("ready", 21_000), "degraded");
  assert.equal(lastSuccessAgeMs(21_000), 20_000);
});

test("a successful mixnet response clears the degraded state", () => {
  resetWatchdog(0);
  noteMixnetStart();
  noteMixnetTimeout(1_000);
  noteMixnetStart();
  noteMixnetTimeout(2_000);
  assert.equal(watchdogDegraded(), true);
  noteMixnetStart();
  noteMixnetSuccess(3_000);
  assert.equal(reportedTunnelState("ready", 3_000), "ready");
  assert.equal(lastSuccessAgeMs(4_500), 1_500);
});

test("a tunnel that is not ready is reported as reconnecting", () => {
  resetWatchdog(0);
  assert.equal(reportedTunnelState("connecting", 100), "reconnecting");
  assert.equal(reportedTunnelState("failed", 100), "reconnecting");
});
