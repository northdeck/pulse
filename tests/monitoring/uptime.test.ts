import assert from "node:assert/strict";
import test from "node:test";
import {
  averageAvailability,
  dayStatus,
  groupUptime,
  makeUptimeDays,
  uptimeAvailability,
} from "../../lib/status/shared/helpers";
import { getAvailabilityTargetPercent } from "../../lib/status/monitoring/availability";
import type { ComponentGroup } from "../../types";

test("daily and window availability use observed checks as their denominator", () => {
  const days = makeUptimeDays(
    [
      { date: "2026-04-02", checks: 100, operationalChecks: 99 },
      { date: "2026-04-03", checks: 4, operationalChecks: 3 },
    ],
    new Date("2026-04-03T12:00:00.000Z"),
    2
  );

  assert.deepEqual(
    days.map(({ percent, checks, operationalChecks }) => ({
      percent,
      checks,
      operationalChecks,
    })),
    [
      { percent: 99, checks: 100, operationalChecks: 99 },
      { percent: 75, checks: 4, operationalChecks: 3 },
    ]
  );
  assert.equal(uptimeAvailability(days), (102 / 104) * 100);
});

test("missing days are null and excluded; no observations produce no availability", () => {
  const days = makeUptimeDays(
    [{ date: "2026-04-03", checks: 2, operationalChecks: 2 }],
    new Date("2026-04-03T12:00:00.000Z"),
    3
  );

  assert.deepEqual(
    days.map((day) => day.percent),
    [null, null, 100]
  );
  assert.equal(uptimeAvailability(days), 100);
  assert.equal(uptimeAvailability(makeUptimeDays([], new Date("2026-04-03"), 3)), null);
});

test("overall availability gives each observed service equal weight", () => {
  const component = (key: string, checks: number, operationalChecks: number) => ({
    key,
    label: key,
    status: "operational" as const,
    uptime: [
      {
        date: "2026-04-03",
        checks,
        operationalChecks,
        percent: (operationalChecks / checks) * 100,
      },
    ],
  });
  const group: ComponentGroup = {
    name: "Services",
    components: [component("frequent", 100, 100), component("sparse", 1, 0)],
  };
  const values = group.components.map((service) =>
    uptimeAvailability(service.uptime)
  );

  assert.equal(groupUptime(group), 50);
  assert.equal(averageAvailability(values), 50);
  assert.equal(averageAvailability([null, null]), null);
  assert.equal(dayStatus(99.8, 99.9), "degraded");
  assert.equal(dayStatus(100, 99.9), "up");
});

test("availability target defaults safely and rejects invalid configuration", () => {
  assert.equal(getAvailabilityTargetPercent(undefined), 99.9);
  assert.equal(getAvailabilityTargetPercent("98.5"), 98.5);
  assert.throws(() => getAvailabilityTargetPercent("101"), /0 to 100/);
});
